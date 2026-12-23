import { request } from 'node:http';

const req = request('http://127.0.0.1:4488/alerts', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }
}, res => {
  if (res.statusCode !== 204) process.exitCode = 1;
  console.log(res.statusCode === 204 ? 'Sent a sample star to all connected overlays.' : 'Alert rejected.');
  res.resume();
});
req.on('error', () => {
  console.error('Start Slaybot with npm start first.');
  process.exitCode = 1;
});
req.end(JSON.stringify({ type: 'star', user: 'octocat', repo: 'bdougie/slaybot' }));
