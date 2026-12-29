/* 소설 책상 서버 (Cloudflare Worker)
   - /api/* 만 여기서 처리하고, 나머지 화면 파일은 public/ 에서 바로 나간다.
   - AI 키는 클라우드플레어 비밀값에만 있고, 브라우저로는 절대 나가지 않는다.
   - 글 AI: 딥시크·노벨AI·제미나이·그록 중 키가 있는 것만 켜진다. stream을 부탁하면 쓰는 대로 흘려보낸다.
   - 암호 문장(PASSPHRASE)이 맞아야 AI를 부르거나 이야기를 읽고 쓸 수 있다.
   - 이야기, 글쓰기 설정, 잠금·호출 횟수 기록은 Durable Object(Store) 하나에 저장한다.
   - 게임 그림: /api/nai/* 는 노벨AI 그림 서버로 그대로 넘기고(키는 여기서만 붙임), /api/img 는 만든 그림을 보관한다. */
import { DurableObject } from "cloudflare:workers";

const FAIL_MAX = 8; // 이만큼 틀리면
const FAIL_WINDOW = 15 * 60e3; // (15분 안에)
const LOCK_MS = 30 * 60e3; // 30분 잠금
const CHAT_10MIN = 150; // AI 호출: 10분에 150번 (계속 쓰기로 쉬지 않고 써도 걸리지 않게)
const CHAT_DAY = 2500; // 하루 2500번
const VIS_10MIN = 150; // 그림을 보여 주는 AI 호출(표정 살펴보기·검수): 대화와 따로 셈
const VIS_DAY = 2500;
const PREFS_MAX = 20_000; // 글쓰기 설정 최대 글자 수
const BODY_MAX = 900_000; // AI에 보내는 요청 최대 글자 수
const STORY_MAX = 3_000_000; // 이야기 하나 최대 글자 수
const STORIES_MAX = 300; // 이야기 최대 개수
const CHUNK = 250_000; // 저장 칸 하나에 넣는 글자 수 (한글 3바이트 → 750KB, 칸 한도 2MB 안)
const IMG_10MIN = 120; // 그림 그리기(노벨AI): 10분에 120장
const IMG_DAY = 1500; // 하루 1500장
const NAI_BODY_MAX = 14_000_000; // 그림 요청 최대 크기 (참조 그림 포함)
const IMG_MAX = 1_800_000; // 저장하는 그림 한 장 최대 크기 (칸 한도 2MB 안)
const IMG_PER_WORLD = 600; // 세계 하나에 저장할 수 있는 그림 수

const NAME = { deepseek: "딥시크", novelai: "노벨AI", gemini: "제미나이", grok: "그록" };
const KEY = { deepseek: "DEEPSEEK_KEY", novelai: "NOVELAI_KEY", gemini: "GEMINI_KEY", grok: "XAI_KEY" };
// 키를 붙여 넣을 때 딸려 온 따옴표·띄어쓰기·"Bearer"는 떼고 씀
const cleanKey = (v) =>
  String(v || "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^bearer\s+/i, "")
    .trim();
// 딥시크는 이름을 DEEPSEEK_API_KEY로 넣어도 알아본다
const keyOf = (env, p) => cleanKey(env[KEY[p]]) || (p === "deepseek" ? cleanKey(env.DEEPSEEK_API_KEY) : "");
const base = (env, p) =>
  String(
    { deepseek: env.DEEPSEEK_BASE || "https://api.deepseek.com", novelai: env.NOVELAI_BASE || "https://text.novelai.net/oa/v1", gemini: env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta", grok: env.XAI_BASE || "https://api.x.ai/v1" }[p],
  ).replace(/\/+$/, "");

const json = (data, status = 200, more = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...more } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status, { "x-local": "1" });
const kindOf = (url) => { const k = url.searchParams.get("kind"); return k === "game" || k === "draft" ? k : "story"; }; // 소설(story)·게임 저장(game)·세계 만들기 초안(draft)을 따로 보여 준다
const clamp = (v, lo, hi, def) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : def);

