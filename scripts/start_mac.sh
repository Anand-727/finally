#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
IMAGE_NAME="finally"
CONTAINER_NAME="finally-app"
VOLUME_NAME="finally-data"
FORCE_BUILD=false

for arg in "$@"; do
  case "$arg" in
    --build)
      FORCE_BUILD=true
      ;;
    *)
      echo "Unknown option: $arg"
      echo "Usage: $0 [--build]"
      exit 1
      ;;
  esac
done

cd "$ROOT_DIR"

if [[ "$FORCE_BUILD" == "true" ]] || ! docker image inspect "$IMAGE_NAME" >/dev/null 2>&1; then
  echo "Building Docker image '$IMAGE_NAME'..."
  docker build -t "$IMAGE_NAME" .
fi

if docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
  if docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
    echo "FinAlly is already running at http://localhost:8000"
    exit 0
  fi
  echo "Removing stopped container '$CONTAINER_NAME'..."
  docker rm "$CONTAINER_NAME" >/dev/null
fi

ENV_ARGS=()
if [[ -f ".env" ]]; then
  ENV_ARGS+=(--env-file ".env")
fi

echo "Starting FinAlly container..."
docker run -d \
  --name "$CONTAINER_NAME" \
  -v "${VOLUME_NAME}:/app/db" \
  -p 8000:8000 \
  "${ENV_ARGS[@]}" \
  "$IMAGE_NAME" >/dev/null

echo "FinAlly is running at http://localhost:8000"
if command -v open >/dev/null 2>&1; then
  open "http://localhost:8000" || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:8000" || true
fi
