# Landscape

**Vertiphubbing** is ignoring the people right next to you because you're scrolling vertical videos like Reels, Shorts or TikTok.

Landscape is an Android app with one question: **About to vertiphub?**

## How it works

1. A big red button asks **About to vertiphub?** with **Yes** and **No**.
2. **No** says "Good. Enjoy the moment."
3. **Yes** asks how long you'll watch (1 minute to 3 hours) and sets a reminder.
4. When the time is up, **Time's up** covers the whole screen, on top of YouTube, Instagram or whatever app you're in, and the screen dims. It vibrates, plays the notification sound and pauses the video behind it. It stays until you pick **Stop it** or **I will not stop it**.
5. **I will not stop it** shows, right there, a short paragraph about what vertiphubbing does to the people beside you, with **Okay, I'll stop** and **Close** (back to the video). After **Close** the screen stays dim until you lock the phone or open Landscape.
6. **Stop it** opens the app on "Good choice. Put the phone down." If you're on your own, it shows **See what's happening**: about 20 of the newest world stories, ending with "You're up to date", and **Learn one thing**, Wikipedia's featured article of the day.

Contact: namu.jain19@gmail.com

## Install on an Android phone

1. On the phone, open https://github.com/namujain19-ak/Vertivideos-/releases/latest/download/Landscape.apk. It downloads the newest version.
2. Open the downloaded file. If Android asks, allow your browser (or Files app) to install unknown apps, then tap **Install**.
3. Open Landscape and set a reminder. The first time, the app asks you to turn on **Display over other apps** for Landscape, which is what lets it cover the screen. Tap **Open settings**, tap **Landscape** in the list, turn it on, and come back.
4. On Android 15 and later, Android may say this is a **restricted setting**, because the app wasn't installed from the Play Store. Then open **App info** for Landscape (the app has a button for it), tap **⋮** in the top corner, tap **Allow restricted settings**, and turn on Display over other apps again.

A newer APK installs over the old one; there's no need to uninstall first.

## How the reminder works

- Everything happens on the phone. No server is involved and nothing leaves the phone.
- The app sets an exact alarm (`AlarmManager.setExactAndAllowWhileIdle`). It declares `USE_EXACT_ALARM`, which Android 13 and later grant at install, so it rings at the minute you picked. If exact alarms are turned off for the app, it still rings, possibly a minute or two late, and the app says so.
- When it rings, `TimesUpReceiver` draws `TimesUpOverlay`: a full-screen window of type `TYPE_APPLICATION_OVERLAY`, which needs the **Display over other apps** permission (`SYSTEM_ALERT_WINDOW`). It vibrates, plays the default notification sound (silent when the phone is on silent) and, if something is playing, sends a media "pause".
- **Stop it** and **Okay, I'll stop** open the app on the matching screen, even if it was closed. **Close** removes the pop-up and leaves you where you were; the app then doesn't ask again.
- The dimming is a second overlay window: plain black with a window alpha of 0.6, not touchable and not focusable, so taps still reach the app underneath. (Android 12 and later block taps through another app's overlay that's more than 80% opaque.) It fades in under the pop-up, stays after **Close**, and is removed on **Stop it** or **Okay, I'll stop**, when the screen turns off after the pop-up is answered, or when Landscape is opened.
- If the permission is off when the alarm rings, the reminder falls back to a high-priority notification with the same two buttons, and the app asks "Time's up" the next time it's opened.
- On the permission screen, **Use a notification instead** sets the reminder as a heads-up notification (the **Time's up** channel) instead of the full-screen pop-up.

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
| `src/app.js` | Screens, the reminder (pop-up or notification), the permission screen and the status bar colors |
| `src/news.js` | Live news and the Wikipedia card, fetched on the phone |
| `capacitor.config.json` | App id, name and plugin settings (notification icon and color) |
| `android/` | The native Android project: manifest, icons, splash screen, signing |
| `android/app/src/main/java/.../OverlayPlugin.java` | The bridge between the app's JavaScript and the pop-up: permission status, Settings, scheduling |
| `android/app/src/main/java/.../TimesUpAlarm.java`, `TimesUpReceiver.java` | The exact alarm, and what happens when it rings (including the fallback notification) |
| `android/app/src/main/java/.../TimesUpOverlay.java`, `res/layout/overlay_times_up.xml` | The full-screen "Time's up" pop-up |
| `assets/` | Source images for the app and notification icons |
| `.github/workflows/android.yml` | Builds and publishes the APK |

## Signing key

`android/app/landscape.keystore` signs the APK. It's kept in this public repository on purpose, so every build can update the app already on a phone. That's fine for installing the app yourself. Before publishing on Google Play, create a private key, keep it out of the repository (for example as a GitHub Actions secret), and use Play App Signing.

## Earlier version

Before the Android app, Landscape was a web app (PWA) with a Cloudflare Worker for reminders and news. That version is in the history at commit `ca40a49`.
