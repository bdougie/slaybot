import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createSlaybot } from '../server.js';
import { formatAlert, fromTwitch } from '../alerts.js';
import { subscriptions } from '../twitch.js';

const star = { type: 'star', user: 'octocat', repo: 'bdougie/slaybot' };

test('only validated, structured content goes on screen', () => {
  assert.deepEqual(formatAlert(star), {
    kind: 'star', user: '@octocat', action: 'starred', subject: 'bdougie/slaybot'
  });
  assert.equal(formatAlert({ ...star, type: 'merge', number: 42 }).subject, 'bdougie/slaybot#42');
  for (const input of [
    null, { ...star, type: 'chat' }, { ...star, user: '<img>' },
    { ...star, repo: 'not a repo' }, { ...star, type: 'merge' },
    { ...star, type: 'gift', count: -2 }, { ...star, user: 'a'.repeat(40) }
  ]) assert.equal(formatAlert(input), null);
});

test('subscribe only to events permitted by the broadcaster token', () => {
  assert.deepEqual(subscriptions({ user_id: '1' }), [['channel.raid', '1', { to_broadcaster_user_id: '1' }]]);
  const scopes = ['channel:read:subscriptions', 'moderator:read:followers', 'bits:read'];
  const entries = subscriptions({ user_id: '12', scopes });
  assert.equal(entries.length, 5);
  assert.deepEqual(entries[1], ['channel.follow', '2', { broadcaster_user_id: '12', moderator_user_id: '12' }]);
});

test('gift bundles appear once, anonymous users stay anonymous, incoming raids credit the sender', () => {
  const event = (type, data) => formatAlert(fromTwitch({ subscription: { type }, event: data }));
  assert.equal(event('channel.subscribe', { user_login: 'recipient', is_gift: true }), null);
  assert.equal(event('channel.subscription.gift', { total: 5, is_anonymous: true }).user, 'Anonymous');
  assert.equal(event('channel.raid', { from_broadcaster_user_login: 'test', viewers: 14 }).subject, '14 viewers');
  assert.equal(event('channel.cheer', { user_login: 'test', bits: 1 }).subject, '1 Bit');
});

// Exercise the actual handler and fan-out without binding a port or going online.
function harness() {
  const { handler } = createSlaybot();
  return async (url, data, headers = {}) => {
    const req = Readable.from(data === undefined ? [] : [JSON.stringify(data)]);
    Object.assign(req, {
      method: data === undefined ? 'GET' : 'POST', url,
      headers: { host: '127.0.0.1:4488', 'content-type': 'application/json', ...headers }
    });
    const res = Object.assign(new EventEmitter(), {
      body: '', headers: {}, setHeader(key, value) { this.headers[key] = value; },
      writeHead(status, headers) { Object.assign(this.headers, headers); this.status = status; return this; },
      write(value) { this.body += value; }, end(value = '') { this.write(value); }
    });
    await handler(req, res);
    return res;
  };
}

test('both overlays receive an alert once, idle connections see no history', async t => {
  const send = harness();
  const wide = await send('/events');
  const phone = await send('/events');
  t.after(() => { wide.emit('close'); phone.emit('close'); });
  assert.equal((await send('/alerts', star)).status, 204);
  assert.equal(wide.body, phone.body);
  assert.equal(wide.body.split('data: ').length, 2);
  assert.deepEqual(JSON.parse(wide.body.split('data: ')[1]), formatAlert(star));
  const late = await send('/events');
  late.emit('close');
  assert.doesNotMatch(late.body, /octocat/);
});

