# Slaybot

A quiet alert ticker for coding streams. Each alert crosses the screen once, right to left, then disappears. Beybot commands have optional sound. Normal alerts stay silent. The wide strip sits below the editor. On vertical streams, the alert temporarily replaces the bdougie.live wordmark between camera and desktop.

![A sample GitHub star scrolls across the bottom of the main OBS canvas and the middle of the vertical preview, then the bdougie.live wordmark returns.](docs/slaybot-obs.gif)

This is a fresh take on [Slaybot](https://github.com/open-sauced/slaybot) and [Beybot](https://github.com/bdougie/beybot).

## Try it

Open [public/index.html](public/index.html) locally in a browser to compare both layouts. Preview controls only animate that tab. They never send sample data to OBS.

For live alerts, run `npm start` with Node.js 22 or newer. There are no dependencies to install. Leave the process running on the streaming computer. The [local preview](http://127.0.0.1:4488/) is also available while it runs.

## Add the OBS browser sources

Use the URLs below with **Local file** unchecked. Set the browser source dimensions directly. Clear the default **Custom CSS** or use the optional rule below. The page is transparent at rest. Reuse the same source in each scene and adjust its position per scene.

| Layout | URL | Width × height | Top-left on canvas |
| --- | --- | --- | --- |
| Wide, 1920 × 1080 | `http://127.0.0.1:4488/overlay.html?layout=wide&sound=1` | 1440 × 64 | 48, 988 |
| Vertical Focus or Blur, 1080 × 1920 | `http://127.0.0.1:4488/overlay.html?layout=phone` | 1080 × 108 | 0, 706 |
| Vertical Full Display, 1080 × 1920 | Same phone source | 1080 × 108 | 0, 942 |

To hide browser error pages when the local server is unavailable, paste this exact line into **Custom CSS**. The overlay permits this specific inline style. Keep the spaces as shown.

```css
html,body { background: transparent; margin: 0; overflow: hidden; } body:not(.overlay) { display: none !important; }
```

These positions fit the bdougie.live frames. The wide strip ends before the bottom-right camera. The phone strip covers the original divider during alerts and restores it afterward. Leave it out of camera-only scenes if you want an uninterrupted shot. Set the divider background in [public/ticker.css](public/ticker.css) to match your frame. The idle wordmark belongs to the scene. The ticker adds no second logo.

With the sources visible, run `npm run demo` in another terminal to send one sample star to **all connected OBS sources**. This will appear on air if you are live. For an isolated placement test, append `&demo=1` to a source URL. That page plays one sample on load and ignores live events until you remove the parameter.

## Beybot sounds

Use **Control audio via OBS** on the shared wide browser source. Enable its stream track and use **Monitor and Output** with headphones to hear it locally. The phone overlay stays silent even if sound is requested. Use the same audio track for both outputs. The default overlay is silent unless you add `&sound=1` to the wide URL.

| Command | Clip | Who can trigger it |
| --- | --- | --- |
| `!yo` | Horn | Everyone |
| `!welcome @login` | Magic chime | Everyone |
| `!flex @login` | Flex | Everyone |
| `!pizza @login` | Magic chime | Broadcaster |

Targets are optional. Only a login can follow a command. The horn always credits the sender. Audio starts when the ticker starts, at 35% volume. Select a command in the preview to audition it locally. Chrome audio can reach the stream, so test offline. The original files come from [Beybot](https://github.com/bdougie/beybot).

## Twitch

Set `TWITCH_ACCESS_TOKEN` to a [Twitch user access token](https://dev.twitch.tv/docs/authentication/getting-tokens/) for the broadcaster and restart the server. Keep the token on the server. Never put it in a browser source URL, a commit or a scene export. If you store it in a local, ignored `.env` file, launch with `node --env-file=.env server.js`.

Slaybot gets the channel and client ID from token validation. It subscribes to incoming raids and uses these optional permissions for additional [EventSub events](https://dev.twitch.tv/docs/eventsub/reference/channel).

| Scope | Alerts |
| --- | --- |
| `moderator:read:followers` | Follows |
| `channel:read:subscriptions` | Subscriptions and gift bundles |
| `bits:read` | Cheers |
| `user:read:chat` | Beybot commands |

Only one event appears per gift bundle. Anonymous senders stay anonymous. Tokens are checked hourly. Replace an expired token and restart. No credentials are needed for the preview or local event API.

## Send events from a bot

A local process can send a JSON object to the loopback listener. For example, after a public pull request merges, send its author's login and number.

```sh
curl -i http://127.0.0.1:4488/alerts \
  -H 'Content-Type: application/json' \
  -d '{"type":"merge","user":"octocat","repo":"bdougie/slaybot","number":42}'
```

Every event takes a `user` login without the @. Supported types are `follow`, `sub`, `gift`, `raid`, `cheer`, `star`, `merge`, `yo`, `welcome`, `flex` and `pizza`. Include a positive integer `count` for gifts, raids and cheers. Stars and merges take `repo` in owner/name form. Merges also take a positive integer `number`.

The endpoint accepts structured events from local programs. It does not receive GitHub webhooks directly or verify external signatures. Keep it on loopback. Any local process can send an alert. Only forward events intended for public display.

## Development

Run `npm test`. Each connected overlay gets new events over a single server-sent event stream. Each holds at most eight pending alerts, dropping the oldest waiting event during bursts. Nothing is saved or replayed when a scene reconnects.
