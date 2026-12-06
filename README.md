# Landscape

A progressive web app (PWA) for **vertiphubbing**: snubbing the people around you for a vertical video feed (Reels, TikTok, Shorts).

Vertical video is portrait-shaped and made for one person. Landscape helps you put it down when someone is with you, and it draws your phone-down time as a landscape that grows.

## What it does

- **Phone-down time.** Pick who you're with (partner, kids, friends, family, colleagues or just you) and, if you like, a goal. Then turn your phone face-down. The timer starts when the screen touches the table.
- **Catches the reach.** If you pick the phone up, Landscape asks whether it's for something or just the reach, and offers a question to ask the person you're with. If you put it back, that counts as a reach caught. "I need it for 2 minutes" gives you a short, honest timer.
- **Honest check-ins.** If you leave the app while holding the phone, it asks on your return whether a feed pulled you in. Your answer is logged without judgment. If the screen locked while the phone was face-down, that time still counts.
- **The pause.** When you feel the pull, open Landscape first: three breaths with a rising and setting sun, then who's around and what you want from the feed. It suggests something better, or lets you watch on purpose with a limit. When the limit ends, your phone gets a notification, even inside another app, and Landscape asks how it went when you come back.
- **Your week, in landscape.** The front ridge of the hills is your last 7 days of phone-down time. The Journey tab has the chart, a streak, who you were present with, how often you kept your watch limits, and recent sessions.
- **Learn.** Why vertical feeds are hard to put down, four studies on phones and relationships (with links), and small rules that help.
- **Follows the sun.** The sky changes with the real time of day: dawn rose, day blue, dusk apricot, night blue with stars and a moon. The app switches to dark at night.
- **Private by design.** No account, no tracking. Sessions and settings are saved on the phone (localStorage), and you can download a backup and restore it in Settings. A time's-up reminder sends only the phone's push address and the time to ring to the app's own Worker, and both are deleted once it rings.

## Try it on your phone

A PWA has to be served over **HTTPS** to install and to read the motion sensor. The site is the `public/` folder, with no build step, so any static host works.

**Cloudflare from this repository (current setup):** `wrangler.jsonc` tells Cloudflare to serve `public/`. With the repository connected in the Cloudflare dashboard (Create app, then import from GitHub, keeping the default deploy command `npx wrangler deploy`), every push to `main` redeploys the site.

**Cloudflare Drop (quickest, no account to start):** open cloudflare.com/drop and drop a zip of the `public` folder. You get a live preview URL that lasts one hour. Claim it with a free Cloudflare account to keep it.

**Netlify Drop:** open app.netlify.com/drop and drop the `public` folder or a zip of it. Without signing in, the site is temporary and password-protected until you claim it by signing up.

**Cloudflare dashboard:** Workers & Pages, then Create application, then Get started, then Drag and drop your files.

**GitHub Pages:** in a public repository, go to Settings, then Pages, and deploy from a branch. Relative paths mean it also works under `/your-repo/`.

**Install it:**
- **iPhone (Safari):** tap Share, then **Add to Home Screen**. The first time you start phone-down time, iOS asks for motion access. Tap Allow.
- **Android (Chrome):** use the Install button in the app, or the browser menu, then **Install app**.

**Tip:** move your short-video apps off the home screen and put Landscape where they used to be. In Settings you can make it open straight to the pause.

## Run it locally

```bash
npx wrangler dev --var PUSH_DEV:1
# open http://localhost:8787 (the site and the reminder API)
```

For the static site alone, `cd public && python3 -m http.server 8000` also works; reminders then show "Couldn't set a reminder just now".