test('serve only overlay and preview assets, reject outside senders', async () => {
  const send = harness();
  for (const path of ['/', '/overlay.html?layout=phone', '/ticker.js', '/preview.js', '/ticker.css']) {
    assert.equal((await send(path)).status, 200);
  }
  assert.equal((await send('/.env')).status, 404);
  assert.equal((await send('/../server.js')).status, 404);
  assert.equal((await send('/alerts', star, { host: 'other' })).status, 403);
  assert.equal((await send('/alerts', star, { origin: 'https://example.com' })).status, 403);
  assert.equal((await send('/alerts', star, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send('/alerts', {})).status, 400);
  assert.equal((await send('/alerts', { junk: 'x'.repeat(3000) })).status, 413);
});

test('only OBS overlays accept the exact divider fallback style', async () => {
  const send = harness();
  const expected = "'sha256-ovO/3Pm7ybmRw/L33TI8hcUAz87g7RmWcVJ1TksguSk='";
  for (const layout of ['phone', 'wide']) {
    const { headers } = await send('/overlay.html?layout=' + layout);
    const policy = headers['Content-Security-Policy'];
    assert.ok(policy.includes("style-src 'self' " + expected));
    assert.doesNotMatch(policy, /unsafe-inline/);
  }
  assert.ok(!(await send('/')).headers['Content-Security-Policy'].includes(expected));
});

function overlay(width, height, search = '') {
  const played = [];
  const classes = new Set();
  const animations = [];
  class Element {
    clientWidth = width;
    offsetWidth = 414;
    append() {}
    setAttribute() {}
    replaceChildren(...children) { this.children = children; }
    classList = {
      contains: key => classes.has(key),
      toggle: (key, value) => value && classes.add(key),
      add: key => classes.add(key), remove: key => classes.delete(key)
    };
    animate(frames, options) {
      const { promise, resolve } = Promise.withResolvers();
      animations.push({ frames, options, finish: resolve, actor: this.children[1].textContent });
      return { finished: promise, cancel() {} };
    }
  }
  let stream;
  const root = new Element();
  runInNewContext(readFileSync(new URL('../public/ticker.js', import.meta.url), 'utf8'), {
    URLSearchParams, location: { protocol: 'http:', search }, innerWidth: width, innerHeight: height,
    Audio: class {
      constructor(path) { this.path = path; }
      pause() {}
      async play() { played.push(this.path); }
    },
    EventSource: class { constructor() { stream = this; } },
    document: { querySelector: () => root, createElement: () => new Element(), createElementNS: () => new Element() }
  });
  return { classes, animations, played, trigger: data => stream.onmessage({ data: JSON.stringify(formatAlert(data)) }), show: user => stream.onmessage({ data: JSON.stringify(formatAlert({ ...star, user })) }) };
}

for (const [width, height, phone] of [[1440, 64, false], [1080, 108, true]]) {
  test(width + 'px ticker scrolls left once, queues in order and vanishes', async () => {
    const { classes, animations, show } = overlay(width, height);
    assert.equal(classes.has('phone'), phone);
    assert.equal(classes.has('active'), false);
    show('first');
    show('second');
    assert.equal(animations.length, 1);
    assert.equal(classes.has('active'), true);
    assert.equal(animations[0].actor, '@first');
    assert.deepEqual(Array.from(animations[0].frames, frame => frame.transform),
      ['translateX(' + width + 'px)', 'translateX(-414px)']);
    assert.equal(animations[0].options.easing, 'linear');
    animations[0].finish();
    await new Promise(setImmediate);
    assert.equal(animations[1].actor, '@second');
    animations[1].finish();
    await new Promise(setImmediate);
    assert.equal(classes.has('active'), false);
  });
}

test('chat uses the broadcaster identity and accepts only known commands and logins', () => {
  assert.deepEqual(subscriptions({ scopes: ['user:read:chat'], user_id: '1' }).at(-1),
    ['channel.chat.message', '1', { broadcaster_user_id: '1', user_id: '1' }]);
  const chat = (text, id = '2') => fromTwitch({
    subscription: { type: 'channel.chat.message' },
    event: { message: { text }, chatter_user_login: 'guest', broadcaster_user_id: '1', chatter_user_id: id }
  });
  assert.deepEqual(chat('!yo'), { type: 'yo', user: 'guest' });
  assert.deepEqual(chat('!WELCOME @Octocat'), { type: 'welcome', user: 'Octocat' });
  assert.deepEqual(chat('!flex cat'), { type: 'flex', user: 'cat' });
  assert.equal(chat('!pizza cat', '1').type, 'pizza');
  for (const text of ['!pizza', '!pizza cat', '!flex <tag>', '!welcome one two', '!other', 'hi']) {
    assert.equal(chat(text), null);
  }
});

test('each clip is served with its media type and plays once across two canvases', async () => {
  const send = harness();
  for (const [type, name] of Object.entries({ yo: 'horn.wav', pizza: 'Magic_Chime.mp3', welcome: 'Magic_Chime.mp3', flex: 'flex.mp3' })) {
    const wide = overlay(1440, 64, '?layout=wide&sound=1');
    const phone = overlay(1080, 108, '?layout=phone&sound=1');
    const silent = overlay(1440, 64, '?layout=wide');
    for (const client of [wide, phone, silent]) client.trigger({ type, user: 'guest' });
    assert.deepEqual([...wide.played, ...phone.played, ...silent.played], ['sounds/' + name]);
    const file = await send('/sounds/' + name);
    assert.equal(file.status, 200);
    assert.equal(file.headers['Content-Type'], type === 'yo' ? 'audio/wav' : 'audio/mpeg');
  }
  assert.equal((await send('/sounds/../server.js')).status, 404);
});

test('sound waits until its own animation starts', async () => {
  const wide = overlay(1440, 64, '?layout=wide&sound=1');
  wide.trigger(star);
  wide.trigger({ type: 'yo', user: 'guest' });
  assert.deepEqual(wide.played, []);
  wide.animations[0].finish();
  await new Promise(setImmediate);
  assert.deepEqual(wide.played, ['sounds/horn.wav']);
});
