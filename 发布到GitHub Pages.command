#!/bin/bash
set -euo pipefail

cd -- "$(dirname -- "$0")"
site_url=https://damocles1-study.github.io/drive-demo/

if [[ $(git branch --show-current) != main ]]; then
  echo '请切换到自动驾驶 Demo 仓库的 main 分支。' >&2
  exit 1
fi

git fetch origin main
if ! git merge-base --is-ancestor origin/main HEAD; then
  echo '本地 main 落后于 GitHub。请先同步仓库，再发布。' >&2
  exit 1
fi

for page in index.html journey.html junction.html braking.html; do
  if [[ ! -s "$page" ]]; then
    echo "找不到网页：$page" >&2
    exit 1
  fi
done

git add -A
if ! git diff --cached --quiet; then
  git commit -m '更新止线自动驾驶 Demo'
fi

git push origin main
echo "Pages 部署完成后，刷新 $site_url 查看最新版本。"
