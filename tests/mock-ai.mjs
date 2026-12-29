/* 시험용 가짜 AI 서버: 딥시크·노벨AI·그록·노벨AI 그림 흉내.
   node tests/mock-ai.mjs [포트]   (진짜 키도 진짜 AI도 쓰지 않는다)
   글이나 배경에 특정 말이 들어 있으면 오류·끊김을 흉내 낸다. 받은 요청은 GET /log 로 본다. */
import http from "node:http";
import zlib from "node:zlib";
import { createRequire } from "node:module";
const fflate = createRequire(import.meta.url)("../public/vendor/fflate.js");
const PORT = +process.argv[2] || 9911;
const log = [];
const set = { nai: "ok", ds: "ok", xai: "ok", img: "ok", slow: 12 };
let turn = 0, flaky = 0;

const crc = (b) => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
function png(w, h, hue) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = (x * 200) / w + hue; raw[i + 1] = (y * 160) / h + 40; raw[i + 2] = 140; }
  const chunk = (t, d) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); len.writeUInt32BE(d.length); c.writeUInt32BE(crc(body)); return Buffer.concat([len, body, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

const FILL = "[제목]\n유령 택배\n[배경]\n비 오는 항구 도시. 유령에게 온 택배만 배달하는 작은 회사가 있다. 배달은 해 뜨기 전에 끝내야 한다.\n\n시간을 넘기면 택배가 사라지고 받는 유령도 잊힌다.\n[등장인물]\n서진: 28세, 신입 배달원. 겁이 많지만 약속은 지킨다. 말투: \"가, 갈게요. 간다고요.\"\n마루: 41세, 선배 배달원. 말이 짧다. 말투: \"늦었어. 뛰어.\"\n[첫 시작]\n마지막 상자에는 받는 사람 이름이 없었다.\n\n대신 서진의 이름이 적혀 있었다.";
const scene = (who, k) => `${who} ${k}번째 장면이다. 비가 창고 지붕을 두드렸다.\n\n"늦었어. 뛰어."\n\n마루가 상자를 던졌다. 서진은 두 손으로 받았다. 상자는 생각보다 가벼웠고, 안에서 누가 숨을 쉬었다.\n\n골목 끝에서 가로등이 하나씩 꺼졌다.`;
const PLAN = { furry: false, landscape: true, scene: "1boy, 1girl, wide shot, rainy alley, night, warehouse, street lamp", people: [{ name: "서진", look: "girl, adult, black hair, brown eyes, delivery uniform", now: "holding box, surprised", x: 0.3 }, { name: "마루", look: "boy, adult, gray hair, beard, raincoat", now: "pointing, serious", x: 0.7 }], avoid: "", caption: "비 오는 골목" };

const sse = async (req, res, text, opt = {}) => {
  res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8" });
  res.write(": keep-alive\n\n");
  let gone = false;
  res.on("close", () => { gone = true; });
  const parts = text.match(/[\s\S]{1,6}/g) || [];
  for (let i = 0; i < parts.length; i++) {
    if (gone) { log.push({ kind: "gone", at: i, of: parts.length }); return; }
    if (opt.cutAt && i === opt.cutAt) { res.destroy(); return; }
    const d = opt.ids ? { index: 0, delta: {}, token_ids: opt.ids(parts[i]) } : { index: 0, delta: { content: parts[i] }, finish_reason: null };
    const line = "data: " + JSON.stringify({ choices: [d] }) + "\n\n";
    // 조각이 글자 가운데서 잘려 와도 읽어야 한다
    const b = Buffer.from(line), m = b.length >> 1;
    res.write(b.subarray(0, m)); await new Promise((r) => setTimeout(r, set.slow / 2)); res.write(b.subarray(m)); await new Promise((r) => setTimeout(r, set.slow / 2));
  }
  res.write("data: " + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: opt.finish || "stop" }] }) + "\n\ndata: [DONE]\n\n");
  res.end();
};
const send = (res, status, o) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  if (url.pathname === "/log") return send(res, 200, log);
  if (url.pathname === "/set") { for (const [k, v] of url.searchParams) set[k] = k === "slow" ? +v : v; log.length = 0; return send(res, 200, set); }
  let body = null;
  try { body = JSON.parse(raw); } catch { }
  const who = url.pathname.split("/")[1];
  log.push({ kind: who + url.pathname.slice(who.length + 1), auth: String(req.headers.authorization || ""), body });
  if (/models$/.test(url.pathname)) return send(res, 200, who === "xai" ? { models: [{ id: "grok-4.7" }, { id: "grok-4.5" }] } : who === "ds" ? { data: [{ id: "deepseek-flash" }, { id: "deepseek-v4-pro" }] } : { data: [{ id: "glm-4-6" }, { id: "xialong-v1" }] });
  if (url.pathname === "/ds/user/balance") return send(res, 200, { is_available: true, balance_infos: [{ currency: "USD", total_balance: "1.98", granted_balance: "0.00", topped_up_balance: "1.98" }] });
  if (url.pathname === "/img/ai/generate-image") {
    if (set.img === "429") return send(res, 429, { message: "Concurrent generation is locked" });
    await new Promise((r) => setTimeout(r, set.slow * 40));
    const p = body.parameters;
    const zip = fflate.zipSync({ "image_0.png": new Uint8Array(png(p.width, p.height, p.seed % 50)) }, { level: 0 });
    res.writeHead(200, { "content-type": "application/x-zip-compressed" });
    return res.end(Buffer.from(zip));
  }
  if (!/chat\/completions$/.test(url.pathname)) return send(res, 404, { error: { message: "no such path " + url.pathname } });
  const mode = set[who], sys = body.messages[0].content, user = body.messages[1].content;
  if (mode === "401") return send(res, 401, { error: { message: "Authentication Fails" } });
  if (mode === "402") return send(res, 402, { error: { message: "Insufficient Balance" } });
  if (mode === "nostream" && body.stream) return send(res, 400, { message: "stream is not supported" });
  if (mode === "noeffort" && body.reasoning_effort) return send(res, 400, { error: "Model does not support parameter reasoningEffort" });
  if (/ONE illustration prompt/.test(sys)) return send(res, 200, { choices: [{ message: { content: mode === "badjson" ? "그건 어려워." : JSON.stringify(PLAN) }, finish_reason: "stop" }] });
  if (/fixed appearance of that character/.test(sys)) return send(res, 200, { choices: [{ message: { content: JSON.stringify({ look: /마루/.test(user) ? "boy, adult, gray hair, beard, raincoat" : "girl, adult, black hair, brown eyes, delivery uniform" }) }, finish_reason: "stop" }] });
  if (mode === "flaky" && ++flaky % 3 === 2) return send(res, 503, { error: { message: "busy" } }); // 가끔 바쁨
  let text = /첫 설정을 짜 주는/.test(sys) ? FILL : /소설 편집자/.test(sys) ? "- 서진이 상자를 받았다.\n- 마루와 새벽 전에 배달하기로 했다." : scene({ ds: "딥시크", nai: "노벨", xai: "그록" }[who], ++turn) + (/길게길게/.test(user) ? ("\n\n" + scene("덧붙인", turn)).repeat(6) : "");
  if (mode === "len") text = "첫 줄이다.\n\"둘째 줄.\"\n셋째 줄은 길이가 차서 말을 하다가 여기서 끊";
  if (body.stream) return sse(req, res, (who === "nai" ? "<think>\n</think>\n" : "") + text, { cutAt: mode === "cut" ? 12 : 0, finish: mode === "len" ? "length" : "stop" });
  send(res, 200, { choices: [{ message: { content: text }, finish_reason: "stop" }] });
}).listen(PORT, "127.0.0.1", () => console.log("mock AI on " + PORT));
