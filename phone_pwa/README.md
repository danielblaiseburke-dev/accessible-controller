# Everplay Test: the installed app without an APK

A small app that installs from a link (a PWA) and times each part of Everplay on a real phone. It is also the pattern for
the real one: opened in a browser tab it shows only **Install**; from its icon it is full screen, works offline, and takes
new versions from Google Cloud by itself, fetching only the files that changed.

## Put it online

In the Google Cloud console, open the project, then Cloud Shell (`>_`), and paste:

```
git clone -b claude/project-thread-2cln1b https://github.com/danielblaiseburke-dev/accessible-controller everplay-test
PROJECT=accessible-controller bash everplay-test/phone_pwa/deploy.sh
```

It prints the link to open on the phone. Run it again (after `git -C everplay-test pull`) to publish a new version.

With a billing account on the project it also adds crash reports and usage (Cloud Run `everplay-reports`, read in Error
Reporting and Cloud Logging) and an email at the first cent spent. Without one, the app works and those are left out.

## What is where

- `web/`: the app. `update.js` and `sw.js` keep it up to date, `checks.js` does the timing, `report.js` sends crashes.
- `web/models/`: the shape of AI Assist's two busiest models, filled with random numbers. The real ones stay private.
- `build.sh` puts `dist/` together, `deploy.py` sends it to Firebase Hosting, `reports/` is the crash report server.
- Tests, after `build.sh`: `node test/app.test.cjs`, `python3 test/deploy.test.py`, `cd reports && python -m pytest -q`.

"Good" means 57 frames a second, words within half a second, 20 looks at the face a second, and AI Assist within 200 ms.
These limits are our first guesses.

## Pokémon Emerald in 3D (trial)
`web/emerald.html` plays your own US Emerald file, unchanged, with the 3D view from [Emerald Lab](https://github.com/NathanMabasa/emerald-lab) (MIT) on mGBA (MPL-2.0). No game file is in here or ever uploaded.
- `emerald/play.ts` is our screen around it; `emerald/build.sh <emerald-lab folder>` rebuilds `web/emerald/emerald.js`, which is kept in the repository.
- `test/emerald.test.cjs` checks the picker, buttons, saving and offline use with a stand-in cartridge. The 3D view itself needs the real game, so it is only tried on the phone.
