import { fromTwitch } from './alerts.js';

export function subscriptions({ scopes = [], user_id: id }) {
  const channel = { broadcaster_user_id: id };
  const list = [['channel.raid', '1', { to_broadcaster_user_id: id }]];
  if (scopes.includes('moderator:read:followers')) {
    list.push(['channel.follow', '2', { ...channel, moderator_user_id: id }]);
  }
  if (scopes.includes('channel:read:subscriptions')) {
    list.push(['channel.subscribe', '1', channel], ['channel.subscription.gift', '1', channel]);
  }
  if (scopes.includes('bits:read')) list.push(['channel.cheer', '1', channel]);
  if (scopes.includes('user:read:chat')) {
    list.push(['channel.chat.message', '1', { ...channel, user_id: id }]);
  }
  return list;
}

export function connectTwitch(token, publish) {
  const endpoint = 'wss://eventsub.wss.twitch.tv/ws';
  const headers = { Authorization: 'Bearer ' + token };
  const seen = new Set();
  let retry = 1000;
  let current;
  let account;
  let stopped = false;

  async function validate() {
    const res = await fetch('https://id.twitch.tv/oauth2/validate', {
      headers, signal: AbortSignal.timeout(10000)
    });
    if (res.status === 401) {
      stopped = true;
      console.warn('Twitch token expired or invalid. Supply a new user token and restart.');
      current?.close();
      return;
    }
    if (!res.ok) throw new Error('Twitch validation failed');
    account = await res.json();
    if (!account.user_id) {
      stopped = true;
      console.warn('Slaybot needs a Twitch broadcaster user token.');
    }
  }

  async function subscribe(session_id) {
    await Promise.all(subscriptions(account).map(async ([type, version, condition]) => {
      const res = await fetch('https://api.twitch.tv/helix/eventsub/subscriptions', {
        method: 'POST',
        headers: { ...headers, 'Client-Id': account.client_id, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, version, condition, transport: { method: 'websocket', session_id } }),
        signal: AbortSignal.timeout(9000)
      });
      console.log(type, res.ok ? 'connected' : 'subscription failed (' + res.status + ')');
      if (res.status === 429 || res.status >= 500) throw new Error('Retry later');
    }));
  }

  function reconnect() {
    if (stopped) return;
    console.warn('Retrying Twitch in ' + retry / 1000 + 's.');
    setTimeout(start, retry);
    retry = Math.min(retry * 2, 60000);
  }

  // On Twitch-requested migrations the old connection remains live until welcome.
  function open(url, previous) {
    const socket = new WebSocket(url);
    let migrating = false;
    let timeout = 15000;
    let timer = setTimeout(() => socket.close(), timeout);
    if (!previous) current = socket;
    socket.onclose = () => {
      clearTimeout(timer);
      if (migrating || stopped) return;
      if (previous && current === previous) previous.close();
      if (current === socket || current === previous) reconnect();
    };
    socket.onerror = () => socket.close();
    socket.onmessage = ({ data }) => {
      const { metadata, payload } = JSON.parse(data);
      const session = payload.session;
      if (session?.keepalive_timeout_seconds) timeout = (session.keepalive_timeout_seconds + 5) * 1000;
      clearTimeout(timer);
      timer = setTimeout(() => socket.close(), timeout);
      if (metadata.message_type === 'session_welcome') {
        current = socket;
        if (previous) previous.close();
        else subscribe(session.id).catch(() => socket.close());
      } else if (metadata.message_type === 'session_reconnect' && !migrating) {
        const next = new URL(session.reconnect_url);
        if (next.protocol !== 'wss:' || !next.hostname.endsWith('.twitch.tv')) return socket.close();
        migrating = true;
        open(next, socket);
      } else if (metadata.message_type === 'notification') {
        if (seen.has(metadata.message_id)) return;
        seen.add(metadata.message_id);
        if (seen.size > 512) seen.delete(seen.values().next().value);
        const alert = fromTwitch(payload);
        if (alert) publish(alert);
      } else if (metadata.message_type === 'revocation') {
        console.warn('Twitch revoked ' + payload.subscription.type);
      } else if (metadata.message_type === 'session_keepalive') {
        retry = 1000;
      }
    };
  }

  async function start() {
    if (stopped) return;
    try {
      await validate();
      if (!stopped) open(endpoint);
    } catch { reconnect(); }
  }
  setInterval(() => {
    if (!stopped) validate().catch(() => console.warn('Twitch token validation unavailable.'));
  }, 3600000).unref();
  start();
}
