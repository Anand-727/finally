# Deploying FinAlly to Google Cloud Run

FinAlly packages its Next.js frontend and FastAPI backend into a single container (`Dockerfile`) that honors Cloud Run's `PORT` environment variable (defaulting to `8000`).

## Option A: Deploy from Google Cloud Shell (No Local Tools Needed)

1. Push this repository to **GitHub** (make sure `.env` stays gitignored and is **not** committed).
2. Open [Google Cloud Console](https://console.cloud.google.com/) → activate **Cloud Shell** (terminal icon in top-right).
3. Select or create a billing-enabled project and enable required APIs:
   ```bash
   gcloud config set project YOUR_PROJECT_ID
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
   ```
4. Clone your repo and deploy:
   ```bash
   git clone https://github.com/YOUR_USER/finally.git
   cd finally
   gcloud run deploy finally \
     --source . \
     --region us-central1 \
     --allow-unauthenticated \
     --port 8000 \
     --memory 1Gi \
     --cpu 1 \
     --min-instances 1 \
     --max-instances 1 \
     --timeout 3600 \
     --set-env-vars OPENROUTER_API_KEY="sk-or-...",LLM_MOCK="false"
   ```
5. Cloud Build builds the multi-stage `Dockerfile` in the cloud and outputs a public `https://finally-....a.run.app` URL.

## Option B: Deploy from Windows PowerShell (with `gcloud` CLI)

If you install the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), run:
```powershell
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
.\scripts\deploy_cloudrun.ps1 -Region us-central1
```
*(Reads `OPENROUTER_API_KEY`, `MASSIVE_API_KEY`, and `LLM_MOCK` from your local `.env` automatically.)*

## Important Cloud Run Notes
- **SSE streaming (`--timeout 3600`):** Keeps `/api/stream/prices` open up to 60 minutes per connection (EventSource automatically reconnects afterward).
- **Single instance (`--min-instances 1 --max-instances 1`):** Keeps the in-memory market simulator and SQLite state consistent in one container. *(Note: `--min-instances 1` keeps 1 instance warm, which incurs minimal idle compute charges; use `--min-instances 0` if you prefer scale-to-zero for free-tier demos, though SQLite data resets when scaled to zero or redeployed.)*
- **Secret Manager (Recommended for production):** Instead of plain `--set-env-vars`, store `OPENROUTER_API_KEY` in Google Secret Manager and pass `--set-secrets OPENROUTER_API_KEY=openrouter-key:latest`.
