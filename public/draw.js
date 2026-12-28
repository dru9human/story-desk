/* 소설 책상 — 장면 그리기 (노벨AI V4.5)
   글 AI가 마지막 장면을 영어 태그로 바꿔 주면(app.js), 여기서 노벨AI에 그려 달라고 하고 가벼운 그림으로 줄인다.
   요청 형식은 아비스(abyss/world.js)와 같고, 참조 그림은 안 쓴다 (오푸스 구독이면 이 크기는 무료). */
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
    const chars = people.map((p, i) => ({ caption: person(p), x: spread ? Math.min(0.9, Math.max(0.1, xs[i])) : (i + 1) / (people.length + 1) }));
    const [w, h] = plan.landscape === false ? PORTRAIT : LAND;
    return { base: join(plan.furry ? 'fur dataset' : '', tags(plan.scene) || 'scenery', tags(style)), neg: tags(plan.avoid), chars, w, h };
  }

  let variant = 'modern'; // 새 형식이 거절되면 예전 형식으로
  function body(o) {
    const modern = variant !== 'compat', base = join(o.base, GOOD), negative = join(BAD, NEVER, ONE_PICTURE, o.neg);
    const cs = o.chars.map((c) => ({ caption: c.caption, uc: '', center: { x: o.chars.length > 1 ? c.x : 0.5, y: 0.5 } }));
    const coords = cs.length > 1;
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

  /* 저장하기 좋게 줄이기 (사파리는 webp를 못 만들어서 jpg로) */
  async function shrink(blob) {
    const im = await createImageBitmap(blob), c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    c.getContext('2d').drawImage(im, 0, 0);
    if (im.close) im.close();
    const to = (type, q) => new Promise((ok) => c.toBlob(ok, type, q));
    let b = await to('image/webp', 0.88);
    if (!b || b.type !== 'image/webp') b = await to('image/jpeg', 0.88);
    if (!b) throw new Error('그림을 저장 형식으로 바꾸지 못했어.');
    return { blob: b, w: c.width, h: c.height };
  }

  root.Draw = {
    compose,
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
