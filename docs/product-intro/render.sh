#!/bin/sh
# 生成 docs/知序产品介绍.pdf。用法：sh render.sh [在线体验链接]
set -e
cd "$(dirname "$0")"
if [ -n "$1" ]; then LINK="<a href=\"$1\">$1</a>"; else LINK='<span class="muted">部署中，链接即将补充</span>'; fi
sed "s#{{ONLINE_LINK}}#$LINK#g" index.html > .render.html
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --no-pdf-header-footer \
  --user-data-dir="${TMPDIR:-/tmp}/zx-pdf-profile" --print-to-pdf="$PWD/../知序产品介绍.pdf" "file://$PWD/.render.html" 2>/dev/null
rm -f .render.html
