#!/bin/bash
set -eu
cd -- "$(dirname -- "$0")"
export PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "请将第二台真实设备与本机连接到同一可信局域网。本机完成自测后，用第二台设备扫码，按提示进行警笛试听。"
node tests/pair-device.mjs --show
