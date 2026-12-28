# app.gameday-scoreboard.com

The Game Day app's web home, on GitHub Pages. The panel's QR code opens
`https://app.gameday-scoreboard.com/setup`: with the Game Day app installed the
phone opens the app, without it the browser shows the setup guide at `/setup/`.

- `.well-known/apple-app-site-association`: lets the iOS app open `/setup`,
  and `/w` with a panel's six-character suffix (`/w2f6a70`), the QR code on a
  panel's Lost Wi-Fi screen. Without the app, `404.html` sends that link to
  the fix page, `/fix/?panel=2f6a70`.
- `.well-known/assetlinks.json`: the same for Android. Each signing key that
  should open the link needs its SHA-256 here.
- `fix/`: how to put a panel back on Wi-Fi without the app.
- `setup/`: the setup guide. Firmware installs live on
  install.gameday-scoreboard.com.
- `setup/guide.pdf`: the printable guide's first address, kept for links already
  shared. The setup page links to the current one,
  `https://docs.gameday-scoreboard.com/setup-guide.pdf`, which lives in the
  firmware repo's `docs/wiki/public/`.

Both files claim exactly `/setup`, not `/setup/`: the apps link to the guide
at `/setup/`, and claiming it would send those links back into the app.

## The setup page

- It picks the visitor's device from the user agent: an iPhone gets the App
  Store button, an Android phone the Google Play one, a computer both plus a
  QR code. `?device=ios|android|computer` forces one.
- The two store links are the `href`s of `#store-ios` and `#store-android`
  in `setup/index.html`, the public App Store and Google Play listings. The
  fix page repeats them, and the check fails when the two pages differ. On
  Android the button opens the app if it's installed and the store if not.
- Each step has a 16:9 slot for a short clip. Today they show the panel's own
  screens, drawn LED by LED from the 128 x 64 frames in `media/setup/` (setup,
  joining, joined and pick-a-team are v2026.12.1's own screens). To use
  footage, set `data-clip` (and `data-poster` for the still) on the step's
  `.stage`; it loads only once scrolled to.
- `?get=app` sends a phone straight to its store, for a code that only wants
  the app, like the one on the printed setup sheet in the box
  (`https://app.gameday-scoreboard.com/setup?get=app`). With the app
  installed the phone opens the app instead, since the apps claim `/setup`
  with any query. A computer stays on the page. Plain `/setup/` never
  redirects, because the apps and the install site link to it for the guide.
- `/setup/#remote` (the old remote section) forwards to the remote's docs page.

## The fix page

- `?panel=2f6a70` fills in the panel's name, which is also the name of the
  Wi-Fi network the panel starts (`Game Day 2f6a70`). Without it, or with
  anything but six lowercase hex characters, the page describes the name.
- Its words match the panel's screen at each step. When the firmware's words
  change, change them here too.
- The phone has no internet once it joins the panel's Wi-Fi, so the page loads
  everything up front and nothing later.
- The pictures in `media/fix/` are the panel's own frames. Their QR codes open
  `/fix/`, because a real one would name a panel or hold its password.

## The check

`.github/workflows/check.yml` runs `tests/check.mjs` on every pull request and
on `main`: the setup and fix pages for each device at 375 px and 1280 px, every
link answering 200, and links into `/setup/` from install.gameday-scoreboard.com
still landing. A link to someone else's site that keeps answering "busy" (429)
is noted, not failed. To run it here: `npm ci --prefix tests`, `npx --prefix
tests playwright install chromium`, then `node tests/check.mjs --shots shots`.
