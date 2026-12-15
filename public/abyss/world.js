/* 아비스 — 나만의 세계 (world.js)
   흐름: 🌍 새 세계 만들기 → ① 세계·나·인물 적기 → ② 장소 정하기 → ✨ 확인
        → 📝 세계 정리(노벨AI 글 AI: 일정·프롤로그) + ✍️ 그림 프롬프트(그록) → 🎨 그림(노벨AI) → 게임 시작
   그림은 전부 노벨AI가 그려:
     · 기본 그림: 정밀 참조로 인물 레퍼런스를 따라 그림 (그림체 기준 인물이 따로 있으면 그 그림체로)
     · 표정 6개: 얼굴만 고쳐 그리기 — AI가 기본 그림을 보고 특징·인물별 감정 표현·눈/입 위치를 뽑고(c.fx),
       노벨AI 인페인팅으로 눈·눈썹·입만 다시 그려 원본에 붙임. 바탕은 기본 그림과 같은 모양으로 지우고, AI가 원본과 비교해 검수
       (예전 방식도 남아 있음: 전체를 새로 그리기 / 감독 도구 '감정')
     · 장소: 정밀 참조 '그림체'만 — 기준 인물 그림에서 그림체만 가져옴
     · 특별 장면: 대화 AI가 '장면:'을 적으면 그록이 최근 대화를 읽고 프롬프트를 쓰고, 상대 인물을 참조로 그림
   그록 키(XAI_KEY)가 없으면 프롬프트는 노벨AI 글 AI가 대신 써. 키는 서버에만 있어. */
