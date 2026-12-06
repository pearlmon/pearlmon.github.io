# pearlmon.github.io

Jekyll 블로그입니다. GitHub Pages가 push할 때마다 자동으로 빌드해요.

## 글쓰기

```bash
cd ~/pearlmon.github.io

./new-post.sh "글 제목"            # 새 글 (_posts/)
./new-post.sh --draft "글 제목"    # 초안 (_drafts/, 게시 안 됨)

# 에디터로 작성한 뒤
./publish.sh                       # 커밋 & push → 1~2분 뒤 반영
./publish.sh _drafts/글-제목.md    # 초안을 오늘 날짜로 게시
```

## 구조

| 경로 | 용도 |
|---|---|
| `_posts/YYYY-MM-DD-제목.md` | 게시글 |
| `_drafts/` | 초안 (사이트에 안 나옴) |
| `assets/` | 이미지 등 (`![설명](/assets/img/파일.png)`) |
| `_layouts/` | 페이지 템플릿 |
| `assets/css/style.css` | 스타일 |
| `_config.yml` | 사이트 설정 |

## 글 머리말 (front matter)

```yaml
---
layout: post
title: "제목"
date: 2026-12-06 12:00:00 +0900
tags: [태그1, 태그2]
---
```

날짜가 미래인 글은 그 시각이 지나기 전까지 게시되지 않습니다.
