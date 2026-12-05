#!/usr/bin/env bash
# Redeploy the frontend on the server: cd /airop-front && ./deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
