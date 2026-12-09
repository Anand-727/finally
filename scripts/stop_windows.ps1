$ErrorActionPreference = "Stop"
$ContainerName = "finally-app"

$existing = docker ps -a --filter "name=^/${ContainerName}$" --format "{{.Names}}"
if ($existing -eq $ContainerName) {
    Write-Host "Stopping and removing container '$ContainerName'..."
    docker rm -f $ContainerName | Out-Null
    Write-Host "FinAlly stopped. Persistent data volume 'finally-data' was preserved."
}
else {
    Write-Host "FinAlly container '$ContainerName' is not running."
}
