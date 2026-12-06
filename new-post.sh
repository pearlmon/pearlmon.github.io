#!/usr/bin/env bash
# 새 글 만들기
#   ./new-post.sh "글 제목"            → _posts/ 에 바로 게시될 글 생성
#   ./new-post.sh --draft "글 제목"    → _drafts/ 에 초안 생성 (게시 안 됨)
set -euo pipefail
cd "$(dirname "$0")"

dir="_posts"
if [[ "${1:-}" == "--draft" ]]; then dir="_drafts"; shift; fi
title="${1:-}"
[[ -z "$title" ]] && { echo "사용법: ./new-post.sh [--draft] \"글 제목\""; exit 1; }

# 파일명용 slug: 공백→-, 파일명에 쓰기 곤란한 문자 제거 (한글은 유지)
slug=$(printf '%s' "$title" | sed -E 's/[[:space:]]+/-/g; s#[/\\?%*:|"<>.,!@#$&()\x27]##g' | tr '[:upper:]' '[:lower:]')
today=$(TZ=Asia/Seoul date +%Y-%m-%d)
now=$(TZ=Asia/Seoul date "+%Y-%m-%d %H:%M:%S +0900")

if [[ "$dir" == "_drafts" ]]; then file="$dir/$slug.md"; else file="$dir/$today-$slug.md"; fi
[[ -e "$file" ]] && { echo "이미 존재: $file"; exit 1; }

cat > "$file" <<EOF
---
layout: post
title: "${title//\"/\\\"}"
date: $now
tags: []
---

여기에 내용을 작성하세요.
EOF
echo "생성됨: $file"
