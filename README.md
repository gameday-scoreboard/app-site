# app.gameday-scoreboard.com

The Game Day app's web home, on GitHub Pages. The panel's QR code opens
`https://app.gameday-scoreboard.com/setup`: with the Game Day app installed the
phone opens the app, without it the browser shows the setup guide at `/setup/`.

- `.well-known/apple-app-site-association`: lets the iOS app open `/setup`,
  and `/w` with a panel's six-character suffix (`/w2f6a70`), the QR code on a
  panel's Lost Wi-Fi screen. Without the app, `404.html` sends that link to
  the setup guide.
- `.well-known/assetlinks.json`: the same for Android. Each signing key that
  should open the link needs its SHA-256 here.
- `setup/`: the setup guide. Firmware installs live on
  install.gameday-scoreboard.com.

Both files claim exactly `/setup`, not `/setup/`: the apps link to the guide
at `/setup/`, and claiming it would send those links back into the app.

## The setup page

- It picks the visitor's device from the user agent: an iPhone gets the App
  Store button, an Android phone the Google Play one, a computer both plus a
  QR code. `?device=ios|android|computer` forces one.
- The two store links are the `href`s of `#store-ios` and `#store-android`
  in `setup/index.html`, and nowhere else. The labels follow the links
  (TestFlight and the Play testing link read as betas), so launch day is a
  two-line change. On Android the button opens the app if it's installed and
  the store if not.
- Each step has a 16:9 slot for a short clip. Today they show the panel's own
  screens, drawn LED by LED from the 128 x 64 frames in `media/setup/`. To use
  footage, set `data-clip` (and `data-poster` for the still) on the step's
  `.stage`; it loads only once scrolled to.
- `?get=app` sends a phone straight to its store, for a code that only wants
  the app, like the one on the printed setup sheet in the box
  (`https://app.gameday-scoreboard.com/setup?get=app`). With the app
  installed the phone opens the app instead, since the apps claim `/setup`
  with any query. A computer stays on the page. Plain `/setup/` never
  redirects, because the apps and the install site link to it for the guide.
- `/setup/#remote` (the old remote section) forwards to the remote's docs page.

## The check

`.github/workflows/check.yml` runs `tests/check.mjs` on every push: the page
for each device at 375 px and 1280 px, every link answering 200, and links
into `/setup/` from install.gameday-scoreboard.com still landing. To run it
here: `npm ci --prefix tests`, `npx --prefix tests playwright install
chromium`, then `node tests/check.mjs --shots shots`.
