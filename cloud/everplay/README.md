# Everplay updates from Google Cloud

New versions of the Everplay phone app arrive inside the app, without downloading the app again
(Daniel, 31 Dec). One Google Cloud project, in **us-central1**, inside the always-free tier.

## What it uses, and nothing else

| Service | What it does | Free tier |
|---|---|---|
| Cloud Storage | Private bucket with the app file and the pages | 5 GB stored, 100 GB downloaded a month (US regions) |
| Firebase sign-in (Identity Platform) | Sign-in with Google, or sign-up by emailed link | Free up to 50,000 people a month |
| Cloud Run | `service/`: checks the sign-in, gives one-file download links | 2 million requests a month |
| Crashlytics | Crash reports from the phone | Free |
| App Distribution | Optional second way to send a test build | Free |
| BigQuery | Crashlytics' daily export, read by the Admin page | 10 GB stored, 1 TB of queries a month |
| Secret Manager | The Admin page's read keys for PostHog and New Relic | 6 secrets |
| PostHog (US cloud) | What people do in the app, and the AI agents' jobs | 1 million events a month |
| New Relic | Crashes and errors from the app | 100 GB a month, one full user |

A $1 budget alert shows any charge at once. Things that would bill: a bucket outside the US, more than
100 GB of downloads a month (about 500 app updates), or the free trial closing at day 90 without
upgrading to a paid account (upgrading keeps the free tier).

## How it works

1. Sign-in is required at first launch (Daniel, 31 Dec), on a screen over the home page in its own look:
   **Continue with Google**, or **Sign up with email** (first name, last name, email, then an emailed link).
2. Google sends the browser back to the server's `/sso` page, and the emailed link opens its `/signin` page.
   Either page hands the answer back to the app, which finishes the sign-in itself.
3. Every account keeps first name, last name and email (`/me`, kept as `users/<id>.json` in the private
   bucket). When Google doesn't give both names, the app asks before going on.
4. Each time the app opens, it asks the server for `/latest`. The server checks the sign-in, the name on file and that
   the email is on `ALLOWED_EMAILS`, then answers with the newest app and pages and a 15-minute link to each.
5. New **pages** (set-up, Calibrate, Controls, home, settings) are kept on the phone and used from the next
   launch, or at once with "Use the new version". Pages only go to an app new enough for them.
6. A new **app** installs through Android's installer. The first update asks for a tap. After that the app
   updates itself without one (Android 12 and later, when the app installed itself). Every build must be
   signed with the same key, or Android refuses the update.

The app has internet only for this. Voice, camera and games still never leave the phone.

## Roles

- **Normal user:** everything in the app.
- **Admin:** also has Settings > Your account > Open Admin, with four parts: People (who uses the app, games
  started, pages opened), Invite (links for new people, to share), Errors (crashes and critical errors from
  Crashlytics and New Relic, with how many people each reached) and AI agents (jobs run, how many worked,
  how long they took, what went wrong most). The server checks the role on every Admin call.
- The set-up script's EMAIL is the first Admin. `ADMIN_EMAILS=a@x.com,b@y.com` adds more.

Everyone can change their first and last name in Settings. A new email counts only once its owner opens the
check sent to it; then they sign in again with it.

What the app sends to PostHog: event names (app opened, page opened, game started, an AI agent's job) with a
page, game or agent name, the app version, whether a job worked and how long it took. Never anything heard,
seen or typed.

## Daniel's steps (about 20 minutes, once)

1. Sign up for the Google Cloud free trial at https://console.cloud.google.com and create a project.
   This needs a payment card. Note the project ID and the billing account ID (Billing > Overview).
2. Open Cloud Shell (the `>_` button at the top of the console) and run:
   ```
   git clone https://github.com/danielblaiseburke-dev/accessible-controller -b claude/everplay-flip8
   cd accessible-controller
   PROJECT=<project id> EMAIL=<your gmail> BILLING=<billing account id> bash cloud/everplay/setup.sh
   ```
   It ends by printing the server's address and the exact Google redirect address (`.../sso`).
3. Make the Google sign-in client, in the console:
   - APIs & Services > OAuth consent screen: External, app name Everplay, your email, keep it in Testing,
     and add each tester's Google address under Test users.
   - APIs & Services > Credentials > Create credentials > OAuth client ID > Web application. Under Authorized
     redirect URIs, paste the `.../sso` address from step 2.
   - Run step 2's command again with `GOOGLE_CLIENT_ID=<client id> GOOGLE_CLIENT_SECRET=<secret>` in front.
4. Copy the two values it prints into the repository's GitHub secrets (Settings > Secrets and variables >
   Actions): `EVERPLAY_CLOUD_JSON` and `GOOGLE_SERVICES_JSON`.

5. Optional, for the Admin page (each one free, and the page says which are still missing):
   - **PostHog:** make a free US-cloud project. Run step 2 again with `POSTHOG_PROJECT_KEY=phc_...` (the project's
     key, goes in the app), `POSTHOG_PROJECT=<project number>` and `POSTHOG_PERSONAL_KEY=phx_...` (a personal key
     that can read, kept in Secret Manager).
   - **New Relic:** make a free account and a mobile app called Everplay. Add its app token as the GitHub secret
     `NEW_RELIC_APP_TOKEN`, and run step 2 again with `NEW_RELIC_ACCOUNT=<account number>` and
     `NEW_RELIC_API_KEY=NRAK-...` (a user key, kept in Secret Manager).
   - **Crashlytics:** Firebase console > Project settings > Integrations > BigQuery > Link, with Crashlytics on and
     daily export (not streaming, which can charge). Run step 2 again with
     `CRASHLYTICS_TABLE=<project id>.firebase_crashlytics.app_everplay_phone_ANDROID`.

The next app build then asks for sign-in at first launch. Install it once by hand; it is the last one.
To let someone else get updates, add their email to the server's `ALLOWED_EMAILS` (Cloud Run > everplay-updates >
Edit > Variables). Anyone can sign up; only listed emails get new versions.

## Publishing a version (the machine that signs)

After `android/scripts/add_assist_files.sh`, zipalign and apksigner:

```
PROJECT=<project id> bash cloud/everplay/publish.sh Everplay-0.1.<n>.apk <n> [tester gmail]
```

It uploads the app and the current pages, writes `latest.json`, keeps the three newest apps, and sends the
build through App Distribution when a tester address is given and the `firebase` command is installed.

## Tests

`cd cloud/everplay/service && python -m pytest -q`; the phone side is `android/core/.../UpdatesTest.java`.
