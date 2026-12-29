/* 소설 책상 — 화면
   흐름: 암호 문장으로 들어감 → 세 칸(배경·등장인물·첫 시작)만 적고 시작 (한 줄만 적고 ✨로 채워도 됨) → 엔터로 이어 쓰기, ⏩로 여러 번 계속 쓰기.
   글은 쓰는 대로 바로 보이고, 본문은 눌러서 바로 고친다. 글쓰기 규칙은 style.js, 인물 카드 나누기는 cast.js, 그림은 draw.js.
   AI 키는 서버에만 있고, 이 화면은 서버(/api/…)하고만 이야기한다. */
(function () {
  'use strict';
  const K = window.K, Boss = window.Boss, Draw = window.Draw, Style = window.Style, Cast = window.Cast;
  if (!K || !Boss || !Draw || !Style || !Cast) { // 막 새 버전이 올라가는 중이라 파일 하나가 아직 없을 때: 조금 뒤 다시 연다
    document.getElementById('lockMsg').textContent = '새 버전을 받는 중이야. 잠깐만…';
    setTimeout(() => location.reload(), 3000);
    return;
  }
  const $ = K.$, $$ = K.$$, esc = K.esc;

  /* ───────── 설정값 ───────── */
  const NAME = { deepseek: '딥시크', novelai: '노벨AI', gemini: '제미나이', grok: '그록' };
  const KEYNAME = { deepseek: 'DEEPSEEK_KEY', novelai: 'NOVELAI_KEY', gemini: 'GEMINI_KEY', grok: 'XAI_KEY' };
  const DEEPSEEK = 'deepseek-flash';
  // AI에게 한 번에 보여 줄 글자 수 (배경·등장인물·기억·최근 내용 합계). 넘으면 앞부분을 줄거리로 접는다.
  // 딥시크는 100만 토큰까지 읽지만, 오래 쉬었다 이어 쓸 때 값이 뛰지 않게 20만 자로 둔다.
  // 노벨AI GLM은 한글 1.1자 ≈ 1토큰. 구독 등급마다 기억 공간이 달라서, 넘친다는 답이 오면 스스로 줄인다.
  const BUDGET = { deepseek: 200000, novelai: 22000, gemini: 240000, grok: 150000 };
  try { const b = +localStorage.getItem('sd_budget_novelai'); if (b >= 3000) BUDGET.novelai = b; } catch (e) { }
  const SUM_MAX = { deepseek: 20000, novelai: 3000, gemini: 20000, grok: 15000 }; // 지난 줄거리가 이보다 길면 다시 압축
  const SUM_CHUNK = { deepseek: 50000, novelai: 7000, gemini: 60000, grok: 40000 }; // 한 번에 줄거리로 접는 최대 분량
  const ctxError = () => Object.assign(new Error('노벨AI 기억 공간이 넘쳤어.'), { code: 'ctx' });
  const TEMP_DEF = 0.75; // 딥시크로 재 보니 0.7~0.8에서 말이 제일 자연스럽다 (1.0이면 어색한 낱말이 섞임)
  const TURNS_MAX = 40;
  // ✨ 한 줄 → 세 칸
  const FILL_SYS = [
    '너는 소설의 첫 설정을 짜 주는 작가야. 사용자의 한 줄 아이디어를 재미있는 이야기의 시작으로 바꿔 줘.',
    '아래 모양 그대로, 빠짐없이, 다른 말 없이 써.',
    '',
    '[제목]',
    '짧은 제목 하나 (12자 안)',
    '[배경]',
    '600자 안팎. 어떤 세계인지, 지금 무슨 일이 벌어지고 있는지, 주인공이 왜 그냥 돌아설 수 없는지, 이 세계만의 구체적인 규칙 두세 가지, 분위기.',
    '[등장인물]',
    "주인공부터 3~4명. 한 사람에 한 문단, 꼭 '이름: 설명' 모양으로 200자 안팎. 설명에는 나이, 하는 일, 한눈에 들어오는 생김새, 성격, 바라는 것, 숨기는 것. 문단 끝에 말투: 그 사람다운 대사 예시 두 개.",
    '[첫 시작]',
    '200자 안팎. 소설의 첫 장면. 첫 문장부터 이상한 점이나 사건이 보이고, 주인공이 바로 무언가 해야 하는 순간에서 끊어.',
    '',
    '지킬 것:',
    '- 아이디어에 나온 이름·설정·관계는 그대로 써. 나머지는 뻔하지 않게 지어내.',
    '- 인물끼리 바라는 것이 서로 부딪히게 해.',
    '- 설명조 말고 구체적인 물건·장소·버릇으로 써. 대사는 진짜 사람이 하는 말처럼.',
    '- 따로 말이 없으면 등장인물은 모두 20살이 넘은 어른이야. 누구나 읽을 수 있는 이야기로 써.',
    '- 한글로만 써. 별표나 샵 같은 꾸밈 기호는 쓰지 마.',
  ].join('\n');

  // 🎨 마지막 장면 → 노벨AI 그림 태그 (누구나 볼 수 있는 그림만)
  const PIC_SYS = [
    'You turn one moment of a Korean story into ONE illustration prompt for NovelAI Diffusion V4.5 (an anime illustration model). Return ONLY one JSON object:',
    '{"furry":false,"landscape":true,"scene":"","people":[{"name":"","look":"","now":"","x":0.5}],"avoid":"","caption":""}',
    '- Draw what is happening at the very END of the story text, as a single third-person picture like a still from an animated film.',
    '- scene, look, now and avoid are comma-separated English Danbooru-style tags (e621-style species tags for animal people). No sentences, no Korean.',
    '- people: the 0 to 3 people who are really in this moment, from left to right. "name" exactly as in the character notes.',
    '- look: fixed appearance only. Start with "girl", "boy" or "other", then "adult", the species for animal people (e.g. "anthro, gray fox"), hair or fur color, eye color, hairstyle, build, usual clothes and accessories. 8 to 20 tags. Follow the character notes and fill the gaps with something fitting.',
    '- When known_looks has this person, copy that look unchanged, even if it differs from the notes.',
    '- now: expression, pose, action, and clothes only when they differ from the usual ones. 3 to 10 tags.',
    '- x: horizontal position between 0.1 and 0.9.',
    '- scene: the number of people first ("1girl, 1boy", "solo", or "no humans" when nobody is there), then camera and framing, place, key objects, time of day, lighting, weather, mood. 10 to 25 tags.',
    '- furry: true when anyone in the picture is an animal person.',
    '- The picture is for a general audience: everyone is clothed, nothing sexual, no gore. If the moment is intimate or violent, show faces, hands, silhouettes or the place instead.',
    '- landscape: true for places or two or more people, false for a close moment with one person.',
    '- avoid: things that must not appear, or "".',
    '- caption: a short Korean caption, at most 20 characters.',
    '- When a redraw request is given, follow it and keep the rest of the previous prompt.',
  ].join('\n');

  // 🖼️ 인물 설명 → 생김새 태그 (메인 프롬프트가 비어 있을 때)
  const LOOK_SYS = [
    'You turn one character note of a Korean story into the fixed appearance of that character, as tags for NovelAI Diffusion V4.5 (an anime illustration model). Return ONLY one JSON object: {"look":""}',
    '- look: comma-separated English Danbooru-style tags (e621-style species tags for animal people). No sentences, no Korean.',
    '- Start with "girl", "boy" or "other", then "adult", the species for animal people (e.g. "anthro, gray fox"), hair or fur color, eye color, hairstyle, build, usual clothes and accessories. 8 to 20 tags.',
    '- Follow the note and fill the gaps with something fitting. Appearance only: no pose, expression, place or mood.',
    '- For a general audience: fully clothed, nothing sexual.',
  ].join('\n');

  /* ───────── 상태 ───────── */
  let pass = '', provs = [], novelaiModel = 'glm-4-6';
  let list = []; // 서버에 있는 이야기 목록 [{id,title,updated,len}]
  let S = null; // 지금 이야기
  let busy = false, ctrl = null, busyTimer = null;
  let dirty = false, saving = false, saveTimer = null, savedOnce = false;
  let writing = false; // 이야기를 쓰는 중 (세 칸 채우기·정리하기는 빼고)
  let live = null; // 쓰는 대로 보여 주는 중 {goal, shown, done, raf}
  let editing = false, touched = false, viewTimer = null; // 본문을 눌러 고치는 중
  let drawing = null; // 그리는 중인 장면 {id, at, t0, ctrl}
  let W = Style.fix(K.loadJSON('sd_write', {})); // 글쓰기 설정 (모든 이야기에 똑같이)
  let auto = null; // 계속 쓰는 중 {i 지금 차례, n 모두 몇 번, next 다음 차례에 넣을 말, stop}
  let castText = false, castRaw = false; // 등장인물을 글로 보는 중 / 글을 고쳐서 카드를 다시 나눠야 함
  let tokenTable = null;
  const noStream = new Set(); // 쓰는 대로 보내 주지 못하는 AI (이번 접속 동안)
  const noEffort = new Set(); // 생각 길이를 못 줄이는 그록 모델
  const models = K.loadJSON('sd_models', {}); // 자동으로 고른 모델 {gemini, grok}
  const modelLists = {};

  const st = {
    get(k) { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v, keep) { try { (keep ? localStorage : sessionStorage).setItem(k, v); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) { } },
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => Date.now();
  const n = (x) => Number(x || 0).toLocaleString('ko-KR');

  function blank() {
    const def = K.loadJSON('sd_ai_default', {});
    // 전에 고른 AI로 시작하되, 그 뒤에 새로 연결한 AI(딥시크)가 있으면 그걸로
    const known = Array.isArray(def.seen) ? def.seen : ['novelai', 'gemini', 'grok'];
    const prov = provs.find((p) => !known.includes(p)) || (provs.includes(def.provider) ? def.provider : provs[0] || 'novelai');
    let k = 1;
    while (list.some((s) => s.title === '새 이야기 ' + k)) k++;
    return {
      v: 1, id: newId(), title: '새 이야기 ' + k,
      idea: '', setting: '', chars: '', cast: [], start: '', style: '', notes: '', summary: '', sumUpTo: 0, story: '', turns: [], pics: [], look: '',
      ai: { provider: prov, model: '', len: W.len, temp: def.temp || TEMP_DEF },
      updated: now(),
    };
  }
  function fix(s) {
    const b = blank();
    s = Object.assign(b, s || {});
    s.ai = Object.assign(blank().ai, s.ai || {});
    for (const k of ['idea', 'setting', 'chars', 'start', 'style', 'notes', 'summary', 'story', 'look']) if (typeof s[k] !== 'string') s[k] = '';
    if (!Array.isArray(s.turns)) s.turns = [];
    if (!Array.isArray(s.pics)) s.pics = [];
    s.cast = (Array.isArray(s.cast) ? s.cast : []).filter((c) => c && typeof c === 'object').map(Cast.card);
    // 카드가 없던 때의 이야기거나, 예전 화면에서 글만 고쳤으면 글을 보고 다시 나눈다 (글은 그대로 둔다)
    if (s.chars.trim() !== Cast.text(s.cast)) s.cast = Cast.merge(s.cast.length ? s.cast : looksToCards(s), Cast.split(s.chars));
    s.sumUpTo = K.clamp(+s.sumUpTo || 0, 0, s.story.length);
    return s;
  }

  // 전에 그림을 그리며 정해 둔 생김새 태그(이름 → 태그)를 카드의 메인 프롬프트로
  function looksToCards(s) {
    const m = s.looks && s.looks.src === s.chars && s.looks.map || {}, d = new Map(Cast.split(s.chars).map((c) => [c.name, c.desc]));
    return Object.keys(m).map((name) => Cast.card({ name, prompt: m[name], pa: d.get(name) || ' ' }));
  }

  /* ───────── 서버 ───────── */
  async function call(path, opts) {
    opts = opts || {};
    const headers = Object.assign({ 'x-pass': encodeURIComponent(pass) }, opts.headers || {});
    let res;
    try {
      res = await fetch(path, Object.assign({}, opts, { headers }));
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw again(new Error('서버에 연결하지 못했어. 인터넷 연결을 확인해 줘.'));
    }
    if (res.status === 401 && !res.headers.get('x-upstream')) {
      const d = await res.clone().json().catch(() => ({}));
      lockScreen(d.error || '암호 문장을 다시 넣어 줘.');
      throw new Error(d.error || '암호 문장이 틀렸어.');
    }
    return res;
  }
  const again = (e) => Object.assign(e, { again: true }); // 잠깐 문제라서 다시 해 볼 만한 오류
  async function errorOf(res, p) {
    const raw = await res.text().catch(() => '');
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { }
    const msg = (d && (d.error && (d.error.message || d.error) || d.detail || d.message)) || raw.slice(0, 200);
    const detail = typeof msg === 'string' ? msg.replace(/\s+/g, ' ').slice(0, 220) : '';
    if (!res.headers.get('x-upstream')) return new Error(detail || ('서버 오류 (' + res.status + ')'));
    const who = NAME[p] || 'AI';
    const s = res.status;
    let m;
    if (s === 401) m = who + ' 키가 틀렸어. 클라우드플레어 설정의 ' + KEYNAME[p] + '를 확인해 줘.';
    else if (s === 402) m = p === 'deepseek' ? '딥시크에 충전한 돈이 없어. platform.deepseek.com의 Top Up에서 충전해 줘.' : who + ' 구독이 끝났거나 결제가 필요해.';
    else if (s === 403) m = who + '에서 막혔어. 구독 등급에서 못 쓰는 모델이거나 키 권한 문제야.';
    else if (s === 404) m = who + '에 그 모델이 없어. AI 설정에서 모델 칸을 비워 두면 자동으로 골라.';
    else if (s === 429) m = who + ' 쪽에서 너무 자주 불렀대. 잠깐 쉬었다가 다시 해 줘.';
    else if (s >= 500) m = who + ' 서버가 잠깐 문제가 있어. 조금 뒤에 다시 해 줘.';
    else m = who + ' 오류 (' + s + ')';
    const err = new Error(m + (detail ? ' — ' + detail : ''));
    return s === 429 || s >= 500 ? again(err) : err;
  }

  /* ───────── 잠금 화면 ───────── */
  function lockScreen(msg) {
    pass = '';
    st.del('sd_pass');
    $('#app').hidden = true;
    $('#lock').hidden = false;
    $('#lockMsg').textContent = msg || '';
    $('#lockMsg').className = 'lockmsg';
    setTimeout(() => $('#lockPass').focus(), 50);
  }
  async function login(p, remember, silent) {
    const msg = $('#lockMsg');
    if (!silent) { msg.textContent = '확인하는 중…'; msg.className = 'lockmsg ok'; }
    let res, d;
    try {
      res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pass: p }) });
      d = await res.json().catch(() => ({}));
    } catch (e) {
      msg.textContent = '서버에 연결하지 못했어. 인터넷 연결을 확인해 줘.'; msg.className = 'lockmsg';
      return false;
    }
    if (!res.ok) {
      msg.textContent = d.error || ('들어가지 못했어 (' + res.status + ')'); msg.className = 'lockmsg';
      if (silent) st.del('sd_pass');
      return false;
    }
    pass = p;
    provs = d.providers || [];
    novelaiModel = d.novelaiModel || 'glm-4-6';
    st.del('sd_pass');
    st.set('sd_pass', p, remember);
    $('#lockPass').value = '';
    $('#lock').hidden = true;
    $('#app').hidden = false;
    await start();
    return true;
  }

  /* ───────── 시작·이야기 목록 ───────── */
  async function start() {
    fillProviders();
    await Promise.all([refreshList(), loadWrite()]);
    const last = st.get('sd_last');
    const pick = list.find((s) => s.id === last) || list[0];
    if (pick) await openStory(pick.id);
    else { S = blank(); render(); }
    await offerDeepseek();
  }
  // 딥시크 키를 처음 넣은 날 한 번만: 쓰던 이야기도 딥시크로 이어 쓸지 묻는다
  async function offerDeepseek() {
    if (!provs.includes('deepseek') || st.get('sd_ds_asked') || !S) return;
    st.set('sd_ds_asked', '1', true);
    if (S.ai.provider === 'deepseek') return;
    if (S.story.trim() && !(await K.confirm('딥시크가 연결됐어!<br>지금 이야기 <b>' + esc(S.title) + '</b>도 딥시크로 이어 쓸까?<br><small class="dim">새 이야기는 딥시크로 시작해. AI는 ⚙️ 더 보기에서 언제든 바꿀 수 있어.</small>', '응, 바꿀래', '아니, 그대로'))) return;
    S.ai.provider = 'deepseek'; S.ai.model = '';
    if (S.story.trim()) touch();
    render();
  }
  async function refreshList() {
    try {
      const res = await call('/api/stories');
      if (res.ok) list = await res.json();
    } catch (e) { }
    fillList();
  }
  function fillList() {
    const sel = $('#selStory');
    const items = list.slice();
    if (S && !items.some((s) => s.id === S.id)) items.unshift({ id: S.id, title: S.title, updated: S.updated, len: S.story.length });
    sel.innerHTML = items.map((s) => '<option value="' + esc(s.id) + '">' + esc((S && s.id === S.id ? S.title : s.title) || '제목 없음') + '</option>').join('');
    if (S) sel.value = S.id;
  }
  async function openStory(id) {
    if (busy) return;
    leaveView();
    await flush();
    try {
      const res = await call('/api/story?id=' + encodeURIComponent(id));
      if (!res.ok) throw await errorOf(res);
      S = fix(await res.json());
    } catch (e) {
      K.toast(esc(e.message), 'bad', 4000);
      if (!S) S = blank();
      fillList();
      return;
    }
    st.set('sd_last', S.id, true);
    dirty = false;
    render();
    scrollEnd(true);
  }
  async function newStory() {
    if (busy) return;
    leaveView();
    await flush();
    S = blank();
    dirty = false;
    render();
    closeSide();
    $('#paper').scrollTop = 0;
    if (innerWidth > 860) $('#sIdea').focus(); // 폰에서는 자판이 먼저 튀어나오지 않게
  }

  /* ───────── 저장 ───────── */
  function touch() {
    S.updated = now();
    dirty = true;
    setSave('저장 대기…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 1200);
  }
  async function save() {
    clearTimeout(saveTimer);
    if (!S || !dirty) return true;
    if (saving) { saveTimer = setTimeout(save, 700); return false; }
    saving = true;
    dirty = false;
    const snap = S;
    setSave('저장 중…');
    try {
      await putStory(snap);
      if (snap === S) st.set('sd_last', S.id, true); // 새로고침하면 방금 쓰던 이야기로
      if (snap === S && !dirty) setSave('저장됨 ✓');
      savedOnce = true;
      return true;
    } catch (e) {
      if (snap === S) { dirty = true; setSave('저장 실패, 다시 시도 중…', true); }
      saveTimer = setTimeout(save, 5000);
      return false;
    } finally {
      saving = false;
    }
  }
  async function putStory(s) {
    const res = await call('/api/story?id=' + s.id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent(s.title), 'x-updated': String(s.updated) }, body: JSON.stringify(s) });
    if (!res.ok) throw await errorOf(res);
    const i = list.findIndex((x) => x.id === s.id), meta = { id: s.id, title: s.title, updated: s.updated, len: s.story.length };
    if (i >= 0) list[i] = meta; else list.unshift(meta);
  }
  async function flush() {
    for (let i = 0; i < 20 && (dirty || saving); i++) {
      if (saving) await new Promise((r) => setTimeout(r, 150));
      else if (!(await save())) break;
    }
  }
  function setSave(t, bad) {
    const el = $('#saveState');
    el.textContent = t;
    el.className = 'save' + (bad ? ' bad' : '');
  }

  /* ───────── 화면 그리기 ───────── */
  // 옆 칸과 시작 화면에 같이 있는 칸
  const PAIR = { setting: ['#fSetting', '#sSetting'], start: ['#sStart'], idea: ['#sIdea'] };
  function setBox(key, v) {
    for (const q of PAIR[key]) { const el = $(q); if (el.value !== v) el.value = v; if (/^#s/.test(q)) grow(el); }
  }
  function grow(el) {
    if (el.tagName !== 'TEXTAREA' || $('#start').hidden) return;
    el.style.height = 'auto';
    el.style.height = Math.min(Math.round(innerHeight * 0.6), Math.max(el.scrollHeight + 2, 64)) + 'px';
  }
  function fillBoxes() {
    for (const k in PAIR) setBox(k, S[k]);
    showCast();
  }
  function render() {
    if (!S) return;
    castText = castRaw = false;
    editing = false;
    showMode();
    $('#fTitle').value = S.title;
    fillBoxes();
    $('#fStyle').value = S.style;
    $('#fNotes').value = S.notes;
    $('#fSummary').value = S.summary;
    $('#fLook').value = S.look;
    $('#fProv').value = provs.includes(S.ai.provider) ? S.ai.provider : (provs[0] || '');
    $('#fModel').value = S.ai.model || '';
    $('#fTemp').value = S.ai.temp;
    $('#tempVal').textContent = (+S.ai.temp).toFixed(2);
    if (S.style) $('#dStyle').open = true;
    if (S.notes) $('#dNotes').open = true;
    fillList();
    renderStory();
    status();
    sumInfo();
    setSave(savedOnce || list.some((s) => s.id === S.id) ? '저장됨 ✓' : '');
    fillModels();
    Boss.title();
  }
  // 아직 아무것도 안 쓴 이야기면 세 칸만 보여 준다
  function showMode() {
    const starting = !!S && !S.story.trim() && !writing;
    document.body.classList.toggle('starting', starting);
    $('#start').hidden = !starting;
    const home = $(starting ? '#startCast' : '#sideCast'), box = $('#castBox');
    if (box.parentElement !== home) { home.appendChild(box); fitCast(); }
    $('#storyView').hidden = starting;
    $('#keyWarn').hidden = provs.length > 0;
    $('#bDraw').hidden = !provs.includes('novelai');
  }

  /* ───────── 👥 등장인물 카드 ─────────
     글로 한꺼번에 적거나 붙여 넣으면 인물마다 카드로 나눈다. S.chars(글)는 늘 카드와 같은 내용이고, 글 AI는 이 글을 읽는다. */
  const canDraw = () => provs.includes('novelai');
  function showCast() {
    const text = castText || !S.cast.length;
    $('#castText').hidden = !text;
    $('#castList').hidden = text;
    if (text) { const el = $('#castText'); if (el.value !== S.chars) el.value = S.chars; }
    else {
      const id = S.id;
      $('#castList').innerHTML = S.cast.map(cardHtml).join('');
      for (const c of S.cast) if (c.ref) picUrl(id, c.ref.k).then((u) => { const im = $('#castList [data-id="' + c.id + '"] .sheet img'); if (im) im.src = u; }, () => { });
    }
    castTools();
    fitCast();
  }
  function cardHtml(c) {
    return '<div class="ccard" data-id="' + esc(c.id) + '">' +
      '<button type="button" class="sheet" title="레퍼런스 시트">' + (c.ref ? '<img alt="' + esc(c.name) + ' 시트">' : '🖼️<small>시트</small>') + '</button>' +
      '<div class="cf"><div class="cn"><input class="cname" maxlength="40" placeholder="이름" aria-label="이름" value="' + esc(c.name) + '"><button type="button" class="cx" title="이 인물 빼기" aria-label="이 인물 빼기">✕</button></div>' +
      '<textarea class="cdesc" rows="2" placeholder="나이, 하는 일, 성격, 말투, 관계" aria-label="설명">' + esc(c.desc) + '</textarea>' +
      '<label class="cl">🎨 메인 프롬프트</label><textarea class="cprompt" rows="1" spellcheck="false" placeholder="그림용 영어 태그. 비우면 AI가 채워" aria-label="메인 프롬프트">' + esc(c.prompt) + '</textarea></div></div>';
  }
  function castTools() {
    const b = $('#bCastText'), text = !$('#castText').hidden;
    b.hidden = text ? !S.chars.trim() : false;
    b.textContent = text ? '🃏 카드로 나누기' : '📋 글로 보기';
  }
  function fit(el, max) {
    el.style.height = 'auto';
    el.style.height = Math.min(max, el.scrollHeight + 2) + 'px';
  }
  function fitCast() {
    if (!S || $('#app').hidden) return;
    if (!$('#castText').hidden) fit($('#castText'), Math.round(innerHeight * 0.6));
    $$('#castList textarea').forEach((el) => fit(el, 260));
  }
  // 카드를 고쳤으면 글도 맞춘다
  function castChanged() {
    if (!castRaw) S.chars = Cast.text(S.cast);
    touch();
    status();
  }
  // 글을 카드로 나누기. 못 나누면(이름이 안 보이면) 글 그대로 두고 false
  function toCards() {
    const fresh = Cast.split(S.chars);
    castRaw = false;
    if (!fresh.length) { S.cast = []; return false; }
    S.cast = Cast.merge(S.cast, fresh);
    S.chars = Cast.text(S.cast);
    return true;
  }
  const cardOf = (el) => { const b = el.closest('.ccard'); return b && S && S.cast.find((c) => c.id === b.dataset.id); };
  function bindCast() {
    const box = $('#castList'), raw = $('#castText');
    raw.addEventListener('input', () => { if (!S) return; S.chars = raw.value; castRaw = true; touch(); status(); castTools(); fitCast(); });
    raw.addEventListener('paste', () => setTimeout(() => {
      if (!S || busy || Cast.split(raw.value).filter((c) => c.name).length < 2) return;
      castText = false; toCards(); showCast(); touch();
      K.toast('👥 인물 ' + S.cast.filter((c) => c.name).length + '명을 카드로 나눴어', 'good', 2200);
    }, 0));
    box.addEventListener('input', (e) => {
      const c = cardOf(e.target), t = e.target;
      if (!c) return;
      if (t.classList.contains('cname')) { c.name = t.value; castChanged(); }
      else if (t.classList.contains('cdesc')) { c.desc = t.value; castChanged(); }
      else if (t.classList.contains('cprompt')) { c.prompt = t.value.replace(/\n/g, ' '); c.pa = ''; castChanged(); }
      if (t.tagName === 'TEXTAREA') fit(t, 260);
    });
    box.addEventListener('click', async (e) => {
      const c = cardOf(e.target);
      if (!c) return;
      if (e.target.closest('.sheet')) return openSheet(c);
      if (!e.target.closest('.cx')) return;
      if ((c.desc.trim() || c.ref) && !(await K.confirm('<b>' + esc(c.name || '이 인물') + '</b> 카드를 뺄까?', '빼기', '취소'))) return;
      if (c.ref) dropPic(S.id, c.ref.k);
      S.cast = S.cast.filter((x) => x !== c);
      castChanged(); showCast();
    });
    $('#bCastAdd').addEventListener('click', () => {
      if (!S) return;
      if (castRaw || !S.cast.length) toCards();
      if (!S.cast.length && S.chars.trim()) S.cast = [Cast.card({ desc: S.chars.trim() })]; // 이름을 못 찾은 글은 첫 카드로
      const c = Cast.card({});
      S.cast.push(c); castText = false;
      castChanged(); showCast();
      const el = $('#castList [data-id="' + c.id + '"] .cname');
      el.scrollIntoView({ block: 'nearest' }); el.focus();
    });
    $('#bCastText').addEventListener('click', () => {
      if (!S) return;
      if (!$('#castText').hidden) {
        if (!toCards()) { K.toast("이름을 못 찾았어. '서진: 28세, 신입 배달원'처럼 이름 뒤에 : 를 붙여 줘.", '', 3500); return; }
        castText = false; touch();
      } else castText = true;
      showCast();
      if (castText) $('#castText').focus();
    });
  }

  /* 🖼️ 레퍼런스 시트: 올리거나 AI로 그린다. 장면을 그릴 때 이 그림을 보고 그린다 */
  let sheeting = null; // 그리는 중인 시트 {id 카드, ctrl}
  async function keepSheet(T, card, r) {
    const k = 'ref_' + card.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) + '_' + now().toString(36);
    const res = await call('/api/img?w=' + T.id + '&k=' + k, { method: 'PUT', headers: { 'content-type': r.blob.type }, body: r.blob });
    if (!res.ok) throw await errorOf(res);
    picUrls.set(T.id + '/' + k, URL.createObjectURL(r.blob));
    const X = S && S.id === T.id ? S : T, c = X.cast.find((x) => x.id === card.id);
    if (!c) { dropPic(T.id, k); return; }
    if (c.ref) dropPic(T.id, c.ref.k);
    c.ref = { k, w: r.w, h: r.h, on: !c.ref || c.ref.on !== false };
    if (X === S) { castChanged(); if (!$('#castList').contains(document.activeElement)) showCast(); else { const b = $('#castList [data-id="' + c.id + '"] .sheet'); if (b) { b.innerHTML = '<img alt="">'; b.firstChild.src = picUrls.get(T.id + '/' + k); } } }
    else { X.chars = Cast.text(X.cast); X.updated = now(); await putStory(X); }
  }
  // 메인 프롬프트가 쓸 만한가: 직접 적었거나, AI가 채운 뒤로 설명이 안 바뀌었거나
  const fresh = (c) => !!c.prompt.trim() && (!c.pa || c.pa.trim() === c.desc.trim());
  function setPrompt(c, look) {
    c.prompt = String(look || '').trim(); c.pa = c.desc || ' ';
    const el = $('#castList [data-id="' + c.id + '"] .cprompt');
    if (el && document.activeElement !== el) { el.value = c.prompt; fit(el, 260); }
  }
  async function drawSheet(card) {
    if (sheeting || !canDraw()) return;
    const T = S, g = sheeting = { id: card.id, ctrl: new AbortController() };
    let err = null;
    sheetView();
    try {
      if (!fresh(card)) {
        if (!card.desc.trim() && !card.prompt.trim()) throw new Error('설명이나 메인 프롬프트를 먼저 적어 줘.');
        const j = await askJson(LOOK_SYS, '[character]\n' + (card.name + ': ' + card.desc).trim() + '\n\n[world]\n' + (T.setting.trim().slice(0, 800) || '(none)') + '\n\nReturn the JSON object only.', g.ctrl.signal);
        if (!String(j.look || '').trim()) throw new Error('생김새를 태그로 바꾸지 못했어. 다시 눌러 줘.');
        setPrompt(card, j.look);
      }
      await keepSheet(T, card, await Draw.paint(Draw.sheet(card.prompt, T.look), call, g.ctrl.signal));
    } catch (e) { err = e; }
    sheeting = null;
    sheetView();
    if (err && err.name !== 'AbortError') K.toast(esc(err.message), 'bad', 6000);
  }
  let sheetCard = null; // 열려 있는 시트 창의 카드
  function sheetView() {
    const box = $('#modal .sheetbox');
    if (!box || !sheetCard) return;
    const c = S && S.cast.find((x) => x.id === sheetCard) || null;
    if (!c) return K.closeModal();
    const mine = sheeting && sheeting.id === c.id;
    box.innerHTML = '<h2>🖼️ ' + esc(c.name || '이 인물') + ' 레퍼런스 시트</h2>' +
      (mine ? '<div class="nosheet">🎨 그리는 중… <small>20초쯤 걸려</small></div>' : c.ref ? '<img alt="' + esc(c.name) + ' 시트">' : '<div class="nosheet">아직 시트가 없어<small>이 인물이 어떻게 생겼는지 보여 주는 그림이야. 장면을 그릴 때 이걸 보고 똑같이 그려.</small></div>') +
      (c.ref ? '<label class="chk"><input type="checkbox" id="shOn"' + (c.ref.on !== false ? ' checked' : '') + '> 장면 그릴 때 이 시트 보고 그리기 <small>한 번 그릴 때 5 Anlas (끄면 무료)</small></label>' : '') +
      '<div class="mbtns"><button class="btn main" data-a="up">📁 내 그림 올리기</button>' + (canDraw() ? '<button class="btn" data-a="draw">' + (mine ? '■ 그만 그리기' : c.ref ? '🎨 AI로 다시 그리기' : '🎨 AI로 그리기') + '</button>' : '') + (c.ref && !mine ? '<button class="btn ghost" data-a="del">🗑 빼기</button>' : '') + '<button class="btn ghost" data-a="x">닫기</button></div>' +
      '<input type="file" id="shFile" accept="image/*" hidden>';
    const on = (a, f) => { const b = box.querySelector('[data-a=' + a + ']'); if (b) b.onclick = f; };
    if (c.ref && !mine) picUrl(S.id, c.ref.k).then((u) => { const im = box.querySelector('img'); if (im) im.src = u; }, () => { });
    if (c.ref) box.querySelector('#shOn').onchange = (e) => { c.ref.on = e.target.checked; castChanged(); };
    const file = box.querySelector('#shFile');
    on('up', () => file.click());
    file.onchange = async () => {
      const f = file.files[0], T = S;
      if (!f) return;
      try { await keepSheet(T, c, await Draw.shrink(f, 1536)); }
      catch (e) { K.toast(e instanceof DOMException ? '이 파일은 그림으로 못 읽었어. png나 jpg로 올려 줘.' : esc(e.message), 'bad', 4500); }
      sheetView();
    };
    on('draw', () => { if (mine) sheeting.ctrl.abort(); else if (sheeting) K.toast('다른 시트를 그리는 중이야. 끝나면 다시 눌러 줘.', '', 2500); else drawSheet(c); });
    on('del', () => { dropPic(S.id, c.ref.k); c.ref = null; castChanged(); showCast(); sheetView(); });
    on('x', () => K.closeModal());
  }
  function openSheet(c) {
    sheetCard = c.id;
    K.modal('<div class="picbox sheetbox"></div>', { closeOnBg: true, box: 'set' });
    sheetView();
  }
  function fmtPara(t) {
    let h = esc(t).replace(/'/g, '&#39;');
    // 대사(“…” "…" 「…」)는 살짝 밝게
    h = h.replace(/(“[^”\n]{0,400}”|&quot;[^\n]{0,400}?&quot;|「[^」\n]{0,400}」)/g, '<span class="q">$1</span>');
    return h;
  }
  // 빈 줄로 나눈 문단 목록: 앞뒤 빈칸을 뺀 글(t)과 본문에서의 자리(a~b)
  function paras(text) {
    const out = [];
    const re = /\n\s*\n/g;
    let last = 0, m;
    while ((m = re.exec(text))) { push(last, m.index); last = m.index + m[0].length; }
    push(last, text.length);
    function push(a, b) {
      const raw = text.slice(a, b), t = raw.trim();
      if (t) { const from = a + raw.indexOf(t); out.push({ a: from, b: from + t.length, t }); }
    }
    return out;
  }
  const MARK = '<div class="summark" data-skip contenteditable="false">— 여기까지는 🧠 지난 줄거리로 기억하고 있어 —</div>';
  // plain: 새로 쓰는 부분처럼 줄거리 표시·그림 없이 그릴 때
  function storyHtml(text, plain) {
    const up = plain ? 0 : seenFrom(), pics = plain ? [] : picsHere();
    let html = '', marked = !(up > 0), pi = 0;
    for (const p of paras(text)) {
      while (pi < pics.length && pics[pi].at <= p.a) html += figHtml(pics[pi++]);
      if (!marked && p.a >= up) { html += MARK; marked = true; }
      const me = p.t.startsWith('▶');
      html += '<p class="' + (me ? 'me' : !plain && p.b <= up ? 'old' : '') + '">' + fmtPara(p.t) + '</p>';
    }
    while (pi < pics.length) html += figHtml(pics[pi++]);
    if (!marked && up >= text.replace(/\s+$/, '').length) html += MARK;
    return html;
  }
  function renderStory() {
    stopLive();
    showMode();
    $('#storyView').innerHTML = S.story.trim() ? storyHtml(S.story) : '';
    setEditable();
    loadPics();
  }
  function scrollEnd(force) {
    const p = $('#paper');
    if (force || p.scrollHeight - p.scrollTop - p.clientHeight < 160) p.scrollTop = p.scrollHeight;
  }

  /* 쓰는 대로 보여 주기: 받은 글(goal)을 타자 치듯 따라간다 (누르면 받은 데까지 바로 보임) */
  function openLive(stay) {
    stopLive();
    showMode();
    $('#storyView').innerHTML = storyHtml(S.story) + '<div class="new" id="newPart"><p class="wait"><span class="cursor"></span></p></div>';
    setEditable();
    loadPics();
    live = { goal: '', shown: 0, done: false, follow: !stay, raf: 0 };
    if (!stay) scrollEnd(true);
  }
  function pushLive(text, done) {
    if (!live) return;
    live.goal = text;
    live.done = !!done;
    if (!live.raf) live.raf = requestAnimationFrame(stepLive);
  }
  function stepLive() {
    if (!live) return;
    const L = live, box = $('#newPart');
    L.raf = 0;
    if (!box) return;
    const len = L.goal.length;
    L.shown = Math.min(L.shown, len);
    if (L.shown < len) {
      const gap = len - L.shown;
      L.shown += Math.min(gap, Math.max(1, Math.ceil(gap / (L.done ? 14 : 22))));
      const h = storyHtml(L.goal.slice(0, L.shown), true), cur = '<span class="cursor"></span>';
      box.innerHTML = /<\/p>$/.test(h) ? h.slice(0, -4) + cur + '</p>' : h + cur;
      followNew(box);
    }
    if (L.shown < len) L.raf = requestAnimationFrame(stepLive);
    else if (L.done) { const at = $('#paper').scrollTop; renderStory(); $('#paper').scrollTop = at; }
  }
  // 새 글이 화면 위쪽에 닿을 때까지만 따라 내려간다 (앞부분을 놓치지 않게)
  function followNew(box) {
    const p = $('#paper');
    if (!live || !live.follow) return;
    const top = box.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - 14;
    const end = p.scrollHeight - p.clientHeight;
    if (end >= top) live.follow = false;
    p.scrollTop = Math.min(end, top);
  }
  function stopLive() {
    if (live) { cancelAnimationFrame(live.raf); live = null; }
  }

  /* 상태줄: 어떤 AI, 기억 공간 얼마나 썼는지 (누르면 AI 고르는 칸) */
  function status(extra) {
    if (busy) return;
    const el = $('#status');
    $('#startMsg').textContent = '';
    if (!S) { el.textContent = ''; return; }
    const p = provOf();
    $('#aiInfo').textContent = p ? NAME[p] : '';
    if (!p) { el.innerHTML = '<span class="busy">AI 키가 없어 — 클라우드플레어 설정에서 넣어 줘</span>'; return; }
    const used = fixedText().length + S.summary.length + S.story.length - seenFrom() + overhead();
    const m = S.ai.model || (p === 'novelai' && novelaiModel !== 'glm-4-6' ? novelaiModel : '');
    el.textContent = NAME[p] + (m ? ' ' + m : '') + ' · 기억 ' + n(Math.min(used, BUDGET[p])) + ' / ' + n(BUDGET[p]) + '자' + (extra ? ' · ' + extra : '');
  }
  function setBusy(on, label) {
    busy = on;
    document.body.classList.toggle('busy', on);
    $('#bGo').disabled = on && !auto; // 계속 쓰는 중엔 다음 차례에 넣을 말을 받는다
    $('#bAuto').disabled = on && !auto;
    $('#bAuto').innerHTML = auto ? '■ ' + auto.i + '/' + auto.n : AUTO_LABEL;
    $('#fAuto').disabled = on;
    for (const id of ['#bRetry', '#bUndo', '#bStart', '#selStory', '#bNew', '#bDelete', '#bLogout']) $(id).disabled = on;
    $('#bDraw').disabled = on && !drawing;
    $('#bStop').hidden = !on;
    $('#bFill').textContent = on ? '■ 멈추기' : '✨ 채우기';
    clearInterval(busyTimer);
    setEditable();
    if (on) busyLabel(label || '✍️ 쓰는 중…');
    else status();
  }
  const AUTO_LABEL = $('#bAuto').innerHTML;
  function busyLabel(t) {
    if (!busy) return;
    clearInterval(busyTimer);
    const t0 = now();
    const tick = () => {
      const h = '<span class="busy">' + esc(t) + ' ' + Math.floor((now() - t0) / 1000) + '초</span>';
      $('#status').innerHTML = h;
      $('#startMsg').innerHTML = h;
    };
    tick();
    busyTimer = setInterval(tick, 1000);
  }

  /* ───────── AI 고르기 ───────── */
  function provOf() {
    return provs.includes(S.ai.provider) ? S.ai.provider : provs[0] || '';
  }
  function fillProviders() {
    const sel = $('#fProv');
    sel.innerHTML = provs.length ? provs.map((p) => '<option value="' + p + '">' + NAME[p] + '</option>').join('') : '<option value="">키 없음</option>';
  }
  function fillModels() {
    const p = provOf();
    const ids = modelLists[p] || [];
    $('#modelList').innerHTML = ids.map((id) => '<option value="' + esc(id) + '"></option>').join('');
    const auto = p === 'novelai' ? novelaiModel : p === 'deepseek' ? models[p] || DEEPSEEK : models[p];
    $('#fModel').placeholder = '자동' + (auto ? ' (' + auto + ')' : '으로 고르기');
  }
  async function listModels(p) {
    const res = await call('/api/ai/' + p + '/models');
    if (!res.ok) throw await errorOf(res, p);
    const d = await res.json().catch(() => ({}));
    let ids = [];
    if (p === 'gemini') {
      ids = (d.models || []).filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map((m) => String(m.name || '').replace(/^models\//, ''));
    } else {
      const arr = Array.isArray(d.models) ? d.models : Array.isArray(d.data) ? d.data : [];
      for (const m of arr) {
        ids.push(String(m.id || m.name || ''));
        if (Array.isArray(m.aliases)) ids.push(...m.aliases.map(String));
      }
    }
    ids = [...new Set(ids.filter((id) => /^[A-Za-z0-9._-]{1,100}$/.test(id)))];
    modelLists[p] = ids;
    if (p === provOf()) fillModels();
    return ids;
  }
  function rankGemini(id) {
    if (!/^gemini-/.test(id) || /embedding|image|tts|audio|live|vision|robotics|computer-use|learnlm|aqa|nano/.test(id)) return -9999;
    const v = Number((id.match(/^gemini-(\d+(?:\.\d+)?)/) || [])[1]) || 0;
    let s = v * 100;
    if (/flash/.test(id)) s += 30; else if (/pro/.test(id)) s += 10;
    if (/lite/.test(id)) s -= 12;
    if (/preview|exp/.test(id)) s -= 1000;
    if (/latest/.test(id)) s -= 2;
    if (/-\d{2}-\d{2,4}$|-\d{3}$/.test(id)) s -= 3;
    return s;
  }
  function grokVersion(id) {
    const m = String(id).match(/^grok-(\d+)(?:[.-](\d{1,2})(?!\d))?/);
    if (!m) return 0;
    let major = m[1], minor = m[2] || '';
    if (major.length === 3 && !minor) { minor = major.slice(1); major = major[0]; }
    return Number(major) + (minor ? Number('0.' + minor) : 0);
  }
  function rankGrok(id) {
    id = String(id).toLowerCase();
    if (!/^grok-\d/.test(id) || /image|imagine|video|vision|embed|tts|audio|voice|realtime|speech|code|build|agent/.test(id)) return -9999;
    let s = grokVersion(id) * 100;
    if (/mini/.test(id)) s -= 15;
    if (/fast/.test(id)) s -= 3;
    if (/preview|beta|exp/.test(id)) s -= 1000;
    if (/latest/.test(id)) s -= 2;
    if (/-\d{4}(?:\d{4})?$/.test(id)) s -= 3;
    return s;
  }
  async function pickModel(p, force) {
    if (!force && models[p]) return models[p];
    if (!force && p === 'deepseek') return DEEPSEEK;
    const ids = await listModels(p);
    let best = '';
    if (p === 'grok' && ids.includes('grok-4.5')) best = 'grok-4.5'; // 소설 쓰기에 제일 좋다고 본 그록
    if (p === 'deepseek') best = ids.includes(DEEPSEEK) ? DEEPSEEK : ids.filter((id) => /flash/.test(id)).pop() || ids.find((id) => /^deepseek/.test(id)) || DEEPSEEK;
    if (!best) {
      const rank = p === 'gemini' ? rankGemini : rankGrok;
      const r = ids.map((id) => [id, rank(id)]).filter((x) => x[1] > -999).sort((a, b) => b[1] - a[1]);
      if (!r.length) throw new Error(NAME[p] + '에서 쓸 수 있는 모델을 찾지 못했어.');
      best = r[0][0];
    }
    models[p] = best;
    K.saveJSON('sd_models', models);
    fillModels();
    return best;
  }

  /* ───────── 노벨AI(GLM) 답 읽기 ───────── */
  function splitThinking(raw) {
    let answer = String(raw == null ? '' : raw), thinking = '';
    answer = answer.replace(/<think>([\s\S]*?)<\/think>/gi, (_, t) => { thinking += t; return ''; });
    const close = answer.search(/<\/think>/i);
    if (close >= 0) { thinking += answer.slice(0, close); answer = answer.slice(close + 8); }
    const open = answer.search(/<think>/i);
    if (open >= 0) { thinking += answer.slice(open + 7); answer = answer.slice(0, open); }
    return { answer, thinking };
  }
  // 답 하나를 모으는 그릇: 조각(choice)을 받을 때마다 쌓는다
  function answer() {
    const out = { content: '', reasoning: '', finish: '', tokenIds: [], answerTokens: 0, stopped: '', error: '' };
    const str = (v) => typeof v === 'string' ? v : Array.isArray(v) ? v.map(str).join('') : v && typeof v === 'object' ? (typeof v.text === 'string' ? v.text : typeof v.content === 'string' ? v.content : '') : '';
    const take = (d) => {
      if (!d || typeof d !== 'object') return;
      if (d.error) out.error = String(d.error.message || d.error).slice(0, 200);
      const c = Array.isArray(d.choices) ? d.choices[0] : null;
      if (d.usage && Number.isInteger(d.usage.completion_tokens)) out.answerTokens = d.usage.completion_tokens;
      if (!c || typeof c !== 'object') return;
      const m = c.message || c.delta || {};
      out.content += str(m.content) || str(c.text);
      out.reasoning += str(m.reasoning_content) || str(m.reasoning);
      const ids = c.token_ids || m.token_ids || c.output_ids;
      if (Array.isArray(ids)) out.tokenIds.push(...ids.filter(Number.isInteger));
      if (c.finish_reason) out.finish = String(c.finish_reason);
    };
    const line = (l) => {
      const m = l.match(/^data:\s?(.*)$/);
      if (!m || !m[1].trim() || m[1].trim() === '[DONE]') return;
      try { take(JSON.parse(m[1])); } catch (e) { }
    };
    return { out, take, line };
  }
  // show를 주면 쓰는 대로 읽으면서 그때그때 show(답)을 부른다
  async function readChat(res, show) {
    const a = answer(), out = a.out;
    if (show && /event-stream/.test(res.headers.get('content-type') || '') && res.body && res.body.getReader) {
      const rd = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      try {
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const ls = buf.split(/\r?\n/);
          buf = ls.pop();
          ls.forEach(a.line);
          show(out);
        }
        if (buf) a.line(buf);
      } catch (e) {
        // 쓰던 데까지는 살린다
        if (!out.content && !out.tokenIds.length) throw e.name === 'AbortError' ? e : again(new Error('글을 받다가 연결이 끊겼어. 다시 해 줘.'));
        out.stopped = e.name === 'AbortError' ? 'user' : 'lost';
      }
      return out;
    }
    const raw = await res.text().catch(() => '');
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { }
    if (d && typeof d === 'object') {
      a.take(d);
      if (!out.content && typeof d.output === 'string') out.content = d.output;
    } else if (/^data:/m.test(raw)) raw.split(/\r?\n/).forEach(a.line);
    return out;
  }
  async function loadTokens() {
    if (tokenTable) return tokenTable;
    const res = await fetch('glm4-tokens.txt?v=1').catch(() => null);
    if (!res || !res.ok) throw new Error('노벨AI 답을 글로 바꿀 글자표를 못 불러왔어. 새로고침하고 다시 해 줘.');
    const lines = (await res.text()).split('\n');
    if (lines.length < 151000) throw new Error('글자표 파일이 깨졌어. 새로고침하고 다시 해 줘.');
    return (tokenTable = lines);
  }
  const BYTE_OF = (() => {
    const bs = [];
    for (let b = 33; b <= 126; b++) bs.push(b);
    for (let b = 161; b <= 172; b++) bs.push(b);
    for (let b = 174; b <= 255; b++) bs.push(b);
    const cs = bs.slice();
    let k = 0;
    for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + k++); }
    return new Map(bs.map((b, i) => [String.fromCharCode(cs[i]), b]));
  })();
  function glmDecode(ids, table) {
    const bytes = [];
    for (const id of ids) {
      const t = table[id];
      if (typeof t !== 'string') continue;
      for (const ch of t) { const b = BYTE_OF.get(ch); if (b !== undefined) bytes.push(b); }
    }
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes)).replace(/<\|[a-z_]+\|>|\[[gs]?MASK\]|<sop>|<eop>/g, '');
  }

  /* AI 답 다듬기: 생각 부분·코드 울타리·머리말·▶ 줄 빼기 */
  function clean(raw) {
    let t = splitThinking(raw).answer.replace(/\r/g, '').trim();
    const fenced = t.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
    if (fenced) t = fenced[1].trim();
    t = t.replace(/^\s*\[(?:이번 차례|지금까지 내용|본문|이어서)\]\s*\n?/, '');
    t = t.split('\n').filter((l) => !/^\s*▶/.test(l)).join('\n');
    t = t.replace(/\/nothink\s*$/i, '').replace(/\n{3,}/g, '\n\n').trim();
    return t;
  }

  // 소설 글: 줄마다 한 문단으로 (AI마다 빈 줄을 넣기도 하고 안 넣기도 해서). 따옴표 모양도 하나로
  const flow = (t) => t.replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'").replace(/[ \t]*\n\s*/g, '\n\n');
  // 길이가 차서 문장 가운데서 끊겼으면 마지막 문장 끝까지만 남긴다
  function tidyEnd(t) {
    let end = 0;
    for (const m of t.matchAll(/[.!?…]["'”’」』)]*(?=\s|$)/g)) end = m.index + m[0].length;
    return end && (t.length - end < 200 || end > t.length * 0.5) ? t.slice(0, end) : t;
  }

  /* ───────── AI 부르기 ─────────
     opt: tok(길이), temp, p(이 AI로), signal, onText(쓰는 대로 받을 곳), json(JSON만), effort(그록이 생각하는 길이) */
  async function aiChat(system, user, opt) {
    const p = opt.p || provOf();
    if (!p) throw new Error('AI 키가 없어. 클라우드플레어 설정에서 DEEPSEEK_KEY나 NOVELAI_KEY를 넣어 줘.');
    const own = p === provOf() ? S.ai.model : ''; // 직접 적어 둔 모델은 그 이야기의 AI로 쓸 때만
    const temp = opt.temp == null ? +S.ai.temp : opt.temp;
    const signal = opt.signal || (ctrl ? ctrl.signal : undefined);
    const post = (body) => call('/api/ai/' + p + '/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    const up = (res) => !!res.headers.get('x-upstream');
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const stream = !!opt.onText && !noStream.has(p) && p !== 'gemini';
    const show = stream ? (r) => {
      let t = r.content;
      if (!t && r.tokenIds.length > 12) { if (tokenTable) t = glmDecode(r.tokenIds, tokenTable); else loadTokens().catch(() => { }); }
      opt.onText(clean(t));
    } : null;

    if (p === 'novelai') {
      let model = own || novelaiModel;
      const body = (m, st) => ({ model: m, messages: [messages[0], { role: 'user', content: user + '\n/nothink' }], max_tokens: Math.min(opt.tok, 2048), temperature: temp, enable_thinking: false, stream: st });
      let live = stream;
      const send = async (m) => {
        const res = await post(body(m, live));
        if (res.ok || !up(res)) return res;
        const t = await res.clone().text().catch(() => '');
        if ([400, 413, 422].includes(res.status) && /context|length|token|too long|exceed|maximum/i.test(t)) throw ctxError();
        // 쓰는 대로 보내기를 못 받으면 예전처럼 한 번에
        if (live && [400, 415, 422, 500, 501].includes(res.status)) { live = false; noStream.add(p); return post(body(m, false)); }
        return res;
      };
      let res = await send(model);
      if ([400, 403, 404].includes(res.status) && up(res) && !own) {
        const ids = await listModels(p).catch(() => []);
        const next = ids.find((id) => /glm/i.test(id) && id !== model) || ids.find((id) => id !== model);
        if (next) { model = next; res = await send(model); }
      }
      if (!res.ok) throw await errorOf(res, p);
      const read = async (r) => {
        let t = clean(r.content);
        if (!t && r.reasoning.trim() && r.finish !== 'length') t = clean(r.reasoning);
        if (!t && r.tokenIds.length) {
          const table = await loadTokens();
          const mine = r.answerTokens > 0 && r.answerTokens < r.tokenIds.length ? r.tokenIds.slice(-r.answerTokens) : r.tokenIds;
          t = clean(glmDecode(mine, table));
        }
        return t;
      };
      let r = await readChat(res, live ? show : null), text = await read(r);
      if (!text && live && !r.stopped) {
        noStream.add(p);
        res = await post(body(model, false));
        if (!res.ok) throw await errorOf(res, p);
        r = await readChat(res); text = await read(r);
      }
      if (!text) throw new Error('노벨AI가 빈 글을 보냈어' + (r.finish === 'length' ? ' (생각하다 길이를 다 썼어)' : '') + '. 다시 해 줘.');
      return { text, raw: r.content || text, model, cut: r.finish === 'length', stopped: r.stopped };
    }

    if (p === 'gemini') {
      let model = own || await pickModel(p);
      const body = (m) => ({ model: m, systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: temp, maxOutputTokens: 8192 } });
      let res = await post(body(model));
      if (res.status === 404 && up(res) && !own) { model = await pickModel(p, true); res = await post(body(model)); }
      if (!res.ok) throw await errorOf(res, p);
      const d = await res.json().catch(() => null);
      const block = d && d.promptFeedback && d.promptFeedback.blockReason;
      if (block) throw new Error('제미나이가 이 내용은 막았어 (' + block + '). 내용을 조금 바꾸거나 다른 AI로 해 줘.');
      const c = d && d.candidates && d.candidates[0];
      const raw = ((c && c.content && c.content.parts) || []).filter((x) => !x.thought).map((x) => x.text || '').join(''), text = clean(raw);
      const why = c && c.finishReason;
      if (!text) throw new Error(why && why !== 'STOP' && why !== 'MAX_TOKENS' ? '제미나이가 이 내용은 막았어 (' + why + '). 내용을 조금 바꾸거나 다른 AI로 해 줘.' : '제미나이가 빈 글을 보냈어. 다시 해 줘.');
      return { text, raw, model, cut: why === 'MAX_TOKENS' };
    }

    // 딥시크·그록 (둘 다 OpenAI 모양)
    const ds = p === 'deepseek';
    let model = own || await pickModel(p);
    const want = { effort: !ds && !noEffort.has(model) && opt.effort || '', json: !!opt.json };
    const body = (m) => Object.assign({
      model: m, messages, stream,
      max_tokens: ds ? Math.max(opt.tok * 2, 2000) : Math.max(opt.tok * 3, 4000),
      temperature: temp, // 딥시크는 생각하기를 켜면 온도를 무시해서, 생각하지 않고 쓰게 한다
    }, ds ? { thinking: { type: 'disabled' } } : {}, want.effort ? { reasoning_effort: want.effort } : {}, want.json ? { response_format: { type: 'json_object' } } : {});
    let res = await post(body(model));
    // 모델이 못 받는 설정이면 하나씩 빼고 다시
    for (const k of ['effort', 'json']) if ([400, 422].includes(res.status) && up(res) && want[k]) { if (k === 'effort') noEffort.add(model); want[k] = ''; res = await post(body(model)); }
    if ([400, 404].includes(res.status) && up(res) && !own) { model = await pickModel(p, true); res = await post(body(model)); }
    if (!res.ok) throw await errorOf(res, p);
    const r = await readChat(res, show), text = clean(r.content), who = NAME[p] + (ds ? '가' : '이');
    if (!text) throw new Error(r.finish === 'content_filter' ? who + ' 이 내용은 막았어. 내용을 조금 바꾸거나 다른 AI로 해 줘.' : r.error ? NAME[p] + ' 오류 — ' + r.error : who + ' 빈 글을 보냈어. 다시 해 줘.');
    return { text, raw: r.content, model, cut: r.finish === 'length', stopped: r.stopped };
  }

  /* ───────── 기억 (줄거리 접기) ───────── */
  function fixedText() {
    return [S.setting, S.chars, S.style, S.notes].join('\n');
  }
  const overhead = () => Style.BASE.length + Style.tail(W, '').length + 500; // 규칙·머리말 몫
  // 이야기 전체가 한 번에 들어가면 줄거리로 접은 부분도 원래 글로 다시 보여 준다 (노벨AI에서 딥시크로 바꿨을 때)
  function seenFrom() {
    return fixedText().length + overhead() + S.summary.length + S.story.length <= (BUDGET[provOf()] || BUDGET.novelai) ? 0 : S.sumUpTo;
  }
  function cutAtPara(text, at) {
    // at 근처의 문단 경계에서 자르기
    const after = text.indexOf('\n\n', at);
    const before = text.lastIndexOf('\n\n', at);
    let c = after >= 0 && after - at < 1500 ? after : before > at * 0.5 ? before : at;
    return Math.max(1, Math.min(text.length, c));
  }
  async function summarizePart(chunk) {
    const sys = '너는 소설 편집자야. 요청한 정리만 하고, 다른 말은 하지 마.';
    const want = K.clamp(Math.round(chunk.length * 0.0006) * 100, 600, 3000); // 많이 접을수록 줄거리도 길게
    const user = '아래는 연재 중인 소설의 한 부분이야. 다음 이야기를 이어 쓸 때 기억해야 할 것만 줄거리로 정리해 줘.\n' +
      '- 일어난 사건을 순서대로\n- 인물 사이 관계와 감정의 변화, 한 약속, 밝혀진 비밀, 중요한 물건·장소, 바뀐 상황\n' +
      "- '- '로 시작하는 짧은 문장 목록으로, " + want + "자 안으로\n- 원문에 없는 내용은 지어내지 마\n\n[정리할 부분]\n" + chunk;
    const r = await aiChat(sys, user, { tok: Math.max(1200, want * 2), temp: 0.3 });
    return r.text;
  }
  async function compressSummary(limit) {
    const sys = '너는 소설 편집자야. 요청한 정리만 하고, 다른 말은 하지 마.';
    const user = '아래는 연재 중인 소설의 지난 줄거리야. 다음 이야기에 꼭 필요한 것만 남겨서 ' + limit + "자 안으로 다시 정리해 줘. 사건 순서, 인물 관계, 약속, 비밀은 남겨. '- '로 시작하는 목록으로.\n\n[지난 줄거리]\n" + S.summary;
    const r = await aiChat(sys, user, { tok: Math.max(1800, Math.round(limit * 1.5)), temp: 0.3 });
    return r.text;
  }
  // 필요하면 앞부분을 줄거리로 접는다. force면 최근 몫만 남기고 다 접는다.
  async function ensureMemory(turn, force) {
    const p = provOf();
    const budget = BUDGET[p];
    const fixedLen = fixedText().length + overhead();
    if (fixedLen > budget * 0.6) K.toast('배경·등장인물 설명이 너무 길어서 AI가 최근 내용을 조금밖에 못 봐. 조금 줄여 줘.', 'bad', 5000);
    if (!force && seenFrom() === 0 && S.sumUpTo > 0) return false; // 접어 둔 것까지 통째로 들어간다
    const target = Math.max(2000, Math.floor((budget - fixedLen) * 0.5));
    let folded = false;
    for (let guard = 0; guard < 30; guard++) {
      const recent = S.story.length - S.sumUpTo;
      const total = fixedLen + S.summary.length + recent;
      if (!force && total <= budget) break;
      if (recent <= target + 800) break;
      const part = S.story.slice(S.sumUpTo);
      let cut = cutAtPara(part, Math.min(part.length - target, SUM_CHUNK[p], Math.floor(budget * 0.45)));
      if (cut < 400) break;
      if (turn && !turn.sumSaved) { turn.sumSaved = true; turn.sumBefore = S.summary; turn.sumUpToBefore = S.sumUpTo; }
      busyLabel('🧠 앞부분을 줄거리로 정리하는 중…');
      const text = await summarizePart(part.slice(0, cut));
      S.summary = S.summary ? S.summary.replace(/\s+$/, '') + '\n' + text : text;
      S.sumUpTo += cut;
      folded = true;
      if (S.summary.length > SUM_MAX[p]) {
        busyLabel('🧠 줄거리를 다시 압축하는 중…');
        S.summary = await compressSummary(Math.floor(SUM_MAX[p] * 0.5));
      }
      $('#fSummary').value = S.summary;
      touch();
    }
    if (folded) sumInfo();
    return folded;
  }
  function sumInfo() {
    $('#sumInfo').textContent = S && S.summary ? n(S.summary.length) + '자 · 앞 ' + n(S.sumUpTo) + '자까지' : '';
  }

  /* ───────── 이어 쓰기 ───────── */
  function buildPrompt() {
    const p = provOf();
    const budget = BUDGET[p];
    const blocks = [];
    blocks.push('[소설 배경]\n' + (S.setting.trim() || '(따로 없음 — 지금까지 내용에 맞게)'));
    blocks.push('[등장인물]\n' + (S.chars.trim() || '(따로 없음)'));
    if (S.notes.trim()) blocks.push('[꼭 기억할 것]\n' + S.notes.trim());
    if (S.summary.trim()) blocks.push('[지난 줄거리]\n' + S.summary.trim());
    const fixedLen = blocks.join('\n\n').length + overhead() + S.style.length;
    const from = seenFrom();
    let recent = S.story.slice(from).trim();
    const room = Math.max(1500, budget - fixedLen);
    let cutHead = false;
    if (recent.length > room) { recent = recent.slice(recent.length - room); const i = recent.indexOf('\n\n'); if (i >= 0 && i < 1200) recent = recent.slice(i + 2); cutHead = true; }
    blocks.push('[지금까지 내용]\n' + (recent ? (cutHead || from > 0 ? '(…앞부분은 지난 줄거리에…)\n' : '') + recent : '(아직 없음)'));
    const lastPara = paras(S.story).pop();
    let task;
    if (!S.story.trim()) task = '이야기의 첫 장면을 써.';
    else if (lastPara && lastPara.t.startsWith('▶')) task = "[지금까지 내용]의 마지막 '▶' 줄은 주인공이 방금 한 행동·말이야. 그걸 받아서 바로 다음 장면을 이어 써.";
    else task = '이번에는 사용자가 따로 정한 행동이 없어. [지금까지 내용]에 바로 이어서, 주인공이 할 만한 행동과 말도 네가 정해서 다음 장면을 써. 멈춰서 기다리지 말고 이야기를 앞으로 밀고 나가.';
    blocks.push('[이번 차례]\n' + task + '\n' + Style.tail(W, S.style));
    return { system: Style.BASE, user: blocks.join('\n\n'), tok: Style.LEN[W.len].tok };
  }
  function appendText(text) {
    const base = S.story.replace(/\s+$/, '');
    S.story = base ? base + '\n\n' + text : text;
    return base ? base.length + 2 : 0;
  }
  // 쓸 준비: AI 키 확인, 처음이면 빈칸 채우기·이름 붙이기·인물 나누기
  async function ready(retry) {
    if (!provOf()) { K.toast('AI 키가 없어. 클라우드플레어 설정에서 DEEPSEEK_KEY나 NOVELAI_KEY를 넣어 줘.', 'bad', 4000); return false; }
    if (S.story.trim()) { if (castRaw) toCards(); return true; }
    if (retry) return false;
    if (![S.setting, S.chars, S.start].some((x) => x.trim())) {
      // 한 줄만 적고 바로 시작하면 세 칸부터 채운다
      if (!S.idea.trim()) { K.toast('배경이나 등장인물을 조금만 적어 줘. ✨ 칸에 한 줄만 적어도 돼.', '', 3000); $('#sIdea').focus(); return false; }
      if (!(await fill())) return false;
    }
    if (castRaw || !S.cast.length) toCards();
    castText = false;
    showCast();
    nameStory();
    return true;
  }
  async function go(retry) {
    if (auto && !retry) return queueNext();
    if (busy || !S) return;
    leaveView();
    if (await ready(retry)) await turnOnce(retry);
  }
  /* 한 차례 쓰기. a: 계속 쓰는 중이면 그 상태 (마지막 차례가 아니면 바쁜 채로 둔다)
     돌려주는 것: 'ok' 다 씀 · 'stop' 멈춤 · 'again' 잠깐 문제라 다시 해 볼 만함 · 'bad' 못 씀 */
  async function turnOnce(retry, a) {
    const inputEl = $('#input'), first = !S.story.trim(), more = !!a && a.i > 1;
    let turn, oldAi = '', input = '', pics = [], out = 'ok';
    if (retry) {
      turn = S.turns[S.turns.length - 1];
      if (!turn || turn.aiStart == null || turn.aiStart > S.story.length) { K.toast('다시 쓸 부분이 없어.', '', 1800); return 'bad'; }
      oldAi = S.story.slice(turn.aiStart);
      pics = S.pics.concat(drawing && drawing.id === S.id ? drawing : []).filter((p) => p.at > turn.aiStart); // 새 글 끝에 다시 붙일 그림
      S.story = S.story.slice(0, turn.aiStart).replace(/\s+$/, '');
    } else if (first) {
      turn = { before: 0, input: '' };
      S.story = S.start.replace(/\r/g, '').trim();
    } else {
      if (more) { input = a.next; a.next = ''; } // 쓰는 동안 적어 둔 말
      else { input = inputEl.value.trim(); inputEl.value = ''; autoGrow(); }
      turn = { before: S.story.length, input };
      if (input) appendText('▶ ' + input);
    }
    ctrl = new AbortController();
    writing = true;
    if (first) $('#dMore').open = false;
    const label = retry ? '↻ 다시 쓰는 중…' : a ? '⏩ ' + a.i + ' / ' + a.n + '번째 쓰는 중…' : '✍️ 쓰는 중…';
    setBusy(true, label);
    openLive(more);
    if (!more) closeSide();
    try {
      let r;
      for (let attempt = 0; ; attempt++) {
        try {
          await ensureMemory(turn);
          busyLabel(label);
          const pr = buildPrompt();
          r = await aiChat(pr.system, pr.user, { tok: pr.tok, onText: (t) => pushLive(flow(t)) });
          r.text = flow(r.cut && !r.stopped || a && r.stopped === 'lost' ? tidyEnd(r.text) : r.text);
          break;
        } catch (e) {
          if (e.code !== 'ctx' || attempt >= 3 || BUDGET.novelai <= 3000) throw e.code === 'ctx' ? new Error('노벨AI 기억 공간이 너무 작아. 배경·등장인물 설명을 줄여 줘.') : e;
          BUDGET.novelai = Math.max(3000, Math.floor(BUDGET.novelai * 0.6));
          try { localStorage.setItem('sd_budget_novelai', String(BUDGET.novelai)); } catch (x) { }
          K.toast('노벨AI 기억 공간이 생각보다 작아서 ' + n(BUDGET.novelai) + '자로 줄였어', '', 3500);
        }
      }
      turn.aiStart = appendText(r.text);
      for (const p of pics) p.at = S.story.length;
      if (!retry) { S.turns.push(turn); if (S.turns.length > TURNS_MAX) S.turns.shift(); }
      writing = false;
      touch();
      if (r.stopped === 'user') out = 'stop';
      if (!a) {
        setBusy(false);
        status(r.stopped === 'user' ? '멈췄어, 엔터로 이어 쓰기' : r.stopped ? '연결이 끊겨서 여기까지만 받았어, 엔터로 이어 쓰기' : '');
      }
      pushLive(r.text, true);
    } catch (e) {
      // 한 글자도 못 받았으면 원래대로
      if (retry) S.story = (S.story.replace(/\s+$/, '') + (oldAi ? '\n\n' + oldAi : '')).replace(/^\n+/, '');
      else {
        S.story = S.story.slice(0, turn.before);
        if (more) a.next = input; else if (input && !inputEl.value) { inputEl.value = input; autoGrow(); }
      }
      writing = false;
      out = e.name === 'AbortError' ? 'stop' : e.again ? 'again' : 'bad';
      if (!a) setBusy(false);
      const at = $('#paper').scrollTop;
      renderStory();
      if (more) $('#paper').scrollTop = at;
      if (a) a.err = e;
      else if (out === 'stop') K.toast('멈췄어.', '', 1500);
      else K.toast(esc(e.message), 'bad', 6000);
    } finally {
      ctrl = null;
      sumInfo();
    }
    return out;
  }

  /* ───────── ⏩ 계속 쓰기: 정한 횟수만큼 엔터 없이 이어 쓴다 ───────── */
  async function autoGo() {
    if (auto) { auto.stop = true; if (ctrl) ctrl.abort(); return; }
    if (busy || !S) return;
    leaveView();
    if (!(await ready(false))) return;
    const a = auto = { i: 0, n: +$('#fAuto').value || 5, next: '', stop: false, err: null }, from = S.story.length;
    let out = 'ok', wrote = 0, left = 3;
    while (a.i < a.n && !a.stop) {
      a.i++;
      out = await turnOnce(false, a);
      if (out === 'ok') { wrote++; left = 3; continue; }
      if (out !== 'again' || --left <= 0) break;
      a.i--; // 잠깐 끊긴 거면 조금 쉬었다가 같은 차례를 다시
      busyLabel('⏩ 잠깐 끊겨서 다시 해 보는 중…');
      const rest = 2500 * (3 - left), until = now() + rest;
      while (now() < until && !a.stop) await new Promise((r) => setTimeout(r, 200));
    }
    auto = null;
    setBusy(false);
    if (a.next && !$('#input').value) { $('#input').value = a.next; autoGrow(); }
    const len = n(Math.max(0, S.story.length - from)) + '자';
    if (a.stop || out === 'stop') status('멈췄어, ' + wrote + '번 썼어');
    else if (out === 'ok') { status(a.n + '번 다 썼어 (' + len + ')'); K.toast('⏩ ' + a.n + '번 다 썼어 (' + len + ')', 'good', 3000); }
    else { status(wrote + '번 쓰고 멈췄어'); K.toast(esc(a.err ? a.err.message : '더 쓰지 못했어.'), 'bad', 6000); }
  }
  // 계속 쓰는 중에 적은 말은 다음 차례에 넣는다
  function queueNext() {
    const el = $('#input'), t = el.value.trim();
    if (!t) return;
    auto.next = (auto.next ? auto.next + ' ' : '') + t;
    el.value = '';
    autoGrow();
    K.toast('다음 차례에 넣을게: ' + esc(t.length > 40 ? t.slice(0, 40) + '…' : t), 'good', 2200);
  }
  function undo() {
    if (busy || !S) return;
    leaveView();
    const turn = S.turns.pop();
    if (!turn) { K.toast('되돌릴 차례가 없어.', '', 2000); return; }
    const removed = S.story.slice(turn.before);
    S.story = S.story.slice(0, turn.before).replace(/\s+$/, '');
    if (turn.sumSaved) { S.summary = turn.sumBefore || ''; S.sumUpTo = turn.sumUpToBefore || 0; $('#fSummary').value = S.summary; sumInfo(); }
    S.sumUpTo = Math.min(S.sumUpTo, S.story.length);
    hidePics();
    if (turn.input && !$('#input').value) { $('#input').value = turn.input; autoGrow(); }
    touch();
    renderStory();
    status();
    if (!S.story) fillBoxes(); // 처음으로 돌아왔으면 세 칸
    K.toast('↶ 방금 차례를 되돌렸어' + (removed.length ? ' (' + n(removed.length) + '자)' : ''), '', 1800);
  }
  // 새 이야기 1 → 배경 첫마디로 이름 붙이기 (이름을 이미 정했으면 그대로)
  function nameStory(name) {
    const auto = S.auto && S.auto.title === S.title;
    if (!/^새 이야기 \d+$/.test(S.title) && !(auto && name)) return;
    const src = (name || S.setting.trim() || S.start.trim() || S.chars.trim()).replace(/^\s*[[(「<][^\])」>]*[\])」>]\s*/, '').split(/[\n.!?…]/)[0].trim();
    if (!src) return;
    S.title = src.length > 18 ? src.slice(0, 18).replace(/\s+\S*$/, '') + '…' : src;
    $('#fTitle').value = S.title;
    fillList();
    Boss.title();
  }

  /* ───────── ✨ 한 줄로 세 칸 채우기 ───────── */
  const FILL = { 제목: 'title', 배경: 'setting', 등장인물: 'chars', '첫 시작': 'start' };
  function readFill(t) {
    const out = {}, re = /^[ \t]*[*#]*[ \t]*\[?[ \t]*(제목|(?:소설 )?배경|등장인물|첫 ?시작|첫 ?장면)[ \t]*\]?[*]*[ \t]*:?/gm;
    const hits = [];
    let m;
    while ((m = re.exec(t))) { if (/\[/.test(m[0]) || /^\s*$/.test(t.slice(re.lastIndex).split('\n')[0])) hits.push({ k: FILL[/배경/.test(m[1]) ? '배경' : /첫/.test(m[1]) ? '첫 시작' : m[1]], a: m.index, b: re.lastIndex }); }
    hits.forEach((h, i) => { if (out[h.k] == null) out[h.k] = t.slice(h.b, i + 1 < hits.length ? hits[i + 1].a : t.length).trim(); });
    return out;
  }
  async function fill() {
    if (busy) { if (ctrl) ctrl.abort(); return false; }
    if (!S || !provOf()) return false;
    const T = S, idea = S.idea.trim();
    const old = S.auto || {}, filled = Object.assign({}, old); // ✨로 채운 그대로인 칸은 다시 채워도 된다
    if (castRaw) toCards();
    const mine = ['setting', 'chars', 'start'].filter((k) => S[k].trim() && (S[k] !== old[k] || k === 'chars' && S.cast.some((c) => c.ref || c.prompt.trim() && !c.pa))); // 직접 적은 칸은 그대로 둔다
    if (mine.length === 3) { K.toast('세 칸이 다 차 있어. 새로 채우고 싶은 칸을 비우고 눌러 줘.', '', 3000); return false; }
    const label = { setting: '배경', chars: '등장인물', start: '첫 시작' };
    const user = '아이디어: ' + (idea || '(맡길게. 흔하지 않고 재미있는 걸로 하나 골라 줘)') +
      (mine.length ? '\n\n이미 정해 둔 것 (그대로 따르고, 이 칸들은 다시 쓰지 마):\n' + mine.map((k) => '[' + label[k] + ']\n' + S[k].trim()).join('\n') : '');
    const put = (o) => {
      for (const k of ['setting', 'start']) if (o[k] && !mine.includes(k)) { S[k] = filled[k] = o[k]; setBox(k, o[k]); }
      if (o.chars && !mine.includes('chars')) { S.chars = o.chars; castText = true; showCast(); } // 다 받으면 카드로 나눈다
    };
    ctrl = new AbortController();
    setBusy(true, '✨ 채우는 중…');
    const before = { setting: S.setting, chars: S.chars, cast: S.cast, start: S.start };
    let ok = false, err = null;
    // 딥시크가 제일 빠르고 설정도 잘 짠다. 안 되면 그록, 그다음 이 이야기의 AI
    for (const p of [...new Set(['deepseek', 'grok', provOf()])].filter((x) => provs.includes(x))) {
      try {
        const r = await aiChat(FILL_SYS, user, { p, tok: 2048, temp: 0.8, effort: 'low', onText: (t) => put(readFill(t)) });
        const o = readFill(r.text);
        if (!o.setting && !o.chars && !o.start) throw new Error('AI 대답이 세 칸 모양이 아니야. 다시 눌러 줘.');
        put(o);
        if (!mine.includes('chars')) { toCards(); filled.chars = S.chars; }
        S.auto = Object.assign(filled, { title: old.title });
        if (o.title) { nameStory(o.title.replace(/["'“”‘’*]/g, '')); S.auto.title = S.title; }
        ok = true;
        break;
      } catch (e) {
        err = e;
        if (e.name === 'AbortError') break;
      }
    }
    ctrl = null;
    if (S === T) {
      if (!ok) Object.assign(S, before);
      castText = castRaw = false;
      fillBoxes();
      setBusy(false);
      if (ok) touch();
      else if (err && err.name !== 'AbortError') K.toast(esc(err.message), 'bad', 6000);
    } else setBusy(false);
    return ok;
  }

  /* ───────── 본문 바로 고치기 ───────── */
  const PLAIN = (() => { const d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; return d.contentEditable; } catch (e) { return 'true'; } })();
  function setEditable() {
    $('#storyView').contentEditable = S && S.story.trim() && !busy && !live ? PLAIN : 'false';
  }
  // 본문에서 from~to를 text로 바꾸고, 차례·줄거리·그림 자리도 같이 옮긴다 (고쳐도 되돌리기·다시 쓰기가 되게)
  function splice(from, to, text) {
    const d = text.length - (to - from), ins = from === to;
    const head = (x) => x <= from ? x : x >= to ? x + d : from; // 여기서 시작하는 것 (AI 글의 첫 자리)
    const tail = (x) => x < from || (x === from && !ins) ? x : x >= to ? x + d : from; // 여기서 끝나는 것 (앞글의 끝)
    S.story = S.story.slice(0, from) + text + S.story.slice(to);
    S.sumUpTo = tail(S.sumUpTo);
    for (const t of S.turns) {
      t.before = tail(t.before);
      if (t.aiStart != null) t.aiStart = Math.max(t.before, head(t.aiStart));
      if (t.sumUpToBefore) t.sumUpToBefore = tail(t.sumUpToBefore);
    }
    for (const p of S.pics) p.at = tail(p.at);
    if (drawing && drawing.id === S.id) drawing.at = tail(drawing.at);
  }
  // 화면에 있는 글을 문단 목록으로 (그림·줄거리 표시는 빼고)
  function viewParas() {
    const out = [];
    let cur = '';
    const cut = () => { if (cur.trim()) out.push(cur); cur = ''; };
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) cur += c.data;
        else if (c.nodeType !== 1) continue;
        else if (c.hasAttribute('data-skip')) cut();
        else if (c.tagName === 'BR') cur += '\n';
        else if (/^(P|DIV)$/.test(c.tagName)) { cut(); walk(c); cut(); }
        else walk(c);
      }
    };
    walk($('#storyView'));
    cut();
    return out.join('\n\n').replace(/\r/g, '').replace(/\u00a0/g, ' ').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  }
  // 고친 문단만 찾아서 본문에 옮긴다. 바뀐 게 없으면 false
  function commitView() {
    clearTimeout(viewTimer);
    const next = viewParas(), cur = paras(S.story);
    let i = 0, j = 0;
    while (i < cur.length && i < next.length && cur[i].t === next[i]) i++;
    while (j < cur.length - i && j < next.length - i && cur[cur.length - 1 - j].t === next[next.length - 1 - j]) j++;
    const a = cur.slice(i, cur.length - j), b = next.slice(i, next.length - j);
    if (!a.length && !b.length) return false;
    if (a.length === b.length) {
      for (let k = a.length - 1; k >= 0; k--) {
        const x = a[k].t, y = b[k], m = Math.min(x.length, y.length);
        let s = 0, e = 0;
        while (s < m && x[s] === y[s]) s++;
        while (e < m - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
        if (x !== y) splice(a[k].a + s, a[k].b - e, y.slice(s, y.length - e));
      }
    } else if (!a.length) {
      if (i > 0) splice(cur[i - 1].b, cur[i - 1].b, '\n\n' + b.join('\n\n'));
      else splice(0, cur.length ? cur[0].a : S.story.length, b.join('\n\n') + (cur.length ? '\n\n' : ''));
    } else if (!b.length) {
      splice(i > 0 ? cur[i - 1].b : 0, j > 0 ? (i > 0 ? a[a.length - 1].b : cur[cur.length - j].a) : S.story.length, '');
    } else splice(a[0].a, a[a.length - 1].b, b.join('\n\n'));
    // 글을 통째로 지운 차례는 빼기
    S.turns = S.turns.filter((t, k) => (k + 1 < S.turns.length ? S.turns[k + 1].before : S.story.length) > t.before);
    if (!S.story.trim()) hidePics();
    return true;
  }
  function startEdit() {
    if (editing || busy || live) return;
    editing = true; touched = false;
    document.body.classList.add('editing');
    $('#bEdit').hidden = false;
    $('#editHint').hidden = true;
  }
  function onEdit() {
    if (!editing) startEdit();
    touched = true;
    setSave('고치는 중…');
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => { if (editing && commitView()) { touch(); status(); } }, 700);
  }
  function endEdit() {
    if (!editing) return;
    editing = false;
    document.body.classList.remove('editing');
    $('#bEdit').hidden = true;
    $('#editHint').hidden = false;
    if (!touched) return;
    touched = false;
    if (commitView()) touch(); else if (!dirty && !saving) setSave('저장됨 ✓');
    const at = $('#paper').scrollTop;
    renderStory(); // 문단·대사 모양 다시 맞추기
    $('#paper').scrollTop = at;
    status();
  }
  function leaveView() {
    if (!editing) return;
    $('#storyView').blur();
    endEdit();
  }

  /* ───────── 🎨 장면 그리기 ───────── */
  const picUrls = new Map(); // 이야기/이름 → 브라우저 안 그림 주소
  // 없던 일이 된 글의 그림은 감춘다 (파일은 이야기를 지울 때 같이 지워진다)
  function hidePics() {
    const end = S.story.length;
    for (const p of S.pics) if (p.at > end || !end) p.off = true;
    if (drawing && drawing.id === S.id && (drawing.at > end || !end)) drawing.ctrl.abort();
  }
  function picsHere() {
    const a = S.pics.filter((p) => !p.off);
    if (drawing && drawing.id === S.id) { const old = a.findIndex((p) => p.k === drawing.old); if (old >= 0) a[old] = Object.assign({ wait: true }, a[old]); else a.push({ at: drawing.at, wait: true }); }
    return a.sort((x, y) => x.at - y.at);
  }
  function figHtml(p) {
    if (p.wait) return '<figure class="pic wait" data-skip contenteditable="false">🎨 그리는 중… <b class="dsec"></b></figure>';
    const u = picUrls.get(S.id + '/' + p.k);
    return '<figure class="pic" data-skip data-k="' + esc(p.k) + '" contenteditable="false"><img width="' + (+p.w || 1216) + '" height="' + (+p.h || 832) + '" alt="' + esc(p.c || '장면 그림') + '"' + (u ? ' src="' + u + '"' : '') + '></figure>';
  }
  async function picUrl(id, k) {
    const key = id + '/' + k;
    if (!picUrls.has(key)) {
      const res = await call('/api/img?w=' + id + '&k=' + encodeURIComponent(k));
      if (!res.ok) throw await errorOf(res);
      picUrls.set(key, URL.createObjectURL(await res.blob()));
    }
    return picUrls.get(key);
  }
  function loadPics() {
    const id = S.id;
    for (const f of $$('#storyView figure[data-k]')) {
      const im = f.querySelector('img');
      if (im.getAttribute('src')) continue;
      picUrl(id, f.dataset.k).then((u) => { im.src = u; }, () => { f.classList.add('lost'); });
    }
  }
  function readJson(t) {
    t = String(t || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    return JSON.parse(t.slice(a, b + 1));
  }
  // 글 AI에게 JSON 하나 받기. 한 AI가 안 되면 다음 AI로
  async function askJson(system, user, signal) {
    let err = null;
    for (const p of [...new Set(['deepseek', 'grok', provOf(), 'novelai', 'gemini'])].filter((x) => provs.includes(x))) {
      try { return readJson((await aiChat(system, user, { p, tok: 1500, temp: 0.4, json: true, effort: 'low', signal })).raw); }
      catch (e) { if (e.name === 'AbortError') throw e; err = e; }
    }
    throw err instanceof SyntaxError || !err ? new Error('그림 프롬프트를 만들지 못했어. 다시 눌러 줘.') : err;
  }
  // 장면을 그림 태그로. 카드에 있는 사람은 메인 프롬프트를 그대로 쓰고, 비어 있으면 이때 정한 태그로 채운다
  async function planPic(T, at, redo, signal) {
    if (!T.looks || !T.looks.map) T.looks = { map: {} }; // 카드에 없는 사람(지나가는 인물)의 생김새
    T.looks.src = T.chars;
    const known = Object.assign({}, T.looks.map);
    for (const c of T.cast) { delete known[c.name.trim()]; if (c.name.trim() && fresh(c)) known[c.name.trim()] = c.prompt.trim(); }
    const plan = await askJson(PIC_SYS, [
      '[character notes]\n' + (T.chars.trim() || '(none)'),
      '[world]\n' + (T.setting.trim().slice(0, 1500) || '(none)'),
      Object.keys(known).length ? '[known_looks]\n' + JSON.stringify(known) : '',
      '[story, latest part]\n' + T.story.slice(Math.max(0, at - 2400), at).trim(),
      redo ? '[redraw]\nprevious prompt: ' + JSON.stringify(redo.plan || {}) + '\nrequest: ' + redo.ask : '',
      'Return the JSON object only.',
    ].filter(Boolean).join('\n\n'), signal);
    plan.people = (Array.isArray(plan.people) ? plan.people : []).filter((c) => c && typeof c === 'object');
    for (const q of plan.people) {
      const name = String(q.name || '').trim(), c = Cast.find(T.cast, name);
      if (!name) continue;
      if (c) {
        if (fresh(c) && (!redo || !c.pa)) q.look = c.prompt.trim(); // 직접 적은 프롬프트는 다시 그릴 때도 그대로
        else if (q.look && !(c.prompt.trim() && !c.pa)) { if (T === S) setPrompt(c, q.look); else { c.prompt = String(q.look); c.pa = c.desc || ' '; } }
      } else if (T.looks.map[name] && !redo) q.look = T.looks.map[name];
      else if (q.look) T.looks.map[name] = String(q.look);
    }
    return plan;
  }
  // 장면에 나오는 사람들의 시트 (두 장까지)
  async function sheetsFor(T, plan) {
    const out = [], many = (plan.people || []).length > 1;
    for (const q of plan.people || []) {
      const c = Cast.find(T.cast, q && q.name);
      if (out.length >= 2 || !c || !c.ref || c.ref.on === false || out.some((r) => r.id === c.id)) continue;
      const u = await picUrl(T.id, c.ref.k).catch(() => null);
      if (u) out.push({ id: c.id, b64: await Draw.refB64(u, T.id + '/' + c.ref.k), type: many || T.look.trim() ? 'character' : 'character&style' });
    }
    for (const r of out) r.strength = !many ? 1 : out.length > 1 ? 0.6 : 0.45;
    return out;
  }
  // old: 다시 그릴 그림, ask: 이렇게 고쳐 줘 (비우면 같은 프롬프트로 새로 뽑기)
  async function draw(old, ask) {
    if (drawing) { if (old) K.toast('지금 그리는 그림이 끝나면 다시 눌러 줘.', '', 2200); else drawing.ctrl.abort(); return; }
    if (!S || !S.story.trim() || live && !live.done) return;
    leaveView();
    const T = S, d = drawing = { id: T.id, at: old ? old.at : T.story.replace(/\s+$/, '').length, old: old ? old.k : '', t0: now(), ctrl: new AbortController() };
    const tick = () => { const t = Math.floor((now() - d.t0) / 1000) + '초'; $$('#storyView .dsec').forEach((x) => { x.textContent = t; }); $('#bDraw').textContent = '■ 그만 그리기 ' + t; };
    const timer = setInterval(tick, 1000);
    if (!live) { renderStory(); if (!old) scrollEnd(true); }
    tick();
    let err = null, made = '';
    try {
      const plan = old && !ask ? structuredClone(old.plan) : await planPic(T, d.at, old ? { plan: old.plan, ask } : null, d.ctrl.signal);
      if (old && !ask) for (const q of plan.people || []) { const c = Cast.find(T.cast, q.name); if (c && fresh(c)) q.look = c.prompt.trim(); } // 그사이 고친 메인 프롬프트로
      const o = Draw.compose(plan, T.look);
      o.refs = await sheetsFor(T, plan);
      const r = await Draw.paint(o, call, d.ctrl.signal);
      const k = 'p' + now().toString(36);
      const res = await call('/api/img?w=' + T.id + '&k=' + k, { method: 'PUT', headers: { 'content-type': r.blob.type }, body: r.blob });
      if (!res.ok) throw await errorOf(res);
      picUrls.set(T.id + '/' + k, URL.createObjectURL(r.blob));
      const pic = { k, t: r.blob.type.replace('image/', ''), at: d.at, w: r.w, h: r.h, c: String(plan.caption || '').slice(0, 40), plan };
      const X = S && S.id === T.id ? S : T; // 그사이 다른 이야기를 열었으면 원래 이야기에 넣는다
      if (X === S && X !== T) { X.looks = T.looks; for (const c of T.cast) { const m = X.cast.find((x) => x.id === c.id); if (m && c.pa && !m.prompt) setPrompt(m, c.prompt); } }
      const i = old ? X.pics.findIndex((p) => p.k === old.k) : -1;
      if (i >= 0) { pic.at = X.pics[i].at; X.pics[i] = pic; dropPic(T.id, old.k); } else X.pics.push(pic);
      drawing = null;
      made = k;
      if (X === S) touch(); else { X.updated = now(); await putStory(X); }
    } catch (e) { err = e; }
    clearInterval(timer);
    drawing = null;
    $('#bDraw').textContent = '🎨 장면 그리기';
    if (S && S.id === T.id && !live) {
      if (editing) { // 고치는 중이면 글은 그대로 두고 그림 자리만 바꾼다
        const f = $('#storyView figure.wait'), last = S.pics[S.pics.length - 1];
        if (f) { if (err || !last) f.remove(); else f.outerHTML = figHtml(last); }
      } else {
        const at = $('#paper').scrollTop, seen = $('#storyView figure.wait'), near = seen && seen.getBoundingClientRect().top < innerHeight && seen.getBoundingClientRect().bottom > 0;
        renderStory();
        $('#paper').scrollTop = at;
        const im = near && made && $('#storyView figure[data-k="' + made + '"] img');
        if (im) im.decode().then(() => im.parentElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), () => { });
      }
    }
    if (err && err.name !== 'AbortError') K.toast(esc(err.message), 'bad', 6000);
  }
  function dropPic(id, k) {
    call('/api/img?w=' + id + '&k=' + encodeURIComponent(k), { method: 'DELETE' }).catch(() => { });
    const u = picUrls.get(id + '/' + k);
    if (u) { picUrls.delete(id + '/' + k); setTimeout(() => URL.revokeObjectURL(u), 3000); }
  }
  function openPic(k) {
    const pic = S.pics.find((p) => p.k === k);
    if (!pic || busy) return;
    const close = () => K.closeModal();
    const box = K.modal('<div class="picbox"><img alt="' + esc(pic.c || '') + '"><input id="pAsk" maxlength="300" placeholder="이렇게 고쳐 줘 (비워 두면 새로 한 장 더 뽑기)"><div class="mbtns"><button class="btn main" data-a="re">🔄 다시 그리기</button><button class="btn" data-a="save">💾 저장</button><button class="btn ghost" data-a="del">🗑 지우기</button><button class="btn ghost" data-a="x">닫기</button></div></div>', { closeOnBg: true, box: 'wide' });
    picUrl(S.id, k).then((u) => { box.querySelector('img').src = u; }, () => { });
    const on = (a, f) => { box.querySelector('[data-a=' + a + ']').onclick = f; };
    const redo = () => { const ask = box.querySelector('#pAsk').value.trim(); close(); draw(pic, ask); };
    on('re', redo);
    box.querySelector('#pAsk').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); redo(); } };
    on('save', async () => { const a = document.createElement('a'); a.href = await picUrl(S.id, k); a.download = (S.title || '장면').replace(/[\\/:*?"<>|]/g, '_') + ' ' + (pic.c || '장면').replace(/[\\/:*?"<>|]/g, '_') + (pic.t === 'jpeg' ? '.jpg' : '.webp'); a.click(); });
    on('del', () => { close(); S.pics = S.pics.filter((p) => p !== pic); dropPic(S.id, k); touch(); const at = $('#paper').scrollTop; renderStory(); $('#paper').scrollTop = at; });
    on('x', close);
  }

  /* ───────── ✍️ 글쓰기 설정 (모든 이야기에 똑같이) ─────────
     서버에 저장해서 폰과 컴퓨터가 같이 쓴다. 이 기기에도 한 벌 남겨 둔다. */
  let writeTimer = null;
  async function loadWrite() {
    if (writeTimer) return;
    const before = JSON.stringify(W);
    try {
      const res = await call('/api/prefs');
      if (!res.ok) return;
      const d = await res.json();
      if (d && d.write) W = Style.fix(d.write);
      else if (!K.store.get('sd_write')) W = Style.fix({ len: K.loadJSON('sd_ai_default', {}).len }); // 처음: 전에 고른 길이만 이어받는다
    } catch (e) { return; }
    K.saveJSON('sd_write', W);
    if (JSON.stringify(W) !== before) status();
  }
  function writeChanged() {
    K.saveJSON('sd_write', W);
    status();
    clearTimeout(writeTimer);
    writeTimer = setTimeout(saveWrite, 600);
  }
  async function saveWrite() {
    clearTimeout(writeTimer);
    writeTimer = null;
    try {
      const res = await call('/api/prefs', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ write: W }) });
      if (!res.ok) throw await errorOf(res);
    } catch (e) { K.toast('글쓰기 설정을 저장하지 못했어. ' + esc(e.message), 'bad', 4000); }
  }
  function openWrite() {
    const seg = (key, map) => '<div class="seg" data-seg="' + key + '">' + Object.entries(map).map(([v, o]) => '<button type="button" data-v="' + v + '"' + (W[key] === v ? ' class="on"' : '') + '>' + esc(o.n) + '</button>').join('') + '</div>';
    const box = K.modal('<div class="wbox"><h2>✍️ 글쓰기 설정 <small>모든 이야기에 똑같이 적용돼</small></h2>' +
      '<div class="feels">' + Object.entries(Style.FEEL).map(([v, o]) => '<button type="button" class="feel' + (W.feel === v ? ' on' : '') + '" data-feel="' + v + '"><b>' + esc(o.n) + '</b><small>' + esc(o.d) + '</small></button>').join('') + '</div>' +
      '<textarea id="wSample" rows="5" maxlength="6000" placeholder="마음에 들었던 글을 두세 문단 붙여 넣어 줘. 내용은 안 가져오고 문장 길이랑 분위기만 따라 해."' + (W.feel === 'mine' ? '' : ' hidden') + '>' + esc(W.sample) + '</textarea>' +
      '<div class="line">길이 ' + seg('len', Style.LEN) + '</div>' +
      '<div class="line">시점 ' + seg('pov', Style.POV) + '</div>' +
      '<label for="wWish">바라는 점 <small>안 적어도 돼</small></label>' +
      '<textarea id="wWish" rows="3" maxlength="1500" placeholder="예) 장면은 천천히. 웃긴 장면도 자주. 욕은 빼 줘.">' + esc(W.wish) + '</textarea>' +
      '<p class="hint">바꾸면 다음 글부터 적용돼. ↻ 다시 쓰기를 누르면 방금 글을 새 느낌으로 다시 써.</p>' +
      '<div class="mbtns"><button class="btn main" data-a="x">다 됐어</button></div></div>', { closeOnBg: true, box: 'set' });
    const sample = box.querySelector('#wSample'), wish = box.querySelector('#wWish');
    box.onclick = (e) => {
      const f = e.target.closest('[data-feel]'), b = e.target.closest('[data-seg] button');
      if (f) {
        W.feel = f.dataset.feel;
        box.querySelectorAll('.feel').forEach((x) => x.classList.toggle('on', x === f));
        sample.hidden = W.feel !== 'mine';
        if (!sample.hidden) sample.focus();
        writeChanged();
      } else if (b) {
        const g = b.parentElement;
        W[g.dataset.seg] = b.dataset.v;
        g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        writeChanged();
      } else if (e.target.closest('[data-a=x]')) K.closeModal();
    };
    sample.oninput = () => { W.sample = sample.value; writeChanged(); };
    wish.oninput = () => { W.wish = wish.value; writeChanged(); };
  }

  /* ───────── 기타 ───────── */
  function exportTxt() {
    if (!S) return;
    leaveView();
    const t = [S.title, '', '[소설 배경]', S.setting, '', '[등장인물]', S.chars, '', S.summary ? '[지난 줄거리]\n' + S.summary + '\n' : '', '[내용]', S.story].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain;charset=utf-8' }));
    a.download = (S.title || '이야기').replace(/[\\/:*?"<>|]/g, '_') + '.txt';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  async function delStory() {
    if (busy || !S) return;
    leaveView();
    const ok = await K.confirm('<b>' + esc(S.title) + '</b>을(를) 지울까?<br><small class="dim">지우면 되돌릴 수 없어.</small>', '지우기', '취소');
    if (!ok) return;
    clearTimeout(saveTimer);
    dirty = false;
    const id = S.id;
    try {
      const res = await call('/api/story?id=' + id, { method: 'DELETE' });
      if (!res.ok) throw await errorOf(res);
    } catch (e) { K.toast(esc(e.message), 'bad', 4000); return; }
    list = list.filter((s) => s.id !== id);
    S = null;
    if (list.length) await openStory(list[0].id);
    else { S = blank(); render(); }
    K.toast('🗑 지웠어', '', 1500);
  }
  function autoGrow() {
    const el = $('#input');
    el.style.height = 'auto';
    el.style.height = Math.min(160, el.scrollHeight + 2) + 'px';
  }
  function openSide() { document.body.classList.add('side-on'); fitCast(); }
  function closeSide() { document.body.classList.remove('side-on'); }
  // 새 이야기에 쓸 기본값. AI는 직접 골랐을 때만 기억한다 (seen: 그때 연결돼 있던 AI)
  function saveAiDefault(picked) {
    const def = K.loadJSON('sd_ai_default', {});
    Object.assign(def, { temp: S.ai.temp }, picked ? { provider: S.ai.provider, seen: provs.slice() } : {});
    K.saveJSON('sd_ai_default', def);
  }
  // 딥시크에 남은 돈 (AI 칸을 펼칠 때마다)
  async function showMoney() {
    const el = $('#dsMoney');
    el.hidden = true;
    if (!S || !$('#dAi').open || provOf() !== 'deepseek') return;
    try {
      const res = await call('/api/ai/deepseek/balance');
      const b = res.ok && ((await res.json()).balance_infos || [])[0];
      if (!b || provOf() !== 'deepseek') return;
      el.textContent = '💰 딥시크에 남은 돈: ' + (b.currency === 'CNY' ? '¥' : '$') + (+b.total_balance).toFixed(2);
      el.hidden = false;
    } catch (e) { }
  }
  function openAi() {
    if (innerWidth <= 860 || document.body.classList.contains('starting')) openSide();
    $('#dMore').open = true; $('#dAi').open = true;
    $('#dAi').scrollIntoView({ block: 'nearest' });
  }

  /* 다른 기기에서 고친 게 있으면 가져오기 (창으로 돌아올 때) */
  async function syncBack() {
    if (!S || busy || live || dirty || saving || editing || drawing || sheeting) return;
    await Promise.all([refreshList(), loadWrite()]);
    const meta = list.find((s) => s.id === S.id);
    if (meta && meta.updated > S.updated && !dirty && !busy) {
      await openStory(S.id);
      K.toast('다른 기기에서 쓴 내용을 불러왔어', 'good', 2200);
    }
  }

  /* ───────── 이벤트 연결 ───────── */
  function bind() {
    $('#lockForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const p = $('#lockPass').value;
      if (!p) { $('#lockMsg').textContent = '암호 문장을 넣어 줘.'; return; }
      login(p, $('#lockRemember').checked, false);
    });
    const field = (sel, key, after) => $(sel).addEventListener('input', (e) => { if (!S) return; S[key] = e.target.value; touch(); if (after) after(); });
    field('#fTitle', 'title', () => { fillList(); Boss.title(); });
    for (const k in PAIR) for (const q of PAIR[k]) field(q, k, () => { setBox(k, S[k]); status(); });
    bindCast();
    field('#fStyle', 'style', () => status());
    field('#fNotes', 'notes', () => status());
    field('#fSummary', 'summary', () => { sumInfo(); status(); });
    field('#fLook', 'look');
    $('#fProv').addEventListener('change', (e) => { S.ai.provider = e.target.value; S.ai.model = ''; $('#fModel').value = ''; touch(); saveAiDefault(true); fillModels(); status(); showMoney(); if (!busy && !live && !editing) renderStory(); });
    $('#fModel').addEventListener('change', (e) => { S.ai.model = e.target.value.trim(); touch(); status(); });
    $('#fModel').addEventListener('focus', () => { const p = provOf(); if (p && !modelLists[p]) listModels(p).catch(() => { }); });
    $('#fTemp').addEventListener('input', (e) => { S.ai.temp = +e.target.value; $('#tempVal').textContent = S.ai.temp.toFixed(2); touch(); saveAiDefault(); });
    $('#selStory').addEventListener('change', (e) => { if (S && e.target.value !== S.id) openStory(e.target.value); });
    $('#bNew').addEventListener('click', newStory);
    $('#bWrite').addEventListener('click', openWrite);
    $('#bBoss').addEventListener('click', () => Boss.toggle());
    $('#bSide').addEventListener('click', () => {
      if (document.body.classList.contains('side-on')) return closeSide();
      if (document.body.classList.contains('starting')) $('#dMore').open = true; // 시작할 땐 옆 칸에 더 보기뿐
      openSide();
    });
    $('#sideBg').addEventListener('click', closeSide);
    $('#bGo').addEventListener('click', () => go(false));
    $('#bRetry').addEventListener('click', () => go(true));
    $('#bUndo').addEventListener('click', undo);
    $('#bStop').addEventListener('click', () => { if (auto) auto.stop = true; if (ctrl) ctrl.abort(); });
    $('#bAuto').addEventListener('click', autoGo);
    const times = $('#fAuto'), lastTimes = st.get('sd_auto_n');
    if ([...times.options].some((o) => o.value === lastTimes)) times.value = lastTimes;
    times.addEventListener('change', () => st.set('sd_auto_n', times.value, true));
    $('#bStart').addEventListener('click', () => go(false));
    $('#bFill').addEventListener('click', fill);
    $('#sIdea').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (!busy) fill(); } });
    $('#bDraw').addEventListener('click', () => draw());
    $('#status').addEventListener('click', openAi);
    $('#dAi').addEventListener('toggle', showMoney);
    // 본문: 누르면 바로 고치기, 다른 곳을 누르면 저장
    const view = $('#storyView');
    view.addEventListener('focus', startEdit);
    view.addEventListener('input', onEdit);
    view.addEventListener('blur', () => { if (document.activeElement !== view) endEdit(); else if (touched && commitView()) touch(); }); // 창만 바꾼 거면 고치던 자리를 지킨다
    view.addEventListener('paste', (e) => { if (PLAIN === 'plaintext-only') return; e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text')); });
    view.addEventListener('pointerdown', (e) => { if (e.target.closest('figure')) e.preventDefault(); }); // 그림을 누를 땐 자판이 안 뜨게
    view.addEventListener('mousedown', (e) => { if (e.target.closest('figure')) e.preventDefault(); });
    view.addEventListener('click', (e) => { const f = e.target.closest('figure[data-k]'); if (f) openPic(f.dataset.k); });
    $('#bEdit').addEventListener('click', leaveView);
    $('#bExport').addEventListener('click', exportTxt);
    $('#bDelete').addEventListener('click', delStory);
    $('#bLogout').addEventListener('click', async () => { leaveView(); await flush(); S = null; list = []; lockScreen('잠갔어. 다시 쓰려면 암호 문장을 넣어 줘.'); });
    $('#bSumNow').addEventListener('click', async () => {
      if (busy || !S) return;
      if (S.story.length - S.sumUpTo < 3000) { K.toast('아직 정리할 만큼 길지 않아.', '', 1800); return; }
      ctrl = new AbortController();
      setBusy(true, '🧠 정리하는 중…');
      try { await ensureMemory(null, true); renderStory(); } catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 5000); }
      finally { ctrl = null; setBusy(false); sumInfo(); }
    });
    $('#bSumReset').addEventListener('click', async () => {
      if (busy || !S) return;
      if (S.summary && !(await K.confirm('지난 줄거리를 비울까? 다음 차례에 필요하면 다시 정리해.', '비우기', '취소'))) return;
      S.summary = ''; S.sumUpTo = 0; $('#fSummary').value = ''; touch(); sumInfo(); renderStory(); status();
    });
    const input = $('#input'), small = matchMedia('(max-width: 860px)'), hint = input.placeholder;
    const hints = () => { input.placeholder = small.matches ? '내 행동이나 대사' : hint; };
    hints();
    small.addEventListener('change', hints);
    input.addEventListener('input', autoGrow);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go(false); }
    });
    window.addEventListener('keydown', (e) => {
      if (K.modalKey(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (!busy && S) go(false); }
    });
    const paper = $('#paper');
    paper.addEventListener('click', () => { if (live) { live.shown = Math.max(live.shown, live.goal.length - 1); if (!live.raf) live.raf = requestAnimationFrame(stepLive); } });
    for (const ev of ['wheel', 'touchmove']) paper.addEventListener(ev, () => { if (live) live.follow = false; }, { passive: true }); // 직접 넘기면 따라가지 않는다
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (editing && touched && commitView()) touch(); save(); } else syncBack(); });
    window.addEventListener('beforeunload', (e) => { if (editing && touched && commitView()) touch(); if (dirty || saving) { save(); e.preventDefault(); e.returnValue = ''; } });
  }

  /* ───────── 시작 ───────── */
  bind();
  $('#ver').textContent = 'V' + document.documentElement.dataset.version;
  Boss.install({ title: () => (S && pass ? S.title + ' - ' : '') + '소설 책상', icon: '📖' });
  const saved = st.get('sd_pass');
  if (saved) {
    $('#lockMsg').textContent = '들어가는 중…';
    let remembered = false;
    try { remembered = !!localStorage.getItem('sd_pass'); } catch (e) { }
    $('#lockRemember').checked = remembered;
    login(saved, remembered, true).then((ok) => { if (!ok) $('#lockPass').focus(); });
  } else setTimeout(() => $('#lockPass').focus(), 50);

  // 테스트용
  window.__sd = { get S() { return S; }, get busy() { return busy; }, get live() { return live; }, get drawing() { return drawing; }, get sheeting() { return sheeting; }, get auto() { return auto; }, get W() { return W; }, BUDGET, SUM_CHUNK, go, undo, save, flush, models, noStream, buildPrompt, readFill, commitView, splice, paras };
})();