async function digest(s) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
}
async function passOk(given, env) {
  if (!env.PASSPHRASE || typeof given !== "string" || !given) return false;
  const [a, b] = await Promise.all([digest(given), digest(env.PASSPHRASE)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
const providers = (env) => Object.keys(KEY).filter((p) => keyOf(env, p));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      return await api(req, env, url);
    } catch (e) {
      return fail(500, "서버에서 문제가 생겼어: " + (e?.message || e));
    }
  },
};

async function api(req, env, url) {
  if (!env.PASSPHRASE) return fail(503, "아직 암호 문장(PASSPHRASE)이 설정되지 않았어. 클라우드플레어 설정에서 넣어 줘.", { setup: true });
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const store = env.STORE.get(env.STORE.idFromName("main"));
  const locked = await store.lockLeft(ip);
  if (locked > 0) return fail(429, `암호를 너무 많이 틀려서 잠겼어. ${Math.ceil(locked / 60000)}분 뒤에 다시 해 줘.`, { locked });

  const path = url.pathname,
    method = req.method;

  if (path === "/api/login") {
    if (method !== "POST") return fail(405, "POST로만 들어올 수 있어.");
    const body = await req.json().catch(() => ({}));
    if (!(await passOk(body?.pass, env))) {
      const left = await store.fail(ip);
      return fail(401, left > 0 ? `암호 문장이 틀렸어. ${left}번 더 틀리면 30분 동안 잠겨.` : "암호를 너무 많이 틀려서 30분 동안 잠겼어.", { left });
    }
    await store.clearFail(ip);
    return json({ ok: true, providers: providers(env), novelaiModel: env.NOVELAI_MODEL || "glm-4-6" });
  }

  // 그 밖의 요청은 모두 암호 문장이 있어야 한다 (한글 암호도 되게 encodeURIComponent로 받는다)
  let given = "";
  try {
    given = decodeURIComponent(req.headers.get("x-pass") || "");
  } catch {}
  if (!(await passOk(given, env))) {
    const left = await store.fail(ip);
    return fail(401, "암호 문장이 바뀌었거나 틀렸어. 다시 들어와 줘.", { left, relogin: true });
  }

  const ai = path.match(/^\/api\/ai\/(deepseek|novelai|gemini|grok)\/(chat|models|balance)$/);
  if (ai) {
    const [, p, op] = ai;
    const key = keyOf(env, p);
    if (!key) return fail(400, `${NAME[p]} 키가 아직 설정되지 않았어. 클라우드플레어 설정에서 ${KEY[p]}를 넣어 줘.`);
    if (op === "models") return passThrough(await models(p, key, env));
    if (op === "balance") {
      if (p !== "deepseek") return fail(404, "없는 주소야."); // 남은 돈을 알려 주는 건 딥시크뿐
      return passThrough(await fetch(`${base(env, p)}/user/balance`, { headers: { authorization: "Bearer " + key }, signal: timeout(20000) }));
    }
    if (method !== "POST") return fail(405, "POST로만 부를 수 있어.");
    const raw = await req.text();
    if (raw.length > BODY_MAX) return fail(413, "AI한테 보내는 글이 너무 길어. 배경이나 등장인물 설명을 줄여 줘.");
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, "요청 형식이 이상해.");
    }
    if (!body || typeof body !== "object") return fail(400, "요청 형식이 이상해.");
    // 그림을 같이 보내는 호출(표정 살펴보기·검수)은 대화 횟수와 따로 세서, 표정을 그리는 동안 대화가 막히지 않게
    const vis = Array.isArray(body.messages) && body.messages.some((m) => m && Array.isArray(m.content) && m.content.some((x) => x && x.type === "image_url"));
    const gate = await store.gate(vis ? "vis" : "chat");
    if (!gate.ok) return fail(429, gate.msg);
    return passThrough(await chat(p, body, key, env));
  }

  // 노벨AI 그림: 그리기(generate-image) · 표정 바꾸기(augment-image) · 남은 Anlas
  const nai = path.match(/^\/api\/nai\/(image|augment|account)$/);
  if (nai) {
    const key = cleanKey(env.NOVELAI_KEY);
    if (!key) return fail(400, "노벨AI 키가 아직 설정되지 않았어. 클라우드플레어 설정에서 NOVELAI_KEY를 넣어 줘.");
    const ib = String(env.NOVELAI_IMAGE_BASE || "https://image.novelai.net").replace(/\/+$/, "");
    if (nai[1] === "account") {
      const r = await fetch(ib + "/user/subscription", { headers: { authorization: "Bearer " + key }, signal: timeout(30000) });
      if (!r.ok) return passThrough(r);
      const d = await r.json().catch(() => ({}));
      const s = d && d.trainingStepsLeft;
      return json({
        tier: d && Number.isInteger(d.tier) ? d.tier : null,
        active: !(d && d.active === false),
        anlas: s && typeof s === "object" ? (Number(s.fixedTrainingStepsLeft) || 0) + (Number(s.purchasedTrainingSteps) || 0) : null,
      });
    }
    if (method !== "POST") return fail(405, "POST로만 부를 수 있어.");
    if ((Number(req.headers.get("content-length")) || 0) > NAI_BODY_MAX) return fail(413, "그림 요청이 너무 커. 참조 그림을 더 작은 걸로 바꿔 줘.");
    const gate = await store.gate("img");
    if (!gate.ok) return fail(429, gate.msg);
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > NAI_BODY_MAX) return fail(413, "그림 요청이 너무 커. 참조 그림을 더 작은 걸로 바꿔 줘.");
    const r = await fetch(ib + (nai[1] === "image" ? "/ai/generate-image" : "/ai/augment-image"), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body,
      signal: timeout(170000),
    });
    return passThrough(r);
  }

  // 만든 그림 보관 (세계별). 이름에 판 번호가 붙어 있어서(.3) 바뀌면 이름도 바뀐다.
  if (path === "/api/img") {
    const w = url.searchParams.get("w") || "",
      k = url.searchParams.get("k") || "";
    if (!/^[a-z0-9]{6,32}$/.test(w) || !/^[a-z0-9_]{1,40}(\.[0-9]{1,6})?$/.test(k)) return fail(400, "그림 이름이 이상해.");
    if (method === "GET") {
      const v = await store.imgGet(w, k);
      if (!v) return fail(404, "그 그림을 찾지 못했어.");
      return new Response(v.b, { headers: { "content-type": v.t, "cache-control": "private, max-age=31536000, immutable" } });
    }
    if (method === "PUT") {
      const t = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!/^image\/(webp|png|jpeg)$/.test(t)) return fail(415, "그림 형식은 webp·png·jpeg만 돼.");
      if ((Number(req.headers.get("content-length")) || 0) > IMG_MAX) return fail(413, "그림이 너무 커서 저장하지 못했어.");
      const b = await req.arrayBuffer();
      if (!b.byteLength || b.byteLength > IMG_MAX) return fail(413, "그림이 너무 커서 저장하지 못했어.");
      const r = await store.imgPut(w, k, t, b);
      return r.error ? fail(409, r.error) : json({ ok: true });
    }
    if (method === "DELETE") {
      await store.imgDel(w, k);
      return json({ ok: true });
    }
    return fail(405, "그림은 GET·PUT·DELETE로만 다뤄.");
  }

  if (path === "/api/stories" && method === "GET") return json(await store.list(kindOf(url)));

  // 모든 이야기에 똑같이 쓰는 글쓰기 설정 (폰과 컴퓨터가 같이 쓴다)
  if (path === "/api/prefs") {
    if (method === "GET") return json(await store.prefs());
    if (method !== "PUT") return fail(405, "글쓰기 설정은 GET·PUT으로만 다뤄.");
    const text = await req.text();
    if (text.length > PREFS_MAX) return fail(413, "글쓰기 설정이 너무 길어. 본보기 글을 줄여 줘.");
    let v = null;
    try {
      v = JSON.parse(text);
    } catch {}
    if (!v || typeof v !== "object" || Array.isArray(v)) return fail(400, "요청 형식이 이상해.");
    await store.setPrefs(v);
    return json({ ok: true });
  }

  if (path === "/api/story") {
    const id = url.searchParams.get("id") || "";
    if (!/^[a-z0-9]{6,32}$/.test(id)) return fail(400, "이야기 번호가 이상해.");
    if (method === "GET") {
      const text = await store.read(id);
      if (text == null) return fail(404, "그 이야기를 찾지 못했어.");
      return new Response(text, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
    }
    if (method === "PUT") {
      const text = await req.text();
      if (text.length > STORY_MAX) return fail(413, "이야기가 너무 길어서 저장하지 못했어. 새 이야기로 나눠 줘.");
      let title = "";
      try {
        title = decodeURIComponent(req.headers.get("x-title") || "");
      } catch {}
      const updated = clamp(req.headers.get("x-updated"), 0, 9e15, Date.now());
      const r = await store.write(id, title.slice(0, 120), updated, text, kindOf(url));
      return r.error ? fail(409, r.error) : json(r);
    }
    if (method === "DELETE") {
      await store.remove(id);
      return json({ ok: true });
    }
  }
  return fail(404, "없는 주소야.");
}

