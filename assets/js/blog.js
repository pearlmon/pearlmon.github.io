// 브라우저에서 GitHub API로 글을 쓰고 지우는 스크립트.
// 토큰은 이 브라우저의 localStorage에만 저장되며 어디로도 전송되지 않습니다(api.github.com 제외).
(() => {
  const REPO = 'pearlmon/pearlmon.github.io';
  const BRANCH = 'main';
  const KEY = 'gh_token';
  const token = () => localStorage.getItem(KEY);
  const $ = (s) => document.querySelector(s);

  async function api(path, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${token()}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).message || msg; } catch {}
      if (res.status === 403 && /personal access token/i.test(msg)) {
        msg += ' — 토큰 설정에서 Repository access에 pearlmon.github.io를 선택하고, ' +
               'Permissions → Contents를 "Read and write"로 바꿔 주세요.';
      }
      const err = new Error(`${res.status} ${msg}`);
      err.status = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
  const b64 = (str) => {
    let bin = '';
    new TextEncoder().encode(str).forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  };

  async function exists(path) {
    try { await api(`/contents/${encPath(path)}?ref=${BRANCH}`); return true; }
    catch (e) { if (e.status === 404) return false; throw e; }
  }

  async function deletePost(path) {
    const file = await api(`/contents/${encPath(path)}?ref=${BRANCH}`);
    await api(`/contents/${encPath(path)}`, {
      method: 'DELETE',
      body: JSON.stringify({ message: `Delete post: ${path.split('/').pop()}`, sha: file.sha, branch: BRANCH }),
    });
  }

  async function createPost({ title, tags, body }) {
    const kst = new Date(Date.now() + 9 * 3600e3).toISOString();
    const day = kst.slice(0, 10);
    const time = kst.slice(11, 19);
    const slug = title.trim()
      .replace(/\s+/g, '-')
      .replace(/[\/\\?%*:|"<>.,!@#$&()'\[\]{}+=~`^;]/g, '')
      .toLowerCase() || 'post';

    let path = `_posts/${day}-${slug}.md`;
    for (let n = 2; await exists(path); n++) path = `_posts/${day}-${slug}-${n}.md`;

    const content =
      `---\nlayout: post\ntitle: ${JSON.stringify(title.trim())}\n` +
      `date: ${day} ${time} +0900\ntags: ${JSON.stringify(tags)}\n---\n\n${body.trim()}\n`;

    await api(`/contents/${encPath(path)}`, {
      method: 'PUT',
      body: JSON.stringify({ message: `Add post: ${title.trim()}`, content: b64(content), branch: BRANCH }),
    });
    return path;
  }

  // ---- 모든 페이지: 로그인 상태면 관리 버튼 표시, 글 삭제 버튼 동작 ----
  document.addEventListener('DOMContentLoaded', () => {
    if (token()) document.querySelectorAll('[data-admin]').forEach((el) => (el.hidden = false));

    document.querySelectorAll('[data-delete-post]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('이 글을 삭제할까요? 되돌릴 수 없습니다.')) return;
        btn.disabled = true;
        btn.textContent = '삭제 중…';
        try {
          await deletePost(btn.dataset.deletePost);
          alert('삭제했습니다. 1~2분 뒤 사이트에서 사라집니다.');
          location.href = '/';
        } catch (e) {
          alert(`삭제 실패: ${e.message}`);
          btn.disabled = false;
          btn.textContent = '삭제';
        }
      });
    });

    if ($('#admin')) initAdmin();
  });

  // ---- /admin/ 페이지 ----
  function initAdmin() {
    const show = () => {
      const loggedIn = !!token();
      $('#login').hidden = loggedIn;
      $('#editor').hidden = !loggedIn;
      $('#manage').hidden = !loggedIn;
      if (loggedIn) loadPosts();
    };

    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = $('#login-status');
      localStorage.setItem(KEY, $('#token').value.trim());
      status.textContent = '확인 중…';
      try {
        const repo = await api('');
        if (!repo.permissions?.push) throw new Error('이 토큰에는 쓰기 권한이 없습니다.');
        status.textContent = '';
        $('#token').value = '';
        show();
      } catch (err) {
        localStorage.removeItem(KEY);
        status.textContent = `로그인 실패: ${err.message}`;
      }
    });

    $('#logout').addEventListener('click', () => {
      localStorage.removeItem(KEY);
      show();
    });

    $('#post-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#publish');
      const status = $('#post-status');
      const title = $('#title').value;
      const body = $('#body').value;
      if (!title.trim() || !body.trim()) { status.textContent = '제목과 내용을 입력하세요.'; return; }
      const tags = $('#tags').value.split(',').map((t) => t.trim()).filter(Boolean);
      btn.disabled = true;
      status.textContent = '게시 중…';
      try {
        const path = await createPost({ title, tags, body });
        status.textContent = `게시했습니다 (${path.split('/').pop()}). 1~2분 뒤 사이트에 나타납니다.`;
        e.target.reset();
        localStorage.removeItem('draft_body');
        loadPosts();
      } catch (err) {
        status.textContent = `게시 실패: ${err.message}`;
      } finally {
        btn.disabled = false;
      }
    });

    // 작성 중인 내용 자동 임시저장
    const bodyEl = $('#body');
    bodyEl.value = localStorage.getItem('draft_body') || '';
    bodyEl.addEventListener('input', () => localStorage.setItem('draft_body', bodyEl.value));

    async function loadPosts() {
      const list = $('#post-list');
      list.innerHTML = '<li class="muted">불러오는 중…</li>';
      try {
        let files = [];
        try { files = await api(`/contents/_posts?ref=${BRANCH}`); }
        catch (e) { if (e.status !== 404) throw e; }
        files = files.filter((f) => f.name.endsWith('.md')).sort((a, b) => b.name.localeCompare(a.name));
        list.innerHTML = files.length ? '' : '<li class="muted">글이 없습니다.</li>';
        for (const f of files) {
          const li = document.createElement('li');
          const name = document.createElement('span');
          name.textContent = f.name.replace(/\.md$/, '');
          const del = document.createElement('button');
          del.className = 'btn btn-danger';
          del.textContent = '삭제';
          del.addEventListener('click', async () => {
            if (!confirm(`"${name.textContent}" 글을 삭제할까요? 되돌릴 수 없습니다.`)) return;
            del.disabled = true;
            del.textContent = '삭제 중…';
            try { await deletePost(f.path); li.remove(); }
            catch (err) { alert(`삭제 실패: ${err.message}`); del.disabled = false; del.textContent = '삭제'; }
          });
          li.append(name, del);
          list.append(li);
        }
      } catch (err) {
        list.innerHTML = '';
        const li = document.createElement('li');
        li.textContent = `목록을 불러오지 못했습니다: ${err.message}`;
        list.append(li);
      }
    }

    show();
  }
})();
