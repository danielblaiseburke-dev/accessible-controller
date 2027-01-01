#!/usr/bin/env bash
# One command in Cloud Shell: builds Everplay and Everplay Test and puts them online, with crash reports, usage and an email at the first cent spent.
#   bash phone_pwa/deploy.sh            (uses the project that is open in Cloud Shell)
#   PROJECT=<project id> bash phone_pwa/deploy.sh
# Safe to run again. Nothing already in the project is changed or removed.
set -euo pipefail
cd "$(dirname "$0")"
REGION=us-central1
mkdir -p fetched
PROJECT="${PROJECT:-${DEVSHELL_PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}}"
if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then echo "Which project? Run: PROJECT=<project id> bash phone_pwa/deploy.sh"; exit 1; fi
echo "Google Cloud project: $PROJECT"
gcloud services enable firebase.googleapis.com firebasehosting.googleapis.com cloudbilling.googleapis.com --project "$PROJECT"

BILLING=$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##' || true)
REPORTS=""
if [ -n "$BILLING" ]; then
  echo "Crash reports and usage (Cloud Run, free up to 2 million calls a month)"
  gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com clouderrorreporting.googleapis.com \
    billingbudgets.googleapis.com logging.googleapis.com --project "$PROJECT"
  # Its own account, with no rights in the project: it only writes its own log lines.
  SA="everplay-reports@$PROJECT.iam.gserviceaccount.com"
  gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1 || \
    { gcloud iam service-accounts create everplay-reports --display-name="Everplay reports" --project "$PROJECT"; sleep 10; }
  gcloud run deploy everplay-reports --source reports --region "$REGION" --project "$PROJECT" --service-account "$SA" --allow-unauthenticated \
    --min-instances 0 --max-instances 1 --memory 256Mi --cpu 1 --quiet
  REPORTS=everplay-reports
  # Each run stores one more copy of the report server, and 0.5 GB is free: keep the newest two. Only ours, and only if
  # nobody has set rules there already.
  if [ -z "$(gcloud artifacts repositories describe cloud-run-source-deploy --location "$REGION" --project "$PROJECT" --format='value(cleanupPolicies)' 2>/dev/null)" ]; then
    cat > fetched/keep.json <<'JSON'
[{"name": "everplay-old", "action": {"type": "Delete"}, "condition": {"packageNamePrefixes": ["everplay-reports"], "olderThan": "1d"}},
 {"name": "everplay-new", "action": {"type": "Keep"}, "mostRecentVersions": {"packageNamePrefixes": ["everplay-reports"], "keepCount": 2}}]
JSON
    gcloud artifacts repositories set-cleanup-policies cloud-run-source-deploy --location "$REGION" --project "$PROJECT" --policy=fetched/keep.json --no-dry-run >/dev/null || true
  fi
  gcloud billing budgets list --billing-account="$BILLING" --format='value(displayName)' 2>/dev/null | grep -qx "Everplay alert" || \
    gcloud billing budgets create --billing-account="$BILLING" --display-name="Everplay alert" --budget-amount=1 \
      --threshold-rule=percent=0.01 --threshold-rule=percent=1.0 --filter-projects="projects/$PROJECT" || \
    echo "The cost alert couldn't be made. Add one in the console: Billing > Budgets & alerts."
else
  echo "No billing account on this project, so crash reports are left out for now. The app itself works without them."
  echo "To add them: console > Billing > Link a billing account, then run this again."
fi
./build.sh
export REPORTS REGION
echo; echo "Everplay Test"
python3 deploy.py "$PROJECT" "$PROJECT-test" dist
echo; echo "Everplay"
python3 deploy.py "$PROJECT" "${SITE:-$PROJECT-app}" dist-everplay
[ -z "$REPORTS" ] || echo "Crashes: https://console.cloud.google.com/errors?project=$PROJECT"