/* 제공사 응답을 그대로 돌려준다. x-upstream 표시로 '암호 틀림'과 'AI 쪽 오류'를 구분한다. */
function passThrough(res) {
  if (res.headers.get("x-local")) return res; // 여기서 만든 오류는 그대로
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") || "application/json", "cache-control": "no-store", "x-upstream": "1" },
  });
}
function timeout(ms) {
  return typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}

async function models(p, key, env) {
  const b = base(env, p);
  if (p === "gemini") return fetch(`${b}/models?pageSize=200`, { headers: { "x-goog-api-key": key }, signal: timeout(30000) });
  const headers = { authorization: "Bearer " + key };
  if (p === "grok") {
    const r = await fetch(`${b}/language-models`, { headers, signal: timeout(30000) });
    if (r.status !== 404) return r;
  }
  return fetch(`${b}/models`, { headers, signal: timeout(30000) });
}

async function chat(p, body, key, env) {
  const b = base(env, p);
  if (p === "gemini") {
    const model = String(body.model || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,80}$/.test(model)) return fail(400, "제미나이 모델 이름이 이상해.");
    delete body.model;
    const gc = (body.generationConfig = body.generationConfig && typeof body.generationConfig === "object" ? body.generationConfig : {});
    gc.maxOutputTokens = clamp(gc.maxOutputTokens, 64, 16384, 8192);
    return fetch(`${b}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: timeout(170000),
    });
  }
  if (typeof body.model !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(body.model)) return fail(400, "모델 이름이 이상해.");
  body.max_tokens = clamp(body.max_tokens, 16, p === "novelai" ? 2048 : 8192, 1024);
  // 화면이 원하면 쓰는 대로 흘려보낸다 (아비스처럼 말이 없으면 예전대로 다 쓴 뒤 한 번에)
  body.stream = body.stream === true;
  if (p === "deepseek" && !body.thinking) body.thinking = { type: "disabled" }; // 생각하느라 늦지 않게
  return fetch(`${b}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify(body),
    signal: timeout(170000),
  });
}

