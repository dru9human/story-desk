/* 아비스 — 나만의 세계 (world.js)
   흐름: 🌍 새 세계 만들기 → ① 세계·나·인물 적기 → ② 장소 정하기 → ✨ 확인
        → 📝 세계 정리(노벨AI 글 AI: 일정·프롤로그) + ✍️ 그림 프롬프트(그록) → 🎨 그림(노벨AI) → 게임 시작
   그림은 전부 노벨AI가 그려:
     · 기본 그림: 정밀 참조로 인물 레퍼런스를 따라 그림 (그림체 기준 인물이 따로 있으면 그 그림체로)
     · 표정 6개: 감독 도구 '감정'으로 기본 그림의 표정만 바꿈 (오푸스면 1024×1024 이하 무료)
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
  // 표정을 새로 그릴 때 기본 그림을 참조로 넣는 세기 (얼굴은 닮게, 표정은 바뀌게)
  const EMO_REF = 0.75;
  // 표정 그리는 방법: 'gen' 새로 그리기(기본 그림 참조, 장당 5 Anlas) / 'aug' 감정 바꾸기(무료). 예전 세계는 감정 바꾸기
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
  async function cutout(blob, crop) {
    const im = await bitmapOf(blob), W = im.width, H = im.height;
    const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    release(im);
    const id = g.getImageData(0, 0, W, H), d = id.data;
    let r = 0, gg = 0, b = 0, n = 0;
    const take = (x, y) => { const i = (y * W + x) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; };
    for (let x = 0; x < W; x += 3) { take(x, 0); take(x, 1); }
    for (let y = 0; y < H * 0.5; y += 3) { take(0, y); take(W - 1, y); }
    r /= n; gg /= n; b /= n;
    const TH = 46 * 46, bg = new Uint8Array(W * H), q = new Int32Array(W * H);
    let qh = 0, qt = 0;
    const near = (p) => { const i = p * 4, dr = d[i] - r, dg = d[i + 1] - gg, db = d[i + 2] - b; return dr * dr + dg * dg + db * db < TH; };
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
    return { input: base, model: o.model, action: 'generate', parameters, ...(modern ? { use_new_shared_trial: true } : {}) };
  }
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
      const body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: opt.temp == null ? 0.5 : opt.temp, max_tokens: opt.tok || 3000, response_format: { type: 'json_object' } };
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
      if (!res.ok) throw await textError(res, '그록');
      const d = await res.json().catch(() => null);
      const msg = d && d.choices && d.choices[0] && d.choices[0].message;
      const text = msg ? (Array.isArray(msg.content) ? msg.content.map((p) => (p && p.text) || '').join('') : String(msg.content || '')) : '';
      if (!text.trim()) throw new Error('그록이 빈 대답을 보냈어. 다시 해 줘.');
      return readJson(text);
    }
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
    '{"orient":"landscape","both":false,"base":"","partner":"","me":"","partner_negative":"","me_negative":"","negative":"","caption":""}',
    '- Read the recent dialogue and the moment, and draw exactly what is happening right now, in this place and time of day.',
    '- Draw ONE single picture of this exact moment in third person, like a still frame from an animated film. Never split it into panels: no comic, manga, 4koma, panels, multiple views or sequence tags. When the moment involves both of them (pushing, hugging, kissing, holding hands, carrying, leaning on each other ...), show both: set "both": true and write "me". When the partner is alone in the moment (blushing at a word, laughing ...), show only the partner. Use a first-person POV ("pov") only when redraw.request asks for it.',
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
    if (!emoAug(W)) n += W.chars.length * MOODS.length * REF_ANLAS;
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
      MOODS.forEach((m) => { const k = W.art[c.id + '_' + m.m]; if (k) { delete W.art[c.id + '_' + m.m]; drop(W.id, k); } });
      return;
    }
    if (job.kind === 'emo') {
      const c = charOf(W, job.cid), rk = W.art[c.id + '_raw'];
      if (!rk) throw new Error(c.n + '의 기본 그림이 먼저 있어야 해.');
      const raw = await artBlob(W.id, rk);
      let out;
      if (opt.aug != null ? opt.aug : emoAug(W)) {
        // 감정 바꾸기: 832×1216(노벨AI 보통 세로 크기)은 1024×1024보다 픽셀이 적어서 오푸스면 무료야
        out = await naiLock(() => naiEmotion(raw, job.mood, signal, opt.extra));
      } else {
        // 새로 그리기: 기본 그림을 참조로 넣고, 같은 씨앗·같은 구도로 표정만 바꿔서 (참조 한 장이라 5 Anlas)
        const prompt = join(W.furry ? 'fur dataset' : '', c.gender || '1other', 'solo', c.tags, 'adult', 'upper body', 'front view', 'looking at viewer', job.mood.g, opt.extra, 'simple background', 'white background', W.style);
        const refs = [{ b64: await refB64(raw, W.model, 'base:' + rk), type: 'character&style', strength: EMO_REF }];
        out = await naiLock(() => naiGen({ model: W.model, prompt, neg: join(NEG_PERSON, job.mood.ng || ''), w: PORTRAIT[0], h: PORTRAIT[1], refs, seed: W.seed && W.seed[c.id] }, signal));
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
    W.emoMode = dr.emoMode === 'aug' ? 'aug' : 'gen';
    const an = anlasOf(W);
    el.innerHTML = '<h2>💎 예상</h2><p>그림 <b>' + pics + '장</b> (인물마다 기본 1 + 표정 ' + MOODS.length + ', 장소 ' + (dr.places.length + 2) + ') · 약 <b>' + an + ' Anlas</b>' +
      (an ? ' <small class="dim">(참조 그림 한 장당 ' + REF_ANLAS + ')</small>' : '') +
      '<br><span class="seg" id="bEmo"><button type="button" data-em="gen" class="' + (W.emoMode === 'gen' ? 'on' : '') + '">표정 새로 그리기</button><button type="button" data-em="aug" class="' + (W.emoMode === 'aug' ? 'on' : '') + '">표정 감정 바꾸기 (무료)</button></span>' +
      '<br><small class="dim">' + (W.emoMode === 'gen' ? '표정은 기본 그림을 참조로 새로 그려 (장당 ' + REF_ANLAS + ' Anlas, 얼굴이 덜 달라져)' : '표정은 감정 바꾸기라 오푸스면 무료 (가끔 과하게 나와)') + ' · 다 그리는 데 약 ' + Math.max(2, Math.round(pics * 12 / 60)) + '분 · 지금 남은 Anlas <span id="bAnlas2">…</span></small></p>' +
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
      emoMode: dr.emoMode === 'aug' ? 'aug' : 'gen',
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
      (u ? '<img src="' + u + '" alt="">' : '<span class="ph">' + (run ? '<i class="spin"></i>' : fail ? '⚠️' : '·') + '</span>') + '<small>' + esc(j.kind === 'emo' ? j.mood.n : j.kind === 'base' ? '기본' : j.label) + '</small></button>';
  }
  function drawGen() {
    if (!gen || $('#gen').hidden) return;
    const W = gen.W, c = counts(W);
    const planning = !(W.plan.glm && W.plan.tags);
    $('#gTitle').textContent = gen.manage ? '🎨 ' + W.title + ' · 그림 관리' : (c.done >= c.total ? '🎨 그림 다 그렸어!' : '🎨 그림 만드는 중 · ' + c.done + '/' + c.total);
    $('#gBar').style.width = Math.round((c.done / Math.max(1, c.total)) * 100) + '%';
    const lab = gen.running ? (c.jobs.find((j) => j.name === gen.running) || {}).label : '';
    $('#gNow').innerHTML = gen.planErr ? '<span class="warn">⚠️ ' + esc(gen.planErr) + '</span> <button type="button" class="mini" id="gPlanRetry">다시</button>' +
      (hasGrok() ? ' <button type="button" class="mini" id="gPlanGlm">노벨AI 글 AI로 대신 쓰기</button>' : '')
      : planning ? (gen.pumping ? '📝 세계 정리하고 ✍️ 그림 프롬프트 쓰는 중… ' + (hasGrok() ? '(그록)' : '(노벨AI 글 AI)') : '세계 정리를 기다리는 중')
        : gen.running ? '🖌️ ' + esc(lab) + ' 그리는 중…' : gen.stop && c.done < c.total ? '⏸ 멈춤' : c.done >= c.total ? '✨ 다 됐어. 그림을 눌러서 크게 보거나 다시 만들 수 있어.' : Object.keys(gen.failed).length ? '⚠️ 못 그린 그림이 있어. 눌러서 다시 해 줘.' : '';
    const rows = [];
    if (gen.manage || c.done >= c.total) {
      const n = gen.sel ? gen.sel.size : 0;
      rows.push('<div class="gsel">' + (gen.selecting
        ? '<b>' + n + '장 골랐어</b> <small class="dim">그림이나 이름을 눌러서 골라</small><span class="gselb"><button type="button" class="mini" data-sel="all">전체</button><button type="button" class="mini" data-sel="none">해제</button><button type="button" class="mini" data-sel="cancel">그만</button><button type="button" class="btn main small" data-sel="go"' + (n ? '' : ' disabled') + '>🔄 다시 그리기</button></span>'
        : '<button type="button" class="btn ghost small" data-sel="start">☑️ 여러 장 골라서 다시 그리기</button>') + '</div>');
    }
    const tagB = (id) => '<button type="button" class="mini tagb" data-tags="' + id + '">🏷️ 태그</button>';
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
        const job = jobsOf(W).find((j) => !W.art[j.name] && !g.failed[j.name] && (j.kind !== 'emo' || W.art[j.cid + '_raw']));
        if (!job) break;
        g.running = job.name;
        drawGen();
        g.ctrl = new AbortController();
        try {
          await doJob(W, job, g.ctrl.signal, { extra: (g.extra || {})[job.name] || '', aug: (g.aug || {})[job.name] });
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
  // ☑️ 여러 장 골라서 다시 그리기
  function selAction(a) {
    const W = gen.W;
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
      (emoCount ? '<label class="fl">표정 그리는 방법<span class="seg" id="rmEmo"><button type="button" data-em="gen" class="on">새로 그리기 (장당 ' + REF_ANLAS + ' Anlas)</button><button type="button" data-em="aug">감정 바꾸기 (무료)</button></span></label><p class="hint small" id="rmEmoHint">기본 그림을 참조로 넣고 같은 구도로 표정만 바꿔서 새로 그려. 얼굴이 덜 달라져.</p>' : '') +
      '<label class="fl">이번에만 더 넣을 태그 <small>영어, 쉼표로 · 고른 그림에만 들어가</small><input id="rmExtra" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="예: slight smile, closed mouth"></label>' +
      '<p>예상 약 <b id="rmAn"></b> Anlas <small class="dim">· 지금 남은 Anlas <span id="rmLeft">…</span></small></p>' +
      '<div class="mbtns"><button type="button" class="btn ghost" data-a="x">취소</button><button type="button" class="btn main" data-a="go">🔄 다시 그리기</button></div>', { box: 'small' });
    let aug = false;
    const showAn = () => { box.querySelector('#rmAn').textContent = String(anGen + (aug ? 0 : emoCount * REF_ANLAS)); };
    showAn();
    anlas('#rmLeft');
    box.querySelectorAll('#rmEmo [data-em]').forEach((bt) => (bt.onclick = () => {
      aug = bt.dataset.em === 'aug';
      box.querySelectorAll('#rmEmo [data-em]').forEach((x) => x.classList.toggle('on', x === bt));
      box.querySelector('#rmEmoHint').textContent = aug ? '기본 그림에서 표정만 바꿔. 무료지만 성격에 안 맞게 과하게 나올 수 있어.' : '기본 그림을 참조로 넣고 같은 구도로 표정만 바꿔서 새로 그려. 얼굴이 덜 달라져.';
      showAn();
    }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelector('[data-a=go]').onclick = () => {
      const extra = cleanTags(box.querySelector('#rmExtra').value);
      if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(box.querySelector('#rmExtra').value)) { K.toast('태그는 영어로 적어 줘 (예: slight smile)', 'bad', 3000); return; }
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
        if (j.kind === 'emo') gen.aug[j.name] = aug;
      });
      extraEmos.forEach((nm) => { gen.aug[nm] = aug; });
      gen.selecting = false;
      gen.sel = null;
      A().touch();
      gen.stop = false;
      drawGen();
      pump();
      K.toast('🔄 ' + (jobs.length + extraEmos.length) + '장 다시 그리는 중', '', 2200);
    };
  }
  async function redo(W, name) {
    const j = jobsOf(W).find((x) => x.name === name);
    if (!j) return;
    if (j.kind === 'base' && W.chars.some((c) => c.id === j.cid) && MOODS.some((m) => W.art[j.cid + '_' + m.m])) {
      if (!(await K.confirm('기본 그림을 다시 만들면 표정 ' + MOODS.length + '개도 새 그림에 맞춰 다시 만들어' + (emoAug(W) ? ' (표정은 무료).' : ' (표정은 새로 그려서 장당 ' + REF_ANLAS + ' Anlas).'), '다시 만들기', '취소'))) return;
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
    $('#gList').onclick = async (e) => {
      const tb = e.target.closest('[data-tags]');
      if (tb && gen) { editTags(gen.W, tb.dataset.tags); return; }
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
        '<div class="mbtns"><button class="btn" data-a="redo">🔄 다시 만들기</button><button class="btn main" data-a="x">닫기</button></div>', { box: 'wide', closeOnBg: true });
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
    // 요청 없이 '그대로 다시 뽑기'면 그록을 안 부르고 전 프롬프트를 그대로 씀
    const j = o.reuse ? { orient: o.reuse.orient, both: o.reuse.both, base: o.reuse.base, partner: o.reuse.partner, me: o.reuse.me, partner_negative: o.reuse.partnerNeg || '', me_negative: o.reuse.meNeg || '', negative: o.reuse.negative, caption: o.cap || '' }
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
    const base = safeTags(j.base).join(', ');
    const partner = fix(o.partner, j.partner), mine = j.both ? fix(o.me, j.me) : '';
    const partnerNeg = mine ? cleanTags(j.partner_negative) : '', meNeg = mine ? cleanTags(j.me_negative) : '';
    const chars = mine ? [{ caption: partner, uc: partnerNeg, x: 0.7, y: 0.5 }, { caption: mine, uc: meNeg, x: 0.3, y: 0.5 }] : partner ? [{ caption: partner, x: 0.5, y: 0.5 }] : [];
    const prompt = join(o.furry ? 'fur dataset' : '', base || 'pov, close-up');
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
    const pr = { orient: portrait ? 'portrait' : 'landscape', both: !!mine, base, partner, me: mine, partnerNeg, meNeg, negative: cleanTags(j.negative), strength, refs: refs.length };
    return { k, cap: String(j.caption || '').replace(/\s+/g, ' ').trim().slice(0, 30), portrait, pr };
  }

  /* ───────── 시작 ───────── */
  function boot() { bindGen(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.WORLD = {
    openBuilder, hasDraft, remoteDraft, syncDraft, toData, load, use: (W) => { cur = W || null; }, src, sceneUrl, ensure, reload, artBlob, putRef, manage, resume, stop, fillMissing, busy: busyGen,
    makeScene, dropScene: drop, hasGrok, jobsOf, MODELS: NMODEL, BLANK,
    // 테스트용
    _t: { cutout, readJson, cleanTags, naiBody, decodeImage, rankGrok, stagesFor, heartFor, suggestPlaces, planGame, planTags },
  };
})();
