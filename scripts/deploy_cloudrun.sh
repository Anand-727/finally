#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="${1:-finally}"
REGION="${2:-us-central1}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI is not installed. See deploy/GOOGLE_CLOUD_RUN.md"
  exit 1
fi

ENV_VARS="LLM_MOCK=false"
if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
  ENV_VARS="LLM_MOCK=${LLM_MOCK:-false}"
  if [[ -n "${OPENROUTER_API_KEY:-}" && "${OPENROUTER_API_KEY}" != "your-openrouter-api-key-here" ]]; then
    ENV_VARS="${ENV_VARS},OPENROUTER_API_KEY=${OPENROUTER_API_KEY}"
  fi
  if [[ -n "${MASSIVE_API_KEY:-}" ]]; then
    ENV_VARS="${ENV_VARS},MASSIVE_API_KEY=${MASSIVE_API_KEY}"
  fi
fi

echo "Deploying '${SERVICE_NAME}' to Google Cloud Run (${REGION})..."
gcloud run deploy "${SERVICE_NAME}" \
  --source . \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --port 8000 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 1 \
  --max-instances 1 \
  --timeout 3600 \
  --set-env-vars "${ENV_VARS}"
