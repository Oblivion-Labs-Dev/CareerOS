#!/usr/bin/env bash
# Run this once on a fresh Oracle Cloud Ubuntu 22.04 ARM VM.
# Usage: bash setup-vm.sh
set -euo pipefail

echo "=== Lunova VM setup ==="

# ── System deps ──────────────────────────────────────────────────────────────
sudo apt-get update -y
sudo apt-get install -y \
  curl git unzip \
  libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
  libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 \
  libgbm1 libpango-1.0-0 libcairo2 libasound2 \
  fonts-liberation libappindicator3-1 xdg-utils

# ── Node.js 20 via nvm ───────────────────────────────────────────────────────
if ! command -v node &>/dev/null; then
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  source "$NVM_DIR/nvm.sh"
  nvm install 20
  nvm use 20
  nvm alias default 20
fi
echo "Node: $(node --version)"

# ── App directory ────────────────────────────────────────────────────────────
sudo mkdir -p /opt/lunova/backend/data
sudo chown -R ubuntu:ubuntu /opt/lunova

echo ""
echo "=== Setup complete. Now run deploy.sh from your Mac. ==="
