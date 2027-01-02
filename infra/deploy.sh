#!/usr/bin/env bash
# Run from your Mac to push code + data to the Oracle VM and restart the backend.
# Usage: VM_IP=<your-vm-ip> bash deploy.sh
#        VM_IP=<your-vm-ip> SSH_KEY=~/.ssh/oracle_key.pem bash deploy.sh
set -euo pipefail

VM_USER="${VM_USER:-ubuntu}"
VM_IP="${VM_IP:?Set VM_IP=<oracle-vm-ip>}"
SSH_KEY="${SSH_KEY:-~/.ssh/id_rsa}"
REMOTE="/opt/lunova/backend"
LOCAL="$(cd "$(dirname "$0")/.." && pwd)/backend"

SSH="ssh -i $SSH_KEY -o StrictHostKeyChecking=no $VM_USER@$VM_IP"
RSYNC="rsync -az --progress -e \"ssh -i $SSH_KEY -o StrictHostKeyChecking=no\""

echo "=== Deploying to $VM_USER@$VM_IP ==="

# ── 1. Push source (exclude heavy/generated dirs) ───────────────────────────
echo "→ Syncing source..."
eval "$RSYNC \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='.env' \
  --exclude='screenshots' \
  \"$LOCAL/src\" \"$LOCAL/package.json\" \"$LOCAL/tsconfig*.json\" \"$LOCAL/nest-cli.json\" \
  $VM_USER@$VM_IP:$REMOTE/"

# ── 2. Push data files (scout + ledger) ─────────────────────────────────────
echo "→ Syncing data..."
eval "$RSYNC \
  --exclude='*.tmp' \
  \"$LOCAL/data/\" \
  $VM_USER@$VM_IP:$REMOTE/data/"

# ── 3. Push profile data ─────────────────────────────────────────────────────
echo "→ Syncing profile..."
PROFILE_DIR="$(cd "$(dirname "$0")/.." && pwd)/data"
if [ -d "$PROFILE_DIR" ]; then
  eval "$RSYNC \"$PROFILE_DIR/\" $VM_USER@$VM_IP:/opt/lunova/data/"
fi

# ── 4. Push .env ─────────────────────────────────────────────────────────────
echo "→ Pushing .env..."
scp -i "$SSH_KEY" -o StrictHostKeyChecking=no "$LOCAL/.env" $VM_USER@$VM_IP:$REMOTE/.env

# ── 5. Install deps, build, restart ─────────────────────────────────────────
echo "→ Building on VM..."
$SSH bash -s <<'REMOTE_SCRIPT'
set -e
export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh"

cd /opt/lunova/backend

# Install npm deps if needed
npm install --omit=dev 2>&1 | tail -5

# Install Playwright Chromium (ARM64)
PLAYWRIGHT_BROWSERS_PATH=/opt/lunova/.playwright-browsers \
  npx playwright install chromium 2>&1 | tail -5

# Build TypeScript
npm run build

# Install / reload systemd service
if [ ! -f /etc/systemd/system/lunova-backend.service ]; then
  sudo cp /opt/lunova/infra/lunova-backend.service /etc/systemd/system/
  sudo systemctl daemon-reload
  sudo systemctl enable lunova-backend
fi

sudo systemctl restart lunova-backend
sleep 3
sudo systemctl status lunova-backend --no-pager | head -20
REMOTE_SCRIPT

echo ""
echo "=== Deploy complete! ==="
echo "Backend: http://$VM_IP:3000/pilot/autopilot/status"
