#!/usr/bin/env bash
# Sets up Everplay's updates in one Google Cloud project, inside the always-free tier (Daniel, 31 Dec):
# Cloud Storage (private), Firebase sign-in by emailed link, Cloud Run, Crashlytics and App Distribution.
# Everything in us-central1, the region the free tier covers. Run it once, in Cloud Shell, after the project
# exists and has a billing account (the free trial's). Safe to run again: each step skips what's already there.
#
#   PROJECT=my-everplay EMAIL=me@gmail.com BILLING=XXXXXX-XXXXXX-XXXXXX bash cloud/everplay/setup.sh
#
# Sign-in with Google (Daniel, 31 Dec: required from the first launch, Google or email sign-up) needs one
# OAuth client made in the console (README, step 2). Run again with its two values to turn Google on:
#   GOOGLE_CLIENT_ID=...apps.googleusercontent.com GOOGLE_CLIENT_SECRET=... PROJECT=... EMAIL=... bash cloud/everplay/setup.sh
#
# EMAIL is the first Admin (Daniel, 31 Dec); ADMIN_EMAILS=a@x.com,b@y.com adds more. The Admin page's tools are
# optional, added by running again with any of: POSTHOG_PROJECT_KEY (phc_..., goes in the app), POSTHOG_PROJECT and
# POSTHOG_PERSONAL_KEY (read), NEW_RELIC_ACCOUNT and NEW_RELIC_API_KEY (read), NEW_RELIC_APP_TOKEN (the app's agent),
# CRASHLYTICS_TABLE (after linking BigQuery, e.g. PROJECT.firebase_crashlytics.app_everplay_phone_ANDROID).
#
# At the end it prints two values for the repository's GitHub secrets: EVERPLAY_CLOUD_JSON and
# GOOGLE_SERVICES_JSON. Neither is a password, but keep them out of chats and commits all the same.
set -euo pipefail
: "${PROJECT:?set PROJECT to the project ID}" "${EMAIL:?set EMAIL to the Gmail allowed to sign in}"
REGION=us-central1
BUCKET="$PROJECT-everplay"
SA="everplay-updates@$PROJECT.iam.gserviceaccount.com"
PACKAGE=app.everplay.phone
here="$(cd "$(dirname "$0")" && pwd)"
api() { curl -fsS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: $PROJECT" -H "Content-Type: application/json" "$@"; }

gcloud config set project "$PROJECT" >/dev/null
# Works on a project that already exists too (Daniel's Accessible Controller project): every name here is new,
# and nothing that is already there is changed or removed.
linked=$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##')
if [ -z "$linked" ] && [ -n "${BILLING:-}" ]; then
  echo "0/8 Linking the project to billing account $BILLING (Cloud Run needs one; the free tier still applies)"
  gcloud billing projects link "$PROJECT" --billing-account="$BILLING" >/dev/null
elif [ -n "$linked" ] && [ -n "${BILLING:-}" ] && [ "$linked" != "$BILLING" ]; then
  echo "Note: this project bills to $linked, not $BILLING. The \$1 alert goes on $linked."
  BILLING="$linked"
fi
echo "1/8 Turning on the services it uses"
gcloud services enable run.googleapis.com storage.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  iamcredentials.googleapis.com identitytoolkit.googleapis.com firebase.googleapis.com apikeys.googleapis.com \
  firebaseappdistribution.googleapis.com billingbudgets.googleapis.com secretmanager.googleapis.com bigquery.googleapis.com

echo "2/8 Private storage for the app and its pages ($BUCKET, $REGION)"
gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 || \
  gcloud storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention

echo "3/8 The server's own account: it can read the bucket, keep each account's name, and sign one-file download links"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create everplay-updates --display-name="Everplay updates"
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectUser >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator >/dev/null

# The Admin page reads Crashlytics through its BigQuery export (free: 10 GB stored, 1 TB of queries a month)
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role=roles/bigquery.jobUser --condition=None >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role=roles/bigquery.dataViewer --condition=None >/dev/null

echo "4/8 Firebase on this project"
api "https://firebase.googleapis.com/v1beta1/projects/$PROJECT" >/dev/null 2>&1 || \
  { api -X POST "https://firebase.googleapis.com/v1beta1/projects/$PROJECT:addFirebase" -d '{}' >/dev/null; sleep 20; }

# The Admin page's read keys, kept in Secret Manager (free: 6 secrets), never in the app or the repository.
secrets=""
for name in POSTHOG_PERSONAL_KEY NEW_RELIC_API_KEY; do
  val="${!name:-}"
  if [ -n "$val" ]; then
    id=$(echo "$name" | tr 'A-Z_' 'a-z-')
    gcloud secrets describe "$id" >/dev/null 2>&1 || gcloud secrets create "$id" --replication-policy=user-managed --locations="$REGION" >/dev/null
    printf %s "$val" | gcloud secrets versions add "$id" --data-file=- >/dev/null
    gcloud secrets add-iam-policy-binding "$id" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null
  fi
  if gcloud secrets describe "$(echo "$name" | tr "A-Z_" "a-z-")" >/dev/null 2>&1; then secrets="$secrets${secrets:+,}$name=$(echo "$name" | tr 'A-Z_' 'a-z-'):latest"; fi
done
if [ -n "$secrets" ]; then secrets="--set-secrets=$secrets"; fi

echo "5/8 The updates server on Cloud Run (scales to zero, one copy at most)"
gcloud run deploy everplay-updates --source "$here/service" --region "$REGION" --service-account "$SA" \
  --allow-unauthenticated --min-instances 0 --max-instances 1 --memory 256Mi --cpu 1 --quiet \
  --set-env-vars "BUCKET=$BUCKET,ALLOWED_EMAILS=$EMAIL,ADMIN_EMAILS=${ADMIN_EMAILS:-$EMAIL},FIREBASE_PROJECT=$PROJECT,CRASHLYTICS_TABLE=${CRASHLYTICS_TABLE:-},POSTHOG_PROJECT=${POSTHOG_PROJECT:-},NEW_RELIC_ACCOUNT=${NEW_RELIC_ACCOUNT:-}" \
  $secrets
URL=$(gcloud run services describe everplay-updates --region "$REGION" --format='value(status.url)')
HOST=${URL#https://}

echo "6/8 Sign-in by emailed link, which comes back to the updates server and then the app"
api -X POST "https://identitytoolkit.googleapis.com/v2/projects/$PROJECT/identityPlatform:initializeAuth" -d '{}' >/dev/null 2>&1 || true
conf=$(api "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config")
domains=$(echo "$conf" | python3 -c "
import json, sys
c = json.load(sys.stdin); d = c.get('authorizedDomains', [])
print(json.dumps(sorted(set(d + ['$HOST']))))")
# The emails' links come to the updates server, which passes anything that isn't for Everplay on to Firebase's own page.
old_cb=$(echo "$conf" | python3 -c "import json,sys; print(json.load(sys.stdin).get('notification',{}).get('sendEmail',{}).get('callbackUri',''))")
mask="signIn.email,authorizedDomains"; cb=""
if [ -z "$old_cb" ] || [ "$old_cb" = "$URL/signin" ]; then mask="$mask,notification.sendEmail.callbackUri"; cb=",\"notification\":{\"sendEmail\":{\"callbackUri\":\"$URL/signin\"}}"
else echo "   Note: this project's emails already link to $old_cb, so it is left as it is. Email sign-up needs that page to pass links to $URL/signin."; fi
api -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config?updateMask=$mask" \
  -d "{\"signIn\":{\"email\":{\"enabled\":true,\"passwordRequired\":false}},\"authorizedDomains\":$domains$cb}" >/dev/null
KEY=$(gcloud services api-keys list --filter='displayName=everplay-phone' --format='value(name)' | head -1)
[ -n "$KEY" ] || { gcloud services api-keys create --display-name=everplay-phone \
  --api-target=service=identitytoolkit.googleapis.com --api-target=service=securetoken.googleapis.com >/dev/null; sleep 5;
  KEY=$(gcloud services api-keys list --filter='displayName=everplay-phone' --format='value(name)' | head -1); }
KEYSTRING=$(gcloud services api-keys get-key-string "$KEY" --format='value(keyString)')

PROVIDERS='[]'
if [ -n "${GOOGLE_CLIENT_ID:-}" ] && [ -n "${GOOGLE_CLIENT_SECRET:-}" ]; then
  echo "   Sign-in with Google, which comes back through $URL/sso"
  idp="{\"enabled\":true,\"clientId\":\"$GOOGLE_CLIENT_ID\",\"clientSecret\":\"$GOOGLE_CLIENT_SECRET\"}"
  api -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/defaultSupportedIdpConfigs/google.com?updateMask=enabled,clientId,clientSecret" -d "$idp" >/dev/null 2>&1 \
    || api -X POST "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/defaultSupportedIdpConfigs?idpId=google.com" -d "$idp" >/dev/null
  PROVIDERS='["google.com"]'
else
  echo "   Google sign-in skipped: make the OAuth client (README, step 2), then run again with GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"
fi
echo "   The OAuth client's redirect address must be exactly: $URL/sso"

echo "7/8 The phone app in Firebase, for Crashlytics and App Distribution"
APPID=$(api "https://firebase.googleapis.com/v1beta1/projects/$PROJECT/androidApps" | python3 -c "
import json, sys
print(next((a['appId'] for a in json.load(sys.stdin).get('apps', []) if a.get('packageName') == '$PACKAGE'), ''))")
if [ -z "$APPID" ]; then
  api -X POST "https://firebase.googleapis.com/v1beta1/projects/$PROJECT/androidApps" -d "{\"packageName\":\"$PACKAGE\",\"displayName\":\"Everplay\"}" >/dev/null
  sleep 30
  APPID=$(api "https://firebase.googleapis.com/v1beta1/projects/$PROJECT/androidApps" | python3 -c "
import json, sys
print(next((a['appId'] for a in json.load(sys.stdin).get('apps', []) if a.get('packageName') == '$PACKAGE'), ''))")
fi
SERVICES=$(api "https://firebase.googleapis.com/v1beta1/projects/$PROJECT/androidApps/$APPID/config" | python3 -c "
import base64, json, sys
print(base64.b64decode(json.load(sys.stdin)['configFileContents']).decode())")

echo "8/8 A \$1 budget alert, so any charge is seen at once"
if [ -n "${BILLING:-}" ]; then
  gcloud billing budgets list --billing-account="$BILLING" --format='value(displayName)' | grep -qx "Everplay alert" || \
    gcloud billing budgets create --billing-account="$BILLING" --display-name="Everplay alert" --budget-amount=1USD \
      --threshold-rule=percent=0.5 --threshold-rule=percent=1.0 --filter-projects="projects/$PROJECT"
else
  echo "   skipped: set BILLING to the billing account ID to add it"
fi

echo
echo "Done. The updates server is at $URL"
echo "Add these two GitHub secrets (repository Settings > Secrets and variables > Actions):"
echo "EVERPLAY_CLOUD_JSON:"
python3 -c "import json; print(json.dumps({'api': '$URL', 'apiKey': '$KEYSTRING', 'project': '$PROJECT', 'appId': '$APPID', 'providers': $PROVIDERS, 'posthogKey': '${POSTHOG_PROJECT_KEY:-}'}))"
echo "GOOGLE_SERVICES_JSON:"
echo "$SERVICES"
