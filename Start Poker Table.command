#!/bin/bash
# macOS: double-click to start the poker table. The table screen opens in your browser.
# Keep the window open while you play; close it to stop.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "The poker table needs Node.js 18 or newer (free). Opening the download page..."
  open "https://nodejs.org/en/download"
  echo "Install it, then double-click \"Start Poker Table\" again."
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi
node server.js
echo
read -n 1 -s -r -p "The table has stopped. Press any key to close."
