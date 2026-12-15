/* 2026F 기말 대비 — 암호화된 data.bin을 비밀번호로 풀어서 보여주는 정적 앱 */
(() => {
  'use strict';
  const ITER = 600000;          // build.sh 의 PBKDF2 반복 횟수와 같아야 함
  const KEY_PW = 'e26:pw';
  const KEY_QUIZ = 'e26:quiz';
  const KEY_LEC = 'e26:lec';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  let DATA = null;
  let timer = null;

  // ---------- 복호화 (openssl enc -aes-256-cbc -pbkdf2 -md sha256 호환) ----------
  async function decrypt(buf, pw) {
    const raw = new Uint8Array(buf);
    if (new TextDecoder().decode(raw.slice(0, 8)) !== 'Salted__') throw new Error('데이터 형식 오류');
    const salt = raw.slice(8, 16);
    const ct = raw.slice(16);
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, 384));
    const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: bits.slice(32, 48) }, key, ct);
    const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }

  async function unlock(pw, remember) {
    const res = await fetch('data.bin', { cache: 'no-cache' });
    if (!res.ok) throw new Error('데이터를 불러오지 못했습니다');
    let data;
    try { data = await decrypt(await res.arrayBuffer(), pw); }
    catch { throw new Error('비밀번호가 틀렸습니다'); }
    if (remember) localStorage.setItem(KEY_PW, pw);
    DATA = data;
    $('#lock').hidden = true;
    $('#app').hidden = false;
    route();
  }

  // ---------- 저장소 ----------
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  // ---------- Markdown (필요한 만큼만) ----------
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function inline(s) {
    const store = [];
    const keep = (h) => `\u0000${store.push(h) - 1}\u0000`;
    s = s.replace(/`([^`]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`));
    s = s.replace(/\$\$([^$]+)\$\$/g, (m) => keep(esc(m)));
    s = s.replace(/\$([^$\n]+?)\$/g, (m) => keep(esc(m)));
    s = esc(s).replace(/&lt;br&gt;/g, '<br>');
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/==(.+?)==/g, '<mark>$1</mark>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => store[+i]);
  }

  const LIST_RE = /^\s*([-*]|\d+\.)\s+/;
  const indentOf = (l) => l.match(/^\s*/)[0].length;

  function list(lines, i, base) {
    const ordered = /^\s*\d+\./.test(lines[i]);
    const first = ordered ? parseInt(lines[i], 10) : 1;
    const items = [];
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) {
        if (i + 1 < lines.length && LIST_RE.test(lines[i + 1]) && indentOf(lines[i + 1]) >= base) { i++; continue; }
        break;
      }
      const ind = indentOf(l);
      const m = l.match(/^\s*([-*]|\d+\.)\s+(.*)/);
      if (m && ind === base) { items.push({ text: m[2], sub: '' }); i++; continue; }
      if (m && ind > base && items.length) { const [h, ni] = list(lines, i, ind); items[items.length - 1].sub += h; i = ni; continue; }
      if (!m && ind > base && items.length) { items[items.length - 1].text += ' ' + l.trim(); i++; continue; }
      break;
    }
    const tag = ordered ? 'ol' : 'ul';
    return [`<${tag}${first > 1 ? ` start="${first}"` : ''}>${items.map((it) => `<li>${inline(it.text)}${it.sub}</li>`).join('')}</${tag}>`, i];
  }

  function md(src) {
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      let m;
      if (/^```/.test(l)) {
        const buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
        continue;
      }
      if ((m = l.match(/^:::(\w+)\s*(.*)$/))) {
        const buf = []; i++; let depth = 0;
        while (i < lines.length) {
          if (/^:::\w/.test(lines[i])) depth++;
          else if (lines[i].trim() === ':::') { if (depth === 0) break; depth--; }
          buf.push(lines[i++]);
        }
        i++;
        if (m[1] === 'fold') {
          out.push(`<details class="sol"><summary>${inline(m[2] || '펼치기')}</summary>${md(buf.join('\n'))}</details>`);
          continue;
        }
        const title = m[2] ? `<div class="box-title">${inline(m[2])}</div>` : '';
        out.push(`<div class="box box-${m[1]}">${title}${md(buf.join('\n'))}</div>`);
        continue;
      }
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) {
        const lv = Math.min(m[1].length + 2, 6);
        out.push(`<h${lv}>${inline(m[2])}</h${lv}>`); i++; continue;
      }
      if (/^\s*(---|\*\*\*)\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^\$\$\s*$/.test(l)) {
        const buf = []; i++;
        while (i < lines.length && !/^\$\$\s*$/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<div class="math">${esc('$$' + buf.join('\n') + '$$')}</div>`);
        continue;
      }
      if (/^\s*\|/.test(l)) {
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(rows[0]);
        let body = rows.slice(1);
        if (body[0] && /^[\s|:-]+$/.test(body[0])) body = body.slice(1);
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' + body.map((r) => '<tr>' + cells(r).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table></div>');
        continue;
      }
      if (/^>\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        out.push(`<blockquote>${md(buf.join('\n'))}</blockquote>`);
        continue;
      }
      if (LIST_RE.test(l)) { const [h, ni] = list(lines, i, indentOf(l)); out.push(h); i = ni; continue; }
      if (!l.trim()) { i++; continue; }
      const buf = [];
      while (i < lines.length && lines[i].trim() &&
        !/^(#{1,4}\s|```|:::|\s*\||>|\$\$\s*$|\s*(---|\*\*\*)\s*$)/.test(lines[i]) && !LIST_RE.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join('\n')).replace(/\n/g, ' ')}</p>`);
    }
    return out.join('\n');
  }

  function typeset(el) {
    if (window.renderMathInElement) {
      window.renderMathInElement(el, {
        delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
        throwOnError: false, ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
      });
    }
  }

  // ---------- 날짜 ----------
  const kstNow = () => new Date(Date.now() + 9 * 3600e3);              // UTC 필드에 KST 값
  const kstToday = () => kstNow().toISOString().slice(0, 10);
  const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400e3);
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  function fmtDate(iso) {
    const d = new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z'));
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`;
  }
  function dday(subj) {
    const d = dayDiff(subj.exam.start.slice(0, 10), kstToday());
    if (d > 0) return { label: `D-${d}`, cls: d <= 3 ? 'soon' : '' };
    if (d === 0) return { label: Date.now() > Date.parse(subj.exam.end) ? '시험 끝' : 'D-Day', cls: 'today' };
    return { label: '시험 끝', cls: 'done' };
  }

  // ---------- 진도 계산 ----------
  function stats(subj) {
    const lec = load(KEY_LEC);
    const qs = load(KEY_QUIZ);
    const done = subj.lectures.filter((l) => lec[`${subj.id}/${l.id}`]).length;
    let solved = 0, wrong = 0;
    for (const q of subj.quiz) {
      const s = qs[`${subj.id}/${q.id}`];
      if (s) { solved++; if (s.n > 0 && !s.cleared) wrong++; }
    }
    return { done, total: subj.lectures.length, solved, qtotal: subj.quiz.length, wrong };
  }

  // ---------- 화면 ----------
  function shell(inner, title) {
    const subs = DATA.subjects.map((s) => `<a href="#/s/${s.id}">${esc(s.short || s.name)}</a>`).join('');
    $('#app').innerHTML = `
      <header class="top">
        <a class="brand" href="#/">📚 ${esc(DATA.title)}</a>
        <nav class="subnav">${subs}</nav>
        <button class="btn btn-ghost" id="lock-btn" title="잠그기">🔒</button>
      </header>
      <main class="wrap">${inner}</main>`;
    $('#lock-btn').onclick = () => { localStorage.removeItem(KEY_PW); location.reload(); };
    document.title = title ? `${title} · Study` : 'Study';
    typeset($('#app'));
    window.scrollTo(0, 0);
  }

  function renderHome() {
    const today = kstToday();
    const subs = [...DATA.subjects].sort((a, b) => a.exam.start.localeCompare(b.exam.start));
    const next = subs.find((s) => Date.parse(s.exam.end) > Date.now());
    const cards = subs.map((s) => {
      const d = dday(s), st = stats(s);
      const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
      return `<a class="card subj ${d.cls}" href="#/s/${s.id}" style="--c:${s.color}">
        <div class="subj-top"><span class="dday">${d.label}</span><span class="when">${fmtDate(s.exam.start)} ${s.exam.start.slice(11, 16)}</span></div>
        <div class="subj-name">${esc(s.name)}</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="subj-meta">강의 ${st.done}/${st.total} · 문제 ${st.solved}/${st.qtotal}${st.wrong ? ` · <b class="bad">오답 ${st.wrong}</b>` : ''}</div>
        ${s.status ? `<div class="pill">${esc(s.status)}</div>` : ''}
      </a>`;
    }).join('');
    const todayPlan = (DATA.schedule || []).find((d) => d.date === today);
    const planHtml = (day) => `<ul class="plan">${day.tasks.map((t) => {
      const s = DATA.subjects.find((x) => x.id === t.subject);
      return `<li><span class="tag" style="--c:${s ? s.color : '#888'}">${esc(s ? (s.short || s.name) : t.subject)}</span>${inline(t.text)}</li>`;
    }).join('')}</ul>`;
    const allPlan = (DATA.schedule || []).map((d) => `
      <div class="plan-day ${d.date === today ? 'is-today' : ''} ${d.date < today ? 'is-past' : ''}">
        <div class="plan-date">${fmtDate(d.date)}${d.note ? ` <span class="muted">${esc(d.note)}</span>` : ''}</div>${planHtml(d)}
      </div>`).join('');
    shell(`
      <section class="hero">
        <h1>기말고사 대비</h1>
        <p class="muted">오늘 ${fmtDate(today)} · ${next ? `다음 시험: <b>${esc(next.name)}</b> <span id="countdown"></span>` : '모든 시험이 끝났어요 🎉'}</p>
      </section>
      <section class="grid">${cards}</section>
      <section class="panel">
        <h2>오늘 할 일</h2>
        ${todayPlan ? planHtml(todayPlan) : '<p class="muted">오늘 계획이 없습니다.</p>'}
        <details class="all-plan"><summary>전체 공부 일정 보기</summary>${allPlan}</details>
      </section>`);
    if (next) {
      const tick = () => {
        const el = $('#countdown'); if (!el) return clearInterval(timer);
        const ms = Date.parse(next.exam.start) - Date.now();
        if (ms <= 0) { el.textContent = '(진행 중)'; return; }
        const d = Math.floor(ms / 86400e3), h = Math.floor(ms / 3600e3) % 24, m = Math.floor(ms / 60e3) % 60;
        el.textContent = `까지 ${d}일 ${h}시간 ${m}분`;
      };
      clearInterval(timer); tick(); timer = setInterval(tick, 30000);
    }
  }

  const TABS = [
    ['overview', '개요·공부법'], ['lectures', '강의 요약'], ['assignments', '과제 풀이'], ['textbook', '교재 연습문제'],
    ['quiz', '연습문제'], ['wrong', '오답노트'],
  ];

  function renderSubject(id, tab) {
    const s = DATA.subjects.find((x) => x.id === id);
    if (!s) return renderHome();
    const book = s.textbook || [];
    const shown = TABS.filter(([k]) => k !== 'textbook' || book.length);
    tab = shown.some(([k]) => k === tab) ? tab : 'overview';
    const d = dday(s), st = stats(s);
    const tabs = shown.map(([k, label]) =>
      `<a class="tab ${k === tab ? 'on' : ''}" href="#/s/${s.id}/${k}">${label}${k === 'wrong' && st.wrong ? ` <b class="count">${st.wrong}</b>` : ''}</a>`).join('');
    let body = '';
    if (tab === 'overview') body = `<article class="prose">${md(s.overview)}</article>`;
    if (tab === 'lectures') body = lecturesView(s);
    if (tab === 'assignments') body = s.assignments.length
      ? s.assignments.map((a) => `<details class="card fold"><summary>${esc(a.title)}</summary><div class="prose">${md(a.body)}</div></details>`).join('')
      : '<p class="muted">아직 정리된 과제가 없습니다.</p>';
    if (tab === 'textbook') body = book.map((c) =>
      `<details class="card fold chapter"><summary>${esc(c.title)}</summary><div class="prose">${md(c.body)}</div></details>`).join('');
    if (tab === 'quiz') body = quizView(s);
    if (tab === 'wrong') body = wrongView(s);
    shell(`
      <section class="subj-head" style="--c:${s.color}">
        <div><h1>${esc(s.name)}</h1>
        <p class="muted">시험 ${fmtDate(s.exam.start)} ${s.exam.start.slice(11, 16)}–${s.exam.end.slice(11, 16)}${s.exam.note ? ` · ${esc(s.exam.note)}` : ''}</p></div>
        <span class="dday big ${d.cls}">${d.label}</span>
      </section>
      <nav class="tabs">${tabs}</nav>
      <section id="tab-body">${body}</section>`, s.name);
    if (tab === 'lectures') bindLectures(s);
    if (tab === 'quiz') bindQuiz(s, false);
    if (tab === 'wrong') bindQuiz(s, true);
  }

  // ----- 강의 -----
  function lecturesView(s) {
    if (!s.lectures.length) return '<p class="muted">아직 정리된 강의가 없습니다.</p>';
    const lec = load(KEY_LEC);
    return `<div class="toolbar"><label class="check"><input type="checkbox" id="easy-all"> 🔰 모든 강의 쉬운 설명 보기</label></div>` +
      s.lectures.map((l) => {
        const k = `${s.id}/${l.id}`;
        const hasEasy = /^:::easy/m.test(l.body);
        return `<details class="card fold lecture" data-k="${esc(k)}">
          <summary><span class="lec-title">${esc(l.title)}</span>${lec[k] ? '<span class="done-mark">✓</span>' : ''}</summary>
          <div class="lec-actions">
            ${hasEasy ? '<button class="btn btn-soft easy-btn" type="button">🔰 어려워요 → 쉬운 설명</button>' : ''}
            <label class="check"><input type="checkbox" class="done-cb" ${lec[k] ? 'checked' : ''}> 다 봤어요</label>
          </div>
          <div class="prose">${md(l.body)}</div>
        </details>`;
      }).join('');
  }

  function bindLectures() {
    $('#easy-all')?.addEventListener('change', (e) => {
      $$('.lecture').forEach((el) => el.classList.toggle('easy-on', e.target.checked));
    });
    $$('.lecture').forEach((el) => {
      $('.easy-btn', el)?.addEventListener('click', () => el.classList.toggle('easy-on'));
      $('.done-cb', el).addEventListener('change', (e) => {
        const lec = load(KEY_LEC);
        if (e.target.checked) lec[el.dataset.k] = Date.now(); else delete lec[el.dataset.k];
        save(KEY_LEC, lec);
        const sum = $('summary', el);
        $('.done-mark', sum)?.remove();
        if (e.target.checked) sum.insertAdjacentHTML('beforeend', '<span class="done-mark">✓</span>');
      });
    });
  }

  // ----- 문제 -----
  const TYPE_LABEL = { mc: '객관식', ox: 'O/X', blank: '빈칸', short: '서술형' };
  const norm = (x) => String(x).toLowerCase().replace(/\s+/g, '').replace(/[.,'"`]/g, '');

  function qCard(s, q, st) {
    const k = `${s.id}/${q.id}`;
    const lec = s.lectures.find((l) => l.id === q.lec);
    const badge = st && st.n > 0 ? `<span class="pill bad">틀린 적 ${st.n}회${st.cleared ? ' · 해결' : ''}</span>` : (st ? '<span class="pill good">맞힘</span>' : '');
    let input = '';
    if (q.type === 'mc') input = `<div class="choices">${q.choices.map((c, i) =>
      `<button class="choice" type="button" data-i="${i}"><b>${'①②③④⑤⑥'[i]}</b> ${inline(c)}</button>`).join('')}</div>`;
    if (q.type === 'ox') input = `<div class="choices ox"><button class="choice" type="button" data-v="O">O</button><button class="choice" type="button" data-v="X">X</button></div>`;
    if (q.type === 'blank') input = `<div class="blank"><input type="text" placeholder="답 입력" autocomplete="off"><button class="btn btn-primary check-btn" type="button">확인</button></div>`;
    if (q.type === 'short') input = `<textarea rows="4" placeholder="답을 써 보세요 (코드/서술)"></textarea>
      <button class="btn btn-primary reveal-btn" type="button">모범답안 보기</button>`;
    return `<div class="card q" data-k="${esc(k)}" data-id="${esc(q.id)}">
      <div class="q-head"><span class="pill">${TYPE_LABEL[q.type] || q.type}</span>${lec ? `<span class="muted small">${esc(lec.title)}</span>` : ''}${badge}</div>
      <div class="q-text prose">${md(q.q)}</div>
      ${input}
      <div class="q-result" hidden></div>
    </div>`;
  }

  function quizView(s) {
    if (!s.quiz.length) return '<p class="muted">아직 문제가 없습니다.</p>';
    const qs = load(KEY_QUIZ);
    const lecOpts = s.lectures.filter((l) => s.quiz.some((q) => q.lec === l.id))
      .map((l) => `<option value="${esc(l.id)}">${esc(l.title)}</option>`).join('');
    return `<div class="toolbar">
        <select id="f-lec"><option value="">전체 강의</option>${lecOpts}</select>
        <select id="f-type"><option value="">전체 유형</option>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="f-new"> 안 푼 문제만</label>
        <button class="btn btn-soft" id="shuffle" type="button">🔀 섞기</button>
        <span class="muted small" id="q-count"></span>
      </div>
      <div id="q-list">${s.quiz.map((q) => qCard(s, q, qs[`${s.id}/${q.id}`])).join('')}</div>`;
  }

  function wrongView(s) {
    const qs = load(KEY_QUIZ);
    const list = s.quiz.filter((q) => { const st = qs[`${s.id}/${q.id}`]; return st && st.n > 0 && !st.cleared; });
    const cleared = s.quiz.filter((q) => { const st = qs[`${s.id}/${q.id}`]; return st && st.cleared; });
    return `<div class="toolbar"><span class="muted">다시 풀어서 맞히면 '해결'로 빠집니다.</span>
        <button class="btn btn-ghost small" id="reset-quiz" type="button">이 과목 기록 초기화</button></div>
      ${list.length ? `<div id="q-list">${list.map((q) => qCard(s, q, qs[`${s.id}/${q.id}`])).join('')}</div>`
        : '<p class="muted">남은 오답이 없습니다 👍</p>'}
      ${cleared.length ? `<details class="card fold"><summary>해결한 문제 ${cleared.length}개</summary>
        ${cleared.map((q) => qCard(s, q, qs[`${s.id}/${q.id}`])).join('')}</details>` : ''}`;
  }

  function record(k, correct) {
    const qs = load(KEY_QUIZ);
    const prev = qs[k] || { n: 0 };
    const n = prev.n + (correct ? 0 : 1);
    qs[k] = { c: correct, n, cleared: correct ? n > 0 : false, t: Date.now() };
    save(KEY_QUIZ, qs);
  }

  function showResult(card, q, correct, selfGraded) {
    const r = $('.q-result', card);
    const ans = q.type === 'mc' ? `${'①②③④⑤⑥'[q.answer]} ${q.choices[q.answer]}`
      : Array.isArray(q.answer) ? q.answer[0] : q.answer;
    r.hidden = false;
    r.className = `q-result ${selfGraded ? 'neutral' : correct ? 'good' : 'bad'}`;
    r.innerHTML = (selfGraded ? '' : `<div class="verdict">${correct ? '⭕ 정답!' : '❌ 오답'}</div>`) +
      (q.type === 'short' ? `<div class="prose">${md(q.answer)}</div>` : `<div class="answer">정답: ${inline(String(ans))}</div>`) +
      (q.explain ? `<div class="prose explain">${md(q.explain)}</div>` : '');
    typeset(r);
  }

  function bindQuiz(s, isWrong) {
    $('#reset-quiz')?.addEventListener('click', () => {
      if (!confirm(`${s.name}의 문제 풀이 기록을 모두 지울까요?`)) return;
      const qs = load(KEY_QUIZ);
      for (const k of Object.keys(qs)) if (k.startsWith(s.id + '/')) delete qs[k];
      save(KEY_QUIZ, qs);
      renderSubject(s.id, 'wrong');
    });
    $$('.q').forEach((card) => {
      const q = s.quiz.find((x) => x.id === card.dataset.id);
      const k = card.dataset.k;
      const lockChoices = () => $$('.choice', card).forEach((b) => (b.disabled = true));
      $$('.choice', card).forEach((b) => b.addEventListener('click', () => {
        const correct = q.type === 'mc' ? +b.dataset.i === q.answer : b.dataset.v === q.answer;
        lockChoices();
        b.classList.add(correct ? 'right' : 'wrong');
        if (!correct) $$('.choice', card).find((x) => (q.type === 'mc' ? +x.dataset.i === q.answer : x.dataset.v === q.answer))?.classList.add('right');
        record(k, correct); showResult(card, q, correct);
      }));
      const inp = $('.blank input', card);
      const check = () => {
        if (!inp.value.trim()) return;
        const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
        const correct = answers.some((a) => norm(a) === norm(inp.value));
        inp.disabled = true; $('.check-btn', card).disabled = true;
        inp.classList.add(correct ? 'right' : 'wrong');
        record(k, correct); showResult(card, q, correct);
      };
      $('.check-btn', card)?.addEventListener('click', check);
      inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      $('.reveal-btn', card)?.addEventListener('click', (e) => {
        e.target.remove();
        showResult(card, q, null, true);
        const g = document.createElement('div');
        g.className = 'self-grade';
        g.innerHTML = '<span class="muted">내 답은?</span><button class="btn btn-good" type="button">맞았어요</button><button class="btn btn-bad" type="button">틀렸어요</button>';
        $('.q-result', card).append(g);
        $$('button', g).forEach((b, i) => b.addEventListener('click', () => {
          record(k, i === 0);
          g.innerHTML = i === 0 ? '<span class="good-text">⭕ 맞음으로 기록</span>' : '<span class="bad-text">❌ 오답노트에 추가</span>';
        }));
      });
    });
    if (isWrong) return;
    const apply = () => {
      const fl = $('#f-lec').value, ft = $('#f-type').value, fn = $('#f-new').checked;
      const qs = load(KEY_QUIZ);
      let n = 0;
      $$('#q-list > .q').forEach((card) => {
        const q = s.quiz.find((x) => x.id === card.dataset.id);
        const show = (!fl || q.lec === fl) && (!ft || q.type === ft) && (!fn || !qs[card.dataset.k]);
        card.hidden = !show; if (show) n++;
      });
      $('#q-count').textContent = `${n}문제`;
    };
    ['#f-lec', '#f-type', '#f-new'].forEach((sel) => $(sel).addEventListener('change', apply));
    $('#shuffle').addEventListener('click', () => {
      const box = $('#q-list');
      const cards = $$('.q', box);
      for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
      cards.forEach((c) => box.append(c));
    });
    apply();
  }

  // ---------- 라우팅 ----------
  function route() {
    if (!DATA) return;
    clearInterval(timer);
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (parts[0] === 's' && parts[1]) renderSubject(parts[1], parts[2]);
    else renderHome();
  }
  window.addEventListener('hashchange', route);

  // ---------- 시작 ----------
  $('#lock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const st = $('#lock-status');
    const btn = $('button', e.target);
    st.textContent = '여는 중…'; btn.disabled = true;
    try { await unlock($('#pw').value, $('#remember').checked); }
    catch (err) { st.textContent = err.message; btn.disabled = false; }
  });
  const saved = localStorage.getItem(KEY_PW);
  if (saved) {
    $('#lock-status').textContent = '여는 중…';
    unlock(saved, true).catch(() => { localStorage.removeItem(KEY_PW); $('#lock-status').textContent = ''; });
  }
})();
