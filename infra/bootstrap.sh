#!/usr/bin/env bash
# ============================================================
# Right-Size: first-time GCP bootstrap (adapted from cattleya).
# Safe to re-run: skips resources that already exist.
#
#   PROJECT_ID=f17-right-size BILLING_ACCOUNT=XXXX GITHUB_REPO=owner/repo \
#     bash infra/bootstrap.sh
#
# Secrets are NOT passed here. Add them afterwards:
#   printf %s "$KEY" | gcloud secrets versions add openrouter-api-key --data-file=-
# ============================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:?set PROJECT_ID}"
BILLING_ACCOUNT="${BILLING_ACCOUNT:-}"
GITHUB_REPO="${GITHUB_REPO:?set GITHUB_REPO (owner/repo)}"
# Low-carbon region (Google "Low CO2" label): the site follows its own advice.
REGION="${REGION:-europe-north1}"

AR_REPO="right-size"
RUN_SA="right-size-web"
DEPLOY_SA="gha-deployer"
POOL="github"
PROVIDER="github-oidc"

echo "==> Project ${PROJECT_ID} | region ${REGION} | repo ${GITHUB_REPO}"

# 1) Project + billing
gcloud projects describe "${PROJECT_ID}" >/dev/null 2>&1 || gcloud projects create "${PROJECT_ID}"
if [[ -n "${BILLING_ACCOUNT}" ]]; then
  gcloud billing projects link "${PROJECT_ID}" --billing-account="${BILLING_ACCOUNT}" >/dev/null
fi
gcloud config set project "${PROJECT_ID}" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"

# 2) APIs
gcloud services enable \
  run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com \
  pagespeedonline.googleapis.com apikeys.googleapis.com

# 3) Artifact Registry (keep only recent images)
gcloud artifacts repositories describe "${AR_REPO}" --location="${REGION}" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "${AR_REPO}" --repository-format=docker \
    --location="${REGION}" --description="Right-Size web images"

# 4) Service accounts
for SA in "${RUN_SA}" "${DEPLOY_SA}"; do
  gcloud iam service-accounts describe "${SA}@${PROJECT_ID}.iam.gserviceaccount.com" >/dev/null 2>&1 || \
    gcloud iam service-accounts create "${SA}" --display-name="${SA}"
done
RUN_SA_EMAIL="${RUN_SA}@${PROJECT_ID}.iam.gserviceaccount.com"
DEPLOY_SA_EMAIL="${DEPLOY_SA}@${PROJECT_ID}.iam.gserviceaccount.com"

for ROLE in roles/run.admin roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${DEPLOY_SA_EMAIL}" --role="${ROLE}" --condition=None >/dev/null
done
# Deployer may deploy Cloud Run as the runtime SA.
gcloud iam service-accounts add-iam-policy-binding "${RUN_SA_EMAIL}" \
  --member="serviceAccount:${DEPLOY_SA_EMAIL}" --role=roles/iam.serviceAccountUser >/dev/null

# 5) Secrets (empty containers; values are added by hand)
for S in openrouter-api-key pagespeed-api-key; do
  gcloud secrets describe "${S}" >/dev/null 2>&1 || \
    gcloud secrets create "${S}" --replication-policy=user-managed --locations="${REGION}"
  gcloud secrets add-iam-policy-binding "${S}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" --role=roles/secretmanager.secretAccessor >/dev/null
done

# 6) Workload Identity Federation for GitHub Actions (no JSON keys)
gcloud iam workload-identity-pools describe "${POOL}" --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create "${POOL}" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe "${PROVIDER}" --location=global \
  --workload-identity-pool="${POOL}" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc "${PROVIDER}" --location=global \
    --workload-identity-pool="${POOL}" --display-name="GitHub OIDC" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='${GITHUB_REPO}'"
gcloud iam service-accounts add-iam-policy-binding "${DEPLOY_SA_EMAIL}" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${GITHUB_REPO}" >/dev/null

echo
echo "==> Done. GitHub repository variables to set:"
echo "GCP_PROJECT_ID=${PROJECT_ID}"
echo "GCP_REGION=${REGION}"
echo "GCP_WIF_PROVIDER=projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}"
echo "GCP_DEPLOY_SA=${DEPLOY_SA_EMAIL}"
