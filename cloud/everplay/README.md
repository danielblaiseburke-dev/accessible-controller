# Everplay updates from Google Cloud

New versions of the Everplay phone app arrive inside the app, without downloading the app again
(Daniel, 31 Dec). One Google Cloud project, in **us-central1**, inside the always-free tier.

## What it uses, and nothing else

| Service | What it does | Free tier |
|---|---|---|
| Cloud Storage | Private bucket with the app file and the pages | 5 GB stored, 100 GB downloaded a month (US regions) |
| Firebase sign-in (Identity Platform) | The emailed sign-in link | Free at one person |
| Cloud Run | `service/`: checks the sign-in, gives one-file download links | 2 million requests a month |
| Crashlytics | Crash reports from the phone | Free |
| App Distribution | Optional second way to send a test build | Free |

A $1 budget alert shows any charge at once. Things that would bill: a bucket outside the US, more than
100 GB of downloads a month (about 500 app updates), or the free trial closing at day 90 without
upgrading to a paid account (upgrading keeps the free tier).

## How it works

1. The app's Settings has an **Updates** card. Daniel types his email once and gets a sign-in link.
2. The link opens the server's `/signin` page, whose button hands the link's code back to the app.
3. Each time the app opens, it asks the server for `/latest`. The server checks the sign-in and that
   the email is on `ALLOWED_EMAILS`, then answers with the newest app and pages and a 15-minute link to each.
4. New **pages** (set-up, Calibrate, Controls, home, settings) are kept on the phone and used from the next
   launch, or at once with "Use the new version". Pages only go to an app new enough for them.
5. A new **app** installs through Android's installer. The first update asks for a tap. After that the app
   updates itself without one (Android 12 and later, when the app installed itself). Every build must be
   signed with the same key, or Android refuses the update.

The app has internet only for this. Voice, camera and games still never leave the phone.

## Daniel's steps (about 15 minutes, once)

1. Sign up for the Google Cloud free trial at https://console.cloud.google.com and create a project.
   This needs a payment card. Note the project ID and the billing account ID (Billing > Overview).
2. Open Cloud Shell (the `>_` button at the top of the console) and run:
   ```
   git clone https://github.com/danielblaiseburke-dev/accessible-controller -b claude/everplay-flip8
   cd accessible-controller
   PROJECT=<project id> EMAIL=<your gmail> BILLING=<billing account id> bash cloud/everplay/setup.sh
   ```
3. Copy the two values it prints into the repository's GitHub secrets (Settings > Secrets and variables >
   Actions): `EVERPLAY_CLOUD_JSON` and `GOOGLE_SERVICES_JSON`.
4. To sign builds with the usual key on GitHub too, add `EVERPLAY_KEYSTORE` handling there, or keep signing
   on the private machine as now.

The next app build then carries the Updates card. Install it once by hand; it is the last one.

## Publishing a version (the machine that signs)

After `android/scripts/add_assist_files.sh`, zipalign and apksigner:

```
PROJECT=<project id> bash cloud/everplay/publish.sh Everplay-0.1.<n>.apk <n> [tester gmail]
```

It uploads the app and the current pages, writes `latest.json`, keeps the three newest apps, and sends the
build through App Distribution when a tester address is given and the `firebase` command is installed.

## Tests

`cd cloud/everplay/service && python -m pytest -q`; the phone side is `android/core/.../UpdatesTest.java`.
