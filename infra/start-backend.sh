#!/usr/bin/env bash
# Wrapper used by systemd so nvm's node is on PATH
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
source "$NVM_DIR/nvm.sh"
export NODE_OPTIONS=--max-old-space-size=1024
export PLAYWRIGHT_BROWSERS_PATH=/opt/lunova/.playwright-browsers
exec node /opt/lunova/backend/dist/main.js
