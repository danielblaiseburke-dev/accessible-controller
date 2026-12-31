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
