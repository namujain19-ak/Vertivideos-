# Landscape

**Vertiphubbing** is ignoring the people right next to you because you're scrolling vertical videos like Reels, Shorts or TikTok.

Landscape is a small installable web app (PWA) with one question: **About to vertiphub?**

## How it works

1. A big red button asks **About to vertiphub?** with **Yes** and **No**.
2. **No** says "Good. Enjoy the moment."
3. **Yes** asks how long you'll watch (any number of minutes, up to 3 hours) and sets a reminder.
4. When the time is up, a reminder pops up over whatever app you're in: **"Time's up. Stop vertiphubbing?"** On Android it has two buttons, **Stop it** and **I will not stop it**. On iPhone, tapping it opens the same two choices in the app.
5. **I will not stop it** shows a short paragraph about what vertiphubbing does to the people beside you.
6. **Stop it** says "Good choice. Put the phone down." If you're on your own, it shows **See what's happening**: about 20 of the newest world stories, updated live, ending with "You're up to date". It also shows **Learn one thing**, Wikipedia's featured article of the day.

Contact: namu.jain19@gmail.com

## Live news sources

BBC World, Al Jazeera, The Guardian (World), NPR, The New York Times (World), Reuters (through Google News), The Hindu, The Indian Express and NDTV. The Worker checks them every 5 minutes. It drops duplicate stories and anything older than 36 hours, and keeps at most 3 stories per source so no single outlet dominates. Each story shows its headline, source and age, and opens the full article on the publisher's site. Edit `NEWS_SOURCES` in `src/index.js` to change the list.

## How the reminder works

- The app subscribes to Web Push and sends `{ id, at, endpoint }` to `/api/remind`. Only a push address and a time leave the phone.
- One Durable Object per phone (`Nudge`) holds that reminder and one alarm, then sends a payload-free push at the right moment. The service worker writes the text and adds the buttons and the big red image.
- Push keys are generated once and kept in the `KeyStore` Durable Object. There are no secrets to set.
- Push services may use the `VAPID_SUBJECT` email in `wrangler.jsonc` to contact the app's owner.

## Install

- **Android (Chrome):** open the site, then use the ⋮ menu and **Add to home screen** or **Install app**.
- **iPhone (Safari or Chrome):** use **Share**, then **Add to Home Screen**. Reminders on iPhone only work when the app is opened from the Home Screen icon.

## Deploy

The repository is connected to Cloudflare, and every push to `main` redeploys it with `npx wrangler deploy`. `wrangler.jsonc` serves `public/` as static files and runs `src/index.js` for `/api/*`.

## Run it locally

```bash
npx wrangler dev --var PUSH_DEV:1
# open http://localhost:8787
```

`PUSH_DEV:1` lets reminders target a push address on localhost (never allowed in production). `NEWS_DEV` and `WIKI_DEV` can point the news and Wikipedia requests at local sample files.

## Files

| File | What it is |
|---|---|
| `public/index.html` | The screens: the question, minutes, reminder set, time's up, the sad paragraph, Stop it, No |
| `public/main.css` | Styles |
| `public/main.js` | Screens, reminders, live news and the Wikipedia card |
| `public/sw.js` | Service worker: network-first with an offline fallback, and the reminder notification |
| `public/manifest.webmanifest` | Name, icons, colors and a home-screen shortcut |
| `src/index.js` | The Worker: reminders (`/api/vapid`, `/api/remind`, `/api/cancel`), `/api/news` and `/api/learn` |
| `wrangler.jsonc` | Cloudflare config: static files, the Worker and its three Durable Objects |

## Limits of a web app

- It can't see or block other apps. The reminder is a notification, the biggest thing a web app may show over another app. A full-screen takeover would need a native Android app.
- Notifications need permission. If they're blocked, the app explains how to allow them.
