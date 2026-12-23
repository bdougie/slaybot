import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatAlert } from './alerts.js';
import { connectTwitch } from './twitch.js';

// OBS adds its Custom CSS as an inline style element. Allow only the exact
// transparent fallback used by the browser sources, never inline scripts.
const obsStyle = 'html,body { background: transparent; margin: 0; overflow: hidden; } body:not(.overlay) { display: none !important; }';
const styleHash = createHash('sha256').update(obsStyle).digest('base64');
const policy = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const overlayPolicy = policy + "; style-src 'self' 'sha256-" + styleHash + "'";

const files = new Map(['index.html', 'overlay.html', 'ticker.css', 'ticker.js', 'preview.js'].map(name => {
  const type = { html: 'text/html', css: 'text/css', js: 'text/javascript' }[name.split('.').pop()];
  return ['/' + name, { type, content: readFileSync(new URL('public/' + name, import.meta.url)) }];
}));

for (const name of ['horn.wav', 'Magic_Chime.mp3', 'flex.mp3']) {
  const path = '/sounds/' + name;
  files.set(path, {
    type: name.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg',
    content: readFileSync(new URL('public' + path, import.meta.url))
  });
}

export function createSlaybot(port = 4488) {
  const clients = new Set();
  function publish(input) {
    const data = formatAlert(input);
    if (!data) return false;
    for (const res of clients) res.write('data: ' + JSON.stringify(data) + '\n\n');
    return true;
  }

  async function handler(req, res) {
    const end = status => res.writeHead(status).end();
    res.setHeader('Cache-Control', 'no-store');
    const path = req.url.split('?')[0];
    res.setHeader('Content-Security-Policy', path === '/overlay.html' ? overlayPolicy : policy);
    if (req.headers.host !== '127.0.0.1:' + port) return end(403);
    if (req.method === 'POST' && path === '/alerts') {
      // Loopback integrations only. Reject requests from web pages.
      if (req.headers.origin || req.headers['sec-fetch-site']) return end(403);
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(415);
      let body = '';
      try {
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2048) return end(413);
        }
        return end(publish(JSON.parse(body)) ? 204 : 400);
      } catch { return end(400); }
    }
    if (req.method !== 'GET') return end(405);
    if (path === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(': connected\n\n');
      clients.add(res);
      const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 20000);
      res.once('close', () => {
        clearInterval(heartbeat);
        clients.delete(res);
      });
      return;
    }
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) return end(404);
    res.writeHead(200, { 'Content-Type': file.type.startsWith('audio/') ? file.type : file.type + '; charset=utf-8' });
    res.end(file.content);
  }
  return { handler, publish };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { handler, publish } = createSlaybot();
  createServer(handler).listen(4488, '127.0.0.1', () => {
    console.log('Preview  http://127.0.0.1:4488/');
    console.log('OBS      http://127.0.0.1:4488/overlay.html');
    if (process.env.TWITCH_ACCESS_TOKEN) connectTwitch(process.env.TWITCH_ACCESS_TOKEN, publish);
    else console.log('Local alerts only. Run npm run demo to test the OBS source.');
  });
}
