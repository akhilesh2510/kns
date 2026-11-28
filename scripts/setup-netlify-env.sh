#!/usr/bin/env bash
set -euo pipefail

# Securely import required environment variables into Netlify without printing secrets.
# Usage: ./scripts/setup-netlify-env.sh

if [ ! -f ".env" ]; then
  echo "Error: .env file not found in project root."
  exit 1
fi

if ! command -v netlify >/dev/null 2>&1; then
  echo "Netlify CLI is not installed."
  echo ""
  echo "Install it with:"
  echo "  npm install -g netlify-cli"
  echo "  netlify login"
  echo "  netlify link"
  echo ""
  echo "Then re-run this script, or add these variables in Netlify UI -> Site configuration -> Environment variables:"
  grep -E '^[A-Za-z_][A-Za-z0-9_]*=' .env | cut -d= -f1 | sed 's/^/  - /'
  exit 0
fi

echo "Importing environment variables from .env to linked Netlify site..."
netlify env:import .env
echo "Environment variables imported successfully."