/* 저장소: 이야기(메타 + 쪼갠 본문), 틀린 횟수, AI 호출 횟수 */
export class Store extends DurableObject {
  async lockLeft(ip) {
    const f = await this.ctx.storage.get("fail:" + ip);
    return f && f.until > Date.now() ? f.until - Date.now() : 0;
  }
  async fail(ip) {
    const k = "fail:" + ip,
      now = Date.now();
    let f = (await this.ctx.storage.get(k)) || { n: 0, first: now, until: 0 };
    if (now - f.first > FAIL_WINDOW) f = { n: 0, first: now, until: 0 };
    f.n++;
    let left = FAIL_MAX - f.n;
    if (left <= 0) f = { n: 0, first: now, until: now + LOCK_MS };
    await this.ctx.storage.put(k, f);
    return Math.max(0, left);
  }
  async clearFail(ip) {
    await this.ctx.storage.delete("fail:" + ip);
  }
  async gate(kind = "chat") {
    const now = Date.now(),
      img = kind === "img",
      vis = kind === "vis",
      key = img ? "rate:img" : vis ? "rate:vis" : "rate:chat";
    const r = (await this.ctx.storage.get(key)) || { t: [], day: 0, dayStart: now };
    r.t = r.t.filter((x) => now - x < 600e3);
    if (now - r.dayStart > 864e5) (r.day = 0), (r.dayStart = now);
    if (r.t.length >= (img ? IMG_10MIN : vis ? VIS_10MIN : CHAT_10MIN)) return { ok: false, msg: img ? "10분 동안 그림을 너무 많이 그렸어. 조금 쉬었다가 해 줘." : "10분 동안 AI를 너무 많이 불렀어. 조금 쉬었다가 해 줘." };
    if (r.day >= (img ? IMG_DAY : vis ? VIS_DAY : CHAT_DAY)) return { ok: false, msg: img ? "오늘 그릴 수 있는 그림 수를 다 썼어. 내일 다시 해 줘." : "오늘 부를 수 있는 횟수를 다 썼어. 내일 다시 해 줘." };
    r.t.push(now);
    r.day++;
    await this.ctx.storage.put(key, r);
    return { ok: true };
  }
  async prefs() {
    return (await this.ctx.storage.get("prefs")) || {};
  }
  async setPrefs(v) {
    await this.ctx.storage.put("prefs", v);
  }
  async list(kind = "story") {
    const m = await this.ctx.storage.list({ prefix: "meta:" });
    return [...m.values()]
      .filter((x) => (x.kind || "story") === kind)
      .map(({ id, title, updated, len }) => ({ id, title, updated, len }))
      .sort((a, b) => b.updated - a.updated);
  }
  async read(id) {
    const meta = await this.ctx.storage.get("meta:" + id);
    if (!meta) return null;
    const keys = Array.from({ length: meta.chunks }, (_, i) => `story:${id}:${i}`);
    const parts = await this.ctx.storage.get(keys);
    return keys.map((k) => parts.get(k) || "").join("");
  }
  async write(id, title, updated, text, kind = "story") {
    const old = await this.ctx.storage.get("meta:" + id);
    if (!old) {
      const count = (await this.ctx.storage.list({ prefix: "meta:" })).size;
      if (count >= STORIES_MAX) return { error: `이야기가 ${STORIES_MAX}개를 넘어서 더 만들 수 없어. 안 쓰는 이야기를 지워 줘.` };
    }
    const n = Math.max(1, Math.ceil(text.length / CHUNK));
    const entries = { ["meta:" + id]: { id, title: title || "제목 없음", updated, len: text.length, chunks: n, kind: (old && old.kind) || kind } };
    for (let i = 0; i < n; i++) entries[`story:${id}:${i}`] = text.slice(i * CHUNK, (i + 1) * CHUNK);
    await this.ctx.storage.put(entries);
    if (old && old.chunks > n) await this.ctx.storage.delete(Array.from({ length: old.chunks - n }, (_, i) => `story:${id}:${n + i}`));
    return { ok: true, updated };
  }
  async imgGet(w, k) {
    return (await this.ctx.storage.get("img:" + w + ":" + k)) || null;
  }
  async imgPut(w, k, t, b) {
    const ik = "imgidx:" + w;
    const idx = (await this.ctx.storage.get(ik)) || [];
    if (!idx.includes(k)) {
      if (idx.length >= IMG_PER_WORLD) return { error: `세계 하나에 그림은 ${IMG_PER_WORLD}장까지만 저장할 수 있어.` };
      idx.push(k);
    }
    await this.ctx.storage.put({ ["img:" + w + ":" + k]: { t, b, at: Date.now() }, [ik]: idx });
    return { ok: true };
  }
  async imgDel(w, k) {
    const ik = "imgidx:" + w;
    const idx = (await this.ctx.storage.get(ik)) || [];
    await this.ctx.storage.delete("img:" + w + ":" + k);
    if (idx.includes(k)) await this.ctx.storage.put(ik, idx.filter((x) => x !== k));
  }
  async remove(id) {
    const meta = await this.ctx.storage.get("meta:" + id);
    if (!meta) return;
    await this.ctx.storage.delete(["meta:" + id, ...Array.from({ length: meta.chunks }, (_, i) => `story:${id}:${i}`)]);
    if ((meta.kind || "story") !== "story") return; // 게임 그림은 복제한 저장이 같이 쓰니까 건드리지 않는다
    const ik = "imgidx:" + id,
      idx = (await this.ctx.storage.get(ik)) || [];
    for (let i = 0; i < idx.length; i += 100) await this.ctx.storage.delete(idx.slice(i, i + 100).map((k) => "img:" + id + ":" + k));
    if (idx.length) await this.ctx.storage.delete(ik);
  }
}
