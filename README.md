# app.gameday-scoreboard.com

The Game Day app's web home, on GitHub Pages. The panel's QR code opens
`https://app.gameday-scoreboard.com/setup`: with the Game Day app installed the
phone opens the app, without it the browser shows the setup guide at `/setup/`.

- `.well-known/apple-app-site-association`: lets the iOS app open `/setup`.
- `.well-known/assetlinks.json`: the same for Android. Each signing key that
  should open the link needs its SHA-256 here.
- `setup/`: the setup guide. Firmware installs live on
  install.gameday-scoreboard.com.

Both files claim exactly `/setup`, not `/setup/`: the apps link to the guide
at `/setup/`, and claiming it would send those links back into the app.
