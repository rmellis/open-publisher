#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v npm >/dev/null 2>&1; then
    echo "[Error] npm was not found in PATH."
    echo "Please install Node.js and npm first, then run this script again."
    exit 1
fi

echo "Installing Node.js modules for OpenPublisher Conversion Server..."
npm install

echo ""
echo "Modules installed successfully."
