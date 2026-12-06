#!/usr/bin/env bash
# 초안을 게시글로 옮기기 + 변경사항 전체 push
#   ./publish.sh                      → 모든 변경사항 커밋 & push
#   ./publish.sh _drafts/제목.md      → 초안을 오늘 날짜로 _posts/ 로 옮긴 뒤 push
set -euo pipefail
cd "$(dirname "$0")"

if [[ -n "${1:-}" ]]; then
  draft="$1"
  [[ -f "$draft" ]] || { echo "파일 없음: $draft"; exit 1; }
  today=$(TZ=Asia/Seoul date +%Y-%m-%d)
  now=$(TZ=Asia/Seoul date "+%Y-%m-%d %H:%M:%S +0900")
  target="_posts/$today-$(basename "$draft")"
  sed -i -E "0,/^date:.*/s//date: $now/" "$draft"
  git mv "$draft" "$target" 2>/dev/null || mv "$draft" "$target"
  echo "게시 준비: $target"
fi

git add -A
if git diff --cached --quiet; then echo "변경사항 없음"; exit 0; fi
git commit -m "Update posts: $(git diff --cached --name-only | grep '^_posts/' | xargs -r -n1 basename | tr '\n' ' ')"
git push
echo "push 완료 → 1~2분 뒤 https://pearlmon.github.io 에 반영됩니다."
