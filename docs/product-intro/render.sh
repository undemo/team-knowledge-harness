#!/bin/sh
# 生成产品介绍 PDF。
# 用法：sh render.sh [在线体验链接] [输出路径]
# 不传链接时，PDF 中不出现在线体验信息；默认输出到 docs/知序产品介绍.pdf。
set -e
cd "$(dirname "$0")"
OUT="${2:-$PWD/../知序产品介绍.pdf}"
if [ -n "$1" ]; then
  sed "s#{{ONLINE_LINK}}#<a href=\"$1\">$1</a>#g" index.html > .render.html
else
  sed -e 's#<div><b>在线体验</b>{{ONLINE_LINK}}</div><!--online-->##' \
      -e 's#<span>　·　在线体验：{{ONLINE_LINK}}</span><!--online-->##' index.html > .render.html
fi
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --no-pdf-header-footer \
  --user-data-dir="${TMPDIR:-/tmp}/zx-pdf-profile" --print-to-pdf="$OUT" "file://$PWD/.render.html" 2>/dev/null
rm -f .render.html
