#!/usr/bin/env bash
# Run once in Cloud Shell. Lets this repository's "Publish Everplay" workflow put new versions online by itself.
#   PROJECT=accessible-controller bash phone_pwa/setup_publishing.sh
# No key or password is made. Google accepts only that workflow file, in this repository, started by a push; and it can only
# publish to Firebase Hosting. To take it back: gcloud iam service-accounts delete everplay-publisher@PROJECT.iam.gserviceaccount.com
# Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"
PROJECT="${PROJECT:-accessible-controller}"
REPO_ID=1500862192                                    # github.com/danielblaiseburke-dev/accessible-controller; a number can't be taken over by someone else
SA="everplay-publisher@$PROJECT.iam.gserviceaccount.com"
export CLOUDSDK_CORE_PROJECT="$PROJECT" CLOUDSDK_CORE_DISABLE_PROMPTS=1

retry() { for i in 1 2 3 4 5 6; do "$@" >/dev/null && return 0; echo "  Google isn't ready yet, trying again"; sleep 10; done; echo "This didn't work: $*"; return 1; }

echo "1 of 4  Turning on Google's sign-in services"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
grep -q "\"$NUMBER\"" ../.github/workflows/everplay-web.yml || { echo "The workflow is set up for another project than $PROJECT ($NUMBER)."; exit 1; }

echo "2 of 4  An account that can only publish the app"
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || gcloud iam service-accounts create everplay-publisher --display-name="Everplay publisher"
for role in roles/firebasehosting.admin roles/serviceusage.serviceUsageConsumer; do
  retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None
done

echo "3 of 4  Trusting the Everplay repository on GitHub"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
RULE=(--location=global --workload-identity-pool=github --issuer-uri="https://token.actions.githubusercontent.com"
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id"
  --attribute-condition="assertion.repository_id=='$REPO_ID' && assertion.event_name=='push' && assertion.workflow_ref.contains('/.github/workflows/everplay-web.yml@')")
if gcloud iam workload-identity-pools providers describe everplay-web --location=global --workload-identity-pool=github >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers update-oidc everplay-web "${RULE[@]}"
else
  retry gcloud iam workload-identity-pools providers create-oidc everplay-web "${RULE[@]}"
fi
retry gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID"

echo "4 of 4  Publishing today's version"
PROJECT="$PROJECT" bash deploy.sh
echo; echo "All set. From now on Everplay updates itself: you don't need Cloud Shell for updates any more."
