param(
    [switch]$Build
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$ImageName = "finally"
$ContainerName = "finally-app"
$VolumeName = "finally-data"

Push-Location $RootDir
try {
    $imageExists = $false
    docker image inspect $ImageName *> $null
    if ($LASTEXITCODE -eq 0) {
        $imageExists = $true
    }

    if ($Build -or -not $imageExists) {
        Write-Host "Building Docker image '$ImageName'..."
        docker build -t $ImageName .
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    $running = docker ps --filter "name=^/${ContainerName}$" --format "{{.Names}}"
    if ($running -eq $ContainerName) {
        Write-Host "FinAlly is already running at http://localhost:8000"
        exit 0
    }

    $existing = docker ps -a --filter "name=^/${ContainerName}$" --format "{{.Names}}"
    if ($existing -eq $ContainerName) {
        Write-Host "Removing stopped container '$ContainerName'..."
        docker rm $ContainerName | Out-Null
    }

    $runArgs = @(
        "run", "-d",
        "--name", $ContainerName,
        "-v", "${VolumeName}:/app/db",
        "-p", "8000:8000"
    )
    if (Test-Path ".env") {
        $runArgs += @("--env-file", ".env")
    }
    $runArgs += $ImageName

    Write-Host "Starting FinAlly container..."
    & docker @runArgs | Out-Null
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "FinAlly is running at http://localhost:8000"
    Start-Process "http://localhost:8000"
}
finally {
    Pop-Location
}
