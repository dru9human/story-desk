/* 소설 책상 — 화면
   흐름: 암호 문장으로 들어감 → 이야기 고르기 → 배경·등장인물 적기 → 엔터 → AI가 이어 씀.
   AI 키는 서버에만 있고, 이 화면은 서버(/api/…)하고만 이야기한다. */
(function () {
  'use strict';
  const K = window.K, Boss = window.Boss;
  const $ = K.$, $$ = K.$$, esc = K.esc;

  /* ───────── 설정값 ───────── */
  const NAME = { novelai: '노벨AI', gemini: '제미나이', grok: '그록' };
  const KEYNAME = { novelai: 'NOVELAI_KEY', gemini: 'GEMINI_KEY', grok: 'XAI_KEY' };
  // AI에게 한 번에 보여 줄 글자 수 (배경·등장인물·기억·최근 내용 합계). 넘으면 앞부분을 줄거리로 접는다.
  // 노벨AI GLM은 한글 1.1자 ≈ 1토큰. 구독 등급마다 기억 공간이 달라서, 넘친다는 답이 오면 스스로 줄인다.
  const BUDGET = { novelai: 22000, gemini: 240000, grok: 150000 };
  try { const b = +localStorage.getItem('sd_budget_novelai'); if (b >= 3000) BUDGET.novelai = b; } catch (e) { }
  const SUM_MAX = { novelai: 3000, gemini: 20000, grok: 15000 }; // 지난 줄거리가 이보다 길면 다시 압축
  const SUM_CHUNK = { novelai: 7000, gemini: 60000, grok: 40000 }; // 한 번에 줄거리로 접는 최대 분량
  const ctxError = () => Object.assign(new Error('노벨AI 기억 공간이 넘쳤어.'), { code: 'ctx' });
  const LEN = { short: { chars: 350, tok: 900 }, mid: { chars: 700, tok: 1600 }, long: { chars: 1200, tok: 2048 } };
  const TEMP_DEF = 0.85;
  const TURNS_MAX = 40;
  const OVERHEAD = 1400; // 규칙·머리말 몫

  const SYS = [
    '너는 한국어로 소설을 쓰는 작가이자, 사용자와 함께 이야기를 만들어 가는 진행자야.',
    '지킬 것:',
    '- [소설 배경]과 [등장인물]의 설정·성격·말투·관계를 그대로 지켜. 새 설정을 만들 땐 앞 내용과 어긋나지 않게 해.',
    '- [지난 줄거리]와 [꼭 기억할 것]은 이미 있었던 일이야. 잊지 말고 이어 가.',
    '- [지금까지 내용]의 바로 다음부터 써. 앞 내용을 다시 쓰거나 요약하지 마.',
    "- '▶'로 시작하는 줄은 사용자가 정한 주인공의 행동·말이야. 그걸 그대로 받아서 이야기를 이어 가.",
    '- 주인공의 말과 결정은 사용자 몫이야. 주인공 대사를 길게 지어내지 말고, 다른 인물의 반응과 주변 상황을 중심으로 써.',
    "- 서술과 대사를 섞어 장면을 생생하게 보여 줘. 감정은 '설렜다'처럼 설명하지 말고 행동·표정·숨결·감각으로 드러내.",
    '- 인물마다 말투가 달라야 해.',
    "- 번역투 말고 자연스러운 한국어 소설 문장으로 써. '그는', '그녀는'을 되풀이하지 마.",
    '- 사용자가 다음 행동을 고를 수 있는 순간에서 끊어. 교훈이나 요약으로 끝내지 마.',
    "- 제목, 해설, 인사말, 선택지 목록, '▶' 줄 없이 본문만 써.",
  ].join('\n');

  /* ───────── 상태 ───────── */
  let pass = '', provs = [], novelaiModel = 'glm-4-6';
  let list = []; // 서버에 있는 이야기 목록 [{id,title,updated,len}]
  let S = null; // 지금 이야기
  let busy = false, ctrl = null, busyTimer = null;
  let dirty = false, saving = false, saveTimer = null, savedOnce = false;
  let editMode = false, reveal = null;
  let tokenTable = null;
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
    const prov = provs.includes(def.provider) ? def.provider : provs[0] || 'novelai';
    let k = 1;
    while (list.some((s) => s.title === '새 이야기 ' + k)) k++;
    return {
      v: 1, id: newId(), title: '새 이야기 ' + k,
      setting: '', chars: '', style: '', notes: '', summary: '', sumUpTo: 0, story: '', turns: [],
      ai: { provider: prov, model: '', len: def.len || 'mid', temp: def.temp || TEMP_DEF },
      updated: now(),
    };
  }
  function fix(s) {
    const b = blank();
    s = Object.assign(b, s || {});
    s.ai = Object.assign(blank().ai, s.ai || {});
    if (!Array.isArray(s.turns)) s.turns = [];
    s.sumUpTo = K.clamp(+s.sumUpTo || 0, 0, s.story.length);
    return s;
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
      throw new Error('서버에 연결하지 못했어. 인터넷 연결을 확인해 줘.');
    }
    if (res.status === 401 && !res.headers.get('x-upstream')) {
      const d = await res.clone().json().catch(() => ({}));
      lockScreen(d.error || '암호 문장을 다시 넣어 줘.');
      throw new Error(d.error || '암호 문장이 틀렸어.');
    }
    return res;
  }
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
    else if (s === 402) m = who + ' 구독이 끝났거나 결제가 필요해.';
    else if (s === 403) m = who + '에서 막혔어. 구독 등급에서 못 쓰는 모델이거나 키 권한 문제야.';
    else if (s === 404) m = who + '에 그 모델이 없어. AI 설정에서 모델 칸을 비워 두면 자동으로 골라.';
    else if (s === 429) m = who + ' 쪽에서 너무 자주 불렀대. 잠깐 쉬었다가 다시 해 줘.';
    else if (s >= 500) m = who + ' 서버가 잠깐 문제가 있어. 조금 뒤에 다시 해 줘.';
    else m = who + ' 오류 (' + s + ')';
    return new Error(m + (detail ? ' — ' + detail : ''));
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
    await refreshList();
    const last = st.get('sd_last');
    const pick = list.find((s) => s.id === last) || list[0];
    if (pick) await openStory(pick.id);
    else { S = blank(); render(); }
    if (!provs.length) K.toast('AI 키가 아직 없어. 클라우드플레어 설정에서 NOVELAI_KEY를 넣어 줘.', 'bad', 6000);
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
    await flush();
    S = blank();
    dirty = false;
    render();
    closeSide();
    $('#fSetting').focus();
    if (innerWidth <= 860) openSide();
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
    const snap = S, body = JSON.stringify(S);
    setSave('저장 중…');
    try {
      const res = await call('/api/story?id=' + snap.id, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent(snap.title), 'x-updated': String(snap.updated) }, body });
      if (!res.ok) throw await errorOf(res);
      const i = list.findIndex((s) => s.id === snap.id), meta = { id: snap.id, title: snap.title, updated: snap.updated, len: snap.story.length };
      if (i >= 0) list[i] = meta; else list.unshift(meta);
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
  function render() {
    if (!S) return;
    $('#fTitle').value = S.title;
    $('#fSetting').value = S.setting;
    $('#fChars').value = S.chars;
    $('#fStyle').value = S.style;
    $('#fNotes').value = S.notes;
    $('#fSummary').value = S.summary;
    $('#fProv').value = provs.includes(S.ai.provider) ? S.ai.provider : (provs[0] || '');
    $('#fModel').value = S.ai.model || '';
    $$('#fLen button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.ai.len));
    $('#fTemp').value = S.ai.temp;
    $('#tempVal').textContent = (+S.ai.temp).toFixed(2);
    if (S.style) $('#dStyle').open = true;
    if (S.notes) $('#dNotes').open = true;
    if (editMode) leaveEdit(true);
    fillList();
    renderStory();
    status();
    setSave(savedOnce || list.some((s) => s.id === S.id) ? '저장됨 ✓' : '');
    fillModels();
    Boss.title();
  }
  function fmtPara(t) {
    let h = esc(t).replace(/'/g, '&#39;');
    // 대사(“…” "…" 「…」)는 살짝 밝게
    h = h.replace(/(“[^”\n]{0,400}”|&quot;[^\n]{0,400}?&quot;|「[^」\n]{0,400}」)/g, '<span class="q">$1</span>');
    return h;
  }
  function paras(text) {
    const out = [];
    const re = /\n\s*\n/g;
    let last = 0, m;
    while ((m = re.exec(text))) { push(last, m.index); last = m.index + m[0].length; }
    push(last, text.length);
    function push(a, b) { const t = text.slice(a, b); if (t.trim()) out.push({ a, b, t: t.replace(/^\s+|\s+$/g, '') }); }
    return out;
  }
  const MARK = '<div class="summark">— 여기까지는 🧠 지난 줄거리로 기억하고 있어 —</div>';
  // plain: 새로 쓴 부분처럼 줄거리 표시 없이 그릴 때
  function storyHtml(text, plain) {
    const up = plain ? 0 : S.sumUpTo;
    let html = '', marked = !(up > 0);
    for (const p of paras(text)) {
      if (!marked && p.a >= up) { html += MARK; marked = true; }
      const me = p.t.startsWith('▶');
      html += '<p class="' + (me ? 'me' : !plain && p.b <= up ? 'old' : '') + '">' + fmtPara(p.t) + '</p>';
    }
    if (!marked && up >= text.replace(/\s+$/, '').length) html += MARK;
    return html;
  }
  function renderStory() {
    stopReveal();
    const view = $('#storyView');
    if (!S.story.trim()) {
      view.innerHTML = '<div class="empty">' +
        (provs.length ? '' : '<p>⚠️ <b>AI 키가 아직 없어.</b> 클라우드플레어 설정에서 NOVELAI_KEY를 넣어 줘.</p>') +
        '<p><b>1.</b> 왼쪽 칸에 <b>소설 배경</b>이랑 <b>등장인물 설명</b>을 적어.</p>' +
        '<p><b>2.</b> 아래 칸에서 그냥 <b>엔터</b>를 누르면 AI가 첫 장면을 써 줘.</p>' +
        '<p><b>3.</b> 그다음엔 아래 칸에 내 행동이나 대사를 적고 엔터. AI가 그걸 받아서 이어 써.</p>' +
        '<p class="dim">↻ 다시 쓰기는 방금 부분만 새로 쓰고, ↶ 되돌리기는 방금 차례를 없던 일로 해. 내용은 ✏️ 고치기로 직접 고쳐도 돼. Esc를 누르면 엑셀 화면으로 숨어.</p>' +
        '</div>';
      return;
    }
    view.innerHTML = storyHtml(S.story);
  }
  function scrollEnd(force) {
    const p = $('#paper');
    if (force || p.scrollHeight - p.scrollTop - p.clientHeight < 160) p.scrollTop = p.scrollHeight;
  }

  /* 새로 쓴 부분을 타자 치듯 보여 주기 (누르면 바로 다 보임) */
  function showNew(from) {
    stopReveal();
    const view = $('#storyView'), full = S.story;
    view.innerHTML = storyHtml(full.slice(0, from)) + '<div class="new" id="newPart"></div>';
    const box = $('#newPart'), rest = full.slice(from);
    let i = 0;
    const step = () => {
      if (!reveal) return;
      i = Math.min(rest.length, i + Math.max(3, Math.round(rest.length / 220)));
      box.innerHTML = storyHtml(rest.slice(0, i), true) + (i < rest.length ? '<span class="cursor"></span>' : '');
      scrollEnd();
      if (i < rest.length) reveal.id = requestAnimationFrame(step);
      else { reveal = null; renderStory(); scrollEnd(); }
    };
    reveal = { id: requestAnimationFrame(step) };
    scrollEnd(true);
  }
  function stopReveal() {
    if (reveal) { cancelAnimationFrame(reveal.id); reveal = null; }
  }

  /* 상태줄: 어떤 AI, 기억 공간 얼마나 썼는지 */
  function status(extra) {
    const el = $('#status');
    if (busy) return;
    if (!S) { el.textContent = ''; return; }
    const p = provOf();
    if (!p) { el.innerHTML = '<span class="busy">AI 키가 없어 — 클라우드플레어 설정에서 넣어 줘</span>'; return; }
    const fixedLen = fixedText().length, recent = S.story.length - S.sumUpTo;
    const used = fixedLen + S.summary.length + recent + OVERHEAD;
    const m = S.ai.model || (p === 'novelai' ? novelaiModel : models[p] || '자동');
    el.textContent = NAME[p] + ' · ' + m + ' · 기억 ' + n(Math.min(used, BUDGET[p])) + ' / ' + n(BUDGET[p]) + '자' + (S.summary ? ' (줄거리 ' + n(S.summary.length) + '자 포함)' : '') + (extra ? ' · ' + extra : '');
  }
  function setBusy(on, label) {
    busy = on;
    document.body.classList.toggle('busy', on);
    $('#bGo').disabled = on;
    $('#bRetry').disabled = on;
    $('#bUndo').disabled = on;
    $('#bEdit').disabled = on;
    $('#bStop').hidden = !on;
    clearInterval(busyTimer);
    if (on) {
      const t0 = now(), el = $('#status');
      const tick = () => { el.innerHTML = '<span class="busy">' + esc(label || '✍️ 쓰는 중…') + ' ' + Math.floor((now() - t0) / 1000) + '초</span>'; };
      tick();
      busyTimer = setInterval(tick, 1000);
    } else status();
  }
  function busyLabel(t) {
    if (!busy) return;
    clearInterval(busyTimer);
    const t0 = now(), el = $('#status');
    const tick = () => { el.innerHTML = '<span class="busy">' + esc(t) + ' ' + Math.floor((now() - t0) / 1000) + '초</span>'; };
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
    $('#fModel').placeholder = '자동' + (p === 'novelai' ? ' (' + novelaiModel + ')' : models[p] ? ' (' + models[p] + ')' : '으로 고르기');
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
    const ids = await listModels(p);
    let best = '';
    if (p === 'grok' && ids.includes('grok-4.5')) best = 'grok-4.5'; // 소설 쓰기에 제일 좋다고 본 그록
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
  async function readChat(res) {
    const raw = await res.text().catch(() => '');
    const out = { content: '', reasoning: '', finish: '', tokenIds: [], answerTokens: 0 };
    const str = (v) => typeof v === 'string' ? v : Array.isArray(v) ? v.map(str).join('') : v && typeof v === 'object' ? (typeof v.text === 'string' ? v.text : typeof v.content === 'string' ? v.content : '') : '';
    const take = (c) => {
      if (!c || typeof c !== 'object') return;
      const m = c.message || c.delta || {};
      out.content += str(m.content) || str(c.text);
      out.reasoning += str(m.reasoning_content) || str(m.reasoning);
      const ids = c.token_ids || m.token_ids || c.output_ids;
      if (Array.isArray(ids)) out.tokenIds.push(...ids.filter(Number.isInteger));
      if (c.finish_reason) out.finish = String(c.finish_reason);
    };
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { }
    if (d && typeof d === 'object') {
      take(Array.isArray(d.choices) ? d.choices[0] : null);
      if (!out.content && typeof d.output === 'string') out.content = d.output;
      if (d.usage && Number.isInteger(d.usage.completion_tokens)) out.answerTokens = d.usage.completion_tokens;
    } else if (/^data:/m.test(raw)) {
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^data:\s?(.*)$/);
        if (!m || !m[1].trim() || m[1].trim() === '[DONE]') continue;
        try { const c = JSON.parse(m[1]); take(Array.isArray(c && c.choices) ? c.choices[0] : null); } catch (e) { }
      }
    }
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

  /* ───────── AI 부르기 ───────── */
  async function aiChat(system, user, opt) {
    const p = provOf();
    if (!p) throw new Error('AI 키가 없어. 클라우드플레어 설정에서 NOVELAI_KEY를 넣어 줘.');
    const temp = opt.temp == null ? +S.ai.temp : opt.temp;
    const signal = ctrl ? ctrl.signal : undefined;
    const post = (body) => call('/api/ai/' + p + '/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });

    if (p === 'novelai') {
      let model = S.ai.model || novelaiModel;
      const body = (m) => ({ model: m, messages: [{ role: 'system', content: system }, { role: 'user', content: user + '\n/nothink' }], max_tokens: Math.min(opt.tok, 2048), temperature: temp, enable_thinking: false, stream: false });
      let res = await post(body(model));
      if (!res.ok && res.headers.get('x-upstream')) {
        const t = await res.clone().text().catch(() => '');
        if ([400, 413, 422].includes(res.status) && /context|length|token|too long|exceed|maximum/i.test(t)) throw ctxError();
      }
      if ([400, 403, 404].includes(res.status) && res.headers.get('x-upstream') && !S.ai.model) {
        const ids = await listModels(p).catch(() => []);
        const next = ids.find((id) => /glm/i.test(id) && id !== model) || ids.find((id) => id !== model);
        if (next) { model = next; res = await post(body(model)); }
      }
      if (!res.ok) throw await errorOf(res, p);
      const r = await readChat(res);
      let text = clean(r.content);
      if (!text && r.reasoning.trim() && r.finish !== 'length') text = clean(r.reasoning);
      if (!text && r.tokenIds.length) {
        const table = await loadTokens();
        const own = r.answerTokens > 0 && r.answerTokens < r.tokenIds.length ? r.tokenIds.slice(-r.answerTokens) : r.tokenIds;
        text = clean(glmDecode(own, table));
      }
      if (!text) throw new Error('노벨AI가 빈 글을 보냈어' + (r.finish === 'length' ? ' (생각하다 길이를 다 썼어)' : '') + '. 다시 해 줘.');
      return { text, model, cut: r.finish === 'length' };
    }

    if (p === 'gemini') {
      let model = S.ai.model || await pickModel(p);
      const body = (m) => ({ model: m, systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: temp, maxOutputTokens: 8192 } });
      let res = await post(body(model));
      if (res.status === 404 && res.headers.get('x-upstream') && !S.ai.model) { model = await pickModel(p, true); res = await post(body(model)); }
      if (!res.ok) throw await errorOf(res, p);
      const d = await res.json().catch(() => null);
      const block = d && d.promptFeedback && d.promptFeedback.blockReason;
      if (block) throw new Error('제미나이가 이 내용은 막았어 (' + block + '). 내용을 조금 바꾸거나 다른 AI로 해 줘.');
      const c = d && d.candidates && d.candidates[0];
      const text = clean(((c && c.content && c.content.parts) || []).filter((x) => !x.thought).map((x) => x.text || '').join(''));
      const why = c && c.finishReason;
      if (!text) throw new Error(why && why !== 'STOP' && why !== 'MAX_TOKENS' ? '제미나이가 이 내용은 막았어 (' + why + '). 내용을 조금 바꾸거나 다른 AI로 해 줘.' : '제미나이가 빈 글을 보냈어. 다시 해 줘.');
      return { text, model, cut: why === 'MAX_TOKENS' };
    }

    // 그록
    let model = S.ai.model || await pickModel(p);
    const body = (m) => ({ model: m, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: Math.max(opt.tok * 3, 4000), temperature: temp });
    let res = await post(body(model));
    if ([400, 404].includes(res.status) && res.headers.get('x-upstream') && !S.ai.model) { model = await pickModel(p, true); res = await post(body(model)); }
    if (!res.ok) throw await errorOf(res, p);
    const r = await readChat(res);
    const text = clean(r.content);
    if (!text) throw new Error('그록이 빈 글을 보냈어. 다시 해 줘.');
    return { text, model, cut: r.finish === 'length' };
  }

  /* ───────── 기억 (줄거리 접기) ───────── */
  function fixedText() {
    return [S.setting, S.chars, S.style, S.notes].join('\n');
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
    const user = '아래는 연재 중인 소설의 한 부분이야. 다음 이야기를 이어 쓸 때 기억해야 할 것만 줄거리로 정리해 줘.\n' +
      '- 일어난 사건을 순서대로\n- 인물 사이 관계와 감정의 변화, 한 약속, 밝혀진 비밀, 중요한 물건·장소, 바뀐 상황\n' +
      "- '- '로 시작하는 짧은 문장 목록으로, 600자 안으로\n- 원문에 없는 내용은 지어내지 마\n\n[정리할 부분]\n" + chunk;
    const r = await aiChat(sys, user, { tok: 1200, temp: 0.3 });
    return r.text;
  }
  async function compressSummary(limit) {
    const sys = '너는 소설 편집자야. 요청한 정리만 하고, 다른 말은 하지 마.';
    const user = '아래는 연재 중인 소설의 지난 줄거리야. 다음 이야기에 꼭 필요한 것만 남겨서 ' + limit + "자 안으로 다시 정리해 줘. 사건 순서, 인물 관계, 약속, 비밀은 남겨. '- '로 시작하는 목록으로.\n\n[지난 줄거리]\n" + S.summary;
    const r = await aiChat(sys, user, { tok: 1800, temp: 0.3 });
    return r.text;
  }
  // 필요하면 앞부분을 줄거리로 접는다. force면 최근 몫만 남기고 다 접는다.
  async function ensureMemory(turn, force) {
    const p = provOf();
    const budget = BUDGET[p];
    const fixedLen = fixedText().length + OVERHEAD;
    if (fixedLen > budget * 0.6) K.toast('배경·등장인물 설명이 너무 길어서 AI가 최근 내용을 조금밖에 못 봐. 조금 줄여 줘.', 'bad', 5000);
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
    if (folded) { $('#dSum').open = true; sumInfo(); }
    return folded;
  }
  function sumInfo() {
    $('#sumInfo').textContent = S && S.summary ? n(S.summary.length) + '자 · 앞 ' + n(S.sumUpTo) + '자까지' : '';
  }

  /* ───────── 이어 쓰기 ───────── */
  function buildPrompt() {
    const p = provOf();
    const budget = BUDGET[p];
    const L = LEN[S.ai.len] || LEN.mid;
    const blocks = [];
    blocks.push('[소설 배경]\n' + (S.setting.trim() || '(따로 없음 — 지금까지 내용에 맞게)'));
    blocks.push('[등장인물]\n' + (S.chars.trim() || '(따로 없음)'));
    if (S.notes.trim()) blocks.push('[꼭 기억할 것]\n' + S.notes.trim());
    if (S.summary.trim()) blocks.push('[지난 줄거리]\n' + S.summary.trim());
    const fixedLen = blocks.join('\n\n').length + OVERHEAD + S.style.length;
    let recent = S.story.slice(S.sumUpTo).trim();
    const room = Math.max(1500, budget - fixedLen);
    let cutHead = false;
    if (recent.length > room) { recent = recent.slice(recent.length - room); const i = recent.indexOf('\n\n'); if (i >= 0 && i < 1200) recent = recent.slice(i + 2); cutHead = true; }
    blocks.push('[지금까지 내용]\n' + (recent ? (cutHead || S.sumUpTo > 0 ? '(…앞부분은 지난 줄거리에…)\n' : '') + recent : '(아직 없음)'));
    const lastPara = paras(S.story).pop();
    let task;
    if (!S.story.trim()) task = '이야기의 첫 장면을 써.';
    else if (lastPara && lastPara.t.startsWith('▶')) task = "[지금까지 내용]의 마지막 '▶' 줄은 주인공이 방금 한 행동·말이야. 그걸 받아서 바로 다음 장면을 이어 써.";
    else task = '[지금까지 내용]에 바로 이어서 다음 장면을 써.';
    let tail = '[이번 차례]\n' + task + '\n분량: 약 ' + L.chars + '자.';
    if (S.style.trim()) tail += '\n\n[작가 지시] (위 규칙과 다르면 이걸 따라)\n' + S.style.trim();
    blocks.push(tail);
    return { system: SYS, user: blocks.join('\n\n'), tok: L.tok };
  }
  function appendText(text) {
    const base = S.story.replace(/\s+$/, '');
    S.story = base ? base + '\n\n' + text : text;
    return base ? base.length + 2 : 0;
  }
  async function go(retry) {
    if (busy || !S) return;
    if (editMode) leaveEdit();
    if (!provOf()) { K.toast('AI 키가 없어. 클라우드플레어 설정에서 NOVELAI_KEY를 넣어 줘.', 'bad', 4000); return; }
    const inputEl = $('#input');
    let turn, oldAi = '', input = '';
    if (retry) {
      turn = S.turns[S.turns.length - 1];
      if (!turn || turn.aiStart == null || turn.aiStart > S.story.length) { K.toast('다시 쓸 부분이 없어.', '', 1800); return; }
      oldAi = S.story.slice(turn.aiStart);
      S.story = S.story.slice(0, turn.aiStart).replace(/\s+$/, '');
    } else {
      input = inputEl.value.trim();
      turn = { before: S.story.length, input };
      if (input) appendText('▶ ' + input);
      inputEl.value = '';
      autoGrow();
    }
    ctrl = new AbortController();
    setBusy(true, retry ? '↻ 다시 쓰는 중…' : '✍️ 쓰는 중…');
    renderStory();
    scrollEnd(true);
    try {
      let r;
      for (let attempt = 0; ; attempt++) {
        try {
          await ensureMemory(turn);
          busyLabel(retry ? '↻ 다시 쓰는 중…' : '✍️ 쓰는 중…');
          const pr = buildPrompt();
          r = await aiChat(pr.system, pr.user, { tok: pr.tok });
          break;
        } catch (e) {
          if (e.code !== 'ctx' || attempt >= 3 || BUDGET.novelai <= 3000) throw e.code === 'ctx' ? new Error('노벨AI 기억 공간이 너무 작아. 배경·등장인물 설명을 줄여 줘.') : e;
          BUDGET.novelai = Math.max(3000, Math.floor(BUDGET.novelai * 0.6));
          try { localStorage.setItem('sd_budget_novelai', String(BUDGET.novelai)); } catch (x) { }
          K.toast('노벨AI 기억 공간이 생각보다 작아서 ' + n(BUDGET.novelai) + '자로 줄였어', '', 3500);
        }
      }
      const from = appendText(r.text);
      turn.aiStart = from;
      if (!retry) { S.turns.push(turn); if (S.turns.length > TURNS_MAX) S.turns.shift(); }
      touch();
      setBusy(false);
      status(r.cut ? '분량이 차서 중간에 끊겼어, 엔터로 이어 쓰기' : '');
      showNew(from);
    } catch (e) {
      // 실패하면 원래대로
      if (retry) S.story = (S.story.replace(/\s+$/, '') + (oldAi ? '\n\n' + oldAi : '')).replace(/^\n+/, '');
      else { S.story = S.story.slice(0, turn.before); if (input && !inputEl.value) { inputEl.value = input; autoGrow(); } }
      if (turn.sumSaved) { /* 줄거리 정리는 이미 된 거라 그대로 둔다 */ }
      setBusy(false);
      renderStory();
      if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 6000);
      else K.toast('멈췄어.', '', 1500);
    } finally {
      ctrl = null;
      sumInfo();
    }
  }
  function undo() {
    if (busy || !S) return;
    if (editMode) leaveEdit();
    const turn = S.turns.pop();
    if (!turn) { K.toast('되돌릴 차례가 없어. (직접 고친 뒤에는 기록이 지워져)', '', 2600); return; }
    const removed = S.story.slice(turn.before);
    S.story = S.story.slice(0, turn.before).replace(/\s+$/, '');
    if (turn.sumSaved) { S.summary = turn.sumBefore || ''; S.sumUpTo = turn.sumUpToBefore || 0; $('#fSummary').value = S.summary; sumInfo(); }
    S.sumUpTo = Math.min(S.sumUpTo, S.story.length);
    if (turn.input && !$('#input').value) { $('#input').value = turn.input; autoGrow(); }
    touch();
    renderStory();
    status();
    K.toast('↶ 방금 차례를 되돌렸어' + (removed.length ? ' (' + n(removed.length) + '자)' : ''), '', 1800);
  }

  /* ───────── 직접 고치기 ───────── */
  function enterEdit() {
    if (busy) return;
    stopReveal();
    editMode = true;
    const ta = $('#storyEdit');
    ta.value = S.story;
    ta.hidden = false;
    $('#storyView').hidden = true;
    $('#bEdit').textContent = '✅ 다 고쳤어';
    ta.focus();
  }
  function leaveEdit(silent) {
    if (!editMode) return;
    editMode = false;
    const ta = $('#storyEdit');
    const val = ta.value.replace(/\r/g, '');
    if (!silent && val !== S.story) {
      S.story = val;
      S.turns = [];
      S.sumUpTo = Math.min(S.sumUpTo, S.story.length);
      touch();
    }
    ta.hidden = true;
    $('#storyView').hidden = false;
    $('#bEdit').textContent = '✏️ 고치기';
    renderStory();
    status();
  }

  /* ───────── 기타 ───────── */
  function exportTxt() {
    if (!S) return;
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
  function openSide() { document.body.classList.add('side-on'); }
  function closeSide() { document.body.classList.remove('side-on'); }
  function saveAiDefault() { K.saveJSON('sd_ai_default', { provider: S.ai.provider, len: S.ai.len, temp: S.ai.temp }); }

  /* 다른 기기에서 고친 게 있으면 가져오기 (창으로 돌아올 때) */
  async function syncBack() {
    if (!S || busy || dirty || saving || editMode) return;
    await refreshList();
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
    field('#fSetting', 'setting', () => status());
    field('#fChars', 'chars', () => status());
    field('#fStyle', 'style', () => status());
    field('#fNotes', 'notes', () => status());
    field('#fSummary', 'summary', () => { sumInfo(); status(); });
    $('#fProv').addEventListener('change', (e) => { S.ai.provider = e.target.value; S.ai.model = ''; $('#fModel').value = ''; touch(); saveAiDefault(); fillModels(); status(); });
    $('#fModel').addEventListener('change', (e) => { S.ai.model = e.target.value.trim(); touch(); status(); });
    $('#fModel').addEventListener('focus', () => { const p = provOf(); if (p && !modelLists[p]) listModels(p).catch(() => { }); });
    $$('#fLen button').forEach((b) => b.addEventListener('click', () => { S.ai.len = b.dataset.v; $$('#fLen button').forEach((x) => x.classList.toggle('on', x === b)); touch(); saveAiDefault(); }));
    $('#fTemp').addEventListener('input', (e) => { S.ai.temp = +e.target.value; $('#tempVal').textContent = S.ai.temp.toFixed(2); touch(); saveAiDefault(); });
    $('#selStory').addEventListener('change', (e) => { if (S && e.target.value !== S.id) openStory(e.target.value); });
    $('#bNew').addEventListener('click', newStory);
    $('#bBoss').addEventListener('click', () => Boss.toggle());
    $('#bSide').addEventListener('click', () => document.body.classList.contains('side-on') ? closeSide() : openSide());
    $('#sideBg').addEventListener('click', closeSide);
    $('#bGo').addEventListener('click', () => go(false));
    $('#bRetry').addEventListener('click', () => go(true));
    $('#bUndo').addEventListener('click', undo);
    $('#bStop').addEventListener('click', () => { if (ctrl) ctrl.abort(); });
    $('#bEdit').addEventListener('click', () => editMode ? leaveEdit() : enterEdit());
    $('#bExport').addEventListener('click', exportTxt);
    $('#bDelete').addEventListener('click', delStory);
    $('#bLogout').addEventListener('click', async () => { await flush(); S = null; list = []; lockScreen('잠갔어. 다시 쓰려면 암호 문장을 넣어 줘.'); });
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
    const input = $('#input');
    input.addEventListener('input', autoGrow);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go(false); }
    });
    window.addEventListener('keydown', (e) => {
      if (K.modalKey(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (!busy && S) go(false); }
    });
    $('#paper').addEventListener('click', () => { if (reveal) { stopReveal(); renderStory(); scrollEnd(); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else syncBack(); });
    window.addEventListener('beforeunload', (e) => { if (dirty || saving) { save(); e.preventDefault(); e.returnValue = ''; } });
  }

  /* ───────── 시작 ───────── */
  bind();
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
  window.__sd = { get S() { return S; }, get busy() { return busy; }, BUDGET, SUM_CHUNK, go, undo, save, flush, models };
})();
