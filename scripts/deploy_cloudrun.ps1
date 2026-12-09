param(
    [string]$ProjectId = "",
    [string]$Region = "us-central1",
    [string]$ServiceName = "finally"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Error "Google Cloud CLI ('gcloud') is not installed. Install it or deploy via Google Cloud Shell (see deploy/GOOGLE_CLOUD_RUN.md)."
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir

Push-Location $RootDir
try {
    if ($ProjectId) {
        gcloud config set project $ProjectId | Out-Null
    }

    $envVars = @("LLM_MOCK=false")
    if (Test-Path ".env") {
        Get-Content ".env" | ForEach-Object {
            if ($_ -match '^\s*(OPENROUTER_API_KEY|MASSIVE_API_KEY|LLM_MOCK)=(.+)$') {
                $k = $Matches[1].Trim()
                $v = $Matches[2].Trim().Trim('"').Trim("'")
                if ($k -eq "OPENROUTER_API_KEY" -and $v -and $v -ne "your-openrouter-api-key-here") {
                    $envVars = $envVars | Where-Object { $_ -notmatch "^$k=" }
                    $envVars += "$k=$v"
                }
                elseif ($k -eq "MASSIVE_API_KEY" -and $v) {
                    $envVars += "$k=$v"
                }
                elseif ($k -eq "LLM_MOCK") {
                    $envVars = $envVars | Where-Object { $_ -notmatch "^LLM_MOCK=" }
                    $envVars += "LLM_MOCK=$v"
                }
            }
        }
    }

    $envArg = $envVars -join ","

    Write-Host "Deploying '$ServiceName' to Cloud Run ($Region)..."
    gcloud run deploy $ServiceName `
        --source . `
        --region $Region `
        --platform managed `
        --allow-unauthenticated `
        --port 8000 `
        --memory 1Gi `
        --cpu 1 `
        --min-instances 1 `
        --max-instances 1 `
        --timeout 3600 `
        --set-env-vars $envArg
}
finally {
    Pop-Location
}
