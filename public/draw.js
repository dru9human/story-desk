/* 소설 책상 — 장면 그리기 (노벨AI V4.5)
   글 AI가 마지막 장면을 영어 태그로 바꿔 주면(app.js), 여기서 노벨AI에 그려 달라고 하고 가벼운 그림으로 줄인다.
   요청 형식은 아비스(abyss/world.js)와 같다. 오푸스 구독이면 이 크기는 무료이고, 레퍼런스 시트를 같이 보내면 시트 한 장에 5 Anlas.
   시트는 한 그림에 두 장까지. 여럿이 나오면 특징이 옆 사람에게 옮겨붙어서, 세기를 낮추고 서로의 특징을 '빼기'에 적는다
   (진짜로 그려 보고 정함: 한 명 0.8, 두 명 다 시트가 있으면 0.6씩, 둘 중 한 명만 있으면 0.45).
   그림체까지 따라 하게 하거나 세기를 1로 하면 오려 붙인 것처럼 떠 보인다. */
(function (root) {
  'use strict';
  const MODEL = 'nai-diffusion-4-5-full', SCALE = 5;
  const LAND = [1216, 832], PORTRAIT = [832, 1216];
  const GOOD = 'rating:general, very aesthetic, masterpiece, no text';
  const BAD = 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page';
  // 누구나 볼 수 있는 그림만 그린다. 아이처럼 보이는 그림도 늘 뺀다 — 지우지 말 것
  const NEVER = 'nsfw, nude, gore, child, young, loli, shota';
  const ONE_PICTURE = 'comic, 4koma, multiple panels, split screen, collage, text, watermark, signature, speech bubble';
  const BAN = /\b(nsfw|nude|naked|topless|bottomless|nipples?|areolae?|genitals?|penis|pussy|vagina|sex|explicit|lingerie|panties|loli(con)?|shota(con)?|child(ren)?|kids?|toddler|infant|gore|guro)\b/i;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const join = (...a) => a.map((s) => String(s == null ? '' : s).trim().replace(/^[,\s]+|[,\s]+$/g, '')).filter(Boolean).join(', ');
  // 영어 태그만 남기기 (한글·금지 태그·너무 긴 문장은 뺀다)
  const tags = (s) => String(s || '').replace(/[\n;]+/g, ',').split(',').map((t) => t.trim()).filter((t) => t && t.length < 90 && !/[ㄱ-ㅎ가-힣]/.test(t) && !BAN.test(t)).join(', ');

  function person(p) {
    let t = tags(join(p.look, p.now)).replace(/^1(girl|boy|other)\b/i, '$1');
    if (!/^(girl|boy|other)\b/i.test(t)) t = join(/\b(girl|woman|female)\b/i.test(t) ? 'girl' : /\b(boy|man|male)\b/i.test(t) ? 'boy' : 'other', t);
    return t;
  }
  // 글 AI가 준 계획 → 노벨AI에 보낼 것
  function compose(plan, style) {
    const people = (Array.isArray(plan.people) ? plan.people : []).filter((p) => p && (p.look || p.now)).slice(0, 4);
    const xs = people.map((p) => Number(p.x));
    const spread = xs.every((x) => x > 0 && x < 1) && new Set(xs.map((x) => x.toFixed(1))).size === xs.length;
    const looks = people.map((p) => tags(p.look).split(', ').filter((t) => t && !/^(1?(girl|boy|other)|adult|anthro|furry)$/i.test(t)));
    const uc = (i) => [...new Set(looks.filter((_, k) => k !== i).flat())].filter((t) => !looks[i].includes(t)).slice(0, 12).join(', '); // 다른 사람만의 특징은 빼기로
    const chars = people.map((p, i) => ({ caption: person(p), uc: uc(i), x: spread ? Math.min(0.9, Math.max(0.1, xs[i])) : (i + 1) / (people.length + 1) }));
    const [w, h] = plan.landscape === false ? PORTRAIT : LAND;
    return { base: join(plan.furry ? 'fur dataset' : '', tags(plan.scene) || 'scenery', tags(style)), neg: tags(plan.avoid), chars, w, h };
  }

  // 레퍼런스 시트: 한 사람을 앞·옆·뒤로 (만화 생성기의 기본 시트와 같은 모양)
  const SHEET = 'character sheet, reference sheet, solo, multiple views, front view, from side, from behind, full body, standing, simple background, white background';
  const FURRY = /\b(anthro|furry|kemono|feral)\b/i;
  function sheet(look, style) {
    return { base: join(FURRY.test(look) ? 'fur dataset' : '', SHEET, tags(style)), neg: '', chars: [{ caption: person({ look }), x: 0.5 }], w: LAND[0], h: LAND[1], sheet: true };
  }

  let variant = 'modern'; // 새 형식이 거절되면 예전 형식으로
  function body(o) {
    const modern = variant !== 'compat', base = join(o.base, GOOD), negative = o.sheet ? join(BAD.replace('multiple views, ', ''), NEVER, 'text, watermark, signature') : join(BAD, NEVER, ONE_PICTURE, o.neg);
    const cs = o.chars.map((c) => ({ caption: c.caption, uc: c.uc || '', center: { x: o.chars.length > 1 ? c.x : 0.5, y: 0.5 } }));
    const coords = cs.length > 1, refs = o.refs || [];
    const parameters = {
      params_version: modern ? 4 : 3, width: o.w, height: o.h, scale: SCALE, sampler: 'k_euler_ancestral', steps: 28,
      seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 0, n_samples: 1,
      dynamic_thresholding: false, controlnet_strength: 1, legacy: false, add_original_image: true, cfg_rescale: 0, noise_schedule: 'karras',
      legacy_v3_extend: false, skip_cfg_above_sigma: null, use_coords: coords, legacy_uc: false,
      ...(modern
        ? { normalize_reference_strength_multiple: true, inpaintImg2ImgStrength: 1, deliberate_euler_ancestral_bug: false, prefer_brownian: true, image_format: 'webp', characterPrompts: cs.map((x) => ({ prompt: x.caption, uc: x.uc, center: x.center, enabled: true })) }
        : { ucPreset: 0, qualityToggle: true }),
      v4_prompt: { caption: { base_caption: base, char_captions: cs.map((x) => ({ char_caption: x.caption, centers: [x.center] })) }, use_coords: coords, use_order: true },
      v4_negative_prompt: { caption: { base_caption: negative, char_captions: cs.map((x) => ({ char_caption: x.uc, centers: [x.center] })) }, legacy_uc: false },
      negative_prompt: negative,
      ...(refs.length ? {
        director_reference_images: refs.map((r) => r.b64),
        director_reference_descriptions: refs.map((r) => ({ caption: { base_caption: r.type, char_captions: [] }, legacy_uc: false })),
        director_reference_information_extracted: refs.map(() => 1), director_reference_strength_values: refs.map((r) => r.strength), director_reference_secondary_strength_values: refs.map(() => 0),
      } : {}),
    };
    return { input: base, model: MODEL, action: 'generate', parameters, ...(modern ? { use_new_shared_trial: true } : {}) };
  }

  function sniff(u) {
    if (u.length > 8 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return 'image/png';
    if (u.length > 12 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45) return 'image/webp';
    if (u.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
    return '';
  }
  // 노벨AI는 그림 하나가 든 ZIP으로 대답한다
  function decode(u) {
    if (u[0] === 0x50 && u[1] === 0x4b) {
      if (!root.fflate) throw new Error('압축 푸는 도구를 못 불러왔어. 새로고침해 줘.');
      let files;
      try { files = root.fflate.unzipSync(u, { filter: (f) => /\.(png|webp|jpe?g)$/i.test(f.name) }); } catch (e) { throw new Error('노벨AI가 보낸 압축 파일을 풀지 못했어.'); }
      const name = Object.keys(files)[0];
      if (!name) throw new Error('노벨AI 대답에 그림이 없어.');
      u = files[name];
    }
    const t = sniff(u);
    if (!t) throw new Error('노벨AI가 그림이 아닌 대답을 보냈어.');
    return new Blob([u], { type: t });
  }
  async function errorOf(res) {
    const raw = await res.text().catch(() => '');
    let detail = raw.slice(0, 160);
    try { const j = JSON.parse(raw); detail = String((j && (j.message || (j.error && (j.error.message || j.error)))) || ''); } catch (e) { }
    detail = detail.replace(/\s+/g, ' ').slice(0, 160);
    const s = res.status;
    if (!res.headers.get('x-upstream')) return Object.assign(new Error(detail || '서버 오류 (' + s + ')'), { status: s, local: true });
    const why = s === 401 ? '노벨AI 키가 인식되지 않았어. 클라우드플레어의 NOVELAI_KEY를 확인해 줘.'
      : s === 402 ? '노벨AI 구독이 끝났거나 Anlas가 부족해.'
        : s === 403 ? '노벨AI에서 막혔어. 구독 등급을 확인해 줘.'
          : s === 409 || s === 429 ? '노벨AI가 다른 그림을 그리는 중이야. 조금 뒤에 다시 해 줘.'
            : s >= 500 ? '노벨AI 서버가 잠깐 문제가 있어. 조금 뒤에 다시 해 줘.' : '노벨AI가 요청을 받아 주지 않았어.';
    return Object.assign(new Error(why + (detail ? ' (' + detail + ')' : '')), { status: s });
  }
  async function post(b, call, signal) {
    for (let a = 0; ; a++) {
      const res = await call('/api/nai/image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), signal });
      if (res.ok) return decode(new Uint8Array(await res.arrayBuffer()));
      if (res.headers.get('x-upstream') && (res.status === 429 || res.status === 409 || res.status >= 500) && a < 2) { await sleep(4000 * (a + 1)); continue; }
      throw await errorOf(res);
    }
  }

  /* 저장하기 좋게 줄이기 (사파리는 webp를 못 만들어서 jpg로). 투명한 곳은 흰색으로 */
  const KEEP = 1_700_000; // 서버가 받는 그림 크기 (1.8MB) 안쪽
  async function shrink(blob, max) {
    const im = await createImageBitmap(blob), k = Math.min(1, (max || 4096) / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    if (im.close) im.close();
    const to = (type, q) => new Promise((ok) => c.toBlob(ok, type, q));
    let b = null;
    for (const q of [0.88, 0.75, 0.55]) {
      b = await to('image/webp', q);
      if (!b || b.type !== 'image/webp') b = await to('image/jpeg', q);
      if (b && b.size < KEEP) break;
    }
    if (!b) throw new Error('그림을 저장 형식으로 바꾸지 못했어.');
    return { blob: b, w: c.width, h: c.height };
  }
  /* 시트를 노벨AI V4.5가 받는 크기로 맞춰서 (남는 곳은 검게, 노벨AI 화면과 같게) base64로 */
  const ready = new Map(); // 방금 쓴 시트 몇 장은 다시 안 만든다
  async function refB64(src, key) {
    if (ready.has(key)) return ready.get(key);
    const im = new Image();
    im.src = src;
    await im.decode();
    const r = im.width / im.height, c = document.createElement('canvas');
    [c.width, c.height] = r < 0.8 ? [1024, 1536] : r > 1.25 ? [1536, 1024] : [1472, 1472];
    const k = Math.min(c.width / im.width, c.height / im.height), w = im.width * k, h = im.height * k, g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
    const b64 = c.toDataURL('image/png').split(',')[1];
    if (key) { ready.set(key, b64); if (ready.size > 3) ready.delete(ready.keys().next().value); }
    return b64;
  }

  root.Draw = {
    compose, sheet, shrink, refB64,
    async paint(o, call, signal) {
      let raw;
      try { raw = await post(body(o), call, signal); }
      catch (e) {
        if (e.status !== 400 || e.local || variant !== 'modern') throw e;
        variant = 'compat';
        try { raw = await post(body(o), call, signal); } catch (e2) { variant = 'modern'; throw e; }
      }
      return shrink(raw);
    },
  };
})(window);
