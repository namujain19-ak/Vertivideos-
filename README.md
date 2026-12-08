# Landscape

**Vertiphubbing** is ignoring the people right next to you because you're scrolling vertical videos like Reels, Shorts or TikTok.

Landscape is an Android app with one question: **About to vertiphub?**

## How it works

1. A big red button asks **About to vertiphub?** with **Yes** and **No**.
2. **No** says "Good. Enjoy the moment."
3. **Yes** asks how long you'll watch (1 minute to 3 hours) and sets a reminder.
4. When the time is up, a notification pops up over whatever app you're in: **"Time's up. Stop vertiphubbing?"** with two buttons, **Stop it** and **I will not stop it**.
5. **I will not stop it** opens a short paragraph about what vertiphubbing does to the people beside you.
6. **Stop it** opens "Good choice. Put the phone down." If you're on your own, it shows **See what's happening**: about 20 of the newest world stories, ending with "You're up to date", and **Learn one thing**, Wikipedia's featured article of the day.

Contact: namu.jain19@gmail.com

## Install on an Android phone

1. On the phone, open https://github.com/namujain19-ak/Vertivideos-/releases/latest/download/Landscape.apk. It downloads the newest version.
2. Open the downloaded file. If Android asks, allow your browser (or Files app) to install unknown apps, then tap **Install**.
3. Open Landscape. The first time you set a reminder, tap **Allow** when it asks to send notifications.

A newer APK installs over the old one; there's no need to uninstall first.

## How the reminder works

- It's a local notification, scheduled on the phone with an exact alarm. No server is involved and nothing leaves the phone.
- The app declares `USE_EXACT_ALARM`, which Android 13 and later grant at install, so the reminder rings at the minute you picked without a trip to Settings. If exact alarms are turned off for the app, the reminder still comes, possibly a minute or two late, and the app says so.
- The notification uses its own channel, **Time's up**, with high importance. That's what makes Android show it on top of other apps (a heads-up notification) with sound and vibration.
- The two buttons open the app on the matching screen, even if the app was closed.

## Live news

The app fetches these feeds directly from the publishers, at most every 5 minutes while the **Stop it** screen is open: BBC World, Al Jazeera, The Guardian (World), NPR, The New York Times (World), Reuters (through Google News), The Hindu, The Indian Express and NDTV. It drops duplicates and anything older than 36 hours, and keeps at most 3 stories per source so no outlet dominates. Edit `SOURCES` in `src/news.js` to change the list. Articles open in an in-app browser tab.

## How it's built

GitHub Actions (`.github/workflows/android.yml`) builds the app on every push to `main` and publishes `Landscape.apk` as a new release. Each build gets a higher version number, so it installs as an update.

The app is a [Capacitor](https://capacitorjs.com) 9 project: the screens are HTML, CSS and JavaScript in `www/` and `src/`, wrapped in a native Android shell in `android/`.

To build it on a computer instead: install Node 24, JDK 21 and the Android SDK, then run

```bash
npm ci
npm run apk     # bundles src/ into www/main.js, syncs it into android/, builds the release APK
```

The APK ends up in `android/app/build/outputs/apk/release/app-release.apk`.

## Files

| File | What it is |
|---|---|
| `www/index.html` | The screens: the question, minutes, reminder set, time's up, the sad paragraph, Stop it, No |
| `www/main.css` | Styles |
| `src/app.js` | Screens, the reminder (local notifications) and the status bar colors |
| `src/news.js` | Live news and the Wikipedia card, fetched on the phone |
| `capacitor.config.json` | App id, name and plugin settings (notification icon and color) |
| `android/` | The native Android project: manifest, icons, splash screen, signing |
| `assets/` | Source images for the app and notification icons |
| `.github/workflows/android.yml` | Builds and publishes the APK |

## Signing key

`android/app/landscape.keystore` signs the APK. It's kept in this public repository on purpose, so every build can update the app already on a phone. That's fine for installing the app yourself. Before publishing on Google Play, create a private key, keep it out of the repository (for example as a GitHub Actions secret), and use Play App Signing.

## Earlier version

Before the Android app, Landscape was a web app (PWA) with a Cloudflare Worker for reminders and news. That version is in the history at commit `ca40a49`.