On a desktop there is no motion sensor, so sessions fall back to tap-to-start. Add `?demo=1` to the URL to load a sample week (it's marked as a sample and can be cleared from the Journey tab).

## How flip detection works

The app listens to `deviceorientation` and works out which way the screen faces from `cos(beta) × cos(gamma)`: +1 is face-up, −1 is face-down. It needs a reading to hold steady for 0.6 seconds (down) or 1 second (up), so small nudges don't count.

Leaving the app looks the same to a web page as locking the screen, so Landscape uses the last known orientation. Hidden while face-down means the screen locked, and the time counts. Hidden while face-up means you might have gone to a feed, and it asks when you're back.

If motion isn't available (a desktop, motion access denied, or the in-chat preview), sessions work by tapping: Start, then "I'm reaching for it". When you come back after the app was closed, it asks whether your phone was down the whole time.

## Files

| File | What it is |
|---|---|
| `wrangler.jsonc` | Cloudflare config: static files in `public/`, the Worker, its two Durable Objects and the contact address for push services |
| `src/index.js` | The Worker: time's-up reminders (`/api/vapid`, `/api/remind`, `/api/cancel`) |
| `public/index.html` | All the screens: Here, Journey, Learn, the session, the pause, first run, settings |
| `public/styles.css` | Design tokens (sky colors for each time of day, type scale) and all styles |
| `public/app.js` | Storage, the landscape drawing, the session state machine, the pause, stats |
| `public/sw.js` | Service worker: caches the app so it works offline |
| `public/manifest.webmanifest` | Name, icons, colors and home-screen shortcuts ("Feeling the pull", "Phone-down time") |
| `public/fonts/jost-latin.woff2` | Jost (SIL Open Font License), self-hosted so it works offline |
| `public/icons/` | App icons: regular, maskable for Android, Apple touch icon and SVG favicon |

## Time's-up notifications

When you choose to watch on purpose, the app asks for notification permission (the first time), subscribes to Web Push and sends `{ id, at, endpoint }` to `/api/remind`.

- **One Durable Object per phone** (`Nudge`, named by a hash of the push address) holds at most one reminder and one alarm. A new reminder replaces the old one; coming back to the app early cancels it.
- **Push keys make themselves.** The `KeyStore` Durable Object generates a VAPID key pair the first time it's needed and keeps it. There are no secrets to set.
- **No content leaves Cloudflare.** The push carries no payload. The service worker writes "Your 10 minutes are up" from a note the app saved on the phone.
- **Contact address.** Push services may use the `VAPID_SUBJECT` email in `wrangler.jsonc` to reach the app's owner.
- **Local testing.** `npx wrangler dev --var PUSH_DEV:1` runs the site and the API together, and lets reminders target a push address on localhost (never allowed in production).

## Customizing

- **Name and colors.** Rename "Landscape" in `public/index.html`, `public/manifest.webmanifest` and `public/app.js`. Sky and hill colors for each time of day are the `[data-phase=…]` blocks at the top of `public/styles.css`.
- **Conversation prompts.** Edit `PROMPTS` in `public/app.js`. There are eight per person type.
- **Times of day.** `phaseAt()` in `public/app.js` (and the copy in the small script in `public/index.html`'s head) set when dawn, day, dusk and night begin.
- **After any change,** bump `VERSION` in `public/sw.js` (and `VERSION` in `public/app.js`). Installed copies then show "A new version of Landscape is ready" with an Update button.

## Limits of a web app

- It can't see or block other apps, and it can't read Screen Time or Digital Wellbeing. It works by friction, self-awareness and honest logging, not enforcement.
- Only watch limits send a push notification. Phone-down goals chime when you next look at the app.
- Vibration works on Android but not on iPhone.
- Data lives on one device. Use Settings, then Download a backup, before switching phones.

## Contact

Questions, ideas or bugs: namu.jain19@gmail.com

## Sources used in Learn

- Przybylski, A. K. and Weinstein, N. (2013). Can you connect with me now? *Journal of Social and Personal Relationships*, 30(3). https://doi.org/10.1177/0265407512453827
- Dwyer, R. J., Kushlev, K. and Dunn, E. W. (2018). Smartphone use undermines enjoyment of face-to-face social interactions. *Journal of Experimental Social Psychology*, 78. https://doi.org/10.1016/j.jesp.2017.10.007
- Roberts, J. A. and David, M. E. (2016). My life has become a major distraction from my cell phone. *Computers in Human Behavior*, 54. https://doi.org/10.1016/j.chb.2015.07.058
- Radesky, J. S. et al. (2014). Patterns of mobile device use by caregivers and children during meals in fast food restaurants. *Pediatrics*, 133(4). https://doi.org/10.1542/peds.2013-3703