(function () {
  'use strict';
  const K = window.K, $ = K.$, esc = K.esc;
  const A = () => window.ABYSS; // game.js가 열어 둔 손잡이 (부를 때 찾아)

  /* ───────── 정해 둔 값 ───────── */
  const MOODS = [
    { m: 'h', n: '웃음', e: 'happy', x: 'smile', g: 'smile, happy' },
    { m: 'b', n: '부끄', e: 'shy', x: 'blush', g: 'blush, embarrassed, shy' },
    { m: 's', n: '슬픔', e: 'sad', x: '', g: 'sad, downcast eyes, frown', ng: 'tears, crying, streaming tears' },
    { m: 'o', n: '놀람', e: 'surprised', x: '', g: 'surprised, wide-eyed, open mouth' },
    { m: 'w', n: '걱정', e: 'worried', x: '', g: 'worried, furrowed brow, frown' },
    { m: 'a', n: '화남', e: 'angry', x: '', g: 'angry, frown, annoyed' },
  ];
  // 표정 '새로 그리기'의 감정 프롬프트 (기본 프롬프트에 그대로, 가중치 2::…:: 포함). 플레이어가 노벨AI에서 직접 해 보고 잘 나온 것
  const MOOD_P = {
    h: 'bright smile, laughing, happy expression, cheerful face, open mouth, 2::+++::',
    b: '2::blushing, embarrassed, averted gaze, shy smile, @_@::, 1.8::fingers touching, fidgeting, holding cheeks::',
    s: '2::teary eyes, downcast gaze, trembling lips::, 1.8::drooped shoulders, sniffle, wiping tears with hands::',
    o: '2::surprised, wide eyes, open mouth, raised eyebrows::, 1.8::sudden motion, startled posture, ^^^::',
    w: '2::scared, pale face, wide eyes, trembling pupils, open mouth, shivering, horrified, tears::',
    a: '2::angry, furrowed brow, gritted teeth, glaring, vein popping, intense stare, shouting::',
  };
  // 표정 그리는 방법: 'paint' 얼굴만 고쳐 그리기(인페인팅) / 'gen' 새로 그리기(기본 그림 참조, 장당 5 Anlas) / 'aug' 감정 바꾸기(무료). 예전 세계는 감정 바꾸기
  const emoAug = (W) => (W.emoMode ? W.emoMode === 'aug' : true);
  // 노벨AI 그림 모델 (노벨AI 웹 화면과 같은 기본값)
  const NMODEL = {
    'nai-diffusion-4-5-full': { n: 'V4.5 Full', d: '오푸스면 보통 크기 무제한 무료', scale: 5, q: 'very aesthetic, masterpiece, no text', fit: 'bucket' },
    'nai-diffusion-5-full': { n: 'V5 Full', d: '더 예쁘지만 오푸스 사용량 바를 써', scale: 7, q: 'very aesthetic, masterpiece, no text', fit: 'limit' },
  };
  const DEF_MODEL = 'nai-diffusion-4-5-full';
  const UC = 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page';
  // 아이처럼 보이는 그림을 막는 빼기 태그 (등장인물은 모두 성인) — 지우지 말 것
  const NEG_MINOR = 'child, young, loli, shota';
  const NEG_PERSON = NEG_MINOR + ', text, watermark, signature, speech bubble';
  // 특별 장면이 만화 칸(4컷 같은)으로 나뉘지 않게
  const NEG_PANELS = 'comic, 4koma, multiple panels, panel layout, split screen, collage';
  const NEG_NOBODY = '1girl, 1boy, solo, person, people, character, anthro, furry, animal, text, watermark, signature';
  const PORTRAIT = [832, 1216], LAND = [1216, 832];
  const COLORS = ['#f2b77c', '#7ee0c8', '#b9a7ff', '#ff8f8f', '#9fd16b', '#ffd166', '#8fc7ff', '#f7a8d8'];
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const MAX_CHARS = 7, MIN_PLACES = 3, MAX_PLACES = 10, ADULT = 19;
  const DRAFT_KEY = 'ab_draft', CACHE = 'abyss-art-v1';
  const REF_ANLAS = 5; // 정밀 참조 한 장당 Anlas

  /* ───────── 작은 도구 ───────── */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const join = (...a) => a.map((s) => String(s == null ? '' : s).trim().replace(/^[,\s]+|[,\s]+$/g, '')).filter(Boolean).join(', ');
  const josa = (w, a, b) => { w = String(w || ''); const c = w.charCodeAt(w.length - 1); return w + ((c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b); };
  const iga = (w) => josa(w, '이', '가');
  const eul = (w) => josa(w, '을', '를');
  const wa = (w) => josa(w, '과', '와');
  const rang = (w) => josa(w, '이랑', '랑');
  const oneLine = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n || 200);
  const newWid = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/g, '').slice(0, 20);
  // 노벨AI 프롬프트는 영어 태그만 (다른 글자·줄바꿈은 뺌)
  const cleanTags = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ', ').replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').replace(/(, )+/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '').slice(0, 1200);
  const tagList = (s) => cleanTags(s).split(', ').map((t) => t.trim()).filter(Boolean);
  const dedupe = (a) => { const seen = new Set(); return a.filter((t) => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); };
  // 그림을 여러 칸으로 나누는 태그 (comic, 4koma, panels …) — 'control panel' 같은 물건 태그는 그대로 둬
  const PANEL_RE = /^(panels?|panel layout|multiple (views|panels|frames|images)|split (screen|view)|sequence|sequential|before and after|reference sheet|character sheet|turnaround|progression)$|\b(comics?|manga|doujinshi|webtoon|[2-9]?koma|yonkoma|storyboard|collage)\b/i;
  // 어린 모습으로 끌고 가는 태그 (등장인물은 모두 성인)
  const MINOR_RE = /\b(loli\w*|shota\w*|child(ren)?|kids?|toddlers?|bab(y|ies)|infants?|underage|minors?|preteens?|teen(ager)?s?|young(er)?|aged down|elementary|middle school|high school|kindergarten|school uniform|serafuku|gakuran|randoseru)\b/i;
  const GENDER_RE = /^1(boy|girl|other)$/i;
  const safeTags = (s) => tagList(s).filter((t) => !MINOR_RE.test(t) && !PANEL_RE.test(t));
  // 내가 직접 적은 그림 태그(전용 태그)를 성별·생김새 태그로 나눠서 씀. 비우면 그록이 쓴 태그로 돌아가
  function applyOwnTags(x) {
    if (!x) return;
    const own = safeTags(x.utags);
    if (!own.length) {
      if (x.gtags != null) { x.tags = x.gtags; x.gender = x.ggender || x.gender || ''; delete x.gtags; delete x.ggender; }
      x.utags = '';
      return;
    }
    if (x.gtags == null) { x.gtags = x.tags || ''; x.ggender = x.gender || ''; }
    const g = own.find((t) => GENDER_RE.test(t));
    if (g) x.gender = g.toLowerCase();
    x.tags = own.filter((t) => !GENDER_RE.test(t) && t.toLowerCase() !== 'adult').join(', ');
  }
  const charOf = (W, id) => (W.chars || []).find((c) => c.id === id) || null;
  // 가중치(2::…::)는 그대로 두고 다듬기: 붙여 넣다 생긴 링크 모양을 풀고, 아이처럼 보이는 태그·칸 나누는 태그는 'adult'로 바꿈
  function weightSafe(v) {
    const t = cleanTags(String(v == null ? '' : v).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
    return t.split(', ').map((x) => {
      const m = x.match(/^(-?\d+(?:\.\d+)?::)?(.*?)(::)?$/), core = m ? m[2] : x;
      return MINOR_RE.test(core) || PANEL_RE.test(core) ? (m ? (m[1] || '') + 'adult' + (m[3] || '') : 'adult') : x;
    }).filter(Boolean).join(', ');
  }
  const moodPrompt = (W, m) => weightSafe((W.moodP && W.moodP[m]) || MOOD_P[m] || '');
  function errMsg(e) { return e && e.message ? e.message : String(e || '알 수 없는 문제'); }

  /* ───────── 그림 보관 (서버 + 브라우저 캐시) ───────── */
  const urls = new Map(), pending = new Map();
  let cur = null; // 지금 게임의 세계
  const imgPath = (w, k) => '/api/img?w=' + w + '&k=' + encodeURIComponent(k);
  async function openCache() { try { return window.caches ? await caches.open(CACHE) : null; } catch (e) { return null; } }
  async function artBlob(w, k) {
    const path = imgPath(w, k), cache = await openCache();
    if (cache) { try { const hit = await cache.match(path); if (hit) return await hit.blob(); } catch (e) { } }
    const res = await A().call(path);
    if (!res.ok) throw await A().errorOf(res);
    const b = await res.blob();
    if (cache) { try { await cache.put(path, new Response(b, { headers: { 'content-type': b.type || res.headers.get('content-type') || 'image/webp' } })); } catch (e) { } }
    return b;
  }
  const urlOf = (w, k) => urls.get(w + '/' + k) || null;
  function ensure(w, k) {
    const id = w + '/' + k;
    if (urls.has(id)) return Promise.resolve(urls.get(id));
    if (pending.has(id)) return pending.get(id);
    const p = artBlob(w, k).then((b) => { const u = URL.createObjectURL(b); urls.set(id, u); pending.delete(id); return u; }, (e) => { pending.delete(id); throw e; });
    pending.set(id, p);
    return p;
  }
  // 레퍼런스 그림 올리기 (긴 쪽 1536까지 줄여서) → 저장한 이름
  async function putRef(w, name, file) {
    if (!/^image\//.test(file.type || '') && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || '')) throw new Error('그림 파일만 넣을 수 있어.');
    const blob = await shrink(file, 1536, true);
    const k = name + '.' + (Date.now() % 1000000);
    await put(w, k, blob);
    return k;
  }
  // 그림 주소가 망가졌을 때 처음부터 다시 받기
  async function reload(w, k) {
    const id = w + '/' + k, u = urls.get(id);
    urls.delete(id);
    if (u) setTimeout(() => URL.revokeObjectURL(u), 5000);
    const cache = await openCache();
    if (cache) { try { await cache.delete(imgPath(w, k)); } catch (e) { } }
    return ensure(w, k);
  }
  async function put(w, k, blob) {
    const res = await A().call(imgPath(w, k), { method: 'PUT', headers: { 'content-type': blob.type || 'image/webp' }, body: blob });
    if (!res.ok) throw await A().errorOf(res);
    const cache = await openCache();
    if (cache) { try { await cache.put(imgPath(w, k), new Response(blob, { headers: { 'content-type': blob.type || 'image/webp' } })); } catch (e) { } }
    const id = w + '/' + k, old = urls.get(id);
    if (old) URL.revokeObjectURL(old);
    const u = URL.createObjectURL(blob);
    urls.set(id, u);
    return u;
  }
  function drop(w, k) {
    if (!k) return;
    A().call(imgPath(w, k), { method: 'DELETE' }).catch(() => { });
    openCache().then((c) => c && c.delete(imgPath(w, k))).catch(() => { });
    const id = w + '/' + k, u = urls.get(id);
    if (u) { urls.delete(id); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  }
  async function pool(list, n, fn) {
    let i = 0;
    const run = async () => { while (i < list.length) { const x = list[i++]; await fn(x); } };
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, run));
  }
  // 게임 화면이 부르는 그림 주소: 이름(c1_h, bg_p2) → 미리 불러 둔 주소
  function src(name) {
    const W = cur;
    if (!W) return BLANK;
    let k = W.art[name];
    if (!k && /^c\d+_[a-z]$/.test(name)) k = W.art[name.replace(/_[a-z]$/, '_n')]; // 표정이 아직 없으면 기본 얼굴
    if (!k) return BLANK;
    const u = urlOf(W.id, k);
    if (u) return u;
    ensure(W.id, k).then(() => A().artReady && A().artReady()).catch(() => { });
    return BLANK;
  }
  // 대화 기록 속 특별 장면: 있으면 주소, 없으면 불러오고 null
  function sceneUrl(w, k, done) {
    const u = urlOf(w, k);
    if (u) return u;
    ensure(w, k).then((x) => done && done(x)).catch(() => { });
    return null;
  }
  async function load(W, onStep) {
    cur = W;
    const need = Object.keys(W.art || {}).filter((n) => !/_raw$/.test(n)).map((n) => W.art[n]);
    let done = 0;
    await pool(need, 4, async (k) => { try { await ensure(W.id, k); } catch (e) { } done++; if (onStep) onStep(done, need.length); });
  }

  /* ───────── 그림 다루기 (브라우저 캔버스) ───────── */
  async function bitmapOf(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) { } }
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { ok(im); setTimeout(() => URL.revokeObjectURL(u), 2000); };
      im.onerror = () => { URL.revokeObjectURL(u); no(new Error('그림 파일을 읽지 못했어.')); };
      im.src = u;
    });
  }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  const toBlob = (c, type, q) => new Promise((ok) => c.toBlob((b) => ok(b), type, q));
  async function encode(c, alpha) {
    let b = await toBlob(c, 'image/webp', 0.88);
    if (!b || b.type !== 'image/webp') b = await toBlob(c, alpha ? 'image/png' : 'image/jpeg', 0.9); // 사파리는 webp를 못 만들어
    if (!b) throw new Error('그림을 저장 형식으로 바꾸지 못했어.');
    if (b.size > 1_650_000) {
      const s = Math.sqrt(1_400_000 / b.size), d = canvas(Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s)));
      d.getContext('2d').drawImage(c, 0, 0, d.width, d.height);
      return encode(d, alpha);
    }
    return b;
  }
  const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('그림을 읽지 못했어.')); r.readAsDataURL(blob); });
  const release = (im) => { try { if (im && im.close) im.close(); } catch (e) { } }; // 아이폰 메모리 아끼기
  async function pngOf(blob) {
    const im = await bitmapOf(blob), c = canvas(im.width, im.height), w = im.width, h = im.height;
    c.getContext('2d').drawImage(im, 0, 0);
    release(im);
    return { b64: await b64(await toBlob(c, 'image/png')), w, h };
  }
  async function shrink(blob, max, alpha) {
    const im = await bitmapOf(blob), k = Math.min(1, max / Math.max(im.width, im.height));
    const c = canvas(Math.max(1, Math.round(im.width * k)), Math.max(1, Math.round(im.height * k)));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    release(im);
    return encode(c, alpha);
  }
  // 정밀 참조용 그림: V4.5는 정해진 세 크기 중 하나에 검은 띠로 맞추고(노벨AI 화면과 같게), V5는 긴 쪽 1536까지
  const refCache = new Map();
  async function refB64(blob, model, tag) {
    const fit = (NMODEL[model] || NMODEL[DEF_MODEL]).fit, key = (tag || '') + '|' + fit + '|' + blob.size;
    if (tag && refCache.has(key)) return refCache.get(key);
    const im = await bitmapOf(blob);
    let c, x, y, w, h;
    if (fit === 'bucket') {
      const r = im.width / im.height, [cw, ch] = r < 0.8 ? [1024, 1536] : r > 1.25 ? [1536, 1024] : [1472, 1472], k = Math.min(cw / im.width, ch / im.height);
      c = canvas(cw, ch); w = im.width * k; h = im.height * k; x = (cw - w) / 2; y = (ch - h) / 2;
    } else {
      const k = Math.min(1, 1536 / Math.max(im.width, im.height));
      w = Math.max(1, Math.round(im.width * k)); h = Math.max(1, Math.round(im.height * k)); c = canvas(w, h); x = 0; y = 0;
    }
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff'; g.fillRect(x, y, w, h); // 투명한 그림은 흰 바탕 위에
    g.drawImage(im, x, y, w, h);
    release(im);
    const out = await b64(await toBlob(c, 'image/png'));
    if (tag) { refCache.set(key, out); if (refCache.size > 4) refCache.delete(refCache.keys().next().value); }
    return out;
  }
  // 흰 바탕 지우기: 위·양옆 가장자리에서 바탕색과 비슷한 곳을 따라 들어가며 투명하게 (아래는 몸이 잘려 있어서 안 건드림)
  // like(기본 그림)를 주면 바탕을 like에서 찾아서 똑같은 모양으로 지움 → 표정을 바꿔 껴도 가장자리·위치가 같아
  async function cutout(blob, crop, like) {
    const im = await bitmapOf(blob), W = im.width, H = im.height;
    const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    release(im);
    const id = g.getImageData(0, 0, W, H), d = id.data;
    let sd = d; // 바탕을 찾을 그림
    if (like) {
      try {
        const lm = await bitmapOf(like);
        if (lm.width === W && lm.height === H) { const lc = canvas(W, H), lg = lc.getContext('2d', { willReadFrequently: true }); lg.drawImage(lm, 0, 0); sd = lg.getImageData(0, 0, W, H).data; }
        release(lm);
      } catch (e) { }
    }
    let r = 0, gg = 0, b = 0, n = 0;
    const take = (x, y) => { const i = (y * W + x) * 4; r += sd[i]; gg += sd[i + 1]; b += sd[i + 2]; n++; };
    for (let x = 0; x < W; x += 3) { take(x, 0); take(x, 1); }
    for (let y = 0; y < H * 0.5; y += 3) { take(0, y); take(W - 1, y); }
    r /= n; gg /= n; b /= n;
    const TH = 46 * 46, bg = new Uint8Array(W * H), q = new Int32Array(W * H);
    let qh = 0, qt = 0;
    const near = (p) => { const i = p * 4, dr = sd[i] - r, dg = sd[i + 1] - gg, db = sd[i + 2] - b; return dr * dr + dg * dg + db * db < TH; };
    const push = (p) => { if (!bg[p] && near(p)) { bg[p] = 1; q[qt++] = p; } };
    for (let x = 0; x < W; x++) push(x);
    for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (qh < qt) {
      const p = q[qh++], x = p % W, y = (p / W) | 0;
      if (x > 0) push(p - 1);
      if (x < W - 1) push(p + 1);
      if (y > 0) push(p - W);
      if (y < H - 1) push(p + W);
    }
    let minX = W, minY = H, maxX = 0;
    const ratio = qt / (W * H); // 지운 비율
    const keep = ratio < 0.03 || ratio > 0.9; // 흰 바탕을 못 찾았거나 인물까지 지워질 뻔하면 원본 그대로
    for (let p = 0; !keep && p < W * H; p++) {
      if (bg[p]) { d[p * 4 + 3] = 0; continue; }
      const x = p % W, y = (p / W) | 0;
      let k = 0;
      if (x > 0 && bg[p - 1]) k++;
      if (x < W - 1 && bg[p + 1]) k++;
      if (y > 0 && bg[p - W]) k++;
      if (y < H - 1 && bg[p + W]) k++;
      if (k) d[p * 4 + 3] = k >= 3 ? 70 : k === 2 ? 140 : 200; // 가장자리는 살짝 부드럽게
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
    }
    if (!keep) g.putImageData(id, 0, 0);
    if (!crop && keep) crop = { x: 0, y: 0, w: W, h: H };
    if (!crop) {
      // 같은 인물의 표정들은 같은 상자로 잘라야 바꿔 낄 때 안 흔들려
      if (maxX <= minX) crop = { x: 0, y: 0, w: W, h: H };
      else {
        const m = Math.round(W * 0.04), x0 = Math.max(0, minX - m), x1 = Math.min(W, maxX + m), y0 = Math.max(0, minY - m);
        crop = { x: x0, y: y0, w: x1 - x0, h: H - y0 };
      }
    }
    const s = Math.min(1, 920 / crop.h), o = canvas(Math.max(1, Math.round(crop.w * s)), Math.max(1, Math.round(crop.h * s)));
    o.getContext('2d').drawImage(c, crop.x, crop.y, crop.w, crop.h, 0, 0, o.width, o.height);
    return { blob: await encode(o, true), crop };
  }

  /* ───────── 노벨AI 그림 ───────── */
  let variant = 'modern'; // 새 형식이 거절되면 예전 형식으로 (만화 생성기와 같은 방식)
  function naiBody(o) {
    const info = NMODEL[o.model] || NMODEL[DEF_MODEL], modern = variant !== 'compat';
    const base = join(o.prompt, info.q), negative = join(UC, o.neg);
    const cs = (o.chars || []).filter((x) => x && x.caption).map((x) => ({ caption: x.caption, uc: x.uc || '', center: { x: x.x == null ? 0.5 : x.x, y: x.y == null ? 0.5 : x.y } }));
    const useCoords = cs.length > 1;
    const seed = o.seed == null ? (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0) : o.seed;
    const parameters = {
      params_version: modern ? 4 : 3, width: o.w, height: o.h, scale: info.scale, sampler: 'k_euler_ancestral', steps: 28, seed, n_samples: 1,
      dynamic_thresholding: false, controlnet_strength: 1, legacy: false, add_original_image: true, cfg_rescale: 0, noise_schedule: 'karras',
      legacy_v3_extend: false, skip_cfg_above_sigma: null, use_coords: useCoords, legacy_uc: false,
      ...(modern
        ? { normalize_reference_strength_multiple: true, inpaintImg2ImgStrength: 1, deliberate_euler_ancestral_bug: false, prefer_brownian: true, image_format: 'webp', characterPrompts: cs.map((x) => ({ prompt: x.caption, uc: x.uc, center: x.center, enabled: true })) }
        : { ucPreset: 0, qualityToggle: true }),
      v4_prompt: { caption: { base_caption: base, char_captions: cs.map((x) => ({ char_caption: x.caption, centers: [x.center] })) }, use_coords: useCoords, use_order: true },
      v4_negative_prompt: { caption: { base_caption: negative, char_captions: cs.map((x) => ({ char_caption: x.uc, centers: [x.center] })) }, legacy_uc: false },
      negative_prompt: negative,
    };
    const refs = (o.refs || []).filter((x) => x && x.b64);
    if (refs.length) {
      parameters.director_reference_images = refs.map((x) => x.b64);
      parameters.director_reference_descriptions = refs.map((x) => ({ caption: { base_caption: x.type, char_captions: [] }, legacy_uc: false }));
      parameters.director_reference_information_extracted = refs.map(() => 1);
      parameters.director_reference_strength_values = refs.map((x) => (x.strength == null ? 1 : x.strength));
      parameters.director_reference_secondary_strength_values = refs.map(() => 0);
    }
    if (o.infill) {
      // 가린 곳만 다시 그리기: 흰 곳만 바뀌고, 나머지는 원본 그대로 (노벨AI 인페인팅 모델)
      const st = Math.max(0.2, Math.min(1, +o.infill.st || 0.65));
      parameters.image = o.infill.image;
      parameters.mask = o.infill.mask;
      parameters.add_original_image = true;
      parameters.noise = 0;
      parameters.extra_noise_seed = seed;
      parameters.inpaintImg2ImgStrength = st;
      if (st < 1) parameters.img2img = { strength: st, color_correct: true }; // 세기를 낮출 때는 이 칸으로 (노벨AI 화면과 같게)
      delete parameters.image_format;
      return { input: base, model: inpaintModel(o.model), action: 'infill', parameters, ...(modern ? { use_new_shared_trial: true } : {}) };
    }
    return { input: base, model: o.model, action: 'generate', parameters, ...(modern ? { use_new_shared_trial: true } : {}) };
  }
  // V5 Curated는 아직 자기 인페인팅 모델이 없어서 V4.5 Curated 것을 씀 (노벨AI 화면과 같게)
  const inpaintModel = (m) => (/^nai-diffusion-5-curated/.test(m) ? 'nai-diffusion-4-5-curated-inpainting' : /-inpainting$/.test(m) ? m : m + '-inpainting');
  function sniff(u) {
    if (u.length > 8 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return 'image/png';
    if (u.length > 12 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45) return 'image/webp';
    if (u.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
    return '';
  }
  // 노벨AI는 그림 하나가 든 ZIP으로 대답해 (그냥 그림이나 JSON으로 올 때도 받아 줌)
  function decodeImage(u, type) {
    if (u[0] === 0x50 && u[1] === 0x4b) {
      if (!window.fflate) throw new Error('압축 푸는 도구를 못 불러왔어. 새로고침해 줘.');
      let files;
      try { files = window.fflate.unzipSync(u, { filter: (f) => /\.(png|webp|jpe?g)$/i.test(f.name) }); } catch (e) { throw new Error('노벨AI가 보낸 압축 파일을 풀지 못했어.'); }
      const name = Object.keys(files)[0];
      if (!name) throw new Error('노벨AI 대답에 그림이 없어.');
      u = files[name];
    } else if (/json/.test(type || '') || u[0] === 0x7b) {
      try {
        const o = JSON.parse(new TextDecoder().decode(u)), f = o.images[0];
        let s = typeof f === 'object' ? f.image : f;
        if (s.startsWith('data:')) s = s.split(',', 2)[1];
        const bin = atob(s);
        u = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      } catch (e) { throw new Error('노벨AI 대답에서 그림을 읽지 못했어.'); }
    }
    const t = sniff(u);
    if (!t) throw new Error('노벨AI가 그림이 아닌 대답을 보냈어.');
    return new Blob([u], { type: t });
  }
  async function naiError(res) {
    const raw = await res.text().catch(() => '');
    let detail = '';
    try { const j = JSON.parse(raw); detail = String((j && (j.message || j.error && (j.error.message || j.error))) || ''); } catch (e) { detail = raw.slice(0, 160); }
    detail = detail.replace(/\s+/g, ' ').slice(0, 160);
    if (!res.headers.get('x-upstream')) return Object.assign(new Error(detail || '서버 오류 (' + res.status + ')'), { status: res.status, local: true, fatal: res.status === 429 || res.status === 400 });
    const s = res.status;
    const hint = s === 401 ? '노벨AI 키가 인식되지 않았어. 클라우드플레어의 NOVELAI_KEY를 확인해 줘.'
      : s === 402 ? 'Anlas가 부족하거나, 이 설정은 지금 구독에서 무료가 아니야.'
        : s === 403 ? '노벨AI에서 막혔어. 구독 등급을 확인해 줘.'
          : s === 409 || s === 429 ? '노벨AI에서 다른 그림을 그리는 중이거나 한도에 걸렸어. 조금 뒤에 다시 해 줘.'
            : s === 400 ? '노벨AI가 요청 형식을 받아 주지 않았어.'
              : s >= 500 ? '노벨AI 서버가 잠깐 문제가 있어. 조금 뒤에 다시 해 줘.' : '노벨AI가 요청을 거절했어.';
    return Object.assign(new Error(hint + (detail ? ' (' + detail + ')' : '')), { status: s, fatal: s === 401 || s === 402 || s === 403 });
  }
  // 노벨AI 그림은 한 번에 하나씩 (오푸스 무료 조건이기도 해)
  let chain = Promise.resolve();
  function naiLock(fn) { const p = chain.then(fn, fn); chain = p.catch(() => { }); return p; }
  async function naiPost(kind, body, signal) {
    for (let a = 0; ; a++) {
      const res = await A().call('/api/nai/' + kind, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
      if (res.ok) return decodeImage(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type'));
      if (res.headers.get('x-upstream') && (res.status === 429 || res.status === 409 || res.status >= 500) && a < 3) { await sleep(5000 * (a + 1)); continue; }
      throw await naiError(res);
    }
  }
  async function naiGen(o, signal) {
    try { return await naiPost('image', naiBody(o), signal); }
    catch (e) {
      if (e.status !== 400 || e.local || variant !== 'modern') throw e;
      variant = 'compat'; // 새 형식을 못 받으면 예전 형식으로 한 번 더 (만화 생성기와 같은 방식)
      try { return await naiPost('image', naiBody(o), signal); }
      catch (e2) { variant = 'modern'; throw e; }
    }
  }
  async function naiEmotion(raw, mood, signal, extra) {
    const p = await pngOf(raw);
    return naiPost('augment', { req_type: 'emotion', width: p.w, height: p.h, image: p.b64, prompt: mood.e + ';;' + join(mood.x || '', extra || ''), defry: 0 }, signal);
  }
  async function anlas(sel) {
    const el = $(sel);
    if (!el) return;
    try {
      const res = await A().call('/api/nai/account');
      if (!res.ok) { el.textContent = ''; return; }
      const d = await res.json();
      const tier = ['', 'Tablet', 'Scroll', 'Opus'][d.tier] || '';
      el.textContent = d.anlas == null ? '' : '💎 ' + Number(d.anlas).toLocaleString('ko-KR') + (tier ? ' · ' + tier : '');
      el.title = '남은 Anlas' + (tier ? ' (' + tier + ')' : '');
    } catch (e) { el.textContent = ''; }
  }

  /* ───────── 프롬프트 AI: 그록 (없으면 노벨AI 글 AI) ───────── */
  function grokVersion(id) {
    const m = String(id).match(/^grok-(\d+)(?:[.-](\d{1,2})(?!\d))?/);
    if (!m) return 0;
    let major = m[1], minor = m[2] || '';
    if (major.length === 3 && !minor) { minor = major.slice(1); major = major[0]; }
    return Number(major) + (minor ? Number('0.' + minor) : 0);
  }
  function rankGrok(id) {
    id = String(id || '').toLowerCase();
    if (!/^grok-\d/.test(id) || /image|imagine|video|vision|embed|tts|audio|voice|realtime|speech|code|build|agent/.test(id)) return -9999;
    let s = grokVersion(id) * 100; // 가장 새 모델 (만화 생성기와 같은 순서). 대신 생각은 짧게(low) 시켜
    if (/mini/.test(id)) s -= 15;
    if (/non-?reasoning/.test(id)) s -= 5;
    if (/fast/.test(id)) s -= 3;
    if (/preview|beta|exp/.test(id)) s -= 1000;
    if (/-\d{4}(?:\d{4})?$/.test(id)) s -= 3;
    return s;
  }
  let grokPick = '';
  async function grokModel() {
    const set = A().G && A().G.ai && String(A().G.ai.grok || '').trim();
    if (set) return set;
    if (grokPick) return grokPick;
    const res = await A().call('/api/ai/grok/models');
    if (!res.ok) throw await textError(res, '그록');
    const d = await res.json().catch(() => ({}));
    const list = Array.isArray(d.models) ? d.models : Array.isArray(d.data) ? d.data : [];
    const ids = [];
    list.forEach((m) => [m && m.id].concat(m && Array.isArray(m.aliases) ? m.aliases : []).forEach((n) => { if (typeof n === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(n)) ids.push(n); }));
    ids.sort((a, b) => rankGrok(b) - rankGrok(a));
    if (!ids.length || rankGrok(ids[0]) < -5000) throw new Error('그록 키로 쓸 수 있는 글 모델이 없어.');
    return (grokPick = ids[0]);
  }
  async function textError(res, who) {
    const raw = await res.text().catch(() => '');
    let detail = '';
    try { const j = JSON.parse(raw); detail = String((j && (j.error && (j.error.message || j.error) || j.message || j.detail)) || ''); } catch (e) { detail = raw.slice(0, 160); }
    detail = detail.replace(/\s+/g, ' ').slice(0, 160);
    if (!res.headers.get('x-upstream')) return new Error(detail || '서버 오류 (' + res.status + ')');
    const s = res.status;
    const badKey = s === 401 || s === 403 || /api key|incorrect.{0,20}key|invalid.{0,20}key|unauthori[sz]ed/i.test(detail);
    const hint = badKey ? who + ' 키(XAI_KEY)가 틀렸거나 막혔어. console.x.ai에서 키를 다시 복사해서 클라우드플레어 XAI_KEY에 키만 넣어 줘.'
      : s === 429 ? who + ' 사용 한도에 걸렸어. xAI 콘솔에서 크레딧을 확인해 줘.' : s >= 500 ? who + ' 서버가 잠깐 문제가 있어.' : who + ' 오류 (' + s + ')';
    return Object.assign(new Error(hint + (detail && !badKey ? ' — ' + detail : '')), { badKey });
  }
  function readJson(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { return JSON.parse(t); } catch (e) { }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { } }
    throw new Error('프롬프트 AI의 대답을 읽지 못했어. 다시 해 줘.');
  }
  let skipGrok = false; // '노벨AI 글 AI로 대신 쓰기'를 누르면 이번 접속 동안 그록을 안 씀
  const hasGrok = () => !skipGrok && (A().providers() || []).includes('grok');
  const noEffort = new Set(); // 생각 길이(reasoning_effort)를 못 받는 모델
  async function pjson(system, user, opt) {
    opt = opt || {};
    if (hasGrok()) {
      const model = await grokModel();
      const imgs = (opt.images || []).filter(Boolean);
      const content = imgs.length ? [{ type: 'text', text: user }].concat(imgs.map((b) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b, detail: 'high' } }))) : user;
      const body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content }], temperature: opt.temp == null ? 0.5 : opt.temp, max_tokens: opt.tok || 3000, response_format: { type: 'json_object' } };
      if (!noEffort.has(model)) body.reasoning_effort = 'low'; // 프롬프트 한 장에 오래 생각할 필요 없어
      const send = () => A().call('/api/ai/grok/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: opt.signal });
      let res = await send();
      for (let k = 0; k < 2 && !res.ok && (res.status === 400 || res.status === 422) && res.headers.get('x-upstream'); k++) {
        const t = await res.clone().text().catch(() => '');
        if (body.reasoning_effort && (/reasoning|effort/i.test(t) || k === 0)) { noEffort.add(model); delete body.reasoning_effort; }
        else if (body.response_format) delete body.response_format;
        else break;
        res = await send();
      }
      if (!res.ok) { const er = await textError(res, '그록'); if (imgs.length && !er.badKey && (res.status === 400 || res.status === 404 || res.status === 415 || res.status === 422)) er.noVision = true; throw er; }
      const d = await res.json().catch(() => null);
      const msg = d && d.choices && d.choices[0] && d.choices[0].message;
      const text = msg ? (Array.isArray(msg.content) ? msg.content.map((p) => (p && p.text) || '').join('') : String(msg.content || '')) : '';
      if (!text.trim()) throw new Error('그록이 빈 대답을 보냈어. 다시 해 줘.');
      return readJson(text);
    }
    if ((opt.images || []).length) throw Object.assign(new Error('그림을 볼 수 있는 AI(그록)가 없어.'), { noVision: true });
    const r = await A().ai(system, user + '\n\nJSON 객체 하나만 출력해. 다른 말은 쓰지 마.', { tok: Math.min(2048, opt.tok || 1800), temp: 0.3 });
    return readJson(r.text);
  }

  const TAG_SYS = [
    'You write image prompts for NovelAI Diffusion (an anime / furry illustration model) for a dating-sim game. Return ONLY one JSON object.',
    'Every prompt is a comma-separated list of English Danbooru-style tags (e621-style tags are fine for anthro characters). No sentences, no Korean.',
    'Characters ("me" is the player): fixed appearance only: species (for anthro write e.g. "anthro, otter"), sex ("male"/"female"), fur or hair colors and patterns, eye color, body type, notable features, default outfit and accessories. 8-25 tags. No pose, no expression, no background, no camera words.',
    'If has_reference_picture is true and look is empty, keep tags minimal (sex, "adult", species if the text says it): the picture supplies the look, so do not invent colors.',
    'If someone has own_tags, the player wrote those tags: use them as that person\'s tags (fix only obvious typos) and take the gender from them.',
    'Everyone is an adult: always include "adult"; never use child, loli, shota, young or small-child body tags.',
    'gender: "1boy" for a male, "1girl" for a female, "1other" otherwise.',
    'Places: scenery only, no people: location type, key objects, materials, lighting, atmosphere, colors. 10-25 tags. Do not write "no humans" (added later).',
    'style: "" when has_style_reference is true; otherwise 3-6 art-style tags that fit the world.',
    'JSON shape: {"me":{"gender":"","tags":""},"chars":[{"id":"","gender":"","tags":""}],"places":[{"id":"","tags":""}],"room":{"tags":""},"fest":{"tags":""},"style":""}',
  ].join('\n');

  const SCENE_SYS = [
    'You direct ONE illustration of a special moment in a dating-sim game, written as a NovelAI Diffusion prompt. Return ONLY one JSON object:',
    '{"orient":"landscape","both":false,"pov":false,"template":"","base":"","partner":"","me":"","partner_negative":"","me_negative":"","negative":"","caption":""}',
    '- Read the recent dialogue and the moment, and draw exactly what is happening right now, in this place and time of day.',
    '- Draw ONE single picture of this exact moment in third person, like a still frame from an animated film. Never split it into panels: no comic, manga, 4koma, panels, multiple views or sequence tags. When the moment involves both of them (pushing, hugging, kissing, holding hands, carrying, leaning on each other ...), show both: set "both": true and write "me". When the partner is alone in the moment (blushing at a word, laughing ...), show only the partner. Use a first-person POV ("pov") only when redraw.request asks for it or an interaction template is first-person.',
    '- The partner always gets a reference picture; the player gets one only when me.has_reference_picture is true, otherwise the player is drawn from tags alone. Give the player clear tags that look different from the partner (species, colors, outfit) and put the action in each character\'s own tags (e.g. partner: "falling backward"; me: "pushing").',
    '- partner_negative / me_negative: when both are in the picture, list the OTHER character\'s distinctive features that must not appear on this one (ears, gloves, accessories, clothes, colors), so their features do not swap. "" when only the partner is shown.',
    '- base: camera and composition, the action, place and background, lighting and time of day, mood. Tags only.',
    '- partner: start with the partner\'s gender tag, then their appearance tags (from partner.tags or partner.look), expression, pose and action. Tags only.',
    '- me: only when both is true: the player\'s gender tag, appearance and action. Otherwise "".',
    '- If partner.own_tags (or me.own_tags) is true, that person\'s appearance tags are added automatically: in "partner" (or "me") write only the gender tag, expression, pose and action. Do not repeat or change their appearance.',
    '- Everyone is an adult; never use childlike tags.',
    '- orient: "landscape" for most scenes, "portrait" for a close single-person moment.',
    '- caption: a short Korean caption for the photo album (at most 20 characters), e.g. "관측창에서 첫 키스".',
    '- negative: extra things to avoid for this picture, or "".',
    '- All prompt fields are comma-separated English tags.',
    '- interaction_templates (when given): prompt templates the player tested for romantic interactions (head pat, hand holding, hug, back hug, kiss ...). who_acts tells who does the action in the template: "player" = the player does it to the partner, "partner" = the partner does it to the player, "either" = both or unclear. If this moment is one of them, set "template" to its name and build the picture from it: keep its tags, weights like 2::...:: and camera words (POV, first-person perspective ...), only changing gendered words (female/male/girl/boy) to fit the real partner and player; still write the partner\'s gender, appearance and expression in "partner".',
    '- Direction: read the recent dialogue and the moment to see who actually does the action to whom right now. If it is the reverse of the template\'s who_acts, swap the roles in the tags instead of copying them (e.g. "character hugging viewer" -> "viewer hugging character from behind"; "male hand patting head" -> the partner\'s hand patting the viewer). Keep a first-person camera only when the action is visible from the player\'s own eyes: then "pov": true and "both": false, and the player appears only as hands, arms or body edge. When it cannot be seen from the player\'s eyes (for example the partner hugging the player from behind, or the player lying on the partner\'s lap), draw it in third person: "pov": false, "both": true, and write the player\'s pose in "me" (use the template\'s "player" tags when they fit). Never show the player doing what the partner did, or the other way around. If no template fits, set "template": "" and "pov": false.',
    '- If "redraw" is given, the player wants this picture drawn again: follow redraw.request exactly, even when it means showing both characters (then set "both": true and write "me") or another camera. Keep the parts of redraw.previous_prompt that the request does not change.',
  ].join('\n');

  /* ───────── 세계 정리 (노벨AI 글 AI) ───────── */
  async function suggestPlaces(dr) {
    const sys = '너는 연애 시뮬레이션 게임의 세계를 짜는 기획자야. 요청한 형식만 써. 한국어로만 써.';
    const cs = dr.chars.map((c) => '- ' + c.n + ' (' + (c.age ? c.age + '살' : '성인') + ', ' + (c.role === 'x' ? '조연' : '연애 상대') + '): ' + oneLine(c.sheet, 400) + (c.rel ? ' / 주인공과: ' + oneLine(c.rel, 200) : '')).join('\n');
    const user = '[세계 설정] ' + (dr.title || '') + '\n' + String(dr.text || '').slice(0, 8000) + '\n\n[등장인물]\n' + cs + '\n\n' +
      '이 세계에서 주인공이 아침·낮·밤에 찾아갈 수 있는 장소 7곳을 정해 줘. 등장인물들이 평소에 일하거나 쉬거나 놀 만한 곳으로, 서로 겹치지 않게. 주인공의 방은 빼.\n' +
      '그리고 앞으로 정해진 날 밤에 열릴 행사 2~4개와, 이 세계 사람들을 묶어서 부를 말(예: 마을, 학교, 기지, 섬)도 정해 줘. 세계 설정에 행사나 날짜가 있으면 그대로 따르고, 없으면 2~28일째 사이에서 골라.\n\n' +
      '[출력 형식] 아래 줄들만 써.\n장소: 이모지 | 이름(8자 안) | 한 줄 설명(25자 안)\n(장소 줄 7개)\n행사: N일째 | 이모지 | 이름(12자 안) | 그날 밤 무슨 일이 일어나는지 한두 문장\n(행사 줄 2~4개)\n공동체: 한 단어';
    const r = await A().ai(sys, user, { tok: 800, temp: 0.75 });
    const out = { places: [], events: [], home: '' };
    r.text.split('\n').forEach((raw) => {
      const l = raw.trim().replace(/^[-*•\d.)\s]+/, '');
      let m = l.match(/^(장소|행사)\s*[:：]\s*(.+)$/);
      if (m) {
        let parts = m[2].split(/\s*[|｜]\s*/), day = 0;
        if (m[1] === '행사') { const k = parts.findIndex((x) => /^\d+\s*(일째|일)?$/.test(x.trim())); if (k >= 0) { day = parseInt(parts[k], 10); parts = parts.filter((_, i) => i !== k); } }
        let e = '', n = '', d = '';
        if (parts.length >= 3) [e, n, d] = parts;
        else if (parts.length === 2) [n, d] = parts;
        else n = parts[0];
        e = (e || '').trim(); n = (n || '').replace(/[「」『』"]/g, '').trim(); d = (d || '').trim();
        if (e.length > 4 || /[가-힣a-z]/i.test(e)) { n = n || e; e = ''; }
        if (!n) return;
        if (m[1] === '장소' && out.places.length < MAX_PLACES) out.places.push({ e: e || '📍', n: n.slice(0, 12), d: d.slice(0, 60) });
        if (m[1] === '행사' && out.events.length < 8) out.events.push({ day: day || 7 * (out.events.length + 1), e: e || '🎆', n: n.slice(0, 30), d: d.slice(0, 300) });
        return;
      }
      m = l.match(/^공동체\s*[:：]\s*(\S+)/);
      if (m) out.home = m[1].replace(/[^가-힣a-zA-Z0-9]/g, '').slice(0, 6);
    });
    if (out.places.length < MIN_PLACES) throw new Error('AI가 장소를 제대로 못 뽑았어. 다시 뽑거나 직접 적어 줘.');
    return out;
  }

  // 세계 정리 글: 인물 몇 명 몫을 한 번에 (withPro면 프롤로그도)
  function planUser(W, chars, withPro, others) {
    const me = W.me.n;
    const pl = W.places.map((p) => p.id + ' ' + p.n + (p.d ? ' (' + p.d + ')' : '')).join('\n');
    const cs = chars.map((c) => c.id + ' ' + c.n + ' · ' + (c.age ? c.age + '살' : '성인') + ' · ' + (c.role === 'x' ? '조연(연애 상대 아님)' : '연애 상대') +
      '\n  생김새: ' + (c.look || '(그림 참고)') + '\n  성격·말투: ' + oneLine(c.sheet, 1500) + (c.rel ? '\n  ' + wa(me) + '의 관계: ' + oneLine(c.rel, 400) : '')).join('\n');
    const user = '[세계] ' + W.title + '\n' + W.text.slice(0, 8000) + '\n\n[주인공] ' + me + ': ' + oneLine((W.me.look || '') + ' ' + (W.me.about || ''), 1000) +
      '\n\n[장소]\n' + pl + '\n\n' + (W.events ? (W.events.length ? '[행사 일정]\n' + W.events.map(evLine).join('\n') : '[행사 일정] 없음') : '[21일째 밤 행사] ' + W.fest.n + (W.fest.d ? ' — ' + W.fest.d : '')) + '\n\n[등장인물]\n' + cs + '\n\n' +
      (others.length ? '(이 세계에는 ' + others.map((c) => c.n).join('·') + '도 있어. 이번엔 위 인물들만 써.)\n\n' : '') +
      '각 인물이 하루 중 어디에 있는지와 게임에 쓸 정보를 정해 줘. 장소는 위 번호(p1 같은 것)로만 써.\n' +
      '[출력 형식] 인물마다 아래 일곱 줄을, 인물 번호를 앞에 붙여서 써:\n' +
      'c1 일정: 아침 p? | 낮 p? | 밤 p?   (조연은 안 보이는 시간에 \'없음\')\n' +
      'c1 가끔: 아침 p? | 낮 p? | 밤 p?   (가끔 대신 가는 곳)\n' +
      'c1 한줄: 종족이나 정체 · 직업이나 하는 일   (예: 고양이 수인 · 꽃집 주인)\n' +
      'c1 좋아함: 좋아하는 것들 / 싫어함: 싫어하는 것들\n' +
      'c1 소개: 지금 ' + wa(me) + ' 어떤 사이인지 한 문장\n' +
      'c1 기억: 처음부터 ' + wa(me) + ' 있었던 일 한 문장 (설정과 맞게)\n' +
      'c1 호감: 0~35 사이 숫자 (처음 보는 사이면 0~5, 아는 사이면 8~15, 오랜 친구면 20~30)' +
      (withPro ? '\n모든 인물을 다 쓴 다음 마지막에:\n' +
        '프롤로그1: 이 세계를 소개하는 두세 문장\n' +
        '프롤로그2: ' + iga(me) + ' 누구이고 지금 어떤 처지인지 두 문장 (' + me + '의 시점으로, \'나는\'으로 시작)\n' +
        (W.events ? '프롤로그3: ' + (W.events.length ? '앞으로 있을 행사(가장 먼저 ' + W.events[0].day + '일째 밤 「' + W.events[0].n + '」) 이야기와 설렘을 담은 두 문장' : '앞으로의 나날에 대한 설렘을 담은 두 문장') : '프롤로그3: 21일 뒤 「' + W.fest.n + '」 이야기와 설렘을 담은 두 문장') : '');
    return user;
  }
  async function planGame(W, signal) {
    const sys = '너는 연애 시뮬레이션 게임의 세계를 짜는 기획자야. 요청한 형식만 정확히 써. 한국어로만 써.';
    // 인물이 많으면 글이 길어져 끝이 잘릴 수 있어서 두 번에 나눠 씀 (프롤로그는 첫 번째에)
    const n = W.chars.length, half = Math.ceil(n / 2);
    const groups = n > 4 ? [W.chars.slice(0, half), W.chars.slice(half)] : [W.chars];
    let text = '';
    for (let i = 0; i < groups.length; i++) {
      const r = await A().ai(sys, planUser(W, groups[i], i === 0, W.chars.filter((c) => !groups[i].includes(c))), { tok: 2000, temp: 0.6 });
      text += '\n' + r.text;
    }
    const ids = new Set(W.places.map((p) => p.id));
    const slotOf = (v, allowNone) => {
      const out = [null, null, null];
      String(v).split(/\s*[|｜/,，]\s*/).forEach((part, i) => {
        const k = /아침/.test(part) ? 0 : /낮|점심|오후/.test(part) ? 1 : /밤|저녁/.test(part) ? 2 : i;
        if (k > 2) return;
        const m = part.match(/p\d+/i);
        if (m && ids.has(m[0].toLowerCase())) out[k] = m[0].toLowerCase();
        else if (allowNone && /없음|없어|-/.test(part)) out[k] = '';
      });
      return out;
    };
    W.pro = W.pro || ['', '', ''];
    text.split('\n').forEach((raw) => {
      const l = raw.trim().replace(/^[-*•\s]+/, '');
      let m = l.match(/^(c\d+)\s*(일정|가끔|한줄|좋아함|소개|기억|호감)\s*[:：]\s*(.*)$/i);
      if (m) {
        const c = charOf(W, m[1].toLowerCase()), v = m[3].trim();
        if (!c || !v) return;
        if (m[2] === '일정') c.at = slotOf(v, c.role === 'x');
        else if (m[2] === '가끔') c.alt = slotOf(v, false);
        else if (m[2] === '한줄') { const [a, b] = v.split(/\s*[·•|]\s*/); c.sp = (a || '').slice(0, 16); c.job = (b || '').slice(0, 24); }
        else if (m[2] === '좋아함') c.know = ('좋아하는 것: ' + v.replace(/\s*\/\s*싫어함\s*[:：]?\s*/, ' / 싫어하는 것: ')).slice(0, 300);
        else if (m[2] === '소개') c.intro = v.slice(0, 160);
        else if (m[2] === '기억') c.mem = v.slice(0, 200);
        else if (m[2] === '호감') { const n = parseInt(v, 10); if (Number.isFinite(n)) c.aff0 = Math.max(0, Math.min(35, n)); }
        return;
      }
      m = l.match(/^프롤로그\s*([123])\s*[:：]\s*(.+)$/);
      if (m) W.pro[+m[1] - 1] = m[2].trim().slice(0, 400);
    });
    W.plan.glm = true;
  }

  async function planTags(W, signal) {
    const info = {
      world: W.title + ': ' + W.text.slice(0, 6000),
      furry: !!W.furry,
      me: { name: W.me.n, look: W.me.look || '', about: W.me.about || '', has_reference_picture: !!W.me.ref, own_tags: W.me.utags || '' },
      chars: W.chars.map((c) => ({ id: c.id, name: c.n, age: c.age || 'adult', look: c.look || '', personality: oneLine(c.sheet, 800), has_reference_picture: !!c.ref, own_tags: c.utags || '' })),
      places: W.places.map((p) => ({ id: p.id, name: p.n, about: p.d || '' })),
      room: W.me.n + '의 방 (침실)',
      fest: { name: W.fest.n, about: W.fest.d || '' },
      has_style_reference: !!styleKey(W),
    };
    const j = await pjson(TAG_SYS, JSON.stringify(info, null, 1), { tok: 3500, signal });
    const gen = (g) => (/^1(boy|girl|other)$/.test(String(g || '').trim()) ? String(g).trim() : '');
    if (j.me) { W.me.gender = gen(j.me.gender) || W.me.gender || ''; W.me.tags = safeTags(j.me.tags).join(', ') || W.me.tags || ''; }
    (Array.isArray(j.chars) ? j.chars : []).forEach((x) => { const c = x && charOf(W, String(x.id || '')); if (c) { c.gender = gen(x.gender) || c.gender || '1other'; c.tags = safeTags(x.tags).join(', '); } });
    // 전용 태그를 적었으면 그록 태그 대신 그걸 씀
    applyOwnTags(W.me);
    W.chars.forEach(applyOwnTags);
    (Array.isArray(j.places) ? j.places : []).forEach((x) => { const p = x && W.places.find((q) => q.id === String(x.id || '')); if (p) p.tags = cleanTags(x.tags); });
    W.room = { tags: cleanTags(j.room && j.room.tags) || 'bedroom, indoors, bed, window, cozy' };
    W.fest.tags = cleanTags(j.fest && j.fest.tags) || 'festival, night, lanterns, crowd lights, outdoors';
    W.style = styleKey(W) ? '' : cleanTags(j.style);
    W.chars.forEach((c) => { if (!c.gender) c.gender = '1other'; });
    W.places.forEach((p) => { if (!p.tags) p.tags = 'scenery, ' + cleanTags(p.n); });
    W.plan.tags = true;
  }

  /* ───────── 그림체 기준 · 그림 할 일 ───────── */
  function styleKey(W) {
    if (!W.styleFrom) return '';
    if (W.styleFrom === 'me') return W.me.ref || '';
    const c = charOf(W, W.styleFrom);
    return (c && c.ref) || '';
  }
  async function styleRef(W) {
    const k = styleKey(W);
    if (!k) return null;
    return { b64: await refB64(await artBlob(W.id, k), W.model, 'style:' + k), type: 'style' };
  }
  function jobsOf(W) {
    const list = [];
    W.chars.forEach((c) => list.push({ name: c.id + '_n', kind: 'base', cid: c.id, label: c.n + ' 기본' }));
    W.places.forEach((p) => list.push({ name: 'bg_' + p.id, kind: 'bg', pid: p.id, label: p.n }));
    list.push({ name: 'bg_room', kind: 'bg', pid: 'room', label: '내 방' });
    list.push({ name: 'bg_fest', kind: 'bg', pid: 'fest', label: W.fest.n });
    W.chars.forEach((c) => MOODS.forEach((m) => list.push({ name: c.id + '_' + m.m, kind: 'emo', cid: c.id, mood: m, label: c.n + ' ' + m.n })));
    return list;
  }
  function anlasOf(W) {
    let n = 0;
    const st = !!styleKey(W);
    W.chars.forEach((c) => { if (c.ref) n += REF_ANLAS; if (st && (!c.ref || c.id !== W.styleFrom)) n += REF_ANLAS; });
    n += (W.places.length + 2) * (st ? REF_ANLAS : 0);
    const md = emoModeOf(W);
    if (md === 'gen') W.chars.forEach((c) => { n += MOODS.length * sheetCost(W, c); });
    else if (md === 'paint') n += W.chars.length * MOODS.length * paintCostOf(W);
    return n;
  }
  async function store(W, name, blob) {
    W.n = (W.n || 0) + 1;
    const k = name + '.' + W.n;
    await put(W.id, k, blob);
    const old = W.art[name];
    W.art[name] = k;
    if (old && old !== k) drop(W.id, old);
    A().touch();
    return k;
  }
  // 표정 새로 그리기의 정밀 참조: 올린 레퍼런스(시트)가 있으면 그것, 없으면 기본 그림 (그림체 기준이 따로 있으면 그림체도)
  async function sheetRefs(W, c) {
    const sk = styleKey(W), refs = [];
    if (c.ref) {
      refs.push({ b64: await refB64(await artBlob(W.id, c.ref), W.model, 'char:' + c.ref), type: sk && c.id !== W.styleFrom ? 'character' : 'character&style' });
      if (sk && c.id !== W.styleFrom) refs.push(await styleRef(W));
    } else {
      const rk = W.art[c.id + '_raw'];
      refs.push({ b64: await refB64(await artBlob(W.id, rk), W.model, 'base:' + rk), type: 'character&style' });
    }
    return refs;
  }
  const sheetCost = (W, c) => (c.ref && styleKey(W) && c.id !== W.styleFrom ? 2 : 1) * REF_ANLAS;
  async function doJob(W, job, signal, opt) {
    opt = opt || {};
    if (job.kind === 'base') {
      const c = charOf(W, job.cid);
      const prompt = join(W.furry ? 'fur dataset' : '', c.gender || '1other', 'solo', c.tags, 'adult', 'upper body', 'front view', 'looking at viewer', 'neutral expression', 'closed mouth', opt.extra, 'simple background', 'white background', W.style);
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
      const refs = [], sk = styleKey(W);
      if (c.ref) refs.push({ b64: await refB64(await artBlob(W.id, c.ref), W.model, 'char:' + c.ref), type: sk && c.id !== W.styleFrom ? 'character' : 'character&style' });
      if (sk && (!c.ref || c.id !== W.styleFrom)) refs.push(await styleRef(W));
      const raw = await naiLock(() => naiGen({ model: W.model, prompt, neg: NEG_PERSON, w: PORTRAIT[0], h: PORTRAIT[1], refs, seed }, signal));
      W.seed = W.seed || {};
      W.seed[c.id] = seed; // 표정을 새로 그릴 때 같은 씨앗으로 같은 구도
      const cut = await cutout(raw).catch(async () => ({ blob: await shrink(raw, 920, true), crop: null }));
      if (cut.crop) W.crop[c.id] = cut.crop; else delete W.crop[c.id];
      await store(W, c.id + '_raw', raw.size <= 1_650_000 ? raw : await shrink(raw, 1216, false));
      await store(W, c.id + '_n', cut.blob);
      // 기본 그림이 바뀌면 표정도 다시 (공짜)
      MOODS.forEach((m) => { const nm = c.id + '_' + m.m, k = W.art[nm]; if (k) { delete W.art[nm]; drop(W.id, k); } dropCand(W, nm); if (W.chk) delete W.chk[nm]; });
      delete c.fx; // 얼굴 위치·특징은 새 그림에서 다시 살펴봄
      return;
    }
    if (job.kind === 'emo') {
      const c = charOf(W, job.cid), rk = W.art[c.id + '_raw'];
      if (!rk) throw new Error(c.n + '의 기본 그림이 먼저 있어야 해.');
      const raw = await artBlob(W.id, rk);
      let out;
      const mode = opt.mode || emoModeOf(W);
      if (mode === 'paint') {
        // 얼굴만 고쳐 그리기: 눈·눈썹·입만 다시 그리고 검수까지
        if (!fxReady(c)) throw new Error('얼굴 위치를 먼저 확인해 줘 (🧪 표정 고쳐 그리기).');
        if (opt.extra) opt = Object.assign({}, opt);
        const r = await paintChecked(W, c, job.mood.m, signal, { extra: opt.extra });
        await store(W, job.name, r.blob);
        W.chk = W.chk || {};
        if (r.ok === false) W.chk[job.name] = r.why; else delete W.chk[job.name];
        dropCand(W, job.name);
        return;
      }
      if (W.chk) delete W.chk[job.name];
      if (mode === 'aug') {
        // 감정 바꾸기: 832×1216(노벨AI 보통 세로 크기)은 1024×1024보다 픽셀이 적어서 오푸스면 무료야
        out = await naiLock(() => naiEmotion(raw, job.mood, signal, opt.extra));
      } else {
        // 새로 그리기 (플레이어가 노벨AI에서 직접 해서 잘 나온 방식):
        //  기본 프롬프트 = 감정 프롬프트(가중치 그대로) · 캐릭터 칸 = 캐릭터 태그 · 레퍼런스 시트를 정밀 참조로 · 새 시드
        const prompt = join(W.furry ? 'fur dataset' : '', moodPrompt(W, job.mood.m), weightSafe(opt.extra), 'solo', 'upper body', 'simple background', 'white background', W.style);
        const refs = await sheetRefs(W, c);
        out = await naiLock(() => naiGen({ model: W.model, prompt, neg: NEG_PERSON, w: PORTRAIT[0], h: PORTRAIT[1], chars: [{ caption: dedupe(tagList(join(c.gender || '1other', 'adult', c.tags))).join(', '), x: 0.5, y: 0.5 }], refs }, signal));
      }
      const cut = await cutout(out, W.crop[c.id]).catch(async () => ({ blob: await shrink(out, 920, true) }));
      await store(W, job.name, cut.blob);
      return;
    }
    // 장소 배경
    const p = job.pid === 'room' ? { tags: (W.room && W.room.tags) || 'bedroom, indoors' } : job.pid === 'fest' ? { tags: W.fest.tags || 'festival, night' } : W.places.find((x) => x.id === job.pid);
    // ('background dataset'은 사진 같은 그림이 나와서 안 씀 — 그림체는 기준 그림의 스타일 참조로)
    const prompt = join('no humans', 'scenery', p.tags, opt.extra, W.style, 'detailed background', 'wide shot');
    const refs = [];
    const sr = await styleRef(W);
    if (sr) refs.push(sr);
    const raw = await naiLock(() => naiGen({ model: W.model, prompt, neg: NEG_NOBODY, w: LAND[0], h: LAND[1], refs }, signal));
    await store(W, job.name, raw.size <= 900_000 ? raw : await shrink(raw, 1216, false));
  }

  /* ───────── 얼굴만 고쳐 그리기 (표정) ─────────
     ① AI가 기본 그림을 직접 보고 특징·지킬 태그·인물별 감정 표현·눈/입 위치를 뽑아 (c.fx)
     ② 노벨AI 인페인팅으로 눈·눈썹·입(부끄러움은 볼까지)만 다시 그려서 원본에 붙이고
     ③ 바탕은 기본 그림과 똑같은 모양으로 지워서 위치·크기·가장자리가 같고
     ④ 원본과 비교해 검수 → 틀리면 한 번만 다시 그림 (그래도 틀리면 ⚠️로 표시) */
  const PAINT_ANLAS = 0; // 재 보기 전 어림값: 노벨AI 안내로는 오푸스면 얼굴만 고쳐 그리기(1024 이하)는 무료
  const PAINT_RETRY = 1; // 검수에서 틀렸을 때 다시 그리는 횟수
  const PAINT_REF = 0.6; // 기본 그림 정밀 참조 세기 (높으면 무표정을 따라 하려고 해서 표정이 약해져)
  const isV5 = (m) => /^nai-diffusion-5/.test(String(m || ''));
  const paintRefOn = (W) => W.paintRef !== false && !isV5(W.model);
  // 이모티콘·개그 만화 같은 표현 막기
  const FACE_NEG = 'chibi, super deformed, emoji, sticker, anger vein, exclamation mark, sweatdrop, flying sweatdrops, spoken heart, emphasis lines, streaming tears, waterfall tears, comical tears, @_@, >_<, extra eyes, thick outline';
  const PAINT_DEF = {
    h: { tags: 'light smile', st: 0.62 }, b: { tags: 'light blush, embarrassed, looking away', st: 0.58 }, s: { tags: 'sad, downcast eyes, slight frown', st: 0.6 },
    o: { tags: 'surprised, raised eyebrows, parted lips', st: 0.72 }, w: { tags: 'worried, furrowed brow, uneasy', st: 0.6 }, a: { tags: 'angry, glaring, furrowed brow, closed mouth', st: 0.65 },
  };
  const MOOD_EN = { h: 'happy', b: 'embarrassed / shy', s: 'sad', o: 'surprised', w: 'worried / uneasy', a: 'angry' };
  const emoModeOf = (W) => W.emoMode || 'aug'; // 'paint' 얼굴만 고쳐 그리기 · 'gen' 새로 그리기 · 'aug' 감정 바꾸기
  const fxReady = (c) => !!(c && c.fx && c.fx.ok && (c.fx.box.le || c.fx.box.re || c.fx.box.mo));

  const FX_SYS = [
    'You prepare expression sprites for ONE character of a dating-sim game. You get the character\'s BASE portrait (the absolute reference for looks and art style) and their personality notes. Return ONLY one JSON object:',
    '{"features":[{"ko":"","tag":""}],"keep":"","avoid":"","eyes":{"left":{"box":[0,0,0,0],"change":true},"right":{"box":[0,0,0,0],"change":true}},"mouth":{"box":[0,0,0,0]},"moods":{"h":{"ko":"","tags":""},"b":{"ko":"","tags":""},"s":{"ko":"","tags":""},"o":{"ko":"","tags":""},"w":{"ko":"","tags":""},"a":{"ko":"","tags":""}}}',
    '- features: up to 8 FIXED traits of the face and head that make this character recognizable and must never change with emotion: eye color and iris/pupil design, an eye with no iris or a blind white eye, eyes that are always closed, large solid black eyes, eyebrow color or fur tufts, nose or muzzle shape, fangs and teeth, scars, whiskers, fur or skin markings, ear shape, hair, hat / helmet / mask / accessories. "ko": a short Korean phrase. "tag": 1-4 English tags. List only what is really visible in the picture. Never symmetrize or "normalize" an asymmetric or unusual trait.',
    '- keep: comma-separated English tags that restate those traits for the image model (at most 14), e.g. "red eyes, slit pupils, scar across eye, fangs". avoid: tags for what must NOT appear on this character (at most 8), e.g. "open eyes" for always-closed eyes, "eyebrows" when the original has none.',
    '- eyes.left is the eye on the LEFT side of the image, eyes.right the one on the RIGHT side. box = [x0, y0, x1, y1] in 0-1000 image coordinates (x grows to the right, y grows downward, measured on the whole picture), covering that eye with its eyelids and eyebrow. mouth.box covers the mouth and lips (with visible teeth), not the nose. If an eye is hidden (hair, eyepatch, helmet) use null for its box.',
    '- change: false for an eye whose special design would be destroyed by redrawing it (a blind white eye, an eye under a patch); true otherwise. Always-closed eyes: change true, but they stay closed in every mood.',
    '- moods: h happy, b embarrassed/shy, s sad, o surprised, w worried/uneasy, a angry. For each one decide how THIS character would show it, from their personality, way of speaking and behavior. Examples: proud → hides embarrassment and feigns calm; rough and aggressive → a sharp, confident grin even when happy; bright and friendly → an open, natural smile; calm and mature → restrained sadness and surprise; mischievous → stays sly even when flustered; instinctive and blunt → shows surprise, sadness and anger directly. "ko": one short Korean sentence describing the look. "tags": 3-7 English Danbooru-style expression tags (eyes, eyelids, eyebrows, mouth, blush) for NovelAI inpainting of the eyes and mouth.',
    '- Style: an immersive dating-sim standing portrait, never emoji or gag manga. No big or glassy tears (for sadness at most "teary eyes", and only if this character would cry), no anger veins, sweat drops or symbols, no blank white saucer eyes, no heavy blush. Do not make the character cuter or softer than they are. But every mood must still be clearly readable and different from the others (worried must not look angry).',
    '- Respect the fixed traits inside the mood tags: if the eyes are always closed, express with eyebrows and mouth and include "closed eyes"; if the mouth opens, fangs stay ("fangs"); never add eyebrows or eyelashes the original lacks.',
    '- English tags only in "tag", "keep", "avoid" and "tags"; Korean only in "ko".',
  ].join('\n');
  const CHK_SYS = [
    'You check one expression sprite of a dating-sim character. Image 1 is the ORIGINAL face (the reference). Image 2 is the EDITED face. Only the eyes, eyelids, eyebrows, mouth and cheeks were allowed to change. Return ONLY one JSON object: {"problems":[],"weak":false}',
    '- problems: short Korean phrases (at most 3), one for each real defect in Image 2 compared with Image 1: the number or position of eyes changed; iris color or iris/pupil design changed; an iris or pupil appeared in an eye that had none; always-closed eyes opened; eyebrows or eyelashes were added that the original lacks; the nose disappeared; fangs or teeth structure, scars, markings, hat, helmet, mask or accessories were lost or altered; the eyes or mouth are drawn in a different art style (line weight, shading); manga symbols, huge or glassy tears, anger marks; the face structure changed; duplicated or broken features. Leave it empty when Image 2 is fine. Do not report the intended change of expression itself.',
    '- weak: true when the expression is hardly different from the original or does not read as the intended emotion.',
  ].join('\n');

  async function rawCanvas(blob, w, h) {
    const im = await bitmapOf(blob), c = canvas(w || im.width, h || im.height);
    c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height);
    release(im);
    return c;
  }
  // 그림(또는 그 일부)을 AI한테 보여 줄 작은 JPEG으로
  async function jpegB64(cv, rect, max) {
    const r = rect || { x: 0, y: 0, w: cv.width, h: cv.height }, k = Math.min(1, (max || 1024) / Math.max(r.w, r.h));
    const o = canvas(Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))), g = o.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
    g.drawImage(cv, r.x, r.y, r.w, r.h, 0, 0, o.width, o.height);
    return b64(await toBlob(o, 'image/jpeg', 0.86));
  }
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  // AI가 준 상자 → 0~1 비율 [x0,y0,x1,y1] (이상하면 null)
  function normBox(b) {
    if (!Array.isArray(b) || b.length !== 4 || b.some((v) => !Number.isFinite(+v))) return null;
    let v = b.map(Number);
    const k = v.every((x) => x <= 1.0001) ? 1 : 1000;
    v = v.map((x) => clamp01(x / k));
    const x0 = Math.min(v[0], v[2]), x1 = Math.max(v[0], v[2]), y0 = Math.min(v[1], v[3]), y1 = Math.max(v[1], v[3]);
    const w = x1 - x0, h = y1 - y0;
    if (w < 0.015 || h < 0.01 || w > 0.6 || h > 0.4) return null;
    return [x0, y0, x1, y1].map((x) => Math.round(x * 10000) / 10000);
  }
  // 상자를 못 받았을 때의 어림값: 흰 바탕이 아닌 곳의 맨 위(머리)에서부터 짐작
  function guessBoxes(cv) {
    const W = cv.width, H = cv.height, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const far = (x, y) => { const i = (y * W + x) * 4, a = d[i] - d[0], b = d[i + 1] - d[1], c = d[i + 2] - d[2]; return a * a + b * b + c * c > 46 * 46; };
    let top = -1;
    for (let y = 0; y < H && top < 0; y += 4) { let n = 0; for (let x = 0; x < W; x += 4) if (far(x, y)) n++; if (n >= 3) top = y; }
    if (top < 0) top = Math.round(H * 0.12);
    const xs0 = [], xs1 = [];
    for (let y = top + Math.round(H * 0.1); y < top + Math.round(H * 0.22) && y < H; y += 6) {
      let a = -1, b = -1;
      for (let x = 0; x < W; x += 3) if (far(x, y)) { if (a < 0) a = x; b = x; }
      if (a >= 0) { xs0.push(a); xs1.push(b); }
    }
    const med = (a) => (a.length ? a.slice().sort((p, q) => p - q)[a.length >> 1] : null);
    const x0 = med(xs0), x1 = med(xs1);
    const cx = x0 == null ? 0.5 : (x0 + x1) / 2 / W, hw = Math.max(0.22, Math.min(0.55, x0 == null ? 0.36 : (x1 - x0) / W));
    const ey = top / H + 0.16, my = top / H + 0.235, ew = hw * 0.2;
    const eye = (s) => [cx + s * hw * 0.22 - ew, ey - 0.035, cx + s * hw * 0.22 + ew, ey + 0.025].map(clamp01);
    return { le: eye(-1), re: eye(1), mo: [cx - hw * 0.2, my - 0.02, cx + hw * 0.2, my + 0.025].map(clamp01) };
  }
  // ① 살펴보기: 기본 그림 + 성격 → 특징·지킬 태그·감정 표현·눈/입 위치
  async function analyze(W, c, signal) {
    const rk = W.art[c.id + '_raw'];
    if (!rk) throw new Error(c.n + '의 기본 그림이 먼저 있어야 해.');
    const cv = await rawCanvas(await artBlob(W.id, rk));
    const info = { name: c.n, personality_and_speech: oneLine(c.sheet, 1500), in_love: oneLine(c.love || '', 400), look_notes: oneLine(c.look || '', 400), image_tags: join(c.gender, c.tags), anthro_world: !!W.furry };
    let j, seen = true;
    try { j = await pjson(FX_SYS, JSON.stringify(info, null, 1), { tok: 2500, temp: 0.3, signal, images: [await jpegB64(cv, null, 1024)] }); }
    catch (e) {
      if (e.name === 'AbortError' || !e.noVision) throw e;
      seen = false; // 그림을 못 보는 AI면 글만 보고 (위치는 어림값)
      j = await pjson(FX_SYS, JSON.stringify(info, null, 1) + '\n\n(The picture is NOT available: use only the notes above, and set every box to null.)', { tok: 2000, temp: 0.3, signal });
    }
    const fx = { v: 1, seen, feats: [], keep: '', avoid: '', box: { le: null, re: null, mo: null }, on: { le: true, re: true, mo: true }, moods: {}, ok: false, guess: false };
    (Array.isArray(j.features) ? j.features : []).slice(0, 8).forEach((f) => { const ko = oneLine(f && f.ko, 60), tag = safeTags(f && f.tag).slice(0, 4).join(', '); if (ko || tag) fx.feats.push({ ko, tag }); });
    fx.keep = safeTags(j.keep).slice(0, 14).join(', ');
    fx.avoid = tagList(j.avoid).slice(0, 8).join(', ');
    const ey = j.eyes || {};
    fx.box.le = normBox(ey.left && ey.left.box);
    fx.box.re = normBox(ey.right && ey.right.box);
    fx.box.mo = normBox(j.mouth && j.mouth.box);
    if (ey.left && ey.left.change === false) fx.on.le = false;
    if (ey.right && ey.right.change === false) fx.on.re = false;
    const b = fx.box, eyeY = b.le ? (b.le[1] + b.le[3]) / 2 : b.re ? (b.re[1] + b.re[3]) / 2 : null, moY = b.mo ? (b.mo[1] + b.mo[3]) / 2 : null;
    const hidden = { le: !!(ey.left && ey.left.box === null), re: !!(ey.right && ey.right.box === null) };
    // 상자가 없거나 말이 안 되면(입이 눈보다 위 등) 어림값으로
    if ((!b.le && !b.re) || !b.mo || (eyeY != null && moY != null && moY <= eyeY) || (b.le && b.re && b.le[0] > b.re[0])) {
      const gb = guessBoxes(cv);
      fx.box = { le: hidden.le && seen ? null : gb.le, re: hidden.re && seen ? null : gb.re, mo: gb.mo };
      fx.guess = true;
    }
    MOODS.forEach((m) => {
      const x = (j.moods || {})[m.m] || {}, tags = safeTags(x.tags).slice(0, 8).join(', ');
      fx.moods[m.m] = { ko: oneLine(x.ko, 90), tags: tags || PAINT_DEF[m.m].tags, st: PAINT_DEF[m.m].st };
    });
    c.fx = fx;
    A().touch();
    return fx;
  }
  // 얼굴 둘레 네모 (원본 픽셀). 키우거나 줄이지 않고 원래 크기 그대로 잘라서 고쳐 그림 → 선 굵기·그림체가 그대로
  //  (64의 배수, 1024 이하라 오푸스 무료 조건 안)
  function paintView(fx, iw, ih) {
    const bs = ['le', 're', 'mo'].map((k) => fx.box[k]).filter(Boolean);
    const x0 = Math.min(...bs.map((b) => b[0])) * iw, y0 = Math.min(...bs.map((b) => b[1])) * ih, x1 = Math.max(...bs.map((b) => b[2])) * iw, y1 = Math.max(...bs.map((b) => b[3])) * ih;
    const lim = Math.max(64, Math.floor(Math.min(iw, ih, 1024) / 64) * 64);
    const s = Math.min(lim, Math.max(Math.min(512, lim), Math.ceil(Math.max((x1 - x0) * 2.6, (y1 - y0) * 2.6, 640) / 64) * 64));
    return { x: Math.round(Math.max(0, Math.min(iw - s, (x0 + x1) / 2 - s / 2))), y: Math.round(Math.max(0, Math.min(ih - s, (y0 + y1) / 2 - s / 2))), s };
  }
  // ② 가릴 곳: 눈(눈썹까지)·입, 부끄러움은 볼까지. 노벨AI는 8픽셀 칸으로 봐서 칸에 맞춤
  //    v = 잘라 낸 네모(원본 픽셀), T = 키운 크기. 돌려주는 그림은 모두 T×T
  function maskCanvases(fx, m, tags, iw, ih, v, T) {
    const w = T, h = T, k = T / v.s;
    const X = (f) => (f * iw - v.x) * k, Y = (f) => (f * ih - v.y) * k;
    const sh = canvas(w, h), g = sh.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    const rr = (x, y, ww, hh) => { const r = Math.min(ww, hh) * 0.3; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); g.fill(); };
    const B = fx.box, on = fx.on || {};
    let any = false;
    const eyes = ['le', 're'].filter((q) => B[q]);
    eyes.forEach((q) => { if (on[q] === false) return; const b = B[q], bw = X(b[2]) - X(b[0]), bh = Y(b[3]) - Y(b[1]); rr(X(b[0]) - bw * 0.12, Y(b[1]) - bh * 0.15, bw * 1.24, bh * 1.3); any = true; });
    if (B.mo && on.mo !== false) { const b = B.mo, bw = X(b[2]) - X(b[0]), bh = Y(b[3]) - Y(b[1]); rr(X(b[0]) - bw * 0.18, Y(b[1]) - bh * 0.2, bw * 1.36, bh * 1.6); any = true; }
    if ((m === 'b' || /blush/.test(tags || '')) && B.mo) {
      // 볼: 눈 바로 아래 바깥쪽에 타원 (코·주둥이는 안 건드림)
      eyes.forEach((q) => {
        const b = B[q], ex = (X(b[0]) + X(b[2])) / 2, ew = X(b[2]) - X(b[0]), y0 = Y(b[3]), gap = Math.max(8, Y(B.mo[1]) - y0);
        const side = q === 'le' ? -1 : 1;
        g.beginPath(); g.ellipse(ex + side * ew * 0.18, y0 + gap * 0.5, ew * 0.5, gap * 0.48, 0, 0, Math.PI * 2); g.fill(); any = true;
      });
    }
    // 8픽셀 칸으로 맞추기
    const d = g.getImageData(0, 0, w, h).data, gw = Math.ceil(w / 8), gh = Math.ceil(h / 8);
    const small = canvas(gw, gh), sg = small.getContext('2d'), sd = sg.createImageData(gw, gh);
    let cells = 0;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let hit = false;
      for (let y = gy * 8; y < Math.min(h, gy * 8 + 8) && !hit; y += 2) for (let x = gx * 8; x < Math.min(w, gx * 8 + 8); x += 2) if (d[(y * w + x) * 4 + 3] > 40) { hit = true; break; }
      const i = (gy * gw + gx) * 4;
      sd.data[i] = sd.data[i + 1] = sd.data[i + 2] = hit ? 255 : 0; sd.data[i + 3] = hit ? 255 : 0;
      if (hit) cells++;
    }
    sg.putImageData(sd, 0, 0);
    // 노벨AI에 보낼 가림막: 고칠 곳은 흰색(불투명), 나머지는 검정(투명)
    const nai = canvas(w, h), ng = nai.getContext('2d');
    ng.imageSmoothingEnabled = false;
    ng.drawImage(small, 0, 0, gw, gh, 0, 0, gw * 8, gh * 8);
    // 붙일 때 쓸 부드러운 가장자리
    const soft = canvas(w, h), fg = soft.getContext('2d');
    fg.imageSmoothingEnabled = true; fg.imageSmoothingQuality = 'high';
    fg.drawImage(small, 0, 0, gw, gh, 0, 0, gw * 8, gh * 8);
    return { nai, soft, any: any && cells > 0, part: cells / (gw * gh) };
  }
  async function anlasLeft() {
    try { const res = await A().call('/api/nai/account'); if (!res.ok) return null; const d = await res.json(); return d.anlas == null ? null : +d.anlas; } catch (e) { return null; }
  }
  // ② 그리기: 얼굴 둘레만 잘라 키워서, 가린 곳(눈·입)만 다시 그리고, 줄여서 원본에 붙임 → { blob(투명 배경), baseCv, fullCv }
  async function paintEmo(W, c, m, signal, opt) {
    opt = opt || {};
    const fx = c.fx, mx = (fx.moods || {})[m] || {}, rk = W.art[c.id + '_raw'];
    if (!rk) throw new Error(c.n + '의 기본 그림이 먼저 있어야 해.');
    const raw = await artBlob(W.id, rk), baseCv = await rawCanvas(raw), iw = baseCv.width, ih = baseCv.height;
    const tags = cleanTags(mx.tags) || PAINT_DEF[m].tags, v = paintView(fx, iw, ih), T = v.s; // 원래 크기 그대로
    const mk = maskCanvases(fx, m, tags, iw, ih, v, T);
    if (!mk.any) throw new Error('고칠 곳이 없어. 얼굴 위치를 먼저 맞춰 줘.');
    const crop = canvas(T, T), cg = crop.getContext('2d');
    cg.drawImage(baseCv, v.x, v.y, v.s, v.s, 0, 0, T, T);
    // 기본 그림을 정밀 참조로 (얼굴·그림체를 붙잡아 둠, +5 Anlas). V5 인페인팅은 정밀 참조를 못 받아서 빼
    const useRef = paintRefOn(W);
    const refs = useRef ? [{ b64: await refB64(raw, W.model, 'base:' + rk), type: 'character&style', strength: PAINT_REF }] : [];
    const away = /looking (away|down|aside|to the side|back)|averted|closed eyes/.test(tags);
    const prompt = join(W.furry ? 'fur dataset' : '', c.gender || '1other', 'solo', c.tags, 'adult', 'portrait', 'close-up', 'front view', away ? '' : 'looking at viewer', fx.keep, tags, opt.extra, 'simple background', 'white background', W.style);
    const st = Math.max(0.3, Math.min(0.95, +opt.st || +mx.st || PAINT_DEF[m].st));
    const image = await b64(await toBlob(crop, 'image/png')), mask = await b64(await toBlob(mk.nai, 'image/png'));
    const out = await naiLock(() => naiGen({ model: W.model, prompt, neg: join(NEG_PERSON, FACE_NEG, fx.avoid), w: T, h: T, refs, infill: { image, mask, st } }, signal));
    // 가린 곳만 떼어서 원본 위에 (나머지는 원본 픽셀 그대로)
    const om = await bitmapOf(out), tmp = canvas(T, T), tg = tmp.getContext('2d');
    tg.drawImage(om, 0, 0, T, T);
    release(om);
    tg.globalCompositeOperation = 'destination-in';
    tg.drawImage(mk.soft, 0, 0);
    const fullCv = canvas(iw, ih), fg = fullCv.getContext('2d', { willReadFrequently: true });
    fg.drawImage(baseCv, 0, 0);
    fg.drawImage(tmp, 0, 0, T, T, v.x, v.y, v.s, v.s);
    const fullBlob = await toBlob(fullCv, 'image/png');
    // ③ 바탕은 기본 그림과 똑같은 모양으로 지움
    const cut = await cutout(fullBlob, W.crop[c.id], raw).catch(async () => ({ blob: await shrink(fullBlob, 920, true) }));
    return { blob: cut.blob, baseCv, fullCv, st, tags, ref: useRef };
  }
  // 눈 상자 안의 색을 숫자로 비교 (눈 색이 바뀌었는지, 없던 눈동자가 생겼는지)
  function eyeTone(cv, b) {
    const x = Math.round(b[0] * cv.width), y = Math.round(b[1] * cv.height), w = Math.max(2, Math.round((b[2] - b[0]) * cv.width)), h = Math.max(2, Math.round((b[3] - b[1]) * cv.height));
    const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data;
    let cx = 0, cy = 0, wt = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, bl = d[i + 2] / 255, mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), df = mx - mn;
      if (mx < 0.25 || df / (mx || 1) < 0.35) continue;
      const hue = (mx === r ? ((g - bl) / df) % 6 : mx === g ? (bl - r) / df + 2 : (r - g) / df + 4) * Math.PI / 3, k = df * mx;
      cx += Math.cos(hue) * k; cy += Math.sin(hue) * k; wt += k;
    }
    return { wt: wt / (d.length / 4), ang: Math.atan2(cy, cx) };
  }
  // ④ 검수: 숫자 비교 + AI가 원본과 나란히 보고 확인
  async function inspect(W, c, m, r, signal) {
    const fx = c.fx, mx = (fx.moods || {})[m] || {}, why = [];
    let weak = false;
    ['le', 're'].forEach((k) => {
      if (!fx.box[k] || fx.on[k] === false) return;
      const a = eyeTone(r.baseCv, fx.box[k]), b = eyeTone(r.fullCv, fx.box[k]);
      if (a.wt < 0.004 && b.wt > 0.04) why.push('없던 눈동자 색이 생긴 것 같아');
      else if (a.wt > 0.02 && b.wt > 0.02) {
        let df = Math.abs(a.ang - b.ang); if (df > Math.PI) df = Math.PI * 2 - df;
        if (df > (m === 'b' ? 1.05 : 0.75)) why.push('눈 색이 달라진 것 같아');
      } else if (a.wt > 0.03 && b.wt < 0.006 && !/closed eyes/.test(mx.tags || '')) why.push('눈동자 색이 사라진 것 같아');
    });
    let ai = false;
    if (fx.seen !== false && hasGrok()) {
      try {
        const bs = ['le', 're', 'mo'].map((k) => fx.box[k]).filter(Boolean);
        const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), x1 = Math.max(...bs.map((b) => b[2])), y1 = Math.max(...bs.map((b) => b[3]));
        const cw = r.baseCv.width, ch = r.baseCv.height, px = (x1 - x0) * cw * 0.45, py = (y1 - y0) * ch * 0.6;
        const rect = { x: Math.max(0, Math.round(x0 * cw - px)), y: Math.max(0, Math.round(y0 * ch - py)) };
        rect.w = Math.min(cw - rect.x, Math.round((x1 - x0) * cw + px * 2)); rect.h = Math.min(ch - rect.y, Math.round((y1 - y0) * ch + py * 2));
        const user = JSON.stringify({ character: c.n, intended_emotion: MOOD_EN[m], how_this_character_shows_it: mx.ko || '', expression_tags: r.tags, fixed_traits: fx.feats.map((f) => join(f.tag, f.ko)), must_keep: fx.keep, must_not_appear: fx.avoid }, null, 1);
        const j = await pjson(CHK_SYS, user, { tok: 500, temp: 0.1, signal, images: [await jpegB64(r.baseCv, rect, 640), await jpegB64(r.fullCv, rect, 640)] });
        (Array.isArray(j.problems) ? j.problems : []).slice(0, 3).forEach((p) => { const t = oneLine(p, 60); if (t) why.push(t); });
        weak = j.weak === true;
        ai = true;
      } catch (e) { if (e.name === 'AbortError') throw e; }
    }
    if (weak) why.push('표정이 약하거나 감정이 잘 안 읽혀');
    return { ok: why.length ? false : ai ? true : null, why: dedupe(why), weak: weak && why.length === 1 };
  }
  // 그리고 검수하고, 틀리면 세기를 조금 바꿔 한 번만 더
  async function paintChecked(W, c, m, signal, opt) {
    opt = opt || {};
    let st = +opt.st || +((c.fx.moods || {})[m] || {}).st || PAINT_DEF[m].st, last = null;
    for (let t = 0; t <= PAINT_RETRY; t++) {
      const before = W.paintCost == null ? await anlasLeft() : null;
      const r = await paintEmo(W, c, m, signal, Object.assign({}, opt, { st }));
      if (before != null) { const after = await anlasLeft(); if (after != null && before - after >= 0 && before - after <= 200) { W.paintCost = before - after; W.paintCostRef = r.ref; } }
      const chk = await inspect(W, c, m, r, signal);
      last = { blob: r.blob, ok: chk.ok, why: chk.why, st: r.st, tries: t + 1 };
      if (chk.ok !== false) break;
      st = Math.max(0.35, Math.min(0.92, st + (chk.weak ? 0.13 : -0.1)));
    }
    return last;
  }
  // 새로 그린 표정은 바로 덮어쓰지 않고 '후보'로 둠 (기존 그림과 비교한 뒤 적용)
  async function saveCand(W, name, r) {
    W.cand = W.cand || {};
    W.n = (W.n || 0) + 1;
    const k = 'cand_' + name + '.' + W.n, old = W.cand[name];
    await put(W.id, k, r.blob);
    W.cand[name] = { k, ok: r.ok, why: r.why || [], st: r.st, tries: r.tries };
    if (old && old.k !== k) drop(W.id, old.k);
    A().touch();
  }
  function applyCand(W, name) {
    const cd = W.cand && W.cand[name];
    if (!cd) return;
    const old = W.art[name];
    W.art[name] = cd.k;
    if (old && old !== cd.k) drop(W.id, old);
    W.chk = W.chk || {};
    if (cd.ok === false) W.chk[name] = cd.why; else delete W.chk[name];
    delete W.cand[name];
    A().touch();
  }
  function dropCand(W, name) {
    const cd = W.cand && W.cand[name];
    if (!cd) return;
    drop(W.id, cd.k);
    delete W.cand[name];
    A().touch();
  }
  const paintCostOf = (W) => (W.paintCost == null ? PAINT_ANLAS + (paintRefOn(W) ? REF_ANLAS : 0) : W.paintCost);

  /* ───────── 게임용 데이터로 바꾸기 ───────── */
  function stagesFor(me) {
    return [
      { n: '낯선 사이', min: 0, g: '예의 바르지만 아직 거리가 있어. 갑작스러운 스킨십엔 깜짝 놀라 뒤로 물러나.' },
      { n: '친구', min: 20, g: '편하게 장난치는 사이. 어깨를 툭 치는 정도는 괜찮지만, 그 이상은 어색해해.' },
      { n: '설렘', min: 45, g: eul(me) + ' 의식하기 시작했어. 칭찬에 당황하고, 손을 잡으면 두근거려. 아직 마음을 들키고 싶지 않아.' },
      { n: '썸', min: 70, g: '서로 마음을 느끼지만 고백 전이야. 포옹까지는 받아 주지만, 키스는 아직 일러.' },
      { n: '연인', min: 100, g: '사귀는 사이야. 스킨십을 무서워하거나 거부하지 않고 자연스럽게 좋아한다. 부끄러워해도 좋아서 받아들인다.' },
    ];
  }
  function heartFor(me) {
    return ['아직 ' + eul(me) + ' 잘 모르는 눈치', eul(me) + ' 편한 친구로 생각하는 듯', '요즘 ' + eul(me) + ' 은근히 의식하는 눈치', me + ' 얘기만 나오면 얼굴이 빨개짐', rang(me) + ' 사귀는 중'];
  }
  function fixAt(at, pids, allowNone, i) {
    const out = [0, 1, 2].map((s) => {
      const v = at && at[s];
      if (v && pids.includes(v)) return v;
      if (allowNone && v === '') return null;
      return pids[(i * 2 + s * 3) % pids.length];
    });
    return out;
  }
  function sheetOf(c, W) {
    const me = W.me.n;
    return [
      (c.sp || (W.furry ? '수인' : '사람')) + ' · ' + (c.age ? c.age + '살' : '성인') + (c.job ? ' · ' + c.job : '') + '.' + (c.look ? ' 생김새: ' + c.look : ''),
      '성격·말투: ' + c.sheet,
      c.rel ? wa(me) + '의 관계: ' + c.rel : '',
      c.know ? c.know : '',
      c.call ? eul(me) + ' "' + c.call + '"(이)라고 불러.' : '',
    ].filter(Boolean).join('\n');
  }
  function toData(W) {
    const me = W.me.n || '나', home = W.home || '마을';
    const pids = W.places.map((p) => p.id);
    const chars = {}, extras = {}, LI = [], XLI = [], INTRO = {}, AFF = {}, NOTES = {};
    W.chars.forEach((c, i) => {
      const o = {
        n: c.n, sp: c.sp || (W.furry ? '수인' : '사람'), age: c.age || '', role: c.job || (c.role === 'x' ? '조연' : home + ' 사람'), c: c.color || COLORS[i % COLORS.length], moods: 'nhbsowa',
        call: c.call || me, love: c.love || '', know: c.know || '', sheet: sheetOf(c, W), at: fixAt(c.at, pids, c.role === 'x', i), alt: fixAt(c.alt, pids, false, i + 2), g: c.gender || '',
        end: { t: '', d: '', cg: '', c: c.color || COLORS[i % COLORS.length] },
      };
      if (c.role === 'x') { o.x = true; o.tip = c.intro || oneLine(c.sheet, 40); extras[c.id] = o; XLI.push(c.id); }
      else { chars[c.id] = o; LI.push(c.id); INTRO[c.id] = c.intro || c.rel || '아직 잘 모르는 사이.'; AFF[c.id] = Number.isFinite(c.aff0) ? c.aff0 : 6; }
      NOTES[c.id] = c.mem ? '- [0일째] ' + c.mem : c.rel ? '- [0일째] ' + wa(me) + '의 관계: ' + c.rel : '';
    });
    const places = {};
    W.places.forEach((p) => (places[p.id] = { n: p.n, bg: 'bg_' + p.id, d: p.d || p.n, e: p.e || '📍' }));
    places.room = { n: '내 방', bg: 'bg_room', d: me + '의 방' };
    places.festival = { n: W.fest.n, bg: 'bg_fest', d: W.fest.d || W.fest.n };
    const castLine = W.chars.map((c) => c.n + '(' + (c.sp || '') + (c.job ? ', ' + c.job : '') + ')').join(', ');
    const world = [
      W.title + ': ' + W.text.slice(0, 8000), // 대화마다 들어가서, 기억 공간 때문에 8,000자까지
      home + ' 사람들: ' + castLine + '.',
      W.events ? (W.events.length ? '행사 일정: ' + W.events.map((e) => e.day + '일째 밤 「' + e.n + '」').join(', ') + '.' : '') : '21일째 밤에는 「' + W.fest.n + '」' + iga(W.fest.n).slice(W.fest.n.length) + ' 열려.' + (W.fest.d ? ' ' + W.fest.d : ''),
      me + '(플레이어): ' + oneLine((W.me.look || '') + ' ' + (W.me.about || ''), 1500) + '. ' + me + '의 말과 행동은 플레이어가 정해.',
    ].join('\n');
    const fs = W.fest.n.length <= 8 ? W.fest.n : '행사';
    const bgs = pids.map((p) => 'bg_' + p);
    const pro = W.pro || [];
    const pages = [
      { bg: bgs[0], t: esc(pro[0] || W.text.slice(0, 160)) },
      { bg: 'bg_room', t: esc(pro[1] || ('나는 ' + me + '. ' + (W.me.about || ''))) },
      { bg: 'bg_fest', t: esc(pro[2] || (W.events ? (W.events.length ? W.events[0].day + '일째 밤에는 「' + W.events[0].n + '」 행사가 있다. 그날 밤엔 누군가와 같이 있고 싶다.' : '앞으로 어떤 날들이 기다리고 있을까.') : ('21일 뒤 밤에는 「' + W.fest.n + '」이 열린다. 그날 밤엔 누군가와 같이 있고 싶다.'))) },
      { bg: bgs[1 % bgs.length], faces: 'li', t: '요즘 자꾸 눈에 밟히는 사람들.' },
    ];
    if (XLI.length) pages.push({ bg: bgs[2 % bgs.length], faces: 'x', t: '그리고 ' + home + '의 수다쟁이들.<br>이 사람들한테 말을 걸면 <b>소문</b>이나 <b>좋아하는 것</b> 같은 힌트를 얻을 수 있다. 수다는 시간이 안 흐른다.' });
    pages.push({ bg: 'bg_fest', last: true, t: '<b>하루는 아침·낮·밤 세 번.</b> 장소를 고르거나 사람을 찾아가서 마음껏 이야기하자.<br>말은 자유롭게, 🎭를 누르면 행동이 된다. 막히면 노란 추천 대답을 누르면 된다.<br>마음이 충분히 쌓이면(❤️ 70) 💌 고백할 수 있다. 하지만 85는 넘어야 받아 준다.<br>특별한 순간엔 📸 그림이 그려진다.' });
    return {
      TITLE: W.title, WORLD: world, ME: { n: me, sp: '', look: W.me.look || '' }, HOME: home,
      FEST: { n: W.fest.n, short: fs, e: W.fest.e || '🎆', night: (W.fest.d ? W.fest.d + ' ' : '') + '둘이 같이 ' + eul(fs) + ' 즐기고 있어.' },
      BODY: W.furry ? '표정·꼬리·귀·몸짓·말끝' : '표정·눈빛·몸짓·말끝',
      chars, LI, extras, XLI, places, MAP: pids, STAGES: stagesFor(me), HEART: heartFor(me), PROLOGUE: pages, INTRO,
      FRIEND_END: { t: '우리의 ' + fs, d: '아직 사랑은 아니지만, ' + W.title + '에서의 시간은 따뜻했다.', c: '#a8d8ff' },
      START_AFF: AFF, START_NOTES: NOTES, ART: true, WID: W.id,
      // 행사가 여러 개인 세계: 그날 밤 AI가 설명대로 사건을 펼치고, 마지막 행사가 끝나도 계속돼
      ...(W.events ? { EVENTS: W.events.slice().sort((a, b) => a.day - b.day), DAYS: W.events.length ? Math.max(...W.events.map((e) => e.day)) : 21 } : {}),
    };
  }

  /* ───────── 행사 (N일째 밤) ───────── */
  // 예전 초안·세계는 '21일째 밤 행사' 하나 → 목록으로
  function eventsOf(x) {
    if (Array.isArray(x.events)) return x.events;
    return x.fest && x.fest.n ? [{ day: 21, e: x.fest.e || '🎆', n: x.fest.n, d: x.fest.d || '' }] : [];
  }
  const evLine = (ev) => ev.day + '일째 밤 「' + ev.n + '」' + (ev.d ? ' — ' + ev.d : '');

  /* ───────── 세계 만들기 화면 ───────── */
  let dr = null, drTimer = null;
  function newDraft() {
    return { v: 1, wid: newWid(), step: 1, title: '', text: '', furry: true, model: DEF_MODEL, home: '', me: { n: '', look: '', about: '', love: '', ref: '', utags: '' }, chars: [blankChar(1)], styleFrom: '', places: [], fest: { e: '🎆', n: '', d: '' }, events: [] };
  }
  function blankChar(i) { return { id: 'c' + i, n: '', role: 'li', look: '', sheet: '', rel: '', call: '', love: '', ref: '', utags: '' }; }
  const TAG_HINT = '<small>선택 · 영어 태그를 쉼표로. 적으면 그록이 쓴 태그 대신 이걸 그대로 써</small>';
  const DRAFT_ID = 'abyssdraft'; // 서버에 올려 두는 초안 (노트북 같은 다른 기기에서 이어 쓰기)
  let drRemote = null;
  const saveDraft = () => { clearTimeout(drTimer); drTimer = setTimeout(() => { dr.updated = Date.now(); K.saveJSON(DRAFT_KEY, dr); pushDraft(); }, 300); };
  function pushDraft() {
    clearTimeout(drRemote);
    const d = dr;
    drRemote = setTimeout(() => {
      A().call('/api/story?id=' + DRAFT_ID + '&kind=draft', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent('세계 만들기 초안'), 'x-updated': String(d.updated || Date.now()) }, body: JSON.stringify(d) }).catch(() => { });
    }, 1500);
  }
  async function remoteDraft() {
    try {
      const res = await A().call('/api/story?id=' + DRAFT_ID);
      if (!res.ok) return null;
      const d = await res.json();
      return d && d.wid && Array.isArray(d.chars) && (d.text || d.chars.some((c) => c.n)) ? d : null;
    } catch (e) { return null; }
  }
  // 이 기기 초안이 서버 것보다 새것이면 올려 둠 (처음 화면에서 불러서, 세계 만들기를 안 열어도 다른 기기에서 이어 쓰게)
  async function syncDraft() {
    const local = K.loadJSON(DRAFT_KEY, null);
    if (!local || !local.wid || !Array.isArray(local.chars) || !(local.text || local.chars.some((c) => c.n))) return;
    const d = await remoteDraft();
    if (d && (d.updated || 0) >= (local.updated || 0)) return;
    if (!local.updated) { local.updated = Date.now(); K.saveJSON(DRAFT_KEY, local); }
    A().call('/api/story?id=' + DRAFT_ID + '&kind=draft', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent('세계 만들기 초안'), 'x-updated': String(local.updated) }, body: JSON.stringify(local) }).catch(() => { });
  }
  function dropRemoteDraft() { clearTimeout(drRemote); A().call('/api/story?id=' + DRAFT_ID, { method: 'DELETE' }).catch(() => { }); }
  function hasDraft() { const d = K.loadJSON(DRAFT_KEY, null); return !!(d && d.wid && (d.text || (d.chars || []).some((c) => c.n))); }
  function openBuilder(fresh) {
    dr = fresh ? null : K.loadJSON(DRAFT_KEY, null);
    if (!dr || !dr.wid || !Array.isArray(dr.chars)) dr = newDraft();
    dr.events = eventsOf(dr);
    A().screen('builder');
    draw();
    anlas('#bAnlas');
    // 다른 기기에서 더 나중에 쓴 초안이 서버에 있으면 그걸로
    if (!fresh) remoteDraft().then((d) => {
      if (!d || (d.updated || 0) <= (dr.updated || 0) || $('#builder').hidden) {
        // 이 기기 것이 더 새것이면 서버에 올려 둠
        if ((dr.text || dr.chars.some((c) => c.n)) && (!d || (dr.updated || 0) > (d.updated || 0) || !dr.updated)) { dr.updated = dr.updated || Date.now(); K.saveJSON(DRAFT_KEY, dr); pushDraft(); }
        return;
      }
      dr = d;
      dr.events = eventsOf(dr);
      K.saveJSON(DRAFT_KEY, dr);
      draw();
      K.toast('☁️ 다른 기기에서 쓰던 초안을 불러왔어', 'good', 2500);
    });
  }
  function draw() {
    $('#bStepT').textContent = dr.step === 1 ? '🌍 새 세계 만들기 · 1/2' : '🗺️ 장소 정하기 · 2/2';
    if (dr.step === 1) drawStep1(); else drawStep2();
    $('#builder').scrollTop = 0;
    const body = $('#bBody');
    if (body) body.scrollTop = 0;
  }
  function refBox(kind, idx, ref) {
    const u = ref ? urlOf(dr.wid, ref) : '';
    if (ref && !u) ensure(dr.wid, ref).then((x) => { const im = document.querySelector('[data-refimg="' + kind + ':' + idx + '"]'); if (im) im.src = x; }).catch(() => { });
    return '<div class="refbox">' +
      '<div class="refpic">' + (ref ? '<img data-refimg="' + kind + ':' + idx + '" src="' + (u || BLANK) + '" alt="">' : '<span>🖼️<br><small>그림 없음</small></span>') + '</div>' +
      '<label class="btn ghost small">' + (ref ? '바꾸기' : '레퍼런스 그림') + '<input type="file" accept="image/*" data-file="' + kind + ':' + idx + '" hidden></label>' +
      (ref ? '<button type="button" class="mini" data-refdel="' + kind + ':' + idx + '">✕ 빼기</button>' : '') +
      (ref ? '<label class="chk small"><input type="radio" name="styleFrom" value="' + (kind === 'me' ? 'me' : dr.chars[idx].id) + '"' + (dr.styleFrom === (kind === 'me' ? 'me' : dr.chars[idx].id) ? ' checked' : '') + '> 그림체 기준</label>' : '') +
      '</div>';
  }
  function drawStep1() {
    const html = [];
    html.push('<div class="bsec"><h2>🌍 세계</h2>' +
      '<label class="fl">세계 이름<input id="wTitle" value="' + esc(dr.title) + '" placeholder="예: 구름섬의 겨울"></label>' +
      '<label class="fl">세계 설정 <small>퍼챈스처럼 자유롭게: 어떤 곳인지, 분위기, 계절, 사람들</small><textarea id="wText" rows="7" placeholder="예: 하늘에 떠 있는 작은 섬마을. 모두 동물 수인이고, 겨울이면 구름이 눈처럼 내려. 한 달 뒤에는 별똥별 축제가 열려…">' + esc(dr.text) + '</textarea></label>' +
      '<label class="chk"><input id="wFurry" type="checkbox"' + (dr.furry ? ' checked' : '') + '> 동물 수인(퍼리) 세계</label>' +
      '<label class="fl">그림 모델 (노벨AI)<select id="wModel">' + Object.keys(NMODEL).map((k) => '<option value="' + k + '"' + (dr.model === k ? ' selected' : '') + '>' + NMODEL[k].n + ' — ' + NMODEL[k].d + '</option>').join('') + '</select></label></div>');
    html.push('<div class="bsec"><h2>🙋 나 (주인공)</h2><div class="cgrid">' + refBox('me', 0, dr.me.ref) + '<div class="cfields">' +
      '<label class="fl">이름 *<input id="meN" value="' + esc(dr.me.n) + '"></label>' +
      '<label class="fl">생김새 <small>특별 장면에 둘 다 나올 때 써</small><input id="meLook" value="' + esc(dr.me.look) + '" placeholder="예: 검은 고양이 수인, 회색 후드티"></label>' +
      '<label class="fl">그림 태그 ' + TAG_HINT + '<input id="meTags" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc(dr.me.utags || '') + '" placeholder="예: 1boy, wolf, grey fur, red scarf"></label>' +
      '<label class="fl">💗 연애·스킨십할 때 나는 <small>상대가 가까워질수록 알아 가고 맞춰 줘</small><textarea id="meLove" rows="2" placeholder="예: 귀를 만져 주는 걸 좋아한다. 갑자기 안기면 부끄러워한다.">' + esc(dr.me.love || '') + '</textarea></label>' +
      '<label class="fl">나는 어떤 사람?<textarea id="meAbout" rows="2" placeholder="예: 섬에 막 이사 온 우편배달부">' + esc(dr.me.about) + '</textarea></label></div></div></div>');
    html.push('<div class="bsec"><h2>💞 등장인물 <small>최대 ' + MAX_CHARS + '명 · 연애 상대가 한 명은 있어야 해</small></h2>');
    dr.chars.forEach((c, i) => {
      html.push('<div class="ccard" data-i="' + i + '"><div class="chead"><b>인물 ' + (i + 1) + '</b><span class="seg"><button type="button" data-role="li" class="' + (c.role !== 'x' ? 'on' : '') + '">💞 연애 상대</button><button type="button" data-role="x" class="' + (c.role === 'x' ? 'on' : '') + '">💬 조연</button></span>' +
        (dr.chars.length > 1 ? '<button type="button" class="cdel" title="빼기">🗑️</button>' : '') + '</div><div class="cgrid">' + refBox('c', i, c.ref) + '<div class="cfields">' +
        '<label class="fl">이름 *<input data-f="n" value="' + esc(c.n) + '"></label>' +
        '<label class="fl">생김새 <small>그림이 있으면 비워도 돼</small><input data-f="look" value="' + esc(c.look) + '" placeholder="예: 하얀 털의 북극여우, 둥근 안경, 갈색 코트"></label>' +
        '<label class="fl">그림 태그 ' + TAG_HINT + '<input data-f="utags" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc(c.utags || '') + '" placeholder="예: 1girl, fox girl, orange hair, round glasses"></label>' +
        '<label class="fl">성격·말투 *<textarea data-f="sheet" rows="3" placeholder="예: 무뚝뚝하지만 속은 다정함. 짧은 반말에 말끝을 흐림. 따뜻한 차를 좋아함.">' + esc(c.sheet) + '</textarea></label>' +
        '<label class="fl">💗 연애·스킨십할 때 <small>호감도가 오를수록 점점 이런 모습이 돼 (설렘부터 살짝, 썸이면 꽤, 연인이면 그대로). 스킨십할 때 반응도 적어 줘</small><textarea data-f="love" rows="2" placeholder="예: 마음이 커질수록 먼저 손을 잡으려 한다. 뽀뽀할 때는 수줍어하면서도 눈을 꼭 감는다.">' + esc(c.love || '') + '</textarea></label>' +
        '<label class="fl">나와의 관계<input data-f="rel" value=""' + esc(c.rel) + '" placeholder="예: 옆집 사는 소꿉친구"></label>' +
        '<label class="fl">나를 부르는 말 <small>길게 써도 돼 (예: 평소엔 형, 둘만 있을 땐 이름으로)</small><textarea data-f="call" rows="2" placeholder="비우면 내 이름">' + esc(c.call) + '</textarea></label></div></div></div>');
    });
    html.push((dr.chars.length < MAX_CHARS ? '<button type="button" id="cAdd" class="btn ghost">＋ 인물 추가</button>' : '') + '</div>');
    html.push('<p class="hint">그림이 있는 인물 중 하나를 <b>그림체 기준</b>으로 고르면, 장소 그림과 다른 인물도 그 그림체로 그려. 레퍼런스 그림은 노벨AI로 넘어가니까, 밖에 올리기 싫은 캐릭터는 그림 없이 생김새 글만 써도 돼.</p>');
    html.push('<div class="bfoot"><button type="button" id="bReset" class="btn ghost">🧹 새로 쓰기</button><button type="button" id="bNext" class="btn main">다음: 장소 정하기 ▶</button></div>');
    $('#bBody').innerHTML = html.join('');
    bind1();
  }
  function bind1() {
    const body = $('#bBody');
    const on = (sel, ev, fn) => { const el = body.querySelector(sel); if (el) el[ev] = fn; };
    on('#wTitle', 'oninput', (e) => { dr.title = e.target.value; saveDraft(); });
    on('#wText', 'oninput', (e) => { dr.text = e.target.value; saveDraft(); });
    on('#wFurry', 'onchange', (e) => { dr.furry = e.target.checked; saveDraft(); });
    on('#wModel', 'onchange', (e) => { dr.model = e.target.value; saveDraft(); });
    on('#meN', 'oninput', (e) => { dr.me.n = e.target.value.trim(); saveDraft(); });
    on('#meLook', 'oninput', (e) => { dr.me.look = e.target.value; saveDraft(); });
    on('#meAbout', 'oninput', (e) => { dr.me.about = e.target.value; saveDraft(); });
    on('#meTags', 'oninput', (e) => { dr.me.utags = e.target.value; saveDraft(); });
    on('#meLove', 'oninput', (e) => { dr.me.love = e.target.value; saveDraft(); });
    body.querySelectorAll('.ccard').forEach((card) => {
      const c = dr.chars[+card.dataset.i];
      card.querySelectorAll('[data-f]').forEach((el) => (el.oninput = () => { c[el.dataset.f] = el.dataset.f === 'n' ? el.value.trim() : el.value; saveDraft(); }));
      card.querySelectorAll('[data-role]').forEach((b) => (b.onclick = () => { c.role = b.dataset.role; saveDraft(); card.querySelectorAll('[data-role]').forEach((x) => x.classList.toggle('on', x === b)); }));
      const del = card.querySelector('.cdel');
      if (del) del.onclick = async () => {
        if ((c.n || c.sheet) && !(await K.confirm((c.n || '이 인물') + '을(를) 뺄까?', '빼기', '취소'))) return;
        dr.chars.splice(+card.dataset.i, 1);
        if (dr.styleFrom === c.id) dr.styleFrom = '';
        saveDraft(); drawStep1();
      };
    });
    on('#cAdd', 'onclick', () => {
      const n = dr.chars.reduce((m, c) => Math.max(m, parseInt(String(c.id).slice(1), 10) || 0), 0) + 1;
      dr.chars.push(blankChar(n));
      saveDraft(); drawStep1();
      const cards = $('#bBody').querySelectorAll('.ccard');
      if (cards.length) cards[cards.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    body.querySelectorAll('input[name=styleFrom]').forEach((r) => (r.onchange = () => { dr.styleFrom = r.value; saveDraft(); }));
    body.querySelectorAll('[data-file]').forEach((inp) => (inp.onchange = () => pickRef(inp)));
    body.querySelectorAll('[data-refdel]').forEach((b) => (b.onclick = () => {
      const [kind, i] = b.dataset.refdel.split(':'), who = kind === 'me' ? dr.me : dr.chars[+i];
      if (dr.styleFrom === (kind === 'me' ? 'me' : who.id)) dr.styleFrom = '';
      who.ref = '';
      saveDraft(); drawStep1();
    }));
    on('#bReset', 'onclick', async () => {
      if (!(await K.confirm('적어 둔 걸 다 지우고 새로 쓸까?', '새로 쓰기', '취소'))) return;
      dr = newDraft(); K.saveJSON(DRAFT_KEY, dr); dropRemoteDraft(); drawStep1();
    });
    on('#bNext', 'onclick', () => { if (check1()) { dr.step = 2; saveDraft(); draw(); } });
  }
  async function pickRef(inp) {
    const f = inp.files && inp.files[0];
    inp.value = '';
    if (!f) return;
    const [kind, i] = inp.dataset.file.split(':'), who = kind === 'me' ? dr.me : dr.chars[+i];
    const box = inp.closest('.refbox');
    if (box) box.classList.add('busy');
    try {
      if (!/^image\//.test(f.type) && !/\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(f.name)) throw new Error('그림 파일만 넣을 수 있어.');
      const blob = await shrink(f, 1536, true);
      const k = 'ref_' + (kind === 'me' ? 'me' : who.id) + '.' + Date.now() % 1000000;
      await put(dr.wid, k, blob);
      who.ref = k;
      if (!dr.styleFrom) dr.styleFrom = kind === 'me' ? '' : who.id; // 처음 넣은 인물 그림이 그림체 기준
      saveDraft(); drawStep1();
      K.toast('🖼️ 레퍼런스 그림을 넣었어', 'good', 1600);
    } catch (e) {
      if (e.name !== 'AbortError') K.toast(esc(errMsg(e)), 'bad', 4000);
    } finally { if (box) box.classList.remove('busy'); }
  }
  // 나이 칸은 없지만 모두 성인이라, 어린 나이·학생이라고 적힌 인물은 막음
  const MINOR_TXT = /(^|[^\d])(1[0-8]|[1-9])\s*(살|세(?![기대]))(?!\s*(때|무렵|부터|까지|에|쯤|이었|였|이던))|초등학생|중학생|고등학생|초딩|중딩|고딩|미성년/;
  function check1() {
    const bad = (msg, sel) => { K.toast(msg, 'bad', 3500); const el = sel && $('#bBody').querySelector(sel); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } return false; };
    if (String(dr.text || '').trim().length < 10) return bad('세계 설정을 조금만 더 적어 줘 (10자 이상).', '#wText');
    if (!dr.me.n) return bad('내 이름을 적어 줘.', '#meN');
    for (const [f, id] of [['look', '#meLook'], ['about', '#meAbout'], ['love', '#meLove']]) if (MINOR_TXT.test(dr.me[f] || '')) return bad('주인공도 성인이어야 해. 어린 나이나 학생이라고 적힌 부분을 고쳐 줘.', id);
    const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;
    if (HANGUL.test(dr.me.utags || '')) return bad('그림 태그는 영어로 적어 줘 (예: 1boy, wolf, grey fur).', '#meTags');
    const names = new Set([dr.me.n]);
    for (let i = 0; i < dr.chars.length; i++) {
      const c = dr.chars[i], sel = '.ccard[data-i="' + i + '"] ';
      if (!c.n) return bad('인물 ' + (i + 1) + '의 이름을 적어 줘.', sel + '[data-f=n]');
      if (names.has(c.n)) return bad('이름이 겹쳐: ' + esc(c.n), sel + '[data-f=n]');
      names.add(c.n);
      for (const f of ['sheet', 'look', 'rel', 'love']) if (MINOR_TXT.test(c[f] || '')) return bad(esc(c.n) + '은(는) 성인으로만 넣을 수 있어. 어린 나이나 학생이라고 적힌 부분을 고쳐 줘.', sel + '[data-f=' + f + ']');
      if (String(c.sheet || '').trim().length < 4) return bad(esc(c.n) + '의 성격·말투를 적어 줘.', sel + '[data-f=sheet]');
      if (HANGUL.test(c.utags || '')) return bad(esc(c.n) + '의 그림 태그는 영어로 적어 줘 (예: 1girl, fox girl).', sel + '[data-f=utags]');
      if (!c.ref && String(c.look || '').trim().length < 2 && !safeTags(c.utags).length) return bad(esc(c.n) + '은(는) 그림이 없으니 생김새나 그림 태그를 적어 줘.', sel + '[data-f=look]');
    }
    if (!dr.chars.some((c) => c.role !== 'x')) return bad('연애 상대가 한 명은 있어야 해.');
    if (!dr.title.trim()) dr.title = '나만의 세계';
    return true;
  }
  let placeBusy = false;
  function drawStep2() {
    const html = [];
    html.push('<div class="bsec"><h2>🗺️ 장소 <small>인물들이 아침·낮·밤에 있을 곳 (' + MIN_PLACES + '~' + MAX_PLACES + '곳). 내 방은 따로 있어</small></h2><div id="pList" class="plist">' +
      (placeBusy ? '<p class="dim">✨ AI가 세계 설정을 보고 장소를 뽑는 중…</p>' : dr.places.map((p, i) => '<div class="prow" data-i="' + i + '"><input class="pe" maxlength="4" value="' + esc(p.e || '📍') + '" aria-label="이모지"><input class="pn" value="' + esc(p.n) + '" placeholder="이름"><input class="pd" value="' + esc(p.d) + '" placeholder="한 줄 설명"><button type="button" class="pdel" title="빼기">✕</button></div>').join('')) +
      '</div><div class="mbtns left">' + (dr.places.length < MAX_PLACES ? '<button type="button" id="pAdd" class="btn ghost">＋ 장소 추가</button>' : '') + '<button type="button" id="pAI" class="btn ghost"' + (placeBusy ? ' disabled' : '') + '>🔄 AI로 다시 뽑기</button></div></div>');
    html.push('<div class="bsec"><h2>🎆 행사 <small>정해진 날 밤에 열려. 그날 밤 AI가 설명대로 사건을 펼쳐 줘. 마지막 행사가 끝나도 계속할 수 있어</small></h2><div id="eList" class="plist">' +
      (placeBusy ? '<p class="dim">✨ AI가 행사도 같이 뽑는 중…</p>' : (dr.events.map((ev, i) => '<div class="erow" data-e="' + i + '"><input class="eday" type="number" inputmode="numeric" min="1" value="' + esc(ev.day) + '" aria-label="며칠째"><span class="eunit">일째 밤</span><input class="pe" maxlength="4" value="' + esc(ev.e || '🎆') + '" aria-label="이모지"><input class="pn" value="' + esc(ev.n) + '" placeholder="행사 이름"><button type="button" class="pdel" title="빼기">✕</button><textarea class="ed" rows="2" placeholder="그날 밤 무슨 일이 일어나는지 (AI가 이대로 사건을 펼쳐)">' + esc(ev.d || '') + '</textarea></div>').join('') || '<p class="dim">행사가 없어. 없으면 날짜만 흘러가.</p>')) +
      '</div><div class="mbtns left"><button type="button" id="eAdd" class="btn ghost">＋ 행사 추가</button></div>' +
      '<label class="fl">이 세계 사람들을 부르는 말 <small>"마을 사람들"처럼 쓰여</small><input id="wHome" value="' + esc(dr.home) + '" placeholder="예: 마을"></label></div>');
    html.push('<div class="bsec cost" id="bCost"></div>');
    html.push('<div class="bfoot"><button type="button" id="bPrev" class="btn ghost">◀ 이전</button><button type="button" id="bGo" class="btn main"' + (placeBusy ? ' disabled' : '') + '>✨ 확인 — 그림 만들기 시작</button></div>');
    $('#bBody').innerHTML = html.join('');
    bind2();
    cost();
    if (!dr.places.length && !placeBusy) aiPlaces();
  }
  function cost() {
    const el = $('#bCost');
    if (!el) return;
    const W = { chars: dr.chars, places: dr.places.length ? dr.places : [], styleFrom: dr.styleFrom, me: dr.me };
    const pics = dr.chars.length * (1 + MOODS.length) + dr.places.length + 2;
    W.emoMode = ['paint', 'gen', 'aug'].includes(dr.emoMode) ? dr.emoMode : 'gen';
    const an = anlasOf(W);
    el.innerHTML = '<h2>💎 예상</h2><p>그림 <b>' + pics + '장</b> (인물마다 기본 1 + 표정 ' + MOODS.length + ', 장소 ' + (dr.places.length + 2) + ') · 약 <b>' + an + ' Anlas</b>' +
      (an ? ' <small class="dim">(참조 그림 한 장당 ' + REF_ANLAS + ')</small>' : '') +
      '<br><span class="seg col" id="bEmo"><button type="button" data-em="gen" class="' + (W.emoMode === 'gen' ? 'on' : '') + '">표정: 새로 그리기 (레퍼런스 시트 참조)</button><button type="button" data-em="paint" class="' + (W.emoMode === 'paint' ? 'on' : '') + '">표정: 얼굴만 고쳐 그리기</button><button type="button" data-em="aug" class="' + (W.emoMode === 'aug' ? 'on' : '') + '">표정: 감정 바꾸기 (무료)</button></span>' +
      '<br><small class="dim">' + (W.emoMode === 'gen' ? '기본 프롬프트엔 감정 프롬프트, 캐릭터 칸엔 캐릭터 태그를 넣고 레퍼런스 시트를 참조로 새로 그려 (장당 ' + REF_ANLAS + ' Anlas, 몸짓까지 들어가). 감정 프롬프트는 그림 화면에서 고칠 수 있어' : W.emoMode === 'paint' ? '기본 그림에서 눈·눈썹·입만 다시 그려서 얼굴·옷이 안 바뀌어 (표정이 약할 수 있어). 기본 그림을 다 그리면 인물마다 얼굴 위치를 한 번 확인해 줘' : '표정은 감정 바꾸기라 오푸스면 무료 (과하게 나오거나 얼굴이 달라질 수 있어)') + ' · 다 그리는 데 약 ' + Math.max(2, Math.round(pics * 12 / 60)) + '분 · 지금 남은 Anlas <span id="bAnlas2">…</span></small></p>' +
      (hasGrok() ? '<p class="dim small">✍️ 그림 프롬프트는 그록이 써.</p>' : '<p class="warn small">그록 키(XAI_KEY)가 아직 없어서, 그림 프롬프트는 노벨AI 글 AI가 대신 써.</p>');
    anlas('#bAnlas2');
    el.querySelectorAll('#bEmo [data-em]').forEach((b) => (b.onclick = () => { dr.emoMode = b.dataset.em; saveDraft(); cost(); }));
  }
  function bind2() {
    const body = $('#bBody');
    body.querySelectorAll('.prow[data-i]').forEach((row) => {
      const p = dr.places[+row.dataset.i];
      row.querySelector('.pe').oninput = (e) => { p.e = e.target.value.trim(); saveDraft(); };
      row.querySelector('.pn').oninput = (e) => { p.n = e.target.value.trim(); saveDraft(); };
      row.querySelector('.pd').oninput = (e) => { p.d = e.target.value.trim(); saveDraft(); };
      row.querySelector('.pdel').onclick = () => { dr.places.splice(+row.dataset.i, 1); saveDraft(); drawStep2(); };
    });
    const pa = body.querySelector('#pAdd');
    if (pa) pa.onclick = () => { dr.places.push({ id: '', e: '📍', n: '', d: '' }); saveDraft(); drawStep2(); const rows = body.querySelectorAll('.prow[data-i] .pn'); if (rows.length) rows[rows.length - 1].focus(); };
    body.querySelector('#pAI').onclick = () => aiPlaces();
    body.querySelectorAll('.erow[data-e]').forEach((row) => {
      const ev = dr.events[+row.dataset.e];
      const edit = (f) => (e) => { ev[f] = f === 'day' ? (parseInt(e.target.value, 10) || '') : f === 'd' ? e.target.value : e.target.value.trim(); dr.eventsAi = false; saveDraft(); };
      row.querySelector('.eday').oninput = edit('day');
      row.querySelector('.pe').oninput = edit('e');
      row.querySelector('.pn').oninput = edit('n');
      row.querySelector('.ed').oninput = edit('d');
      row.querySelector('.pdel').onclick = () => { dr.events.splice(+row.dataset.e, 1); dr.eventsAi = false; saveDraft(); drawStep2(); };
    });
    body.querySelector('#eAdd').onclick = () => {
      const last = dr.events.reduce((m, e) => Math.max(m, +e.day || 0), 0);
      dr.events.push({ day: last + 7, e: '🎆', n: '', d: '' });
      dr.eventsAi = false; saveDraft(); drawStep2();
      const rows = body.querySelectorAll('.erow .pn'); if (rows.length) rows[rows.length - 1].focus();
    };
    body.querySelector('#wHome').oninput = (e) => { dr.home = e.target.value.trim(); saveDraft(); };
    body.querySelector('#bPrev').onclick = () => { dr.step = 1; saveDraft(); draw(); };
    body.querySelector('#bGo').onclick = () => go();
  }
  async function aiPlaces() {
    if (placeBusy) return;
    placeBusy = true;
    drawStep2();
    try {
      const r = await suggestPlaces(dr);
      dr.places = r.places.map((p) => ({ id: '', e: p.e, n: p.n, d: p.d }));
      if (r.events.length && (!dr.events.length || dr.eventsAi)) { dr.events = r.events; dr.eventsAi = true; }
      if (r.home && (!dr.home || dr.homeAi)) { dr.home = r.home; dr.homeAi = true; }
      saveDraft();
    } catch (e) {
      if (e.name !== 'AbortError') K.toast(esc(errMsg(e)), 'bad', 5000);
      if (!dr.places.length) dr.places = [{ id: '', e: '🏠', n: '', d: '' }, { id: '', e: '☕', n: '', d: '' }, { id: '', e: '🌳', n: '', d: '' }];
    } finally { placeBusy = false; if (dr.step === 2 && !$('#builder').hidden) drawStep2(); }
  }
  async function go() {
    const places = dr.places.filter((p) => p.n && p.n.trim());
    if (places.length < MIN_PLACES) { K.toast('장소를 ' + MIN_PLACES + '곳 이상 적어 줘.', 'bad', 3000); return; }
    const pn = new Set();
    for (const p of places) { if (pn.has(p.n)) { K.toast('장소 이름이 겹쳐: ' + esc(p.n), 'bad', 3000); return; } pn.add(p.n); }
    const evs = dr.events.filter((ev) => ev.n && ev.n.trim());
    for (const ev of evs) if (!(parseInt(ev.day, 10) >= 1)) { K.toast('「' + esc(ev.n) + '」 행사가 며칠째 밤인지 적어 줘.', 'bad', 3000); return; }
    const events = evs.map((ev) => ({ day: parseInt(ev.day, 10), e: (ev.e || '🎆').slice(0, 4), n: ev.n.trim(), d: (ev.d || '').trim() })).sort((a, b) => a.day - b.day);
    const lastEv = events[events.length - 1];
    if (!(await K.confirm('✨ 이대로 세계를 만들까?<br><small class="dim">인물 그림·표정·장소 그림을 노벨AI로 그리기 시작해. 다 그리는 동안 이 화면을 열어 두면 돼 (닫아도 나중에 이어서 그려).</small>', '만들기', '조금 더 고칠래'))) return;
    const sf = dr.styleFrom === 'me' ? (dr.me.ref ? 'me' : '') : (dr.chars.find((c) => c.id === dr.styleFrom && c.ref) ? dr.styleFrom : ((dr.chars.find((c) => c.ref) || {}).id || ''));
    const W = {
      v: 1, id: dr.wid, title: dr.title.trim() || '나만의 세계', text: dr.text.trim(), furry: !!dr.furry, model: NMODEL[dr.model] ? dr.model : DEF_MODEL, home: (dr.home || '마을').trim(),
      me: { n: dr.me.n, look: (dr.me.look || '').trim(), about: (dr.me.about || '').trim(), love: (dr.me.love || '').trim(), ref: dr.me.ref || '', utags: (dr.me.utags || '').trim() },
      chars: dr.chars.map((c, i) => ({ id: c.id, n: c.n, age: parseInt(c.age, 10) >= ADULT ? parseInt(c.age, 10) : '', role: c.role === 'x' ? 'x' : 'li', look: (c.look || '').trim(), sheet: (c.sheet || '').trim(), rel: (c.rel || '').trim(), call: (c.call || '').trim(), love: (c.love || '').trim(), ref: c.ref || '', utags: (c.utags || '').trim(), color: COLORS[i % COLORS.length] })),
      styleFrom: sf,
      places: places.map((p, i) => ({ id: 'p' + (i + 1), e: (p.e || '📍').slice(0, 4), n: p.n.trim(), d: (p.d || '').trim() })),
      events,
      emoMode: ['paint', 'gen', 'aug'].includes(dr.emoMode) ? dr.emoMode : 'gen',
      fest: lastEv ? { e: lastEv.e, n: lastEv.n, d: lastEv.d } : { e: '🎆', n: '특별한 밤', d: '' }, // 행사 배경 그림 하나 (마지막 행사로)
      art: {}, crop: {}, n: 0, plan: {}, pro: ['', '', ''], ready: false, made: Date.now(),
    };
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) { }
    dropRemoteDraft();
    await A().createWorld(W);
    runGen(W, false);
  }

  /* ───────── 그림 만들기 화면 ───────── */
  let gen = null; // { W, manage, stop, running, failed, ctrl }
  function runGen(W, manage) {
    if (gen && gen.W !== W) { gen.stop = true; if (gen.ctrl) gen.ctrl.abort(); }
    if (!gen || gen.W !== W) gen = { W, manage: !!manage, stop: false, running: '', failed: {}, planErr: '', ctrl: null, pumping: false };
    gen.manage = !!manage;
    gen.stop = false;
    cur = W;
    A().screen('gen');
    drawGen();
    anlas('#gAnlas');
    pump();
  }
  function counts(W) {
    const jobs = jobsOf(W);
    const done = jobs.filter((j) => W.art[j.name]).length;
    const core = jobs.filter((j) => j.kind !== 'emo');
    return { jobs, done, total: jobs.length, coreDone: core.every((j) => W.art[j.name]) };
  }
  function thumb(W, j) {
    const k = W.art[j.name], run = gen.running === j.name, fail = gen.failed[j.name];
    const u = k ? urlOf(W.id, k) : '';
    if (k && !u) ensure(W.id, k).then(() => drawGen()).catch(() => { });
    const st = k ? 'ok' : run ? 'run' : fail ? 'fail' : 'wait';
    const sel = gen.selecting && gen.sel && gen.sel.has(j.name);
    return '<button type="button" class="th ' + st + (j.kind === 'bg' ? ' wide' : '') + (gen.selecting ? ' pick' : '') + (sel ? ' sel' : '') + '" data-j="' + j.name + '" title="' + esc(j.label) + (fail ? ' — ' + esc(fail) : '') + '">' +
      (u ? '<img src="' + u + '" alt="">' : '<span class="ph">' + (run ? '<i class="spin"></i>' : fail ? '⚠️' : '·') + '</span>') + (k && W.chk && W.chk[j.name] ? '<em class="chkb" title="' + esc(W.chk[j.name].join(' · ')) + '">⚠️</em>' : '') + (W.cand && W.cand[j.name] ? '<em class="candb">새</em>' : '') + '<small>' + esc(j.kind === 'emo' ? j.mood.n : j.kind === 'base' ? '기본' : j.label) + '</small></button>';
  }
  function drawGen() {
    if (!gen || $('#gen').hidden) return;
    const W = gen.W, c = counts(W);
    const planning = !(W.plan.glm && W.plan.tags);
    $('#gTitle').textContent = gen.manage ? '🎨 ' + W.title + ' · 그림 관리' : (c.done >= c.total ? '🎨 그림 다 그렸어!' : '🎨 그림 만드는 중 · ' + c.done + '/' + c.total);
    $('#gBar').style.width = Math.round((c.done / Math.max(1, c.total)) * 100) + '%';
    const lab = gen.running ? (gen.running.indexOf('fx_') === 0 ? ((charOf(W, gen.running.slice(3)) || {}).n || '') + ' 얼굴 살펴보는 중' : (c.jobs.find((j) => j.name === gen.running) || {}).label) : '';
    const face = !planning && !gen.running && needFace(W);
    $('#gNow').innerHTML = gen.planErr ? '<span class="warn">⚠️ ' + esc(gen.planErr) + '</span> <button type="button" class="mini" id="gPlanRetry">다시</button>' +
      (hasGrok() ? ' <button type="button" class="mini" id="gPlanGlm">노벨AI 글 AI로 대신 쓰기</button>' : '')
      : planning ? (gen.pumping ? '📝 세계 정리하고 ✍️ 그림 프롬프트 쓰는 중… ' + (hasGrok() ? '(그록)' : '(노벨AI 글 AI)') : '세계 정리를 기다리는 중')
        : gen.running ? (gen.running.indexOf('fx_') === 0 ? '🔍 ' + esc(lab) + '…' : '🖌️ ' + esc(lab) + ' 그리는 중…') : face && !gen.pumping ? '📍 표정을 그리기 전에 인물마다 얼굴 위치를 한 번 확인해 줘. <button type="button" class="mini" id="gFace">🧪 표정 준비하기</button>' : gen.stop && c.done < c.total ? '⏸ 멈춤' : c.done >= c.total ? '✨ 다 됐어. 그림을 눌러서 크게 보거나 다시 만들 수 있어.' : Object.keys(gen.failed).length ? '⚠️ 못 그린 그림이 있어. 눌러서 다시 해 줘.' : '';
    const rows = [];
    $('#gen').classList.toggle('labon', !!gen.lab);
    if (gen.lab) {
      // 글 칸에 쓰는 중이면 다시 그리지 않음 (쓰던 글이 날아가지 않게)
      const ae = document.activeElement;
      if (!(ae && ae.closest && ae.closest('#gList') && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName))) { $('#gList').innerHTML = labHtml(); layoutStages($('#gList')); }
      const gf0 = $('#gFace'); if (gf0) gf0.onclick = () => openLab();
      return;
    }
    if (gen.manage || c.coreDone) {
      const n = gen.sel ? gen.sel.size : 0;
      rows.push('<div class="gsel">' + (gen.selecting
        ? '<b>' + n + '장 골랐어</b> <small class="dim">그림이나 이름을 눌러서 골라</small><span class="gselb"><button type="button" class="mini" data-sel="all">전체</button><button type="button" class="mini" data-sel="none">해제</button><button type="button" class="mini" data-sel="cancel">그만</button><button type="button" class="btn main small" data-sel="go"' + (n ? '' : ' disabled') + '>🔄 다시 그리기</button></span>'
        : '<button type="button" class="btn ghost small" data-sel="moods">😀 감정 프롬프트</button><button type="button" class="btn ghost small" data-sel="lab">🧪 표정 고쳐 그리기</button><button type="button" class="btn ghost small" data-sel="start">☑️ 여러 장 골라서 다시 그리기</button>') + '</div>');
    }
    const tagB = (id) => '<button type="button" class="mini refb" data-ref="' + id + '">🖼️ 레퍼런스</button><button type="button" class="mini tagb" data-tags="' + id + '">🏷️ 태그</button>';
    rows.push('<div class="grow"><div class="gname"><b>' + esc(W.me.n || '나') + '</b><small>주인공</small>' + tagB('me') + '</div><div class="gthumbs"><span class="dim gnote">특별 장면에 같이 나올 때 이 태그로 그려</span></div></div>');
    W.chars.forEach((ch) => {
      rows.push('<div class="grow"><div class="gname" data-rowsel="' + ch.id + '" style="--c:' + (ch.color || '#fff') + '"><b>' + esc(ch.n) + '</b><small>' + (ch.role === 'x' ? '조연' : '연애 상대') + '</small>' + tagB(ch.id) + '</div><div class="gthumbs">' +
        c.jobs.filter((j) => j.cid === ch.id).map((j) => thumb(W, j)).join('') + '</div></div>');
    });
    rows.push('<div class="grow"><div class="gname" data-rowsel="bg"><b>장소</b><small>그림체: ' + esc(W.styleFrom ? (W.styleFrom === 'me' ? W.me.n : (charOf(W, W.styleFrom) || {}).n || '') : '글로만') + '</small></div><div class="gthumbs">' + c.jobs.filter((j) => j.kind === 'bg').map((j) => thumb(W, j)).join('') + '</div></div>');
    $('#gList').innerHTML = rows.join('');
    const stop = $('#gStop'), goB = $('#gGo');
    stop.hidden = gen.manage || (!gen.pumping && c.done >= c.total);
    stop.textContent = gen.pumping && !gen.stop ? '⏸ 멈추기' : '▶ 이어서 그리기';
    if (gen.manage) { goB.disabled = false; goB.textContent = '◀ 게임으로'; }
    else {
      goB.disabled = planning || !c.coreDone;
      goB.textContent = c.done >= c.total ? '▶ 게임 시작' : c.coreDone ? '▶ 먼저 시작하기 (표정은 계속 그려)' : '▶ 게임 시작';
    }
    const gf = $('#gFace');
    if (gf) gf.onclick = () => openLab((W.chars.find((x) => W.art[x.id + '_raw'] && !fxReady(x)) || {}).id);
    const pr = $('#gPlanRetry');
    if (pr) pr.onclick = () => { gen.planErr = ''; gen.stop = false; pump(); };
    const pg = $('#gPlanGlm');
    if (pg) pg.onclick = () => { skipGrok = true; gen.planErr = ''; gen.stop = false; K.toast('이번엔 노벨AI 글 AI가 그림 프롬프트를 써. 새로고침하면 다시 그록을 써.', '', 3500); pump(); };
  }
  async function pump() {
    if (!gen || gen.pumping) return;
    const g = gen, W = g.W;
    g.pumping = true;
    drawGen();
    try {
      // 1) 세계 정리 + 그림 프롬프트 (같이)
      if (!(W.plan.glm && W.plan.tags)) {
        g.ctrl = new AbortController();
        const tasks = [];
        if (!W.plan.glm) tasks.push(planGame(W, g.ctrl.signal).catch((e) => { W.plan.glm = true; W.plan.glmErr = errMsg(e); })); // 실패해도 기본값으로 진행
        if (!W.plan.tags) tasks.push(planTags(W, g.ctrl.signal));
        try { await Promise.all(tasks); A().touch(); }
        catch (e) { g.planErr = '그림 프롬프트를 못 썼어: ' + errMsg(e); return; }
        finally { g.ctrl = null; }
        A().worldChanged(W);
      }
      // 2) 그림
      while (!g.stop && gen === g) {
        const modeFor = (j) => ((g.aug || {})[j.name] === true ? 'aug' : (g.aug || {})[j.name] === false ? 'gen' : (g.aug || {})[j.name] || emoModeOf(W));
        const job = jobsOf(W).find((j) => !W.art[j.name] && !g.failed[j.name] && (j.kind !== 'emo' || (W.art[j.cid + '_raw'] && (modeFor(j) !== 'paint' || fxReady(charOf(W, j.cid))))));
        if (!job) {
          // 얼굴만 고쳐 그리기: 아직 안 살펴본 인물을 살펴봄 (그리기 전에 위치 확인을 받으려고 여기서 멈춤)
          const todo = emoModeOf(W) === 'paint' && W.chars.find((c) => !c.fx && W.art[c.id + '_raw'] && !g.failed['fx_' + c.id] && MOODS.some((m) => !W.art[c.id + '_' + m.m]));
          if (!todo) break;
          g.running = 'fx_' + todo.id;
          drawGen();
          g.ctrl = new AbortController();
          try { await analyze(W, todo, g.ctrl.signal); }
          catch (e) { if (e.name === 'AbortError') break; g.failed['fx_' + todo.id] = errMsg(e); }
          finally { g.running = ''; g.ctrl = null; }
          drawGen();
          continue;
        }
        g.running = job.name;
        drawGen();
        g.ctrl = new AbortController();
        try {
          await doJob(W, job, g.ctrl.signal, { extra: (g.extra || {})[job.name] || '', mode: job.kind === 'emo' ? modeFor(job) : '' });
          delete g.failed[job.name];
          if (g.extra) delete g.extra[job.name];
          if (g.aug) delete g.aug[job.name];
        }
        catch (e) {
          if (e.name === 'AbortError') break;
          g.failed[job.name] = errMsg(e);
          if (e.fatal) { g.stop = true; K.toast(esc(errMsg(e)), 'bad', 7000); }
        } finally { g.running = ''; g.ctrl = null; }
        A().touch();
        drawGen();
        A().artReady && A().artReady();
      }
    } finally {
      g.pumping = false;
      g.running = '';
      drawGen();
      const c = counts(W);
      if (!g.manage && c.done >= c.total && W.ready) K.toast('🎨 ' + W.title + ' 그림을 다 그렸어', 'good', 2500);
    }
  }
  /* ───────── 🧪 표정 고쳐 그리기 화면 ─────────
     한 명부터 시험: 살펴보기 → 얼굴 위치 확인 → 6장 그리기 → 기존 그림과 나란히 비교 → 고른 것만 적용 */
  const ST_STEPS = [['약하게', 0.5], ['보통', 0.65], ['세게', 0.8]];
  const stStep = (st) => { let k = 0; ST_STEPS.forEach((s, i) => { if (Math.abs(s[1] - st) < Math.abs(ST_STEPS[k][1] - st)) k = i; }); return k; };
  const needFace = (W) => emoModeOf(W) === 'paint' && W.chars.some((c) => W.art[c.id + '_raw'] && !fxReady(c) && MOODS.some((m) => !W.art[c.id + '_' + m.m]));
  function openLab(cid) {
    if (!gen) return;
    const W = gen.W, first = W.chars.find((c) => W.art[c.id + '_raw']);
    gen.lab = gen.lab || { cid: '', busy: '', msg: '', ctrl: null, zoom: true };
    gen.lab.cid = cid || gen.lab.cid || (first ? first.id : '');
    gen.selecting = false; gen.sel = null;
    drawGen();
  }
  function closeLab() { if (gen) { gen.lab = null; drawGen(); } }
  // 얼굴 둘레만 크게 보여 줄 네모 (비율 0~1)
  function faceView(fx, zoom) {
    const bs = ['le', 're', 'mo'].map((k) => fx.box[k]).filter(Boolean);
    if (!zoom || !bs.length) return { x: 0, y: 0, w: 1, h: 1 };
    const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), x1 = Math.max(...bs.map((b) => b[2])), y1 = Math.max(...bs.map((b) => b[3]));
    const w = Math.min(1, Math.max(0.3, (x1 - x0) * 2.2)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const h = Math.min(1, w * 0.72); // 비율 값이라 세로는 그림 비율(832:1216)만큼 덜 잡아야 네모에 가까워
    return { x: Math.max(0, Math.min(1 - w, cx - w / 2)), y: Math.max(0, Math.min(1 - h, cy - h / 2)), w, h };
  }
  const BOXN = { le: '왼눈', re: '오른눈', mo: '입' };
  function stageHtml(W, c, cls, zoom) {
    const rk = W.art[c.id + '_raw'], u = rk ? urlOf(W.id, rk) : '';
    if (rk && !u) ensure(W.id, rk).then(() => drawGen()).catch(() => { });
    const fx = c.fx, v = faceView(fx, zoom);
    return '<div class="bxstage ' + (cls || '') + '" data-view="' + [v.x, v.y, v.w, v.h].join(',') + '"><div class="bxin"><img src="' + (u || BLANK) + '" alt="">' +
      ['le', 're', 'mo'].filter((k) => fx.box[k]).map((k) => { const b = fx.box[k]; return '<div class="bxb' + (fx.on[k] === false ? ' off' : '') + '" data-k="' + k + '" style="left:' + b[0] * 100 + '%;top:' + b[1] * 100 + '%;width:' + (b[2] - b[0]) * 100 + '%;height:' + (b[3] - b[1]) * 100 + '%"><span>' + BOXN[k] + '</span><i></i></div>'; }).join('') + '</div></div>';
  }
  // 무대 크기에 맞춰 그림을 옮기고 키움 (얼굴 둘레만 보이게)
  function layoutStages(root) {
    (root || document).querySelectorAll('.bxstage').forEach((st) => {
      const im = st.querySelector('img'), inn = st.querySelector('.bxin');
      const fit = () => {
        const [x, y, w, h] = st.dataset.view.split(',').map(Number), iw = im.naturalWidth || PORTRAIT[0], ih = im.naturalHeight || PORTRAIT[1];
        const sw = st.clientWidth || 300, k = sw / (w * iw);
        inn.style.width = iw * k + 'px'; inn.style.height = ih * k + 'px';
        inn.style.left = -x * iw * k + 'px'; inn.style.top = -y * ih * k + 'px';
        st.style.height = h * ih * k + 'px';
        st._k = iw * k; st._kh = ih * k;
      };
      if (im.complete && im.naturalWidth) fit(); else { im.onload = fit; fit(); }
    });
  }
  function labHtml() {
    const W = gen.W, L = gen.lab, c = charOf(W, L.cid), per = paintCostOf(W);
    const cand = W.cand || {};
    const out = ['<div class="lab">'];
    out.push('<div class="labtop"><button type="button" class="mini" data-lab="back">◀ 그림 목록</button><b>🧪 표정 고쳐 그리기</b></div>');
    out.push('<p class="hint">기본 그림에서 눈·눈썹·입만 다시 그려. 나머지는 원본 그대로라 얼굴·옷·위치가 안 바뀌어. 새 그림은 바로 덮어쓰지 않고, 기존 그림이랑 나란히 보여 준 뒤 네가 고른 것만 적용해.</p>');
    out.push('<div class="labchips">' + W.chars.map((x) => {
      const has = !!W.art[x.id + '_raw'], n = MOODS.filter((m) => cand[x.id + '_' + m.m]).length;
      return '<button type="button" class="chip' + (x.id === L.cid ? ' on' : '') + '" data-lab="pick" data-id="' + x.id + '"' + (has ? '' : ' disabled') + '>' + esc(x.n) + ' <small>' + (!has ? '기본 그림 없음' : n ? '새 그림 ' + n : fxReady(x) ? '✓ 준비됨' : x.fx ? '📍 위치 확인' : '') + '</small></button>';
    }).join('') + '</div>');
    if (!c || !W.art[c.id + '_raw']) { out.push('<p class="dim">기본 그림이 있는 인물을 골라 줘.</p></div>'); return out.join(''); }
    const busyMe = L.busy && L.busy.split(':')[1] === c.id;
    if (!c.fx) {
      out.push('<div class="labcard"><p>먼저 AI가 <b>' + esc(c.n) + '</b>의 기본 그림을 보고 특징, 감정 표현, 눈·입 위치를 찾아. Anlas는 안 들어.</p>' +
        (L.busy === 'fx:' + c.id ? '<p class="gnow"><i class="spin"></i> 살펴보는 중…</p>' : '<div class="mbtns left"><button type="button" class="btn main" data-lab="analyze"' + (L.busy ? ' disabled' : '') + '>🔍 ' + esc(c.n) + ' 살펴보기</button></div>') +
        (L.err ? '<p class="warn">⚠️ ' + esc(L.err) + '</p>' : '') + '</div></div>');
      return out.join('');
    }
    const fx = c.fx;
    out.push('<div class="labcard"><div class="labface">' + stageHtml(W, c, 'small', true) +
      '<div class="labinfo"><b>지킬 특징</b>' + (fx.feats.length ? '<ul>' + fx.feats.map((f) => '<li>' + esc(f.ko || f.tag) + (f.ko && f.tag ? ' <small class="dim">' + esc(f.tag) + '</small>' : '') + '</li>').join('') + '</ul>' : '<p class="dim">찾은 특징이 없어.</p>') +
      (fx.seen === false ? '<p class="warn small">⚠️ 지금 AI가 그림을 못 봐서 글만 보고 썼어. 위치는 어림값이야.</p>' : fx.guess ? '<p class="warn small">⚠️ AI가 위치를 못 찾아서 어림값이야. 꼭 맞춰 줘.</p>' : '') +
      '</div></div>' +
      '<div class="mbtns left"><button type="button" class="btn ' + (fx.ok ? 'ghost' : 'main') + ' small" data-lab="boxes"' + (L.busy ? ' disabled' : '') + '>📍 얼굴 위치 ' + (fx.ok ? '고치기 ✓' : '확인하기') + '</button><button type="button" class="btn ghost small" data-lab="analyze"' + (L.busy ? ' disabled' : '') + '>🔍 다시 살펴보기</button></div>' +
      (L.busy === 'fx:' + c.id ? '<p class="gnow"><i class="spin"></i> 살펴보는 중…</p>' : '') + (L.err ? '<p class="warn">⚠️ ' + esc(L.err) + '</p>' : '') +
      (isV5(W.model) ? '<p class="hint small">V5 세계라서 기본 그림 정밀 참조는 못 넣어 (노벨AI V5 인페인팅이 정밀 참조를 안 받아). 주변 그림만 보고 고쳐 그려.</p>' :
        '<label class="chk"><input type="checkbox" data-lab="ref"' + (W.paintRef !== false ? ' checked' : '') + '> 🖼️ 기본 그림을 참조로 넣기 <small class="dim">(얼굴·그림체가 덜 달라져, 장당 +' + REF_ANLAS + ' Anlas)</small></label>') +
      '<label class="fl">꼭 지킬 태그 <small>모든 표정에 들어가</small><input data-fx="keep" value="' + esc(fx.keep) + '" autocapitalize="off" autocorrect="off" spellcheck="false"></label>' +
      '<label class="fl">나오면 안 되는 태그<input data-fx="avoid" value="' + esc(fx.avoid) + '" autocapitalize="off" autocorrect="off" spellcheck="false"></label></div>');
    out.push('<div class="labcard"><b>' + esc(c.n) + '의 감정 표현</b><p class="hint small">성격을 보고 AI가 쓴 거야. 영어 태그를 고치면 그대로 들어가. 표정이 너무 약하면 세게, 얼굴이 달라지면 약하게.</p>' + MOODS.map((m) => {
      const x = fx.moods[m.m] || {};
      return '<div class="lm"><div class="lmh"><b>' + m.n + '</b><small>' + esc(x.ko || '') + '</small></div><div class="lmr"><input data-fxm="' + m.m + '" value="' + esc(x.tags || '') + '" autocapitalize="off" autocorrect="off" spellcheck="false"><select data-fxs="' + m.m + '">' + ST_STEPS.map((s, i) => '<option value="' + s[1] + '"' + (stStep(+x.st || 0.65) === i ? ' selected' : '') + '>' + s[0] + '</option>').join('') + '</select></div></div>';
    }).join('') + '</div>');
    // 그리기
    const run = L.busy && L.busy.indexOf('paint:') === 0;
    const pumping = gen.pumping && !!gen.running && gen.running.indexOf('fx_') !== 0; // 뒤에서 그림을 그리는 중이면 겹치지 않게 기다림
    out.push('<div class="labrun">' + (run
      ? '<p class="gnow"><i class="spin"></i> ' + esc(L.msg || '그리는 중…') + '</p><div class="mbtns left"><button type="button" class="btn ghost small" data-lab="stop">⏸ 멈추기</button></div>'
      : '<div class="mbtns left"><button type="button" class="btn main" data-lab="run"' + (fx.ok && !L.busy && !pumping ? '' : ' disabled') + '>🧪 표정 6장 시험 그리기</button></div>' +
      '<p class="hint small">' + (pumping ? '지금 다른 그림을 그리는 중이야. 끝나면 누를 수 있어. ' : '') + (fx.ok ? '' : '먼저 📍 얼굴 위치를 확인해 줘. ') + (W.paintCost == null ? (paintRefOn(W) ? '기본 그림 참조 때문에 장당 약 5 Anlas가 들 거야 (고쳐 그리기 자체는 노벨AI 안내로는 오푸스면 무료).' : '노벨AI 안내로는 오푸스면 Anlas가 안 들어.') + ' 첫 장을 그리면서 실제 값을 재서 보여 줄게.' : W.paintCost === 0 ? '실제로 재 보니 Anlas가 안 들어 (0).' : '실제로 재 보니 장당 ' + per + ' Anlas야. 6장이면 약 ' + per * MOODS.length + '.') + ' 검수에서 틀린 장은 한 번만 더 그려.</p>') +
      (L.runErr ? '<p class="warn">⚠️ ' + esc(L.runErr) + '</p>' : '') + '</div>');
    // 비교
    const rows = MOODS.filter((m) => cand[c.id + '_' + m.m] || (run && L.msg));
    const have = MOODS.filter((m) => cand[c.id + '_' + m.m]);
    if (have.length) {
      out.push('<div class="labcard"><b>기존 그림이랑 비교</b><p class="hint small">그림을 누르면 크게 번갈아 볼 수 있어.</p>' + have.map((m) => {
        const nm = c.id + '_' + m.m, cd = cand[nm], ok = W.art[nm], uo = ok ? urlOf(W.id, ok) : '', un = urlOf(W.id, cd.k);
        if (ok && !uo) ensure(W.id, ok).then(() => drawGen()).catch(() => { });
        if (!un) ensure(W.id, cd.k).then(() => drawGen()).catch(() => { });
        const badge = cd.ok === true ? '<span class="okb">✅ 검수 통과</span>' : cd.ok === false ? '<span class="warn">⚠️ 확인 필요</span>' : '<span class="dim">검수 안 함</span>';
        return '<div class="cmp" data-m="' + m.m + '"><div class="cmph"><b>' + m.n + '</b> ' + badge + (cd.tries > 1 ? ' <small class="dim">' + cd.tries + '번 그림</small>' : '') + '</div>' +
          '<div class="cmpimgs" data-lab="zoom" data-m="' + m.m + '"><figure>' + (uo ? '<img src="' + uo + '" alt="">' : '<span class="ph">없음</span>') + '<figcaption>기존</figcaption></figure><figure class="new">' + (un ? '<img src="' + un + '" alt="">' : '<span class="ph"><i class="spin"></i></span>') + '<figcaption>새 그림</figcaption></figure></div>' +
          (cd.why && cd.why.length ? '<p class="cmpwhy warn small">' + cd.why.map(esc).join(' · ') + '</p>' : '') +
          '<div class="cmpbtns"><button type="button" class="mini" data-lab="apply" data-m="' + m.m + '">✔ 이걸로</button><button type="button" class="mini" data-lab="again" data-m="' + m.m + '"' + (L.busy ? ' disabled' : '') + '>🔄 다시</button><button type="button" class="mini" data-lab="drop" data-m="' + m.m + '">✖ 버리기</button></div></div>';
      }).join('') +
        '<div class="mbtns left"><button type="button" class="btn main small" data-lab="applyall">✔ 새 그림 ' + have.length + '장 전부 적용</button>' +
        (have.some((m) => cand[c.id + '_' + m.m].ok === false) ? '<button type="button" class="btn ghost small" data-lab="againbad"' + (L.busy ? ' disabled' : '') + '>⚠️만 다시 그리기</button>' : '') +
        '<button type="button" class="btn ghost small" data-lab="dropall">전부 버리기</button></div></div>');
    }
    void rows;
    // 나머지 인물 · 앞으로의 방식
    const others = W.chars.filter((x) => x.id !== c.id && W.art[x.id + '_raw']);
    const noFx = others.filter((x) => !x.fx), ready = W.chars.filter((x) => fxReady(x) && W.art[x.id + '_raw']);
    out.push('<div class="labcard"><b>다른 인물</b><p class="hint small">한 명으로 결과를 확인한 다음에 써. 살펴보기는 Anlas가 안 들고, 그리기 전에 인물마다 📍 얼굴 위치를 한 번씩 확인해야 해.</p><div class="mbtns left">' +
      '<button type="button" class="btn ghost small" data-lab="fxall"' + (noFx.length && !L.busy ? '' : ' disabled') + '>🔍 나머지 ' + noFx.length + '명 살펴보기</button>' +
      '<button type="button" class="btn ghost small" data-lab="runall"' + (ready.length > 0 && !L.busy ? '' : ' disabled') + '>🧪 준비된 ' + ready.length + '명 전부 그리기</button></div>' +
      '<label class="chk"><input type="checkbox" data-lab="mode"' + (emoModeOf(W) === 'paint' ? ' checked' : '') + '> 앞으로 이 세계의 표정은 이 방식으로 그리기</label></div>');
    out.push('</div>');
    return out.join('');
  }
  // 📍 얼굴 위치 맞추기 (상자를 끌어서 옮기고, 오른쪽 아래 점으로 크기 조절)
  function editBoxes(W, c) {
    const fx = c.fx, work = { box: JSON.parse(JSON.stringify(fx.box)), on: Object.assign({}, fx.on) };
    ['le', 're', 'mo'].forEach((k) => { if (!work.box[k]) { work.box[k] = k === 'mo' ? [0.42, 0.42, 0.58, 0.47] : k === 'le' ? [0.33, 0.33, 0.45, 0.39] : [0.55, 0.33, 0.67, 0.39]; work.on[k] = false; } });
    let zoom = true;
    const tmp = { fx: { box: work.box, on: work.on } };
    const render = () => stageHtml(W, { id: c.id, fx: tmp.fx }, 'edit', zoom);
    const box = K.modal('<h2>📍 ' + esc(c.n) + ' 얼굴 위치</h2>' +
      '<p class="hint small">상자 안만 다시 그려. 눈 상자는 눈썹까지, 입 상자는 입만 덮게 맞춰 줘. 흉터나 장신구는 되도록 상자 밖에 둬. 상자를 끌면 움직이고, 오른쪽 아래 점을 끌면 크기가 바뀌어.</p>' +
      '<div id="bxWrap">' + render() + '</div>' +
      '<div class="bxt">' + ['le', 're', 'mo'].map((k) => '<button type="button" class="chip' + (work.on[k] === false ? '' : ' on') + '" data-t="' + k + '">' + BOXN[k] + ' 고치기</button>').join('') + '<button type="button" class="chip" data-t="zoom">🔍 전체 보기</button></div>' +
      '<p class="hint small">꺼 둔 곳은 원본 그대로 남아. 하얀 눈처럼 다시 그리면 망가지는 곳은 꺼 둬.</p>' +
      '<div class="mbtns"><button type="button" class="btn ghost" data-a="x">취소</button><button type="button" class="btn main" data-a="save">저장</button></div>', { box: 'wide' });
    const wrap = box.querySelector('#bxWrap');
    const fit = () => layoutStages(wrap);
    fit(); setTimeout(fit, 60);
    let drag = null;
    wrap.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.bxb');
      if (!b) return;
      const st = wrap.querySelector('.bxstage');
      drag = { k: b.dataset.k, el: b, x: e.clientX, y: e.clientY, start: work.box[b.dataset.k].slice(), size: e.target.tagName === 'I', kw: st._k || 300, kh: st._kh || 440 };
      try { wrap.setPointerCapture(e.pointerId); } catch (x) { }
      e.preventDefault();
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x) / drag.kw, dy = (e.clientY - drag.y) / drag.kh, s = drag.start;
      let b;
      if (drag.size) b = [s[0], s[1], Math.min(1, Math.max(s[0] + 0.02, s[2] + dx)), Math.min(1, Math.max(s[1] + 0.012, s[3] + dy))];
      else { const w = s[2] - s[0], h = s[3] - s[1], x = Math.max(0, Math.min(1 - w, s[0] + dx)), y = Math.max(0, Math.min(1 - h, s[1] + dy)); b = [x, y, x + w, y + h]; }
      work.box[drag.k] = b.map((v) => Math.round(v * 10000) / 10000);
      drag.el.style.left = b[0] * 100 + '%'; drag.el.style.top = b[1] * 100 + '%'; drag.el.style.width = (b[2] - b[0]) * 100 + '%'; drag.el.style.height = (b[3] - b[1]) * 100 + '%';
    });
    const end = () => { drag = null; };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    box.addEventListener('click', (e) => {
      const t = e.target.closest('[data-t]');
      if (t) {
        if (t.dataset.t === 'zoom') { zoom = !zoom; t.textContent = zoom ? '🔍 전체 보기' : '🔍 얼굴만 크게'; }
        else { const k = t.dataset.t; work.on[k] = work.on[k] === false; t.classList.toggle('on', work.on[k] !== false); }
        wrap.innerHTML = render(); fit();
        return;
      }
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'save') {
        if (['le', 're', 'mo'].every((k) => work.on[k] === false)) { K.toast('고칠 곳을 하나는 켜 줘', 'bad', 2500); return; }
        fx.box = work.box; fx.on = work.on; fx.ok = true; fx.guess = false;
        A().touch();
        K.closeModal();
        drawGen();
        if (gen && !gen.pumping && emoModeOf(gen.W) === 'paint') { gen.stop = false; pump(); } // 못 그리고 기다리던 표정이 있으면 이어서
        return;
      }
      K.closeModal();
    });
  }
  // 그리기 줄 세우기: [{cid, m}] 차례로 그려서 후보로 저장 (기존 그림이 없으면 바로 적용)
  async function labPaint(list) {
    const g = gen, W = g.W, L = g.lab;
    if (!L || L.busy || !list.length) return;
    L.busy = 'paint:' + list[0].cid; L.runErr = ''; L.ctrl = new AbortController();
    try {
      for (let i = 0; i < list.length; i++) {
        if (gen !== g || !g.lab || L.ctrl.signal.aborted) break;
        const it = list[i], c = charOf(W, it.cid), mood = MOODS.find((x) => x.m === it.m), nm = it.cid + '_' + it.m;
        L.busy = 'paint:' + it.cid;
        L.msg = c.n + ' ' + mood.n + ' 그리는 중… (' + (i + 1) + '/' + list.length + ')';
        drawGen();
        try {
          const r = await paintChecked(W, c, it.m, L.ctrl.signal, {});
          await saveCand(W, nm, r);
          if (!W.art[nm]) applyCand(W, nm); // 비교할 기존 그림이 없으면 바로 씀
        } catch (e) {
          if (e.name === 'AbortError') break;
          L.runErr = c.n + ' ' + mood.n + ': ' + errMsg(e);
          if (e.fatal || e.status === 400) break;
        }
        drawGen();
      }
    } finally {
      L.busy = ''; L.msg = ''; L.ctrl = null;
      anlas('#gAnlas');
      A().artReady && A().artReady();
      drawGen();
    }
  }
  async function labAnalyze(ids) {
    const g = gen, W = g.W, L = g.lab;
    if (!L || L.busy) return;
    L.err = ''; L.ctrl = new AbortController();
    try {
      for (const id of ids) {
        if (gen !== g || !g.lab || L.ctrl.signal.aborted) break;
        const c = charOf(W, id);
        L.busy = 'fx:' + id;
        if (ids.length > 1) L.cid = id;
        drawGen();
        try { await analyze(W, c, L.ctrl.signal); }
        catch (e) { if (e.name === 'AbortError') break; L.err = c.n + ': ' + errMsg(e); break; }
      }
    } finally { L.busy = ''; L.ctrl = null; drawGen(); }
  }
  function labZoom(W, c, m) {
    const nm = c.id + '_' + m, cd = (W.cand || {})[nm], mood = MOODS.find((x) => x.m === m);
    if (!cd) return;
    const uo = W.art[nm] ? urlOf(W.id, W.art[nm]) : '', un = urlOf(W.id, cd.k) || BLANK;
    const box = K.modal('<h2>' + esc(c.n) + ' ' + mood.n + '</h2><div class="gbig"><img id="zImg" src="' + un + '" alt=""></div>' +
      '<div class="seg zseg">' + (uo ? '<button type="button" data-z="old">기존</button>' : '') + '<button type="button" data-z="new" class="on">새 그림</button></div>' +
      '<p class="hint small">번갈아 눌러 봐. 눈·눈썹·입 말고는 그대로여야 해.</p>' +
      '<div class="mbtns"><button type="button" class="btn main" data-a="x">닫기</button></div>', { box: 'wide', closeOnBg: true });
    box.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => {
      box.querySelector('#zImg').src = b.dataset.z === 'old' ? uo : un;
      box.querySelectorAll('[data-z]').forEach((x) => x.classList.toggle('on', x === b));
    }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
  }
  function labClick(e) {
    const t = e.target.closest('[data-lab]');
    if (!t || !gen || !gen.lab) return false;
    const W = gen.W, L = gen.lab, c = charOf(W, L.cid), a = t.dataset.lab, m = t.dataset.m;
    if (a === 'mode' || a === 'ref') return true; // 체크 상자는 change에서
    if (a === 'back') { if (L.busy && L.ctrl) L.ctrl.abort(); closeLab(); return true; }
    if (a === 'pick') { if (!L.busy) { L.cid = t.dataset.id; L.err = ''; L.runErr = ''; drawGen(); } return true; }
    if (!c) return true;
    if (a === 'stop') { if (L.ctrl) L.ctrl.abort(); L.msg = '지금 그리는 것까지만 하고 멈출게'; drawGen(); return true; }
    if (a === 'analyze') { labAnalyze([c.id]); return true; }
    if (a === 'fxall') { labAnalyze(W.chars.filter((x) => x.id !== c.id && W.art[x.id + '_raw'] && !x.fx).map((x) => x.id)); return true; }
    if (a === 'boxes') { if (c.fx) editBoxes(W, c); return true; }
    if (a === 'run') { labPaint(MOODS.map((x) => ({ cid: c.id, m: x.m }))); return true; }
    if (a === 'runall') {
      const list = [];
      W.chars.filter((x) => fxReady(x) && W.art[x.id + '_raw']).forEach((x) => MOODS.forEach((mm) => { if (!(W.cand || {})[x.id + '_' + mm.m]) list.push({ cid: x.id, m: mm.m }); }));
      if (!list.length) { K.toast('준비된 인물은 이미 새 그림이 다 있어', '', 2500); return true; }
      K.confirm('준비된 인물의 표정 <b>' + list.length + '장</b>을 그릴까?<br><small class="dim">' + (W.paintCost == null ? '오푸스면 Anlas가 안 들 거야 (들면 장당 20 안팎).' : '예상 약 ' + list.length * W.paintCost + ' Anlas.') + ' 기존 그림은 그대로 두고 새 그림을 따로 보여 줘.</small>', '그리기', '취소').then((y) => { if (y) labPaint(list); });
      return true;
    }
    if (a === 'again') { labPaint([{ cid: c.id, m }]); return true; }
    if (a === 'againbad') { labPaint(MOODS.filter((x) => { const cd = (W.cand || {})[c.id + '_' + x.m]; return cd && cd.ok === false; }).map((x) => ({ cid: c.id, m: x.m }))); return true; }
    if (a === 'zoom') { labZoom(W, c, m); return true; }
    const used = () => { if (emoModeOf(W) !== 'paint') { W.emoPrev = emoModeOf(W); W.emoMode = 'paint'; K.toast('앞으로 이 세계의 표정은 이 방식으로 그려 (아래에서 끌 수 있어)', 'good', 3500); } A().touch(); A().artReady && A().artReady(); drawGen(); };
    if (a === 'apply') { applyCand(W, c.id + '_' + m); used(); return true; }
    if (a === 'drop') { dropCand(W, c.id + '_' + m); drawGen(); return true; }
    if (a === 'applyall') { MOODS.forEach((x) => applyCand(W, c.id + '_' + x.m)); used(); K.toast('✔ ' + c.n + ' 표정을 새 그림으로 바꿨어', 'good', 2200); return true; }
    if (a === 'dropall') { MOODS.forEach((x) => dropCand(W, c.id + '_' + x.m)); drawGen(); return true; }
    return true;
  }
  function labChange(e) {
    if (!gen || !gen.lab) return;
    const W = gen.W, c = charOf(W, gen.lab.cid), t = e.target;
    if (t.dataset.lab === 'ref') {
      W.paintRef = !!t.checked;
      t.blur();
      if (W.paintCost != null && W.paintCostRef !== W.paintRef) delete W.paintCost; // 참조를 켜고 끄면 값이 달라서 다시 잼
      A().touch();
      drawGen();
      return;
    }
    if (t.dataset.lab === 'mode') {
      if (t.checked) { if (emoModeOf(W) !== 'paint') W.emoPrev = emoModeOf(W); W.emoMode = 'paint'; } else W.emoMode = W.emoPrev && W.emoPrev !== 'paint' ? W.emoPrev : 'gen';
      A().touch();
      K.toast(t.checked ? '앞으로 표정은 얼굴만 고쳐 그려' : '예전 방식(전체를 새로 그리기)으로 돌렸어', '', 2200);
      return;
    }
    if (!c || !c.fx) return;
    const bad = /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(t.value || '');
    if ((t.dataset.fx || t.dataset.fxm) && bad) { K.toast('태그는 영어로 적어 줘', 'bad', 2500); drawGen(); return; }
    if (t.dataset.fx === 'keep') c.fx.keep = safeTags(t.value).join(', ');
    else if (t.dataset.fx === 'avoid') c.fx.avoid = tagList(t.value).join(', ');
    else if (t.dataset.fxm) { const mm = c.fx.moods[t.dataset.fxm]; if (mm) mm.tags = safeTags(t.value).join(', ') || PAINT_DEF[t.dataset.fxm].tags; }
    else if (t.dataset.fxs) { const mm = c.fx.moods[t.dataset.fxs]; if (mm) mm.st = +t.value || 0.65; }
    else return;
    A().touch();
  }

  // ☑️ 여러 장 골라서 다시 그리기
  function selAction(a) {
    const W = gen.W;
    if (a === 'lab') return openLab();
    if (a === 'moods') return editMoods(W);
    if (a === 'start') { gen.selecting = true; gen.sel = new Set(); }
    else if (a === 'cancel') { gen.selecting = false; gen.sel = null; }
    else if (a === 'all') jobsOf(W).forEach((j) => gen.sel.add(j.name));
    else if (a === 'none') gen.sel.clear();
    else if (a === 'go') return redoMany(W, [...gen.sel]);
    drawGen();
  }
  function baseAnlas(W, c) {
    const sk = styleKey(W);
    return (c.ref ? REF_ANLAS : 0) + (sk && (!c.ref || c.id !== W.styleFrom) ? REF_ANLAS : 0);
  }
  async function redoMany(W, names) {
    const jobs = jobsOf(W).filter((j) => names.includes(j.name));
    if (!jobs.length || gen.pumping && !gen.stop && gen.running) { if (jobs.length) K.toast('지금 그리는 게 끝나면 다시 눌러 줘', '', 2200); return; }
    const bases = jobs.filter((j) => j.kind === 'base'), emos = jobs.filter((j) => j.kind === 'emo'), bgs = jobs.filter((j) => j.kind === 'bg');
    // 기본 그림을 다시 그리면 그 인물 표정도 새 그림에 맞춰 다시
    const extraEmos = [];
    bases.forEach((b) => MOODS.forEach((m) => { const nm = b.cid + '_' + m.m; if (!names.includes(nm)) extraEmos.push(nm); }));
    const emoCount = emos.length + extraEmos.length;
    const st = styleKey(W) ? REF_ANLAS : 0;
    const anGen = bases.reduce((n, b) => n + baseAnlas(W, charOf(W, b.cid)), 0) + bgs.length * st;
    const box = K.modal('<h2>🔄 ' + (jobs.length + extraEmos.length) + '장 다시 그리기</h2>' +
      '<p class="hint">' + [bases.length ? '기본 그림 ' + bases.length + '장' : '', emoCount ? '표정 ' + emoCount + '장' + (extraEmos.length ? ' (기본 그림에 맞춰 같이 ' + extraEmos.length + '장)' : '') : '', bgs.length ? '장소 ' + bgs.length + '장' : ''].filter(Boolean).join(' · ') + '</p>' +
      (emoCount ? '<label class="fl">표정 그리는 방법<span class="seg col" id="rmEmo"><button type="button" data-em="gen">새로 그리기 (레퍼런스 시트 참조)</button><button type="button" data-em="paint">얼굴만 고쳐 그리기</button><button type="button" data-em="aug">감정 바꾸기 (무료)</button></span></label><p class="hint small" id="rmEmoHint"></p>' : '') +
      '<label class="fl">이번에만 더 넣을 태그 <small>영어, 쉼표로 · 고른 그림에만 들어가</small><input id="rmExtra" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="예: slight smile, closed mouth"></label>' +
      '<p>예상 약 <b id="rmAn"></b> Anlas <small class="dim">· 지금 남은 Anlas <span id="rmLeft">…</span></small></p>' +
      '<div class="mbtns"><button type="button" class="btn ghost" data-a="x">취소</button><button type="button" class="btn main" data-a="go">🔄 다시 그리기</button></div>', { box: 'small' });
    let mode = 'gen';
    const HINT = { paint: '기본 그림에서 눈·눈썹·입만 다시 그려. 얼굴·옷·위치가 안 바뀌지만 표정이 약할 수 있어. 인물마다 얼굴 위치를 한 번 확인해야 해.', gen: '기본 프롬프트엔 감정 프롬프트(😀에서 고칠 수 있어), 캐릭터 칸엔 캐릭터 태그를 넣고 레퍼런스 시트를 참조로 새로 그려. 몸짓까지 들어가.', aug: '기본 그림에서 표정만 바꿔. 무료지만 성격에 안 맞게 과하게 나올 수 있어.' };
    const emoCids = emos.map((j) => j.cid).concat(extraEmos.map((nm) => nm.split('_')[0]));
    const genCost = emoCids.reduce((n, id) => n + sheetCost(W, charOf(W, id)), 0);
    const showAn = () => {
      box.querySelector('#rmAn').textContent = String(anGen + (mode === 'gen' ? genCost : mode === 'paint' ? emoCount * paintCostOf(W) : 0));
      box.querySelectorAll('#rmEmo [data-em]').forEach((x) => x.classList.toggle('on', x.dataset.em === mode));
      const h = box.querySelector('#rmEmoHint'); if (h) h.textContent = HINT[mode];
    };
    showAn();
    anlas('#rmLeft');
    box.querySelectorAll('#rmEmo [data-em]').forEach((bt) => (bt.onclick = () => { mode = bt.dataset.em; showAn(); }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelector('[data-a=go]').onclick = () => {
      const extra = cleanTags(box.querySelector('#rmExtra').value);
      if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(box.querySelector('#rmExtra').value)) { K.toast('태그는 영어로 적어 줘 (예: slight smile)', 'bad', 3000); return; }
      // 얼굴만 고쳐 그리기는 얼굴 위치를 확인한 인물만 (기본 그림을 다시 그리는 인물은 그 뒤에 확인)
      const notReady = mode === 'paint' ? [...new Set(emos.map((j) => j.cid))].map((id) => charOf(W, id)).filter((c) => !fxReady(c)) : [];
      if (notReady.length) { K.closeModal(); K.toast('먼저 ' + esc(notReady.map((c) => c.n).join('·')) + '의 얼굴 위치를 확인해 줘', 'bad', 3500); openLab(notReady[0].id); return; }
      K.closeModal();
      gen.extra = gen.extra || {};
      gen.aug = gen.aug || {};
      jobs.forEach((j) => {
        const k = W.art[j.name];
        if (j.kind === 'base') { const rk = W.art[j.cid + '_raw']; delete W.art[j.cid + '_raw']; if (rk) drop(W.id, rk); }
        delete W.art[j.name];
        delete gen.failed[j.name];
        if (k) drop(W.id, k);
        if (extra) gen.extra[j.name] = extra;
        if (j.kind === 'emo') gen.aug[j.name] = mode;
      });
      extraEmos.forEach((nm) => { gen.aug[nm] = mode; });
      gen.selecting = false;
      gen.sel = null;
      A().touch();
      gen.stop = false;
      drawGen();
      pump();
      K.toast('🔄 ' + (jobs.length + extraEmos.length) + '장 다시 그리는 중', '', 2200);
    };
  }
  async function redo(W, name, sure) {
    const j = jobsOf(W).find((x) => x.name === name);
    if (!j) return;
    if (!sure && j.kind === 'base' && W.chars.some((c) => c.id === j.cid) && MOODS.some((m) => W.art[j.cid + '_' + m.m])) {
      if (!(await K.confirm('기본 그림을 다시 만들면 표정 ' + MOODS.length + '개도 새 그림에 맞춰 다시 만들어' + (emoModeOf(W) === 'aug' ? ' (표정은 무료).' : emoModeOf(W) === 'paint' ? ' (얼굴 위치를 다시 확인한 뒤에 그려).' : ' (표정은 새로 그려서 장당 약 ' + sheetCost(W, charOf(W, j.cid)) + ' Anlas).'), '다시 만들기', '취소'))) return;
    }
    const k = W.art[name];
    if (j.kind === 'base') { const rk = W.art[j.cid + '_raw']; delete W.art[j.cid + '_raw']; if (rk) drop(W.id, rk); }
    delete W.art[name];
    delete gen.failed[name];
    if (k) drop(W.id, k);
    A().touch();
    gen.stop = false;
    drawGen();
    pump();
  }
  // 😀 표정 '새로 그리기'에 쓰는 감정 프롬프트 6개 (기본 프롬프트에 그대로 들어가)
  function editMoods(W) {
    const box = K.modal('<h2>😀 감정 프롬프트</h2>' +
      '<p class="hint small">표정을 \'새로 그리기\'로 그릴 때 기본 프롬프트에 그대로 들어가. 캐릭터 태그는 캐릭터 칸에 따로 들어가고, 레퍼런스 시트를 참조로 넣어. 2::…:: 같은 가중치도 그대로 써. 영어 태그로 적어 줘.</p>' +
      MOODS.map((m) => '<label class="fl">' + m.n + (W.moodP && W.moodP[m.m] ? ' <small>✍️ 고침</small>' : '') + '<textarea data-mp="' + m.m + '" rows="3" autocapitalize="off" autocorrect="off" spellcheck="false">' + esc((W.moodP && W.moodP[m.m]) || MOOD_P[m.m]) + '</textarea></label>').join('') +
      '<p class="hint small">고친 프롬프트는 다음에 그릴 때부터 들어가. 이미 그린 표정은 ☑️ 여러 장 골라서 다시 그리기로 바꿔 줘.</p>' +
      '<div class="mbtns"><button type="button" class="btn ghost" data-a="reset">기본값으로</button><button type="button" class="btn main" data-a="x">닫기</button></div>', { box: 'wide' });
    box.querySelectorAll('[data-mp]').forEach((t) => (t.oninput = () => {
      if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(t.value)) { K.toast('감정 프롬프트는 영어 태그로 적어 줘', 'bad', 2500); return; }
      W.moodP = W.moodP || {};
      const v = t.value.trim();
      if (!v || v === MOOD_P[t.dataset.mp]) delete W.moodP[t.dataset.mp]; else W.moodP[t.dataset.mp] = v.slice(0, 1200);
      A().touch();
    }));
    box.querySelector('[data-a=reset]').onclick = async () => {
      if (!(await K.confirm('감정 프롬프트 6개를 기본값으로 되돌릴까?', '되돌리기', '취소'))) { editMoods(W); return; }
      delete W.moodP;
      A().touch();
      editMoods(W);
    };
    box.querySelector('[data-a=x]').onclick = () => { K.closeModal(); drawGen(); };
  }
  // 🖼️ 레퍼런스 그림 보기·바꾸기·빼기 (세계를 만든 뒤에도). 인물은 바꾼 그림으로 기본 그림을 다시 그릴 수 있어
  function editRef(W, who, was) {
    const me = who === 'me', x = me ? W.me : charOf(W, who);
    if (!x) return;
    let changed = !!was;
    const emoCost = () => { const md = emoModeOf(W); return md === 'aug' ? '표정은 무료로 다시' : md === 'paint' ? '표정은 얼굴 위치를 다시 확인한 뒤에 고쳐 그려' : '표정 ' + MOODS.length + '장은 장당 ' + REF_ANLAS + ' Anlas'; };
    const draw = async (busy) => {
      const k = x.ref, u = k ? urlOf(W.id, k) || (await ensure(W.id, k).catch(() => '')) : '';
      const styleSrc = !me && W.styleFrom === x.id;
      const html = '<h2>🖼️ ' + esc(x.n || '나') + ' 레퍼런스</h2>' +
        '<div class="refview">' + (u ? '<img src="' + u + '" alt="">' : '<span class="dim">아직 레퍼런스가 없어' + (me ? '' : '. 지금은 글과 태그로만 그려') + '</span>') + '</div>' +
        '<p class="hint small">' + (me ? '특별 장면에 ' + esc(x.n || '나') + '도 같이 나올 때 이 그림을 참조로 그려 (한 장에 +' + REF_ANLAS + ' Anlas).'
          : '기본 그림(서 있는 그림)은 이 그림을 정밀 참조로 따라 그려. 표정과 특별 장면은 기본 그림을 참조하니까, 기본 그림을 다시 그리면 다 따라 바뀌어.') + '</p>' +
        (styleSrc ? '<p class="warn small">⚠️ 이 인물 그림이 이 세계의 그림체 기준이야. 바꾸면 앞으로 그리는 장소·인물 그림체도 따라 바뀌어 (이미 그린 장소는 다시 그려야 바뀜).' + (k ? ' 빼면 그림체 기준이 없어져.' : '') + '</p>' : '') +
        (!me && changed ? '<div class="refgo"><b>' + (k ? '새 레퍼런스로' : '레퍼런스 없이') + ' 기본 그림을 다시 그릴까?</b><small class="dim">기본 그림 약 ' + baseAnlas(W, x) + ' Anlas · ' + emoCost() + '</small></div>' : '') +
        (busy ? '<p class="gnow"><i class="spin"></i> 올리는 중…</p>' : '') +
        '<div class="mbtns">' +
        (!me && changed ? '<button type="button" class="btn main" data-a="redo">🔄 기본 그림 다시 그리기</button>' : '') +
        '<label class="btn ' + (!me && changed ? 'ghost' : 'main') + '">' + (k ? '바꾸기' : '그림 넣기') + '<input type="file" accept="image/*" data-a="file" hidden></label>' +
        (k ? '<button type="button" class="btn ghost" data-a="del">빼기</button>' : '') +
        '<button type="button" class="btn ghost" data-a="x">' + (!me && changed ? '나중에' : '닫기') + '</button></div>';
      if (!box.isConnected) return;
      box.innerHTML = html;
      box.querySelector('[data-a=file]').onchange = async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        await draw(true);
        try {
          const old = x.ref, nk = await putRef(W.id, 'ref_' + (me ? 'me' : x.id), f);
          x.ref = nk;
          if (old && old !== nk) drop(W.id, old);
          changed = true;
          A().touch();
          K.toast('🖼️ ' + esc(x.n || '나') + ' 레퍼런스를 바꿨어', 'good', 1800);
        } catch (er) { K.toast(esc(errMsg(er)), 'bad', 4000); }
        draw();
      };
      const del = box.querySelector('[data-a=del]');
      if (del) del.onclick = async () => {
        if (!(await K.confirm(esc(x.n || '나') + '의 레퍼런스를 뺄까?' + (me ? '' : '<br><small class="dim">빼고 기본 그림을 다시 그리면 글과 🏷️ 태그만 보고 그려. 태그에 생김새가 잘 적혀 있는지 확인해 줘.</small>'), '빼기', '취소'))) { editRef(W, who, changed); return; }
        const old = x.ref;
        x.ref = '';
        if (old) drop(W.id, old);
        changed = true;
        A().touch();
        editRef(W, who, true); // 확인 창이 이 창을 닫아서 다시 열어
      };
      const go = box.querySelector('[data-a=redo]');
      if (go) go.onclick = () => { K.closeModal(); redo(W, x.id + '_n', true); K.toast('🔄 ' + esc(x.n) + ' 기본 그림을 다시 그리는 중', '', 2200); };
      box.querySelector('[data-a=x]').onclick = () => { K.closeModal(); drawGen(); };
    };
    const box = K.modal('<p class="dim">…</p>', { box: 'small' });
    draw();
  }
  // 그림 태그 고치기 (노벨AI에 그대로 들어가는 영어 태그)
  function editTags(W, who) {
    const x = who === 'me' ? W.me : charOf(W, who);
    if (!x) return;
    const me = who === 'me';
    const box = K.modal('<h2>🏷️ ' + esc(x.n || '나') + ' 그림 태그</h2>' +
      '<p class="hint">노벨AI에 들어가는 영어 태그야. 쉼표로 나눠서 고쳐 줘. 여기 적은 건 ' + (me ? '특별 장면' : '기본 그림과 특별 장면') + '에 그대로 들어가. 다 지우고 저장하면 그록이 쓴 태그로 돌아가.</p>' +
      '<textarea id="tgText" rows="5" autocapitalize="off" autocorrect="off" spellcheck="false">' + esc(join(x.gender || '', x.tags || '')) + '</textarea>' +
      '<div class="mbtns"><button type="button" class="btn ghost" data-a="x">취소</button><button type="button" class="btn ' + (me ? 'main' : 'ghost') + '" data-a="save">저장</button>' +
      (me ? '' : '<button type="button" class="btn main" data-a="redo">저장하고 기본 그림 다시</button>') + '</div>', { box: 'small' });
    box.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'x') { K.closeModal(); return; }
      const v = box.querySelector('#tgText').value;
      if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(v)) { K.toast('태그는 영어로 적어 줘 (예: 1girl, fox girl, orange hair)', 'bad', 3500); return; }
      x.utags = v.trim();
      applyOwnTags(x);
      A().touch();
      K.closeModal();
      if (a.dataset.a === 'redo') redo(W, x.id + '_n');
      else { K.toast(x.utags ? '🏷️ 태그를 바꿨어' : '🏷️ 그록이 쓴 태그로 돌렸어', 'good', 1800); drawGen(); }
    });
  }
  function bindGen() {
    $('#gList').onchange = labChange;
    $('#gList').onclick = async (e) => {
      if (gen && gen.lab) { labClick(e); return; }
      const tb = e.target.closest('[data-tags]');
      if (tb && gen) { editTags(gen.W, tb.dataset.tags); return; }
      const rb = e.target.closest('[data-ref]');
      if (rb && gen) { editRef(gen.W, rb.dataset.ref); return; }
      const sb = e.target.closest('[data-sel]');
      if (sb && gen) { selAction(sb.dataset.sel); return; }
      const rs = e.target.closest('[data-rowsel]');
      if (rs && gen && gen.selecting) {
        const names = jobsOf(gen.W).filter((j) => (rs.dataset.rowsel === 'bg' ? j.kind === 'bg' : j.cid === rs.dataset.rowsel)).map((j) => j.name);
        const all = names.every((x) => gen.sel.has(x));
        names.forEach((x) => (all ? gen.sel.delete(x) : gen.sel.add(x)));
        drawGen();
        return;
      }
      const b = e.target.closest('[data-j]');
      if (!b || !gen) return;
      const W = gen.W, name = b.dataset.j, j = jobsOf(W).find((x) => x.name === name);
      if (!j) return;
      if (gen.selecting) { gen.sel.has(name) ? gen.sel.delete(name) : gen.sel.add(name); drawGen(); return; }
      const k = W.art[name];
      if (!k) {
        if (gen.running === name) return;
        delete gen.failed[name];
        gen.stop = false;
        drawGen();
        pump();
        return;
      }
      const u = urlOf(W.id, k) || (await ensure(W.id, k).catch(() => ''));
      const box = K.modal('<h2>' + esc(j.label) + '</h2><div class="gbig' + (j.kind === 'bg' ? ' wide' : '') + '"><img src="' + (u || BLANK) + '" alt=""></div>' +
        (W.chk && W.chk[name] ? '<p class="warn small">⚠️ 검수에서 걸린 점: ' + W.chk[name].map(esc).join(' · ') + '</p>' : '') +
        '<div class="mbtns">' + (W.chk && W.chk[name] ? '<button class="btn ghost" data-a="okay">괜찮아, 표시 지우기</button>' : '') + '<button class="btn" data-a="redo">🔄 다시 만들기</button><button class="btn main" data-a="x">닫기</button></div>', { box: 'wide', closeOnBg: true });
      const okb = box.querySelector('[data-a=okay]');
      if (okb) okb.onclick = () => { delete W.chk[name]; A().touch(); K.closeModal(); drawGen(); };
      box.querySelector('[data-a=x]').onclick = () => K.closeModal();
      box.querySelector('[data-a=redo]').onclick = () => { K.closeModal(); redo(W, name); };
    };
    $('#gBack').onclick = async () => {
      if (!gen) return A().showTitle();
      if (gen.manage || gen.W.ready) return A().backToGame();
      if (gen.pumping && !(await K.confirm('처음 화면으로 갈까? 지금 그리는 그림까지만 그리고 멈춰. 나중에 이 저장을 열면 이어서 그려.', '나가기', '계속 그리기'))) return;
      A().showTitle();
    };
    $('#gStop').onclick = () => {
      if (!gen) return;
      if (gen.pumping && !gen.stop) { gen.stop = true; drawGen(); K.toast('지금 그리는 그림까지만 그리고 멈출게', '', 2000); }
      else { gen.stop = false; gen.failed = {}; pump(); }
    };
    $('#gGo').onclick = () => {
      if (!gen) return;
      if (gen.manage) { A().backToGame(); return; }
      const W = gen.W;
      if (!W.ready) { W.ready = true; A().startWorld(W); }
      else A().backToGame();
    };
  }
  function manage(W) { runGen(W, true); }
  // 게임을 먼저 시작했다가 창을 닫았으면, 다시 열 때 못 그린 표정을 뒤에서 마저 그려
  function fillMissing(W) {
    if (!W || !W.ready || !jobsOf(W).some((j) => !W.art[j.name])) return false;
    if (!gen || gen.W !== W) gen = { W, manage: true, stop: false, running: '', failed: {}, planErr: '', ctrl: null, pumping: false };
    gen.stop = false;
    pump();
    return true;
  }
  // 다른 저장으로 옮겨 가면 그리던 그림까지만 그리고 멈춤 (나중에 열면 이어서 그려)
  function stop() { if (gen) gen.stop = true; }
  function resume(W) { runGen(W, false); }
  const busyGen = () => !!(gen && gen.pumping);

  /* ───────── 특별 장면 ───────── */
  async function makeScene(o) {
    const info = {
      world: oneLine(o.world, 700), furry: !!o.furry, time_of_day: o.time || '', place: o.place || {},
      partner: o.partner || {}, me: o.me || {}, relationship: o.stage || '', recent_dialogue: (o.recent || []).slice(-14), moment: o.note || '(지금 이 순간을 그림으로)',
    };
    if (o.ask) info.redraw = { request: String(o.ask).slice(0, 400), previous_prompt: o.prev || null };
    const tpl = (o.interactions || []).filter((t) => t && t.n && t.p).slice(0, 24);
    if (tpl.length) info.interaction_templates = tpl.map((t) => ({ name: t.n, who_acts: t.by === 'player' || t.by === 'partner' ? t.by : 'either', prompt: t.p, player: t.me || '' }));
    // 요청 없이 '그대로 다시 뽑기'면 그록을 안 부르고 전 프롬프트를 그대로 씀
    const j = o.reuse ? { orient: o.reuse.orient, both: o.reuse.both, pov: o.reuse.pov, template: o.reuse.template || '', base: o.reuse.base, partner: o.reuse.partner, me: o.reuse.me, partner_negative: o.reuse.partnerNeg || '', me_negative: o.reuse.meNeg || '', negative: o.reuse.negative, caption: o.cap || '' }
      : await pjson(SCENE_SYS, JSON.stringify(info, null, 1), { tok: 1500, temp: 0.6, signal: o.signal });
    const portrait = j.orient === 'portrait';
    const [w, h] = portrait ? PORTRAIT : LAND;
    // 칸 나누는 태그·어린 모습 태그는 빼고, 전용 태그가 있으면 그 사람 태그 앞에 꼭 붙임
    // 장면 속 인물마다 'adult'를 꼭 넣음 (성별 태그 바로 뒤)
    const adultIn = (a) => { if (!a.length) return ''; const g = a.filter((x) => GENDER_RE.test(x)); return dedupe(g.concat(['adult'], a.filter((x) => !GENDER_RE.test(x) && x.toLowerCase() !== 'adult'))).join(', '); };
    const fix = (who, grok) => {
      const t = safeTags(grok);
      if (!who || !who.own_tags || !who.tags) return adultIn(t);
      const g = who.gender || t.find((x) => GENDER_RE.test(x)) || '';
      return adultIn(dedupe([g, ...tagList(who.tags), ...t.filter((x) => !GENDER_RE.test(x))].filter(Boolean)));
    };
    const base = weightSafe(j.base); // 상호작용 틀의 가중치(2::…::)는 그대로
    const partner = fix(o.partner, j.partner), mine = j.both ? fix(o.me, j.me) : '';
    const partnerNeg = mine ? cleanTags(j.partner_negative) : '', meNeg = mine ? cleanTags(j.me_negative) : '';
    // 1인칭(POV) 상호작용: 플레이어 칸에는 성별 태그만 (손·몸 일부만 나오게) — 플레이어가 노벨AI에서 해 보고 잘 나온 방식
    const meG = o.me ? (o.me.gender || tagList(o.me.tags).find((t) => GENDER_RE.test(t)) || '') : '';
    const pov = !!j.pov && !mine && !!meG && !!partner;
    const chars = mine ? [{ caption: partner, uc: partnerNeg, x: 0.7, y: 0.5 }, { caption: mine, uc: meNeg, x: 0.3, y: 0.5 }] : partner ? [{ caption: partner, x: 0.5, y: 0.5 }].concat(pov ? [{ caption: meG.toLowerCase(), x: 0.5, y: 0.9 }] : []) : [];
    const prompt = join(o.furry ? 'fur dataset' : '', base || 'pov, close-up', cleanTags(o.style)); // 서 있는 그림과 같은 그림체 태그
    const model = NMODEL[o.model] ? o.model : DEF_MODEL;
    // 참조 세기: 만화 생성기 기본값과 같은 0.6 (낮을수록 자세·구도가 자유롭고, 높을수록 얼굴이 닮아)
    const strength = o.strength == null ? 0.6 : Math.max(0.3, Math.min(1, +o.strength || 0.6));
    const refs = o.ref ? [{ b64: await refB64(o.ref, model, o.refTag || ''), type: 'character&style', strength }] : [];
    // 둘 다 나오고 내 그림도 있으면 참조 두 장 (상대: 캐릭터+그림체, 나: 캐릭터) → 10 Anlas
    if (mine && o.meRef) refs.push({ b64: await refB64(o.meRef, model, o.meRefTag || ''), type: 'character', strength });
    // 특별 장면은 정밀 참조 한 장(상대만) → 한 장에 5 Anlas. 크기는 노벨AI 보통 크기라 그 밖의 비용은 없어
    const blob = await naiLock(() => naiGen({ model, prompt, neg: join(NEG_PERSON, NEG_PANELS, cleanTags(j.negative)), w, h, chars, refs }, o.signal));
    const k = 'sc_' + Date.now().toString(36);
    await put(o.w, k, blob.size <= 1_650_000 ? blob : await shrink(blob, 1216, false));
    // 그록이 쓴 프롬프트도 같이 돌려줌 (그림 창에서 보여 주고, 다시 그릴 때 바탕으로 씀)
    const pr = { orient: portrait ? 'portrait' : 'landscape', both: !!mine, pov, template: oneLine(j.template, 30), base, partner, me: mine, partnerNeg, meNeg, negative: cleanTags(j.negative), strength, refs: refs.length };
    return { k, cap: String(j.caption || '').replace(/\s+/g, ' ').trim().slice(0, 30), portrait, pr };
  }

  /* ───────── 상호작용 프롬프트 만들기 (그록) ───────── */
  const IA_SYS = [
    'You write NovelAI Diffusion prompt templates for romantic interaction moments in a dating-sim game. Return ONLY one JSON object: {"items":[{"name":"","by":"","prompt":"","player":""}]}',
    '- Follow the style of the given examples closely: comma-separated English Danbooru-style tags, NovelAI weights like 2::...:: where they help, a first-person POV camera when the player is the viewer (POV, first person perspective, the viewer\'s hands or body edge), and the partner\'s expression and pose.',
    '- name: a short Korean name (at most 12 characters). by: who does the action, "player" (the player does it to the partner) or "partner" (the partner does it to the player), "" when mutual. prompt: the tags. player: tags for the player\'s own character slot only when the player must be drawn as a full person, otherwise "".',
    '- When an interaction can go both ways (back hug, head pat, kiss on the cheek, carrying on the back ...), write two items: one where the player does it (name ends with "(내가)", by "player") and one where the partner does it (name ends with "(상대가)", by "partner"), with the roles written correctly in the tags.',
    '- Use a first-person POV only when the action is visible from the player\'s own eyes. When it is not (the partner hugging the player from behind, the player lying on the partner\'s lap ...), write a third-person template with both people and put the player\'s pose into "player".',
    '- Write the items for each interaction in asked_for (at most 8 items). If asked_for is empty, suggest 3 new common sweet interactions that are not already in the examples.',
    '- Keep it romantic and wholesome: adults only, no nudity, no sexual acts, no fetish tags.',
  ].join('\n');
  async function makeInteractions(list, ask, signal) {
    const user = JSON.stringify({ examples: (list || []).slice(0, 12).map((t) => ({ name: t.n, prompt: t.p, player: t.me || '' })), asked_for: String(ask || '').slice(0, 300) }, null, 1);
    const j = await pjson(IA_SYS, user, { tok: 2500, temp: 0.6, signal });
    return (Array.isArray(j.items) ? j.items : []).slice(0, 8).map((x) => ({ n: oneLine(x && x.name, 20), by: x && (x.by === 'player' || x.by === 'partner') ? x.by : '', p: weightSafe(x && x.prompt), me: weightSafe(x && x.player) })).filter((x) => x.n && x.p);
  }

  /* ───────── 시작 ───────── */
  function boot() { bindGen(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.WORLD = {
    openBuilder, hasDraft, remoteDraft, syncDraft, toData, load, use: (W) => { cur = W || null; }, src, sceneUrl, ensure, reload, artBlob, putRef, manage, resume, stop, fillMissing, busy: busyGen,
    makeScene, makeInteractions, weightSafe, dropScene: drop, hasGrok, jobsOf, MODELS: NMODEL, BLANK,
    // 테스트용
    _t: { MOOD_P, moodPrompt, sheetRefs, refB64, paintView, analyze, paintEmo, paintChecked, maskCanvases, guessBoxes, normBox, inspect, cutout, readJson, cleanTags, naiBody, decodeImage, rankGrok, stagesFor, heartFor, suggestPlaces, planGame, planTags },
  };
})();
