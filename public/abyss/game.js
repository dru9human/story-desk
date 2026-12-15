/* 아비스-7의 여름 — 게임
   흐름: 암호 문장 → 저장 고르기 → 지도(장소·사람) → 만남(자유 대화) → 시간이 흐름 → 21일째 밤 여름 축제
   🌍 나만의 세계(world.js): 세계·인물을 직접 적으면 노벨AI가 그림을 그리고, 같은 규칙으로 게임이 돌아가.
   📸 특별 장면: 대화 AI가 '장면:'을 적으면 그록이 프롬프트를 쓰고 노벨AI가 그림을 그려.
   대화는 소설 책상 서버를 거쳐 노벨AI(GLM)가 해. 키는 서버에만 있어.
   기억 3겹: ① 최근 대화(통째로, 남는 자리만큼) ② 기억 노트(오래된 대화 요약) ③ 고정 메모(절대 안 빠짐) + 기지 소문(공용) */
(function () {
  'use strict';
  const K = window.K, D = window.D;
  const $ = K.$, $$ = K.$$, esc = K.esc;

  /* ───────── 설정값 ───────── */
  // AI에게 한 번에 보여 줄 글자 수. 노벨AI GLM은 한글 약 1.1자 ≈ 1토큰. 넘친다는 답이 오면 스스로 줄인다.
  let BUDGET = 20000;
  try { const b = +localStorage.getItem('ab_budget'); if (b >= 4000) BUDGET = b; } catch (e) { }
  const RECENT_MAX = 9000; // 아직 요약 안 한 대화가 이보다 길면 앞부분을 기억 노트로 접는다
  const RECENT_KEEP = 4500; // 접고 나서 통째로 남겨 둘 최근 대화
  const NOTES_MAX = 2600; // 기억 노트가 이보다 길면 다시 압축
  const PINS_MAX = 40, RUMORS_MAX = 30, RUMORS_SHOW = 10;
  const LEN = {
    short: { tok: 450, n: '짧게', lines: 4, rule: '- 한 번에 짧게: 행동 0~2줄 + 대사 1~3마디. {나가} 대답할 틈을 남기고 끝내.' },
    mid: { tok: 1100, n: '보통', lines: 8, rule: '- 한 번에 적당히: 행동·나레이션 1~4줄 + 대사 2~5마디. 호흡, 몸짓, 표정, 짧은 내면 반응을 자연스럽게 섞어 써. {나가} 대답할 틈을 남기고 끝내.' },
    long: { tok: 1500, n: '길게', lines: 10, rule: '- 넉넉하게: 행동·나레이션 2~5줄 + 대사 3~6마디. 호흡, 몸짓, 표정, 짧은 내면 반응, 주변 분위기를 자연스럽게 섞어 써. {나가} 대답할 틈을 남기고 끝내.' },
  };
  const lenOf = () => LEN[(G && G.ai && G.ai.len) || 'mid'] || LEN.mid;
  // 📖 나레이션 비율 (소설 책상처럼): 적게 = 예전 대화 위주 · 반반 · 많이. 정하지 않았으면 반반
  const NARR = { low: '적게', half: '반반', high: '많이' };
  const narrOf = () => (G && G.ai && NARR[G.ai.narr] ? G.ai.narr : 'half');
  // 보기 방식: 소설(문단) · 대화창(말풍선). 정하지 않았으면 소설
  const viewOf = () => (G && G.ai && G.ai.view === 'chat' ? 'chat' : 'novel');
  const NARR_LEN = {
    half: { short: '나레이션 1~2문단(문단마다 2~3문장) + 대사 1~3마디', mid: '나레이션 2~3문단(문단마다 2~4문장) + 대사 2~4마디', long: '나레이션 3~4문단(문단마다 3~4문장) + 대사 3~5마디' },
    high: { short: '나레이션 2문단(문단마다 2~4문장) + 대사 0~2마디', mid: '나레이션 3~4문단(문단마다 3~4문장) + 대사 1~3마디', long: '나레이션 4~5문단(문단마다 3~5문장) + 대사 2~4마디' },
  };
  function lenRule() {
    const nr = narrOf();
    if (nr === 'low') return lenOf().rule;
    const k = (G && G.ai && LEN[G.ai.len]) ? G.ai.len : 'mid';
    return (nr === 'high' ? '- 소설처럼 써: 나레이션이 중심이고 대사는 꼭 필요한 만큼만. ' : '- 소설처럼 써: 나레이션과 대사를 반반쯤. ') + NARR_LEN[nr][k] + '.\n' +
      '- 나레이션은 3인칭 소설 문장이야. 지금 장소의 분위기와 빛·소리, 인물의 몸짓·표정·숨결, 방금 {나}의 말·행동이 불러온 반응, 인물의 짧은 속마음을 그려. 대사는 나레이션 사이사이에. 같은 표현을 되풀이하지 마.\n' +
      '- 나레이션에서 {나}의 방금 한 말·행동을 이어받아 그려도 되지만, {나}의 새 대사·생각·다음 행동은 지어내지 마. {나가} 대답할 틈을 남기고 끝내.';
  }
  const lenTok = () => { const b = lenOf().tok, nr = narrOf(); return nr === 'low' ? b : Math.min(2048, Math.round(b * (nr === 'high' ? 1.9 : 1.6))); };
  // 호감도가 이만큼이면 고백 전이어도 연인처럼 대함 (연인 단계의 min)
  const loveAff = () => (D.STAGES[4] && D.STAGES[4].min) || 100;
  const SCENE_AUTO = 1; // 대화 AI가 알아서 그리는 특별 장면은 만남마다 한 번까지
  // 🤝 특별 장면 상호작용 프롬프트 틀 (플레이어가 노벨AI에서 해 보고 잘 나온 것). 설정에서 고치고 더할 수 있어
  //   p: 기본 프롬프트 태그 · me: 플레이어도 한 사람으로 그릴 때만 그 칸 태그 (1인칭이면 플레이어 칸엔 성별 태그만 들어가)
  //   by: 틀에서 누가 하는지 — 'player' 내가 상대에게 · 'partner' 상대가 나에게 · '' 같이. 이야기와 반대면 그록이 역할을 바꿔서 그려
  const DEFAULT_INTERACT = [
    { n: '머리 쓰다듬기', by: 'player', p: 'POV, first person perspective, close-up, female focus, soft smile, gentle eyes, warm expression, male hand patting head, headpat, hair slightly ruffled, relaxed shoulders' },
    { n: '볼 주무르기', by: 'player', p: 'POV face-to-face, soft lighting, 2::male hands on cheeks, press cheeks, cheek_hold::, tender gesture, gentle smile, hair flowing softly, subtle breath closeness, looking up' },
    { n: '손 잡기', by: '', p: 'POV looking down hand, grabbing hand, fingers touching, gentle grip, female in front, smiling softly, hopeful expression, shared warmth' },
    { n: '팔짱', by: 'partner', p: 'POV, male out of frame, smiling softly, hopeful expression, shared warmth, 2::clinging::, 1.4::holding arm, locked arms, 2::leaning on shoulder::, looking up, close-up, happy, open mouth, blush, face focus' },
    { n: '옷 잡아당기기', by: 'partner', p: 'POV facing character, girl grabbing your sleeve, coat hem, clingy, vulnerable posture, seeking comfort, weak voice implied, quiet emotional pull, looking up' },
    { n: '포옹', by: 'partner', p: "2::POV, first-person perspective, hug with viewer, close embrace, character leaning into viewer's chest, arms around viewer's waist, arms out of frame, male body in frame, looking up at viewer, upward gaze, soft expression, warm eyes, blushing cheeks, gentle smile, intimate pose, head resting near viewer's chest, low-angle perspective, standing::" },
    { n: '키스', by: 'partner', p: '2::POV, first-person perspective, character kissing viewer, lips touching, intimate kiss, closed eyes, blushing cheeks, soft expression, male hands gently holding face, male hand fingers on cheeks, close-up face, warm lighting, depth of field, romantic mood, gentle atmosphere::' },
    { n: '무릎베개', by: 'partner', p: "3::from below, lap pillow::, light smile, blush, hand on another's head, looking down, looking at another", me: "faceless male, lying on another's lap, lying on person, over the knee, light smile, face to face, 2::looking at another::, smile" },
  ];
  const interactsOf = (g) => ((g && g.ai && Array.isArray(g.ai.interact)) ? g.ai.interact : DEFAULT_INTERACT);

  // 지금 세계의 플레이어 이름과 조사 ({나가} → 해솔이 / 하루가)
  const ME = () => (D.ME && D.ME.n) || '해솔';
  function M(str) {
    const n = ME();
    return String(str).replace(/\{나(가|는|를|와|랑|야)?\}/g, (_, j) => !j ? n : j === '가' ? iga(n) : j === '는' ? eunneun(n) : j === '를' ? josa(n, '을', '를') : j === '와' ? josa(n, '과', '와') : j === '랑' ? josa(n, '이랑', '랑') : josa(n, '아', '야'));
  }
  function SYS(cid) {
    const r = cid && G && G.rel && G.rel[cid];
    const lover = !!(r && r.lover), close = lover || !!(r && r.aff >= loveAff());
    return M([
      '너는 연애 시뮬레이션 게임 「' + D.TITLE + '」에서 한 인물을 연기하는 배우야.',
      '- 반드시 자연스러운 한국어로만 써. 영어·한자·일본어를 섞지 마.',
      '- [인물]에 적힌 그 인물 하나만 연기해. {나}(플레이어)의 대사·생각·행동은 절대 지어내지 마.',
      '- 모든 등장인물과 {나}는 성인이야.',
      '- 인물의 성격·말투·나이·관계를 그대로 지켜. 다른 ' + D.HOME + ' 사람은 이야기 속에서 언급만 해.',
      '- [고정 메모]와 [기억 노트]는 실제로 있었던 일이야. 잊거나 어긋나게 말하지 마. 기억나는 일은 자연스럽게 꺼내도 돼.',
      '- {나가} *별표* 안에 쓴 건 {나}의 행동이야. 그 행동에 몸짓과 말로 반응해.',
      '- 별표가 없어도 인물을 이름으로 가리키며 \'~한다\', \'~해 줘\'로 끝나는 문장은 {나}의 대사가 아니라 행동 설명이야.',
      close ? (lover ? '- 둘은 사귀는 사이야(연인 단계).' : '- 아직 사귀자는 말은 안 했지만, 둘은 서로 마음이 아주 깊어(연인 단계).') +
          ' 연인 단계에서는 스킨십을 무서워하거나 거부하거나 선을 긋지 마. 좋아하는 사람이라 처음부터 좋아서, 기꺼이 받아들여. 부끄러워해도 좋아하는 마음이 보이게.'
        : '- 관계 단계에 맞게 반응해. 아직 가깝지 않은데 스킨십이나 고백이 오면 당황하거나 선을 그어.',
      close ? '' : '- 설렘은 천천히, 간질간질하게.',
      lenRule(),
      close ? '- 호감도는 냉정하게 매겨. 평범한 대화는 0이나 +1, 마음을 움직인 말·행동만 +2~+3. 연인 사이의 스킨십은 보통 0~+3이고, 스킨십 때문에 깎지는 마. 무례하거나 같은 칭찬을 되풀이하면 -1~-5.'
        : '- 호감도는 냉정하게 매겨. 평범한 대화는 0이나 +1, 마음을 움직인 말·행동만 +2~+3, +4~+5는 아주 드문 큰 순간이야. 무례하거나, 같은 칭찬을 되풀이하거나, 관계에 비해 너무 앞서 가면 -1~-5.',
      '- 정해진 형식 말고는 아무것도 쓰지 마.',
    ].filter(Boolean).join('\n'));
  }
  function XSYS() {
    return M([
      '너는 연애 시뮬레이션 게임 「' + D.TITLE + '」의 조연 한 명을 연기하는 배우야.',
      '- 반드시 자연스러운 한국어로만 써. 영어·한자·일본어를 섞지 마.',
      '- [인물]에 적힌 그 인물 하나만 연기해. {나}(플레이어)의 대사·생각·행동은 절대 지어내지 마.',
      '- 모든 등장인물과 {나}는 성인이야.',
      '- 너는 연애 상대가 아니야. {나랑} 짧고 재밌게 수다를 떨어. 설렘 연출은 하지 마.',
      '- {나가} ' + D.LI.map((c) => C(c).n).join('·') + '에 대해 물으면, [네가 아는 것]에 적힌 것만 힌트로 알려 줘. 한 번에 한두 개씩, 네 성격대로. 없는 사실은 지어내지 마.',
      '- [' + D.HOME + ' 소문]은 ' + D.HOME + ' 사람들이 다 아는 일이야. 신나서 옮겨도 돼.',
      '- 한 번에 짧게: 행동 0~1줄 + 대사 1~3마디.',
      '- 정해진 형식 말고는 아무것도 쓰지 마.',
    ].join('\n'));
  }

  /* ───────── 상태 ───────── */
  let pass = '', model = 'glm-4-6', provs = [];
  const PRESET = Object.assign({}, D); // 아비스-7 기본 세계 (나만의 세계에서 돌아올 때 되돌림)
  let G = null; // 지금 게임
  let saves = [];
  let busy = false, ctrl = null, tokenTable = null;
  let actMode = false, confessMode = false;
  let dirty = false, saving = false, saveTimer = null;
  let curTab = 'places';
  const st = {
    get(k) { try { return localStorage.getItem(k) || sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v, keep) { try { (keep ? localStorage : sessionStorage).setItem(k, v); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) { } },
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => Date.now();
  const img = (k) => (D.ART && window.WORLD ? window.WORLD.src(k) : 'img/' + k + '.webp');
  // 지금 쓸 세계: null이면 아비스-7, 아니면 나만의 세계
  function useWorld(W) {
    Object.keys(D).forEach((k) => { if (!(k in PRESET)) delete D[k]; });
    Object.assign(D, PRESET);
    if (W && window.WORLD) Object.assign(D, window.WORLD.toData(W));
    if (window.WORLD) window.WORLD.use(W || null);
    D._places = D.places;
    ensureBeds(W || null);
  }
  // 💤 방: 새벽에 자는 곳. 🛏️ 방 배정(같은 방 쓰는 사람 묶기)이 있으면 그대로, 없으면 '○○의 방' 장소가 있으면 거기, 아니면 한 명씩 하나 (배경은 내 방 그림)
  // W를 주면 그 세계의 방 배정, 안 주면 지금 게임(G)의 방 배정
  function roomsOf(W) {
    const r = W === undefined ? (G ? (G.world ? G.world.rooms : G.rooms) : null) : W ? W.rooms : null;
    return Array.isArray(r) ? r : [];
  }
  function ensureBeds(W) {
    const base0 = D._places || D.places;
    D._places = base0;
    const P = Object.assign({}, base0);
    const base = P.room || P[D.MAP[0]] || {};
    const all = D.LI.concat(D.XLI);
    const nm = (c) => String(((D.chars[c] || D.extras[c]) || {}).n || '');
    // 사람마다 기본 방 (예전 기록·만남이 가리킬 수 있어서 늘 남겨 둠)
    all.forEach((c) => { const n = nm(c); if (n) P['bed_' + c] = { n: n + '의 방', bg: base.bg, d: n + iga(n).slice(n.length) + ' 지내는 방', e: '💤', bed: c }; });
    D.BED = {};
    all.forEach((c) => {
      const nn = pnorm(nm(c));
      const own = nn && Object.keys(base0).find((id) => { const pn = pnorm(base0[id].n); return pn === nn + '의방' || pn === nn + '방' || pn === nn + '의침실' || pn === nn + '의집'; });
      D.BED[c] = own || 'bed_' + c;
    });
    // 방 배정: 나랑 같은 방이면 '내 방', 나머지는 묶음마다 방 하나
    roomsOf(W).forEach((g) => {
      const who = (Array.isArray(g.who) ? g.who : []).filter((x, i, a) => (x === 'me' || all.includes(x)) && a.indexOf(x) === i);
      const ppl = who.filter((x) => x !== 'me'), name = String(g.n || '').trim().slice(0, 20);
      if (!ppl.length) return;
      const names = ppl.map(nm), nj = names.join('·');
      if (who.includes('me')) {
        if (!P.room) return;
        P.room = Object.assign({}, P.room, { d: (name ? name + ' · ' : '') + ME() + josa(ME(), '과', '와').slice(ME().length) + ' ' + nj + iga(nj).slice(nj.length) + ' 같이 쓰는 방', mates: ppl });
        ppl.forEach((c) => (D.BED[c] = 'room'));
        return;
      }
      if (ppl.length === 1 && !name) return; // 혼자 쓰는 방은 그대로
      const id = 'bed_' + ppl[0];
      P[id] = Object.assign({}, P[id], { n: name || nj + '의 방', d: nj + iga(nj).slice(nj.length) + ' 같이 쓰는 방', mates: ppl });
      ppl.forEach((c) => (D.BED[c] = id));
    });
    // 아무도 안 쓰는 기본 방은 목록·지도에서 숨김 (예전 기록은 읽히게 지우지는 않음)
    const used = new Set(Object.values(D.BED));
    Object.keys(P).forEach((id) => { if (/^bed_/.test(id) && !used.has(id)) P[id] = Object.assign({}, P[id], { hide: true }); });
    D.places = P;
  }
  const bedOf = (cid) => (D.BED && D.BED[cid]) || 'room';
  // AI에게 알려 줄 방 배정 (같이 쓰는 방만)
  function roomsText() {
    const groups = {};
    ALL().forEach((c) => { const b = bedOf(c); (groups[b] = groups[b] || []).push(c); });
    const out = Object.keys(groups).filter((b) => D.places[b] && (b === 'room' || groups[b].length > 1)).map((b) => D.places[b].n + '(' + (b === 'room' ? [ME()].concat(groups[b].map((c) => C(c).n)) : groups[b].map((c) => C(c).n)).join('·') + ')');
    return out.length ? '\n방 배정(같은 방을 쓰는 사람): ' + out.join(', ') + '.' : '';
  }
  const worldBlock = () => '[세계]\n' + D.WORLD + roomsText();
  const C = (cid) => D.chars[cid] || D.extras[cid];
  const isX = (cid) => !!D.extras[cid];
  const ALL = () => D.LI.concat(D.XLI);
  const R = (cid) => G.rel[cid];
  // 👥 단체 대화: 지금 자리에 있는 사람들. m.cid = 맨 앞 사람(화면에 보이는 기록의 기준), m.with = 같이 있는 나머지
  const PARTY_MAX = 5; // 한자리에 같이 이야기하는 사람은 다섯까지
  const partyOf = (m) => (!m || m.solo ? [] : [m.cid].concat((m.with || []).filter((c) => c !== m.cid && C(c))));
  const isGroup = (m) => partyOf(m).length > 1;
  const inMeet = (cid) => !!(G && G.meet && partyOf(G.meet).includes(cid));
  // 고백·스킨십·그림의 대상: 이름표에서 고른 사람, 안 골랐으면 맨 앞 사람
  const targetOf = (m) => (m.to && partyOf(m).includes(m.to) ? m.to : m.cid);
  const namesOf = (list) => list.map((c) => C(c).n).join(', ');
  // 이번 만남이 그 사람 기록의 어디서부터인지 (중간에 낀 사람은 낀 자리부터)
  function meetStartOf(cid) {
    const m = G && G.meet, len = R(cid).log.length;
    if (!m || !partyOf(m).includes(cid)) return len;
    if (m.starts && m.starts[cid] != null) return Math.min(len, m.starts[cid]);
    return m.cid === cid && m.start != null ? Math.min(len, m.start) : len;
  }
  // 기록 한 줄을 여러 사람의 기록에 같이 넣음 (그 자리에 있던 모두가 기억하게)
  const pushTo = (list, e) => list.forEach((c) => R(c).log.push(e));
  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + ((c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b); };
  const iga = (w) => josa(w, '이', '가');
  const eunneun = (w) => josa(w, '은', '는');
  const ro = (w) => { w = String(w || ''); const c = w.charCodeAt(w.length - 1), j = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; return w + (j && j !== 8 ? '으로' : '로'); };
  const ida = (w) => josa(w, '이야', '야');
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ───────── 🕐 시계: 하루 0~1439분. 아침 6~12시 · 낮 12~18시 · 밤 18~24시 · 새벽 0~6시 ───────── */
  const DAY_MIN = 1440, WAKE = 7 * 60;
  const DEF_MIN = 5; // AI가 흐른 시간을 안 적으면 한 차례에 5분
  const slotAt = (min) => (min < 360 ? 3 : min < 720 ? 0 : min < 1080 ? 1 : 2);
  const SLOT_E = ['☀️', '🌤️', '🌙', '🌌'];
  const slotName = (s) => (D.SLOTS && D.SLOTS[s]) || ['아침', '낮', '밤', '새벽'][s] || '';
  function clockOf(min) {
    min = ((Math.round(+min || 0) % DAY_MIN) + DAY_MIN) % DAY_MIN;
    const h = Math.floor(min / 60), mm = min % 60;
    return (h < 6 ? '새벽 ' : h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + String(mm).padStart(2, '0');
  }
  const durText = (min) => { const h = Math.floor(min / 60), mm = min % 60; return (h ? h + '시간' : '') + (h && mm ? ' ' : '') + (mm ? mm + '분' : ''); };
  const nowText = () => G.day + '일째 ' + slotName(G.slot) + ' ' + clockOf(G.min);
  const absNow = () => (G.day - 1) * DAY_MIN + G.min; // 1일째 0시부터 센 분
  const stamp = (place) => '[' + nowText() + ' · ' + ((D.places[place] || {}).n || '') + ']';
  // 「+1시간 30분」「+20분」「2시간 반」→ 분. 숫자가 없으면 null(기본값을 씀), '흐름'은 2시간
  function minsOf(v) {
    const t = String(v || '').replace(/\s+/g, '');
    const d = t.match(/(\d+)일/), h = t.match(/(\d+(?:\.\d+)?)시간(반)?/), mm = t.match(/(\d+)분/);
    if (d || h || mm) return Math.min(16 * 60, Math.round((d ? +d[1] * DAY_MIN : 0) + (h ? +h[1] * 60 + (h[2] ? 30 : 0) : 0) + (mm ? +mm[1] : 0)));
    if (/흐름|흘렀|넘어|지났|다음/.test(t)) return 120;
    return null;
  }

  function relInit(cid) {
    return { aff: (D.START_AFF || {})[cid] || 0, met: 0, last: 0, log: [], sumUpTo: 0, notes: (D.START_NOTES || {})[cid] || '', pins: [], cool: 0, lover: false };
  }
  function newGame() {
    const rel = {};
    ALL().forEach((c) => (rel[c] = relInit(c)));
    return {
      v: 1, id: newId(), created: now(), updated: now(),
      day: 1, slot: 0, min: WAKE, stay: {}, meet: null, rel, rumors: [], lover: null, free: false, finished: false, album: [], self: { log: [] }, snaps: [], tag: '',
      gainDay: {}, dayStart: {}, xdone: {}, ai: { temp: 0.85, len: 'mid', model: '', scenes: true, grok: '' },
    };
  }
  function fix(g) {
    const b = newGame(), rawMin = g && g.min;
    g = Object.assign(b, g || {});
    if (!g.xdone) g.xdone = {};
    ALL().forEach((c) => { g.rel[c] = Object.assign(relInit(c), g.rel[c] || {}); if (!Array.isArray(g.rel[c].log)) g.rel[c].log = []; if (!Array.isArray(g.rel[c].pins)) g.rel[c].pins = []; });
    if (!Array.isArray(g.rumors)) g.rumors = [];
    if (!Array.isArray(g.album)) g.album = [];
    g.ai = Object.assign(b.ai, g.ai || {});
    if (!g.gainDay) g.gainDay = {};
    if (!g.dayStart) g.dayStart = {};
    // 🕐 시계가 없던 저장: 때에 맞춰 시각을 정함 (아침 8시 · 낮 1시 · 밤 7시)
    if (!Number.isFinite(rawMin)) g.min = [480, 780, 1140, 120][g.slot] != null ? [480, 780, 1140, 120][g.slot] : WAKE;
    g.min = Math.max(0, Math.min(DAY_MIN - 1, Math.round(g.min)));
    g.slot = slotAt(g.min);
    if (!g.self || !Array.isArray(g.self.log)) g.self = { log: [] };
    if (!Array.isArray(g.snaps)) g.snaps = [];
    if (!g.stay || typeof g.stay !== 'object') g.stay = {};
    if (g.meet && g.meet.solo) { g.meet.cid = ''; g.meet.with = []; }
    if (g.meet) {
      g.meet.with = (Array.isArray(g.meet.with) ? g.meet.with : []).filter((c) => g.rel[c] && c !== g.meet.cid);
      if (!g.meet.moods) g.meet.moods = {};
      if (!g.meet.gains) g.meet.gains = {};
      if (!g.meet.starts) g.meet.starts = {};
    }
    return g;
  }
  const stageOf = (cid) => D.stageOf(R(cid).aff, R(cid).lover);
  // 행사가 여러 개인 세계 (D.EVENTS): 그날 밤 AI가 설명대로 사건을 펼치고, 마지막 행사가 끝나도 계속돼
  const evMode = () => Array.isArray(D.EVENTS);
  const evToday = () => (evMode() ? D.EVENTS.filter((e) => e.day === G.day) : []);
  const evNext = () => (evMode() ? D.EVENTS.find((e) => e.day >= G.day) || null : null);
  const evLast = () => (evMode() && D.EVENTS.length ? D.EVENTS[D.EVENTS.length - 1].day : 0);
  // 예전 방식(아비스-7, 예전에 만든 세계): 마지막 날 밤엔 모두 축제에 모이고, 끝나면 엔딩
  const festNight = () => !evMode() && !G.free && G.day >= D.DAYS && G.slot === 2;
  function evTag(html) {
    if (!evMode() && G.free) return '';
    if (!evMode()) return G.day >= D.DAYS ? ' · ' + (html ? '<span class="gold-t">' + D.FEST.e + ' ' + esc(D.FEST.short) + ' 날</span>' : D.FEST.e + ' ' + D.FEST.short + ' 날') : (html ? ' <small>· ' + esc(D.FEST.short) + '까지 ' + (D.DAYS - G.day) + '일</small>' : ' · ' + D.FEST.short + '까지 ' + (D.DAYS - G.day) + '일');
    const t = evToday()[0];
    if (t) return ' · ' + (html ? '<span class="gold-t">' + t.e + ' ' + esc(t.n) + ' 날</span>' : t.e + ' ' + t.n + ' 날');
    const n = evNext();
    return n ? (html ? ' <small>· ' + esc(n.n) + '까지 ' + (n.day - G.day) + '일</small>' : ' · ' + n.n + '까지 ' + (n.day - G.day) + '일') : '';
  }
  // 대화 AI에게 알려 줄 행사 이야기
  function evNow() {
    if (!evMode()) return '';
    const t = evToday();
    if (t.length) return G.slot === 2 ? ' 오늘 밤은 ' + t.map((e) => '「' + e.n + '」' + (e.d ? '(' + e.d + ')' : '')).join(', ') + ' 행사 날이야. 이 행사의 사건을 지금 이야기 속에서 자연스럽게 펼쳐 줘.' : ' 오늘 밤에는 ' + t.map((e) => '「' + e.n + '」').join(', ') + ' 행사가 있어.';
    const n = evNext();
    return n ? ' ' + n.n + '까지 ' + (n.day - G.day) + '일 남았어.' : '';
  }
  const timeText = () => G.day + '일째 · ' + slotName(G.slot) + ' ' + clockOf(G.min) + evTag(false);

  /* ───────── 서버 ───────── */
  async function call(path, opts) {
    opts = opts || {};
    const headers = Object.assign({ 'x-pass': encodeURIComponent(pass) }, opts.headers || {});
    let res;
    try { res = await fetch(path, Object.assign({}, opts, { headers })); } catch (e) {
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
  async function errorOf(res) {
    const raw = await res.text().catch(() => '');
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { }
    const msg = (d && (d.error && (d.error.message || d.error) || d.detail || d.message)) || raw.slice(0, 200);
    const detail = typeof msg === 'string' ? msg.replace(/\s+/g, ' ').slice(0, 220) : '';
    if (!res.headers.get('x-upstream')) return new Error(detail || ('서버 오류 (' + res.status + ')'));
    const s = res.status;
    let m;
    if (s === 401) m = '노벨AI 키가 틀렸어. 클라우드플레어 설정의 NOVELAI_KEY를 확인해 줘.';
    else if (s === 402) m = '노벨AI 구독이 끝났거나 결제가 필요해.';
    else if (s === 403) m = '노벨AI에서 막혔어. 구독 등급에서 못 쓰는 모델일 수 있어.';
    else if (s === 404) m = '노벨AI에 그 모델이 없어. 설정에서 모델 칸을 비워 줘.';
    else if (s === 429) m = '노벨AI 쪽에서 너무 자주 불렀대. 잠깐 쉬었다가 다시 해 줘.';
    else if (s >= 500) m = '노벨AI 서버가 잠깐 문제가 있어. 조금 뒤에 다시 해 줘.';
    else m = '노벨AI 오류 (' + s + ')';
    return new Error(m + (detail ? ' — ' + detail : ''));
  }

  /* ───────── 노벨AI(GLM) 답 읽기 (소설 책상과 같은 방식) ───────── */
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
    const res = await fetch('../glm4-tokens.txt?v=1').catch(() => null);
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
  function clean(raw) {
    let t = splitThinking(raw).answer.replace(/\r/g, '').trim();
    const fenced = t.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
    if (fenced) t = fenced[1].trim();
    return t.replace(/\/nothink\s*$/i, '').trim();
  }
  const ctxError = () => Object.assign(new Error('노벨AI 기억 공간이 넘쳤어.'), { code: 'ctx' });

  async function ai(system, user, opt) {
    const temp = opt.temp == null ? +(G ? G.ai.temp : 0.8) : opt.temp;
    const mdl = ((G && G.ai.model) || '').trim() || model;
    const body = { model: mdl, messages: [{ role: 'system', content: system }, { role: 'user', content: user + '\n/nothink' }], max_tokens: Math.min(opt.tok || 700, 2048), temperature: temp, enable_thinking: false, stream: false };
    const res = await call('/api/ai/novelai/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok && res.headers.get('x-upstream')) {
      const t = await res.clone().text().catch(() => '');
      if ([400, 413, 422].includes(res.status) && /context|length|token|too long|exceed|maximum/i.test(t)) throw ctxError();
    }
    if (!res.ok) throw await errorOf(res);
    const r = await readChat(res);
    let text = clean(r.content);
    if (!text && r.reasoning.trim() && r.finish !== 'length') text = clean(r.reasoning);
    if (!text && r.tokenIds.length) {
      const table = await loadTokens();
      const own = r.answerTokens > 0 && r.answerTokens < r.tokenIds.length ? r.tokenIds.slice(-r.answerTokens) : r.tokenIds;
      text = clean(glmDecode(own, table));
    }
    if (!text) throw new Error('노벨AI가 빈 대답을 보냈어' + (r.finish === 'length' ? ' (생각하다 길이를 다 썼어)' : '') + '. 다시 해 줘.');
    return { text, cut: r.finish === 'length' };
  }
  // 기억 공간이 넘치면 줄여서 다시
  async function aiFit(build, opt) {
    for (let attempt = 0; ; attempt++) {
      try { const p = build(); return await ai(p.system, p.user, opt); } catch (e) {
        if (e.code !== 'ctx' || attempt >= 3 || BUDGET <= 4000) throw e.code === 'ctx' ? new Error('노벨AI 기억 공간이 너무 작아. 기억 노트나 고정 메모를 조금 줄여 줘.') : e;
        BUDGET = Math.max(4000, Math.floor(BUDGET * 0.6));
        try { localStorage.setItem('ab_budget', String(BUDGET)); } catch (x) { }
        K.toast('노벨AI 기억 공간이 생각보다 작아서 ' + BUDGET.toLocaleString('ko-KR') + '자로 줄였어', '', 3500);
      }
    }
  }

  /* ───────── 대화 기록 → 글 ───────── */
  function lineOf(cid, e) {
    const n = C(cid).n;
    if (e.r === 'sys') return e.t;
    if (e.r === 'me') { const t = e.t.trim(), to = e.to && C(e.to) ? '(' + C(e.to).n + '에게)' : ''; return /^\*[^*]+\*$/.test(t) ? ME() + '(행동)' + to + ': ' + t.slice(1, -1) : ME() + to + ': ' + t; }
    if (e.r === 'act') return '(' + e.t + ')';
    if (e.r === 'npc') return (e.who && C(e.who) ? C(e.who).n : n) + ': ' + e.t; // 단체 대화에서는 말한 사람 이름으로
    return '';
  }
  const textOf = (cid, list) => list.map((e) => lineOf(cid, e)).filter(Boolean).join('\n');

  /* ───────── 기억 3겹 ───────── */
  async function summarizePart(cid, text) {
    const n = C(cid).n;
    const sys = '너는 연애 시뮬레이션 게임의 기록 담당이야. 요청한 정리만 하고, 다른 말은 하지 마. 한국어로만 써.';
    const user = '아래는 ' + ME() + '(플레이어)' + josa(ME(), '과', '와').slice(ME().length) + ' ' + n + iga(n).slice(n.length) + ' 나눈 대화 기록이야. 다른 사람의 말이 섞여 있으면 그 사람도 그 자리에 같이 있었던 거야(누가 한 말인지 헷갈리지 마). 앞으로 ' + n + iga(n).slice(n.length) + ' 기억해야 할 것만 정리해 줘.\n' +
      '- 있었던 일과 나눈 이야기를 날짜 순서대로\n- ' + ME() + '에 대해 알게 된 것(좋아하는 것, 사정, 말버릇), 둘 사이 감정 변화, 약속, 비밀, 선물\n' +
      "- '- [N일째] '로 시작하는 짧은 문장 목록으로, 500자 안으로\n- 기록에 없는 건 지어내지 마\n\n[대화 기록]\n" + text;
    const r = await ai(sys, user, { tok: 900, temp: 0.3 });
    return r.text.split('\n').map((l) => l.trim()).filter((l) => l && !/^\[?(정리|요약)/.test(l)).map((l) => (l.startsWith('-') ? l : '- ' + l)).join('\n');
  }
  async function compressNotes(cid, limit) {
    const n = C(cid).n;
    const sys = '너는 연애 시뮬레이션 게임의 기록 담당이야. 요청한 정리만 하고, 다른 말은 하지 마. 한국어로만 써.';
    const user = '아래는 ' + n + iga(n).slice(n.length) + ' ' + josa(ME(), '과', '와') + ' 있었던 일을 적은 기억 노트야. 앞으로의 대화에 꼭 필요한 것만 남겨서 ' + limit + "자 안으로 다시 정리해 줘. 날짜 순서, 감정 변화, 약속, 비밀, 선물은 남겨. '- [N일째] '로 시작하는 목록으로.\n\n[기억 노트]\n" + R(cid).notes;
    const r = await ai(sys, user, { tok: 1400, temp: 0.3 });
    return r.text.trim();
  }
  // 요약 안 한 대화가 길어지면 앞부분을 기억 노트로 접는다 (force면 최근 몫만 남기고 다 접는다)
  async function ensureMemory(cid, force) {
    const r = R(cid);
    let folded = false;
    for (let guard = 0; guard < 6; guard++) {
      const rest = r.log.slice(r.sumUpTo);
      const len = textOf(cid, rest).length;
      if (!force && len <= RECENT_MAX) break;
      if (len <= RECENT_KEEP + 300) break;
      // 뒤에서부터 RECENT_KEEP만큼 남기고 그 앞을 접는다 (지금 만남은 안 접음)
      let keep = 0, k = r.log.length;
      const meetStart = meetStartOf(cid);
      while (k > r.sumUpTo && (keep < RECENT_KEEP || k > meetStart)) { k--; keep += lineOf(cid, r.log[k]).length + 1; }
      if (k <= r.sumUpTo + 2) break;
      setBusy(true, '🧠 ' + C(cid).n + '의 기억 노트 정리하는 중…');
      const text = await summarizePart(cid, textOf(cid, r.log.slice(r.sumUpTo, k)));
      r.notes = r.notes ? r.notes.replace(/\s+$/, '') + '\n' + text : text;
      r.sumUpTo = k;
      folded = true;
      if (r.notes.length > NOTES_MAX) { setBusy(true, '🧠 기억 노트를 다시 압축하는 중…'); r.notes = await compressNotes(cid, Math.floor(NOTES_MAX * 0.55)); }
      touch();
    }
    return folded;
  }

  /* ───────── 프롬프트 ───────── */
  function moodGuide(cid) {
    return C(cid).moods.split('').map((m) => m + ' ' + D.MOOD[m]).join(' / ');
  }
  // 🕐 이번 차례에 흐른 시간
  function timeLine() {
    return '시간: (이번 차례 동안 실제로 흐른 시간을 「+10분」「+2시간」처럼. 지금은 ' + clockOf(G.min) + '. 말을 몇 마디 주고받은 한 차례는 +3~10분, 같이 밥을 먹으면 +1~2시간, 어디 다녀오면 걸린 만큼, 잠들면 깰 때까지(보통 +6~8시간))';
  }
  // 새벽에 자기 방에서 자다가 맞은 사람
  function sleepText(list) {
    const m = G.meet;
    const zz = (list || []).filter((c) => m && m.sleep && m.sleep[c]);
    if (!zz.length) return '';
    const zn = namesOf(zz);
    return ' ' + zn + eunneun(zn).slice(zn.length) + ' ' + iga(ME()) + ' 찾아왔을 때 자기 방에서 자고 있었어. 깼는지, 아직 자는지는 [최근 대화]를 따라가. 갑자기 깨우면 놀라거나 졸려하거나 투덜댈 수 있어(성격과 관계에 맞게).';
  }
  // 같은 방에서 자고 있는 다른 사람 (이야기 상대가 아닌 룸메)
  function mateText(party) {
    const m = G.meet;
    if (!m || G.slot !== 3) return '';
    const P = D.places[m.place] || {};
    if (!(P.bed || m.place === 'room')) return '';
    const zz = ALL().filter((c) => !party.includes(c) && whereIs(c) === m.place);
    if (!zz.length) return '';
    const zn = namesOf(zz);
    return ' 같은 방에서 ' + zn + '도 자고 있어.';
  }
  const sleepGreet = (n, cid) => (cid && bedOf(cid) === 'room' && G.meet && G.meet.place === 'room' ? iga(ME()) + ' 새벽에 같이 쓰는 방으로 들어왔어. ' + n + eunneun(n).slice(n.length) + ' 자고 있어서 ' + iga(ME()) + " 온 걸 아직 몰라. 고요한 새벽 분위기와 방 안 모습만 나레이션으로 그려. " + n + eunneun(n).slice(n.length) + " 자는 중이라 대사: 줄에는 '없음'이라고 써도 돼(잠꼬대는 괜찮아). 표정은 n. " + ME() + '의 행동은 지어내지 마.' : iga(ME()) + ' 새벽에 ' + n + '의 방 앞에 왔어. ' + n + eunneun(n).slice(n.length) + ' 방 안에서 자고 있어서 ' + iga(ME()) + " 온 걸 아직 몰라. 고요한 새벽 분위기와 방 안팎의 모습만 나레이션으로 그려. " + n + eunneun(n).slice(n.length) + " 자는 중이라 대사: 줄에는 '없음'이라고 써도 돼(잠꼬대는 괜찮아). 표정은 n. " + ME() + '의 행동은 지어내지 마.');
  function outFmt(cid, mode) {
    const n = C(cid).n, hello = mode === 'greet' || mode === 'join';
    return [
      '[출력 형식] 아래 줄들만, 이 순서로 써. 줄마다 맨 앞에 「표정:」「대사:」 같은 이름표를 꼭 붙여. 값만 쓰면 안 돼. 다른 말·제목·설명은 쓰지 마.',
      '표정: (' + moodGuide(cid) + ' 중 하나의 글자)',
      narrOf() === 'low' ? '행동: (' + n + '의 행동·표정·분위기를 3인칭으로 ' + (lenOf() === LEN.short ? '짧게' : '한두 문장으로 생생하게') + '. 없으면 이 줄은 빼)'
        : '나레이션: (3인칭 소설 문단. 분위기와 ' + n + '의 몸짓·표정·속마음을 문단마다 2~4문장으로. 문단이 여러 개면 문단마다 「나레이션:」을 붙여)',
      '대사: (' + n + iga(n).slice(n.length) + ' 하는 말. 따옴표 없이)',
      narrOf() === 'low' ? '(행동:과 대사:는 필요하면 번갈아 여러 번 써도 돼. 합쳐서 ' + lenOf().lines + '줄 안으로)' : '(나레이션:과 대사:는 번갈아 여러 번 써. 길이는 위 규칙대로)',
      '호감도: ' + (hello ? '0 (인사 차례라 0으로 써)' : mode === 'cont' ? '0 (이야기만 이어 가는 차례라 0으로 써)' : '(이번 ' + ME() + '의 말·행동에 대한 ' + n + '의 마음 변화. -5~+5 정수와 괄호 속 짧은 이유. 예: +1 (같이 웃어 줘서))'),
      '추천: (' + iga(ME()) + ' 할 말이나 행동 3개를 한 줄에 | 로 나눠서. 행동은 *' + josa(n, '을', '를') + ' 꼭 안아 준다*처럼 별표로. ' + n + '의 입장으로 쓰지 마. 각각 25자 안, 서로 다르게)',
      "고정: (새로 생긴 약속·고백·첫 경험·중요한 비밀이 있을 때만 한 줄로. 없으면 '없음')",
      "소문: (" + D.HOME + " 사람들이 알 만한 눈에 띄는 일이 있을 때만 한 줄로. 없으면 '없음')",
      sceneOn() && !hello ? "장면: (뽀뽀·포옹·손잡기처럼 표정 그림만으로는 못 보여 줄 특별한 순간이 이번 차례에 일어났을 때만, 그 장면을 한 줄로. 아주 드물게. 평범한 대화면 '없음')" : '',
      !hello ? '장소: (이번 차례에 ' + n + josa(n, '과', '와').slice(n.length) + ' ' + iga(ME()) + ' 함께 다른 곳으로 옮겨 갔을 때만, 도착한 곳 이름을 아래 목록에서 그대로 하나. 옮기지 않았거나 ' + n + iga(n).slice(n.length) + " 따라가지 않으면 '그대로'." + MOVE_NOTE + ' 목록: ' + movePlaces().map((id) => D.places[id].n).join(', ') + ')' : '',
      !hello ? timeLine() : '',
      joinLine(G.meet, mode),
      "끝: (" + n + iga(n).slice(n.length) + " 이 자리를 떠나거나 대화를 끝내면 '예', 아니면 '아니')",
    ].filter(Boolean).join('\n');
  }
  function buildPrompt(cid, mode, extra) {
    if (isX(cid)) return buildXPrompt(cid, mode);
    const c = C(cid), r = R(cid), stg = stageOf(cid), P = D.places[G.meet ? G.meet.place : 'room'];
    const blocks = [];
    blocks.push(worldBlock());
    blocks.push('[인물: ' + c.n + ']\n' + c.sheet);
    const next = D.STAGES[stg + 1] && stg < 4 && !r.lover ? ' (다음 단계 「' + D.STAGES[stg + 1].n + '」까지 ' + Math.max(0, D.STAGES[stg + 1].min - r.aff) + ')' : '';
    let rel = '호감도 ' + r.aff + ' · 단계: ' + D.STAGES[stg].n + (stg === 4 && !r.lover ? '(고백 전)' : '') + next + ' · 만난 횟수 ' + r.met + '번';
    const att = stg === 4 && !r.lover ? '아직 사귀자는 말은 안 했지만 서로 마음이 아주 깊어. 연인처럼 다정하고, 스킨십도 좋아서 받아 줘.' : D.STAGES[stg].g;
    rel += '\n지금 단계에서의 태도: ' + att + '\n' + josa(ME(), '을', '를') + ' 부르는 말: ' + c.call;
    if (G.lover && G.lover !== cid) rel += '\n(' + eunneun(ME()) + ' 지금 ' + C(G.lover).n + iga(C(G.lover).n).slice(C(G.lover).n.length) + '랑 사귀는 중이야. ' + c.n + eunneun(c.n).slice(c.n.length) + ' 그걸 알아.)';
    blocks.push('[관계]\n' + rel);
    const lv = loveText(cid, stg), mlv = meLoveText(cid, stg);
    if (lv) blocks.push(lv);
    if (mlv) blocks.push(mlv);
    let nowTxt = nowText() + ' · ' + P.n + ' (' + P.d + ').';
    if (G.meet && G.meet.place === 'festival') nowTxt += ' 오늘은 「' + D.FEST.n + '」 날 밤이야. ' + D.FEST.night;
    if (G.meet && G.meet.place === 'room') nowTxt += bedOf(cid) === 'room' ? ' ' + c.n + eunneun(c.n).slice(c.n.length) + ' ' + josa(ME(), '과', '와') + ' 이 방을 같이 써.' : ' ' + c.n + iga(c.n).slice(c.n.length) + ' ' + ME() + '의 방에 찾아왔어.';
    nowTxt += mateText([cid]);
    nowTxt += sleepText([cid]);
    nowTxt += evNow();
    blocks.push('[지금]\n' + nowTxt);
    const ew = G.meet ? elsewhereText(G.meet) : '';
    if (ew) blocks.push('[이 이야기에 끼지 않은 사람들이 지금 있는 곳]\n' + ew);
    if (r.pins.length) blocks.push('[고정 메모] (절대 잊지 마)\n' + r.pins.map((p) => '- ' + p.t).join('\n'));
    if (r.notes.trim()) blocks.push('[기억 노트] (예전에 있었던 일)\n' + r.notes.trim());
    if (r.inner && r.inner.own && r.inner.t) blocks.push('[' + c.n + '의 속마음] (지금 ' + c.n + iga(c.n).slice(c.n.length) + ' 속으로 이렇게 생각하고 있어. 말과 행동에 자연스럽게 묻어나게 하되, 한 번에 다 털어놓지는 마)\n' + r.inner.t);
    const rum = G.rumors.slice(-RUMORS_SHOW);
    if (rum.length) blocks.push('[' + D.HOME + ' 소문] (' + D.HOME + ' 사람들이 다 아는 일. 마음이 있다면 질투하거나 신경 써도 돼)\n' + rum.map((x) => '- [' + x.d + '일째] ' + x.t).join('\n'));
    // 해야 할 일
    let task;
    const n = c.n;
    const sleeping = !!(G.meet && G.meet.sleep && G.meet.sleep[cid]), visit = mode === 'join' && G.meet && G.meet.joinKind === 'visit';
    const back = mode === 'join' && G.meet && G.meet.joinKind === 'back';
    if ((mode === 'greet' || (mode === 'join' && !visit && !back)) && sleeping) task = sleepGreet(n, cid);
    else if (back) task = n + iga(n).slice(n.length) + ' 방금 ' + P.n + (G.slot === 3 && bedOf(cid) === G.meet.place ? '에 자러 들어왔어' : '에 돌아왔어') + '(일정대로 이곳에 올 때가 됐어. 바로 앞 나레이션엔 안 나왔어). ' + iga(ME()) + ' 혼자 있던 걸 보고 자연스럽게 먼저 말을 걸어.';
    else if (visit) task = n + iga(n).slice(n.length) + ' 방금 ' + iga(ME()) + ' 혼자 있던 ' + P.n + '에 찾아왔어(바로 앞 나레이션 참고). 찾아온 이유를 자연스럽게 말하며 먼저 말을 걸어.';
    else if ((mode === 'greet' || mode === 'join') && G.meet && G.meet.place === 'room' && bedOf(cid) === 'room') task = iga(ME()) + ' 방금 같이 쓰는 방에 들어왔어. ' + n + iga(n).slice(n.length) + ' ' + josa(ME(), '을', '를') + ' 알아보고 하던 일과 기분에 맞게 먼저 반응해.';
    else if (mode === 'greet' || mode === 'join') task = G.meet && G.meet.place === 'room' ? n + iga(n).slice(n.length) + ' ' + ME() + '의 방에 막 찾아왔어. 찾아온 이유를 자연스럽게 말하며 먼저 말을 걸어.' : iga(ME()) + ' 방금 ' + P.n + '에 왔어. ' + n + iga(n).slice(n.length) + ' ' + josa(ME(), '을', '를') + ' 알아보고 지금 하던 일과 기분에 맞게 먼저 반응해.';
    else if (mode === 'confess') task = iga(ME()) + ' 방금 ' + n + '에게 진심으로 고백했어. ' + (extra.ok ? n + eunneun(n).slice(n.length) + ' 이 고백을 받아들여. 오랫동안 쌓인 마음이 터지는 순간처럼, 설레고 따뜻하게. 결과는 바꾸지 마.' : n + eunneun(n).slice(n.length) + ' 아직 마음의 준비가 안 돼서 이번 고백은 정중하게 미뤄. ' + iga(ME()) + ' 싫은 건 아니라는 게 느껴지게, 하지만 분명히. 결과는 바꾸지 마.') + ' 고정: 줄에 이 고백을 꼭 적어.';
    else if (mode === 'last') task = iga(ME()) + ' 방금 한 말·행동에 반응하되, 이제 ' + n + iga(n).slice(n.length) + ' 가 봐야 할 시간이야. 아쉬움을 담아 자연스럽게 대화를 마무리해. 끝: 예.';
    else if (mode === 'cont') task = eunneun(ME()) + ' 이번 차례엔 아무 말도 하지 않고 가만히 있어. 이야기를 이어서 진행해: ' + n + '의 행동·말과 주변 상황을 나레이션으로 한 걸음 더 펼쳐 줘(새 화제, 작은 사건, 분위기 변화 같은 것). 앞에서 한 말·행동은 되풀이하지 마. ' + ME() + '의 대사·행동은 지어내지 마.';
    else task = iga(ME()) + ' 방금 한 말·행동에 이어서 ' + josa(n, '으로서', '로서') + ' 반응해.';
    const tail = '[이번 차례]\n' + task + '\n\n' + outFmt(cid, mode);
    return finish(cid, blocks, tail, SYS(cid));
  }
  // 최근 대화: 남는 자리만큼, 뒤에서부터
  function finish(cid, blocks, tail, sys) {
    const r = R(cid);
    const fixed = blocks.join('\n\n').length + tail.length + sys.length + 200;
    const room = Math.max(1500, BUDGET - fixed);
    const rest = r.log.slice(r.sumUpTo);
    const lines = [];
    let used = 0;
    for (let i = rest.length - 1; i >= 0; i--) {
      const l = lineOf(cid, rest[i]);
      if (!l) continue;
      if (used + l.length + 1 > room) { lines.unshift('(…더 앞의 대화는 기억 노트에…)'); break; }
      lines.unshift(l);
      used += l.length + 1;
    }
    blocks.push('[최근 대화]\n' + (lines.length ? lines.join('\n') : '(아직 없음)'));
    blocks.push(tail);
    return { system: sys, user: blocks.join('\n\n') };
  }
  function outFmtX(cid) {
    const n = C(cid).n, ga = iga(n).slice(n.length);
    return [
      '[출력 형식] 아래 줄들만, 이 순서로 써. 줄마다 맨 앞에 「표정:」「대사:」 같은 이름표를 꼭 붙여. 값만 쓰면 안 돼. 다른 말·제목·설명은 쓰지 마.',
      '표정: (' + moodGuide(cid) + ' 중 하나의 글자)',
      '행동: (' + n + '의 행동을 3인칭으로 짧게. 없으면 이 줄은 빼)',
      '대사: (' + n + ga + ' 하는 말. 따옴표 없이)',
      '추천: (' + iga(ME()) + ' 할 말 3개를 한 줄에 | 로 나눠서. ' + n + '의 입장으로 쓰지 마. 각각 25자 안. 하나는 ' + D.LI.map((l) => C(l).n).join('·') + ' 중 누군가에 대해 묻는 말로)',
      "소문: (새로 퍼뜨릴 만한 눈에 띄는 일이 있을 때만 한 줄로. 없으면 '없음')",
      "끝: (" + n + ga + " 수다를 끝내면 '예', 아니면 '아니')",
    ].join('\n');
  }
  function buildXPrompt(cid, mode) {
    const c = C(cid), r = R(cid), n = c.n, ga = iga(n).slice(n.length), P = D.places[G.meet ? G.meet.place : 'lounge'];
    const blocks = [];
    blocks.push(worldBlock());
    blocks.push('[인물: ' + n + ']\n' + c.sheet);
    const know = D.LI.map((l) => {
      const L = C(l), rr = R(l);
      return '- ' + L.n + ' (' + L.sp + ', ' + L.role + '): ' + L.know + ' / 요즘 ' + ME() + '에 대한 마음: ' + D.HEART[Math.min(D.stageOf(rr.aff, rr.lover), rr.lover ? 4 : 3)] + (c === D.extras.sera ? ' (세라의 분석: 호감도 약 ' + Math.round(rr.aff / 5) * 5 + '%)' : '') + ' / 보통 있는 곳: 아침 ' + D.places[L.at[0]].n + ', 낮 ' + D.places[L.at[1]].n + ', 밤 ' + D.places[L.at[2]].n;
    }).join('\n');
    blocks.push('[네가 아는 것] (' + iga(ME()) + ' 물으면 힌트로 조금씩만)\n' + know);
    let nowTxt = nowText() + ' · ' + P.n + ' (' + P.d + ').' + sleepText([cid]) + ' 이번 수다에서 ' + iga(ME()) + ' 말한 횟수: ' + (G.meet ? G.meet.talk : 0) + '/' + D.XTALK_MAX + '.';
    if (G.lover) nowTxt += ' ' + eunneun(ME()) + ' 지금 ' + C(G.lover).n + josa(C(G.lover).n, '과', '와').slice(C(G.lover).n.length) + ' 사귀는 중이야.';
    if (evMode()) nowTxt += evNow();
    else if (!G.free && G.day < D.DAYS) nowTxt += ' ' + D.FEST.n + '까지 ' + (D.DAYS - G.day) + '일 남았어.';
    blocks.push('[지금]\n' + nowTxt);
    if (r.pins.length) blocks.push('[고정 메모] (절대 잊지 마)\n' + r.pins.map((p) => '- ' + p.t).join('\n'));
    if (r.notes.trim()) blocks.push('[기억 노트] (예전에 있었던 일)\n' + r.notes.trim());
    const rum = G.rumors.slice(-RUMORS_SHOW);
    if (rum.length) blocks.push('[' + D.HOME + ' 소문]\n' + rum.map((x) => '- [' + x.d + '일째] ' + x.t).join('\n'));
    let task;
    if ((mode === 'greet' || mode === 'join') && G.meet && G.meet.sleep && G.meet.sleep[cid]) task = sleepGreet(n, cid);
    else if (mode === 'greet' || mode === 'join') task = iga(ME()) + ' 방금 ' + P.n + '에 왔어. ' + n + ga + ' 하던 일을 하면서 먼저 말을 걸어.';
    else if (mode === 'last') task = iga(ME()) + ' 방금 한 말에 대답하고, 이제 하던 일로 돌아가야 해서 수다를 마무리해. 끝: 예.';
    else task = iga(ME()) + ' 방금 한 말·행동에 이어서 ' + josa(n, '으로서', '로서') + ' 대답해.';
    return finish(cid, blocks, '[이번 차례]\n' + task + '\n\n' + outFmtX(cid), XSYS());
  }

  /* ───────── 👥 단체 대화 프롬프트 ───────── */
  function GSYS(party) {
    const lis = party.filter((c) => !isX(c)), xs = party.filter(isX);
    const anyClose = lis.some((c) => R(c).lover || R(c).aff >= loveAff());
    const xn = namesOf(xs);
    return M([
      '너는 연애 시뮬레이션 게임 「' + D.TITLE + '」에서 지금 한자리에 모인 인물들을 함께 연기하는 작가야.',
      '- 반드시 자연스러운 한국어로만 써. 영어·한자·일본어를 섞지 마.',
      '- [인물]로 적힌 ' + namesOf(party) + '만 연기해. {나}(플레이어)의 대사·생각·행동은 절대 지어내지 마. 이 자리에 없는 사람은 이야기 속에서 언급만 해.',
      '- 모든 등장인물과 {나}는 성인이야.',
      '- 인물마다 성격·말투·관계를 그대로 지켜서 서로 다르게 들리게 해. 인물들끼리도 말을 주고받아: 맞장구치고, 놀리고, 끼어들고, 서로에게 묻기도 해. {나}하고만 한 명씩 번갈아 말하는 것처럼 쓰지 마.',
      '- 한 차례에 모두가 다 말할 필요는 없어. 보통 1~3명이 말하고, 나머지는 나레이션 속 몸짓·표정으로만 보여도 돼. 한 사람이 혼자 다 말하지 않게, 차례가 지나면서 고루 나오게 해.',
      '- {나가} 누구에게 한 말·행동인지 살펴서 그 인물이 먼저 받아. 다른 인물은 그걸 보고 자기 성격과 {나}에 대한 마음대로 반응해 (마음이 있는 인물은 질투하거나 서운해하거나 모른 척할 수 있어).',
      '- 인물마다 적힌 고정 메모·기억 노트는 그 인물에게 실제로 있었던 일이야. 잊거나 어긋나게 말하지 마. 한 인물만 아는 일을 다른 인물이 이미 아는 것처럼 쓰지 마.',
      '- {나가} *별표* 안에 쓴 건 {나}의 행동이야. 그 행동에 몸짓과 말로 반응해.',
      '- 별표가 없어도 인물을 이름으로 가리키며 \'~한다\', \'~해 줘\'로 끝나는 문장은 {나}의 대사가 아니라 행동 설명이야.',
      '- 인물마다 자기 관계 단계에 맞게 반응해. 아직 가깝지 않은 인물은 스킨십이나 고백이 오면 당황하거나 선을 그어.' + (anyClose ? ' 연인 단계인 인물은 {나}의 스킨십을 무서워하거나 거부하지 않고, 좋아서 기꺼이 받아들여 (다른 사람들 앞이라 부끄러워할 수는 있어).' : ''),
      xs.length ? '- ' + xn + eunneun(xn).slice(xn.length) + ' 조연이야. 연애 상대가 아니니 설렘 연출 없이, 자기 성격대로 수다에 끼어.' : '',
      lenRule(),
      '- 여러 사람이 있는 자리라 대사는 인물마다 한 번에 1~2마디씩, 다 합쳐서 위 분량 안으로.',
      lis.length ? '- 호감도는 연애 상대마다 따로, 냉정하게 매겨. 평범한 대화는 0이나 +1, 마음을 움직인 말·행동만 +2~+3, +4~+5는 아주 드문 큰 순간이야. 무례하거나, 같은 칭찬을 되풀이하거나, 관계에 비해 너무 앞서 가면 -1~-5. {나가} 다른 사람에게만 다정해서 서운한 인물은 0이나 -1~-2도 돼.' + (anyClose ? ' 연인 단계인 인물은 자기에게 온 스킨십 때문에 깎지는 마.' : '') : '',
      '- 정해진 형식 말고는 아무것도 쓰지 마.',
    ].filter(Boolean).join('\n'));
  }
  // 지금 이 자리에 없지만 찾아와 낄 수 있는 사람들 (조연 수다·행사 밤에는 없음)
  function joinables(m) {
    if (!m || m.x || m.place === 'festival' || festNight()) return [];
    const p = partyOf(m);
    return ALL().filter((c) => !p.includes(c) && whereIs(c) && D.places[whereIs(c)]);
  }
  function elsewhereText(m) {
    return joinables(m).map((c) => C(c).n + '(' + (isX(c) ? '조연 · ' : '') + (whereIs(c) === m.place ? (G.slot === 3 ? '같은 방에서 자는 중' : '같은 ' + D.places[m.place].n + ' 안, 조금 떨어진 곳') : D.places[whereIs(c)].n) + ')').join(', ');
  }
  // 「합류:」 줄: 자리에 없던 사람이 찾아와 끼는 경우 (인사·고백 차례엔 없음)
  function joinLine(m, mode) {
    if (mode === 'greet' || mode === 'join' || mode === 'confess' || mode === 'last') return '';
    const js = joinables(m);
    if (!js.length || partyOf(m).length >= PARTY_MAX) return '';
    return "합류: (이번 차례에 이 자리에 없던 사람이 찾아와 이야기에 끼었을 때만 그 사람 이름. " + iga(ME()) + " 그 사람을 부르거나 데려왔을 때, 또는 그 사람이 올 만한 뚜렷한 까닭이 있을 때만이야. 아주 드물게. 그럴 땐 그 사람이 나타나는 모습까지만 쓰고 그 사람의 대사는 쓰지 마(다음 차례부터 같이 이야기해). 없으면 '없음'. 올 수 있는 사람: " + namesOf(js) + ')';
  }
  const MOVE_NOTE = ' 옮겨 간 곳에 다른 사람이 있으면 그 사람이 거기 있는 모습까지만 쓰고 그 사람의 대사는 쓰지 마(다음 차례부터 같이 이야기해).';
  function outFmtG(party, mode) {
    const m = G.meet, lis = party.filter((c) => !isX(c)), low = narrOf() === 'low';
    const a = C(party[0]), an = a.n, am = a.moods.includes('h') ? 'h' : a.moods[0];
    const bn = C(party[1]).n;
    const zero = mode === 'greet' || mode === 'cont' || mode === 'join';
    const same = party.every((c) => C(c).moods === a.moods);
    const nar = low ? '행동:' : '나레이션:';
    return [
      '[출력 형식] 아래 줄들만, 이 순서로 써. 줄마다 맨 앞에 이름표를 꼭 붙여. 값만 쓰면 안 돼. 다른 말·제목·설명은 쓰지 마.',
      low ? '행동: (인물들의 행동·표정·분위기를 3인칭으로 ' + (lenOf() === LEN.short ? '짧게' : '한두 문장으로 생생하게') + '. 없으면 이 줄은 빼)'
        : '나레이션: (3인칭 소설 문단. 분위기와 인물들의 몸짓·표정·속마음을 문단마다 2~4문장으로. 문단이 여러 개면 문단마다 「나레이션:」을 붙여)',
      '이름(표정 글자): (그 인물이 하는 말. 따옴표 없이. 줄 맨 앞은 꼭 말하는 인물의 이름이야. 예: ' + an + '(' + am + '): 어, 왔어?)',
      '(' + nar + '과 인물 대사 줄은 번갈아 여러 번 써. 대사 줄의 이름은 ' + namesOf(party) + '만 쓸 수 있어. 길이는 위 규칙대로)',
      '(표정 글자 — ' + (same ? moodGuide(party[0]) : party.map((c) => C(c).n + ': ' + moodGuide(c)).join(' ‖ ')) + ')',
      '표정: (이번 차례가 끝났을 때 자리에 있는 모든 인물의 표정을 「이름 글자」로, | 로 나눠서. 말하지 않은 인물도 써. 예: ' + an + ' ' + am + ' | ' + bn + ' n)',
      lis.length ? '호감도: ' + (zero ? lis.map((c) => C(c).n + ' 0').join(' | ') + ' (' + (mode === 'cont' ? '이야기만 이어 가는' : '인사') + ' 차례라 모두 0으로 써)'
        : '(연애 상대 ' + namesOf(lis) + ' 각각, 이번 ' + ME() + '의 말·행동에 대한 마음 변화를 「이름 숫자 (짧은 이유)」로, | 로 나눠서. 숫자는 -5~+5 정수. 예: ' + C(lis[0]).n + ' +1 (같이 웃어 줘서)' + (lis[1] ? ' | ' + C(lis[1]).n + ' 0' : '') + ')') : '',
      '추천: (' + iga(ME()) + ' 할 말이나 행동 3개를 한 줄에 | 로 나눠서. 행동은 *' + josa(an, '을', '를') + ' 꼭 안아 준다*처럼 별표로. 누구에게 하는 건지 알 수 있게 이름을 넣어도 돼. 인물의 입장으로 쓰지 마. 각각 25자 안, 서로 다르게)',
      "고정: (새로 생긴 약속·고백·첫 경험·중요한 비밀이 있을 때만 한 줄로. 누구와의 일인지 이름을 넣어. 없으면 '없음')",
      "소문: (" + D.HOME + " 사람들이 알 만한 눈에 띄는 일이 있을 때만 한 줄로. 없으면 '없음')",
      sceneOn() && mode !== 'greet' && mode !== 'join' && lis.length ? "장면: (뽀뽀·포옹·손잡기처럼 표정 그림만으로는 못 보여 줄 특별한 순간이 이번 차례에 일어났을 때만, 누구와의 순간인지 이름을 넣어 한 줄로. 아주 드물게. 평범한 대화면 '없음')" : '',
      mode !== 'greet' && mode !== 'join' ? '장소: (이번 차례에 이 자리의 사람들이 ' + josa(ME(), '과', '와') + " 함께 다른 곳으로 옮겨 갔을 때만, 도착한 곳 이름을 아래 목록에서 그대로 하나. 옮기지 않았으면 '그대로'." + MOVE_NOTE + ' 목록: ' + movePlaces().map((id) => D.places[id].n).join(', ') + ')' : '',
      mode !== 'greet' && mode !== 'join' ? timeLine() : '',
      joinLine(m, mode),
      mode !== 'greet' && mode !== 'join' ? "떠남: (이번 차례에 이 자리를 떠난 인물이 있을 때만 그 이름. 일이 있거나, 토라졌거나, 자리를 비켜 줄 때처럼 까닭이 있을 때만이야. 없으면 '없음')" : '',
      "끝: (모두 흩어지거나 이 자리의 이야기가 완전히 끝나면 '예', 아니면 '아니')",
    ].filter(Boolean).join('\n');
  }
  const clipTail = (t, cap) => { t = String(t || '').trim(); return t.length > cap ? '…' + t.slice(-cap).replace(/^[^\n]*\n/, '') : t; };
  const clipHead = (t, cap) => { t = String(t || '').trim(); return t.length > cap ? t.slice(0, cap) + '…' : t; };
  // extra: { ok 고백이 받아들여지는지, to 이번 말·행동이 향한 사람, newc 방금 옮겨 온 곳에 있던 사람들 }
  function buildGroupPrompt(party, mode, extra) {
    extra = extra || {};
    const m = G.meet, P = D.places[m.place], n = party.length;
    const lis = party.filter((c) => !isX(c));
    const blocks = [worldBlock()];
    // 사람이 많을수록 한 사람 몫의 기억을 줄여서 기억 공간(BUDGET)에 맞춤
    const base = String(D.WORLD || '').length + party.reduce((s, c) => s + String(C(c).sheet || '').length, 0) + 2800;
    const cap = Math.max(160, Math.min(Math.floor(2400 / n), Math.floor(Math.max(0, BUDGET * 0.62 - base) / n)));
    party.forEach((cid) => {
      const c = C(cid), r = R(cid), x = isX(cid), L = [];
      L.push('[인물: ' + c.n + '] (' + (x ? '조연 · 연애 상대 아님' : '연애 상대') + ')');
      L.push(c.sheet);
      if (!x) {
        const stg = stageOf(cid);
        const att = stg === 4 && !r.lover ? '아직 사귀자는 말은 안 했지만 서로 마음이 아주 깊어. 연인처럼 다정하고, 스킨십도 좋아서 받아 줘.' : D.STAGES[stg].g;
        L.push('관계: 호감도 ' + r.aff + ' · 단계: ' + D.STAGES[stg].n + (stg === 4 && !r.lover ? '(고백 전)' : '') + (r.lover ? ' · ' + ME() + '의 연인' : '') + ' · 만난 횟수 ' + r.met + '번 · ' + josa(ME(), '을', '를') + ' 부르는 말: ' + c.call);
        L.push('지금 단계에서의 태도: ' + att);
        const lv = loveOf(cid);
        if (lv && stg >= 2) L.push('연애·스킨십할 때 모습(' + (stg >= 4 ? '이 모습대로' : stg === 3 ? '꽤 드러나기 시작' : '아주 살짝만 비침') + '): ' + clipHead(lv, cap));
      }
      if (r.pins.length) L.push('고정 메모(절대 잊지 마): ' + r.pins.slice(-Math.max(3, Math.floor(14 / n))).map((p) => p.t).join(' / '));
      if (r.notes.trim()) L.push('기억 노트(예전에 있었던 일):\n' + clipTail(r.notes, cap));
      if (r.inner && r.inner.own && r.inner.t) L.push('속마음(말과 행동에 자연스럽게 묻어나게, 한 번에 다 털어놓지는 마): ' + clipHead(r.inner.t, cap));
      // 이 자리에 끼기 전에 따로 나눈 최근 이야기 (맨 앞 사람 것은 [최근 대화]에 이어져 있음)
      if (cid !== m.cid) {
        const prev = textOf(cid, r.log.slice(r.sumUpTo, meetStartOf(cid)));
        if (prev.trim()) L.push('얼마 전 ' + josa(ME(), '과', '와') + ' 따로 나눈 이야기(이 자리의 다른 사람은 몰라):\n' + clipTail(prev, cap));
      }
      blocks.push(L.join('\n'));
    });
    const ml = meLoveOf();
    if (ml && lis.some((c) => stageOf(c) >= 2)) blocks.push('[연애·스킨십할 때 ' + ME() + '] (가까운 인물은 이미 알아. 자연스럽게 맞춰 줘)\n' + clipHead(ml, 600));
    let nowTxt = nowText() + ' · ' + P.n + ' (' + P.d + '). 지금 이 자리에 있는 사람: ' + ME() + ', ' + namesOf(party) + '.';
    nowTxt += sleepText(party) + mateText(party);
    if (G.lover) nowTxt += ' ' + eunneun(ME()) + ' 지금 ' + C(G.lover).n + josa(C(G.lover).n, '과', '와').slice(C(G.lover).n.length) + ' 사귀는 중이고, 모두 그걸 알아.';
    nowTxt += evNow();
    blocks.push('[지금]\n' + nowTxt);
    const ew = elsewhereText(m);
    if (ew) blocks.push('[이 이야기에 끼지 않은 사람들이 지금 있는 곳]\n' + ew);
    const rum = G.rumors.slice(-RUMORS_SHOW);
    if (rum.length) blocks.push('[' + D.HOME + ' 소문] (' + D.HOME + ' 사람들이 다 아는 일. 마음이 있다면 질투하거나 신경 써도 돼)\n' + rum.map((x) => '- [' + x.d + '일째] ' + x.t).join('\n'));
    const all = namesOf(party);
    let task;
    if (mode === 'greet' && m.sleep && party.every((c) => m.sleep[c])) task = iga(ME()) + ' 새벽에 ' + P.n + ' 앞에 왔어. ' + all + eunneun(all).slice(all.length) + ' 방 안에서 자고 있어서 ' + iga(ME()) + ' 온 걸 아직 몰라. 고요한 새벽 분위기와 방 안팎의 모습만 나레이션으로 그려. 다들 자는 중이라 대사 줄은 안 써도 돼(잠꼬대는 괜찮아). 표정은 모두 n. ' + ME() + '의 행동은 지어내지 마.';
    else if (mode === 'greet') task = iga(ME()) + ' 방금 ' + P.n + '에 왔어. 거기 있던 ' + all + iga(all).slice(all.length) + ' 저마다 하던 일과 기분에 맞게 ' + josa(ME(), '을', '를') + ' 알아보고 반응해. 서로 나누던 이야기가 있었다면 자연스럽게 이어 가도 돼.';
    else if (mode === 'join' && m.joinKind === 'back') task = namesOf(party) + iga(C(party[party.length - 1]).n).slice(C(party[party.length - 1]).n.length) + ' 방금 ' + P.n + (G.slot === 3 ? '에 자러 들어왔어' : '에 돌아왔어') + '(일정대로 이곳에 올 때가 됐어. 바로 앞 나레이션엔 안 나왔어). ' + iga(ME()) + ' 혼자 있던 걸 보고 저마다 자연스럽게 먼저 말을 걸어.';
    else if (mode === 'join' && m.joinKind === 'visit') task = namesOf(party) + iga(C(party[party.length - 1]).n).slice(C(party[party.length - 1]).n.length) + ' 방금 ' + iga(ME()) + ' 혼자 있던 ' + P.n + '에 찾아왔어(바로 앞 나레이션 참고). 저마다 찾아온 이유와 기분에 맞게 먼저 말을 걸어.';
    else if (mode === 'join' && !party.some((c) => !(extra.newc || []).includes(c))) task = iga(ME()) + ' 방금 ' + P.n + '에 들어왔어. 거기 있던 ' + all + iga(all).slice(all.length) + ' 저마다 하던 일과 기분에 맞게 ' + josa(ME(), '을', '를') + ' 알아보고 반응해.';
    else if (mode === 'join') {
      const nc = (extra.newc || []).filter((c) => party.includes(c)), old = party.filter((c) => !nc.includes(c));
      const ncn = namesOf(nc), oldn = namesOf(old);
      task = josa(ME(), '과', '와') + ' ' + oldn + iga(oldn).slice(oldn.length) + ' 방금 ' + P.n + '에 들어왔어. 거기 있던 ' + ncn + iga(ncn).slice(ncn.length) + ' 하던 일과 기분에 맞게 알아보고 반응해. ' + oldn + '도 자연스럽게 섞여서, 이제 다 같이 이야기하는 자리가 돼. ' + ME() + '의 대사·행동은 지어내지 마.';
    } else if (mode === 'confess') {
      const t = C(extra.to).n, others = namesOf(party.filter((c) => c !== extra.to));
      task = iga(ME()) + ' 방금 모두가 보는 앞에서 ' + t + '에게 진심으로 고백했어. ' + (extra.ok ? t + eunneun(t).slice(t.length) + ' 이 고백을 받아들여. 오랫동안 쌓인 마음이 터지는 순간처럼, 설레고 따뜻하게.' : t + eunneun(t).slice(t.length) + ' 아직 마음의 준비가 안 돼서 이번 고백은 정중하게 미뤄. ' + iga(ME()) + ' 싫은 건 아니라는 게 느껴지게, 하지만 분명히.') + ' 결과는 바꾸지 마. ' + others + eunneun(others).slice(others.length) + ' 그걸 지켜보고 저마다 성격과 마음대로 반응해 (' + ME() + '에게 마음이 있던 인물은 놀라거나 서운해하거나 질투할 수 있어). 고정: 줄에 이 고백을 꼭 적어.';
    } else if (mode === 'cont') task = eunneun(ME()) + ' 이번 차례엔 아무 말도 하지 않고 가만히 있어. 이야기를 이어서 진행해: 인물들끼리 주고받는 말과 행동, 주변 상황을 한 걸음 더 펼쳐 줘(새 화제, 작은 사건, 분위기 변화 같은 것). 앞에서 한 말·행동은 되풀이하지 마. ' + ME() + '의 대사·행동은 지어내지 마.';
    else {
      const t = extra.to && party.includes(extra.to) ? C(extra.to).n : '';
      task = iga(ME()) + ' 방금 한 말·행동에 이어서 반응해. ' + (t ? '이번 말·행동은 ' + t + '에게 한 거야. ' + t + iga(t).slice(t.length) + ' 먼저, 중심이 되어 받고, 다른 사람은 그걸 보고 짧게 끼어들거나 표정·몸짓으로 반응해.' : '누구에게 한 말인지 뚜렷하지 않으면 가장 어울리는 인물이 먼저 받아.');
    }
    return finish(m.cid, blocks, '[이번 차례]\n' + task + '\n\n' + outFmtG(party, mode), GSYS(party));
  }

  /* ───────── 답 해석 ───────── */
  const KEYS = { 표정: 'mood', 행동: 'act', 나레이션: 'act', 서술: 'act', 대사: 'line', 호감도: 'aff', 추천: 'sugg', 고정: 'pin', 소문: 'rumor', 장면: 'scene', 장소: 'move', 시간: 'time', 합류: 'join', 떠남: 'leave', 끝: 'end' };
  const NONE = /^(없음|없다|없어|none|null|-|x|n\/a|\(없음\)|아니|아니오|no)\.?$/i;
  const NONE_LINE = /^(없음|none|null|-|n\/a|\(없음\))\.?$/i;
  function unq(s) { return s.trim().replace(/^["“”'‘’「『]+|["“”'‘’」』]+$/g, '').trim(); }
  // 이름표를 빼먹고 값만 순서대로 쓴 꼬리('+1 (이유)' 줄부터) → 이름표를 붙여서 읽음
  const LABEL_RE = /^[-*•\s]*\**\s*(표정|행동|나레이션|서술|대사|호감도|추천|고정|소문|장면|장소|시간|합류|떠남|끝)\s*\**\s*[:：]/;
  const DELTA_RE = /^(?:[+\-−–]\s*\d{1,2}|\d{1,2}(?=\s*[(（])|0)\s*(?:[(（][^)）]*[)）])?\s*[.。]?$/;
  function relabel(text) {
    const lines = String(text || '').split('\n').map((l) => l.trim());
    if (lines.some((l) => /^[-*•\s]*\**\s*호감도\s*\**\s*[:：]/.test(l))) return text;
    const i = lines.findIndex((l) => DELTA_RE.test(l));
    if (i < 0) return text;
    const rest = ['고정', '소문'].concat(sceneOn() ? ['장면'] : []).concat(['합류']);
    const out = lines.slice(0, i), sugg = [];
    let ri = 0, end = '', time = '';
    out.push('호감도: ' + lines[i]);
    for (const l of lines.slice(i + 1)) {
      if (!l) continue;
      if (LABEL_RE.test(l)) { out.push(l); continue; }
      if (/[|｜]/.test(l) || /^[*"“'‘]/.test(l)) { sugg.push(l); continue; }
      if (/^(그대로|흐름|흘렀음?|흘렀어|넘어감|다음 때|\+?\s*\d+\s*(분|시간)(\s*\d+\s*분)?)\s*[.!。]?$/.test(l)) { time = '시간: ' + l; continue; }
      if (placeIdOf(l, true)) { out.push('장소: ' + l); continue; }
      if (/^(예|네|응|아니|아니요|아니오|아뇨|yes|no)\s*[.!。]?$/i.test(l)) { end = '끝: ' + l; continue; }
      if (ri < rest.length) out.push(rest[ri++] + ': ' + l);
    }
    if (sugg.length) out.push('추천: ' + sugg.join(' | '));
    if (time) out.push(time);
    if (end) out.push(end);
    return out.join('\n');
  }
  // 글 속에 나온 인물 이름 → 인물 id들 (긴 이름부터 맞춰 봄)
  function namesIn(v, list) {
    let t = String(v || '');
    const out = [];
    list.map((c) => [C(c).n, c]).filter((x) => x[0]).sort((a, b) => b[0].length - a[0].length).forEach((x) => {
      if (t.includes(x[0])) { out.push(x[1]); t = t.split(x[0]).join(' '); }
    });
    return out;
  }
  const rxEsc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // opt.group = 지금 자리에 있는 사람들(둘 이상)이면 단체 형식으로 읽음: 「이름(표정): 말」 줄, 사람별 호감도
  function parseReply(text, cid, opt) {
    const grp = opt && opt.group && opt.group.length > 1 ? opt.group : null, solo = !!(opt && opt.solo);
    if (!grp && !solo) text = relabel(text);
    const out = { mood: '', parts: [], delta: 0, why: '', sugg: [], pin: '', rumor: '', scene: '', move: '', stay: false, time: false, mins: null, end: false, keyed: false, join: [], leave: [], moods: {}, deltas: {}, spoke: [] };
    const meRe = new RegExp('^' + ME().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:：(]');
    const byName = grp ? grp.map((c) => [C(c).n, c]).filter((x) => x[0]).sort((a, b) => b[0].length - a[0].length) : [];
    const idOf = (nm) => { const f = byName.find((x) => x[0].toLowerCase() === String(nm).toLowerCase()); return f ? f[1] : ''; };
    // 「루카(h): 말」「루카: 말」「대사: 루카: 말」「대사(루카): 말」「루카 | h | 말」
    const spRe = grp ? new RegExp('^[-*•\\s]*\\**\\s*(?:대사\\s*[:：(（]?\\s*)?[\\[「]?\\s*(' + byName.map((x) => rxEsc(x[0])).join('|') + ')\\s*[\\]」]?\\s*[)）]?\\s*\\**\\s*(?:[(\\[（]\\s*([a-z])\\s*[)\\]）])?\\s*\\**\\s*[:：|｜]\\s*(.*)$', 'i') : null;
    const affIn = (v) => {
      let hit = false;
      byName.forEach((x) => {
        const g = v.match(new RegExp(rxEsc(x[0]) + '\\s*[:：=]?\\s*([+\\-−–]?\\s*\\d+)\\s*(?:점)?\\s*(?:[(（]([^)）]*)[)）])?'));
        if (!g || out.deltas[x[1]]) return;
        hit = true;
        out.deltas[x[1]] = { d: Math.max(-5, Math.min(5, parseInt(g[1].replace(/[−–]/, '-').replace(/\s/g, ''), 10) || 0)), why: (g[2] || '').trim() };
      });
      return hit;
    };
    const moodsIn = (v) => {
      let hit = false;
      v.split(/[|｜,，/]/).forEach((seg) => {
        const who = namesIn(seg, grp)[0];
        if (!who) return;
        const g = seg.replace(C(who).n, ' ').match(/(?:^|[^a-z])([a-z])(?:[^a-z]|$)/i);
        if (g) { out.moods[who] = g[1].toLowerCase(); hit = true; }
      });
      return hit;
    };
    let last = null, blank = false, cur = '';
    for (const raw of text.split('\n')) {
      let l = raw.trim();
      if (!l) { blank = true; continue; }
      const gap = blank;
      blank = false;
      const sp = spRe && l.match(spRe);
      if (sp) {
        const who = idOf(sp[1]);
        let md = (sp[2] || '').toLowerCase(), v = sp[3].trim();
        // 호감도를 줄마다 「이름: +1 (이유)」로 쓴 경우
        if (last === 'aff' && /^[+\-−–]?\s*\d+\s*(?:점)?\s*(?:[(（].*)?$/.test(v)) { affIn(C(who).n + ' ' + v); continue; }
        if (last === 'mood' && /^[(\[（]?\s*[a-z]\s*[)\]）]?[.。]?$/i.test(v)) { out.moods[who] = v.replace(/[^a-z]/gi, '').toLowerCase(); continue; }
        const g2 = v.match(/^(?:[(\[（]\s*([a-z])\s*[)\]）]|([a-z])\s*[|｜])\s*(.*)$/i);
        if (g2) { md = (g2[1] || g2[2]).toLowerCase(); v = g2[3].trim(); }
        out.keyed = true;
        last = 'line';
        if (md) out.moods[who] = md;
        if (v && !NONE_LINE.test(v)) {
          out.parts.push({ r: 'npc', t: unq(v), who });
          if (!out.spoke.includes(who)) out.spoke.push(who);
          cur = who;
        }
        continue;
      }
      const m = l.match(/^[-*•\s]*\**\s*(표정|행동|나레이션|서술|대사|호감도|추천|고정|소문|장면|장소|시간|합류|떠남|끝)\s*\**\s*[:：]\s*(.*)$/);
      if (m) {
        out.keyed = true;
        const k = KEYS[m[1]], v = m[2].trim();
        last = k;
        if (k === 'mood') { if (grp) { if (!moodsIn(v)) { const g = v.match(/^[(\[（]?\s*([a-z])\s*[)\]）]?[.。]?$/i); if (g) out.mood = g[1].toLowerCase(); } } else { const g = v.match(/[a-z]/i); out.mood = g ? g[0].toLowerCase() : ''; } }
        else if (k === 'act') { if (v && !NONE_LINE.test(v)) out.parts.push({ r: 'act', t: v.replace(/^\(|\)$/g, '').trim() }); }
        else if (k === 'line') {
          if (/^[(\[]?[a-z][)\]]?$/i.test(unq(v))) { if (!out.mood) out.mood = unq(v).replace(/[^a-z]/gi, '').toLowerCase(); }
          else if (v && !NONE_LINE.test(v)) {
            if (grp) { const who = cur || (opt && opt.to) || cid; out.parts.push({ r: 'npc', t: unq(v), who }); if (!out.spoke.includes(who)) out.spoke.push(who); cur = who; }
            else if (solo) out.parts.push({ r: 'act', t: '“' + unq(v) + '”' });
            else out.parts.push({ r: 'npc', t: unq(v) });
          }
        }
        else if (k === 'aff') {
          if (grp && affIn(v)) { /* 사람별로 읽음 */ }
          else { const g = v.match(/([+\-−–]?\s*\d+)/); if (g) out.delta = parseInt(g[1].replace(/[−–]/, '-').replace(/\s/g, ''), 10) || 0; const w = v.match(/\(([^)]*)\)/); out.why = w ? w[1].trim() : v.replace(/^[+\-−–]?\s*\d+\s*/, '').trim(); }
        }
        else if (k === 'sugg') out.sugg = suggOf(v).slice(0, 3);
        else if (k === 'pin') { if (v && !NONE.test(v)) out.pin = v.replace(/^\(|\)$/g, '').trim(); }
        else if (k === 'rumor') { if (v && !NONE.test(v)) out.rumor = v.replace(/^\(|\)$/g, '').trim(); }
        else if (k === 'scene') { if (v && !NONE.test(v)) out.scene = v.replace(/^\(|\)$/g, '').trim().slice(0, 160); }
        else if (k === 'move') { const w = v.replace(/^\(|\)$/g, '').trim(); if (!w || NONE.test(w) || /^(그대로|안\s*옮|이동\s*없|같은\s*곳|여기)/.test(w)) out.stay = true; else out.move = w.slice(0, 40); }
        else if (k === 'time') { out.mins = /그대로|안\s*흘|안\s*흐|안\s*넘/.test(v) && !/\d/.test(v) ? null : minsOf(v); out.time = out.mins > 0; }
        else if (k === 'join') { if (v && !NONE.test(v.replace(/^\(|\)$/g, '').trim())) out.join = namesIn(v, ALL()); }
        else if (k === 'leave') { if (v && !NONE.test(v.replace(/^\(|\)$/g, '').trim())) out.leave = namesIn(v, grp || [cid]); }
        else if (k === 'end') out.end = /^(예|네|응|yes|true|o)/i.test(v);
        continue;
      }
      if (/^\(?없음\)?[.。]?$/.test(l)) continue; // 빈 칸 표시('없음')는 말풍선에 안 넣음
      // 이름표 없이 표정 글자만 온 줄("b", "(b)", "표정 b")은 표정으로 쓰고 말풍선에는 안 넣음
      const lone = l.replace(/^[-*•\s]+/, '').replace(/^표정\s*/, '').match(/^[(\[（]?\s*([a-z])\s*[)\]）]?[.。]?$/i);
      if (lone) { if (!out.mood) out.mood = lone[1].toLowerCase(); continue; }
      if (meRe.test(l)) { last = null; continue; } // 플레이어 대사를 지어내면 버린다
      if (last === 'sugg') { if (out.sugg.length < 3) out.sugg = out.sugg.concat(suggOf(l)).slice(0, 3); continue; } // 추천이 여러 줄로 오면
      if (grp && last === 'aff') { affIn(l); continue; } // 호감도를 사람마다 한 줄씩 쓴 경우
      if (grp && last === 'mood') { moodsIn(l); continue; }
      if (grp && /^[^\s:：()（）*"“]{1,12}\s*[:：]\s*\S/.test(l)) { out.parts.push({ r: 'act', t: l }); last = 'act'; continue; } // 자리에 없는 사람 이름으로 쓴 줄은 누구 말에도 붙이지 않고 나레이션으로
      if (last === 'act' && gap && out.parts.length) { out.parts.push({ r: 'act', t: l }); continue; } // 빈 줄 뒤는 새 문단
      if ((last === 'line' || last === 'act') && out.parts.length) { out.parts[out.parts.length - 1].t += ' ' + l; continue; }
      if (!out.keyed || last === null) {
        // 형식 없이 온 글: 괄호·별표는 행동, 나머지는 대사 (단체에선 누가 한 말인지 모르니 나레이션으로)
        const n = C(cid) ? C(cid).n : '';
        if (n) l = l.replace(new RegExp('^' + n + '\\s*[:：]\\s*'), '');
        if (/^[(*]/.test(l)) out.parts.push({ r: 'act', t: l.replace(/^[(*]+|[)*]+$/g, '').trim() });
        else if (grp || solo) out.parts.push({ r: 'act', t: l });
        else out.parts.push({ r: 'npc', t: unq(l) });
      }
    }
    out.parts = out.parts.filter((p) => p.t);
    out.delta = Math.max(-5, Math.min(5, out.delta));
    const fixMood = (c, md) => { const ms = C(c).moods; if (!ms.includes(md)) md = { z: 'n', x: 'h', a: 'w', w: 'o', o: 'h' }[md] || 'n'; return ms.includes(md) ? md : 'n'; };
    if (grp) {
      Object.keys(out.moods).forEach((c) => (out.moods[c] = fixMood(c, out.moods[c])));
      // 이름 없이 숫자 하나만 온 호감도는 이번 말이 향한 사람 몫
      if (!Object.keys(out.deltas).length && out.delta) { const t = (opt && opt.to) || cid; out.deltas[t] = { d: out.delta, why: out.why }; }
      out.mood = out.moods[cid] || fixMood(cid, out.mood);
    } else if (!solo) out.mood = fixMood(cid, out.mood);
    if (out.sugg.length < 2) out.sugg = solo ? SOLO_SUGG() : defaultSugg(cid);
    return out;
  }
  // 추천 줄 나누기: | 가 기본, 없으면 ' / '
  function suggOf(v) {
    const parts = /[|｜]/.test(v) ? v.split(/\s*[|｜]\s*/) : v.split(/\s+\/\s+/);
    return parts.map((x) => x.trim().replace(/^["“]([^"”]{1,40})["”]\s*(하고|라고|며|면서)\s.*$/, '$1')).map((x) => unq(x.replace(/^[-*•·\s]*\d*[.)]?\s*(?=\S)/, (m) => (/\*/.test(m) ? '*' : '')))).map((x) => x.trim()).filter((x) => x && x !== '*' && !NONE.test(x));
  }
  function defaultSugg(cid) {
    const n = C(cid).n;
    return ['오늘 뭐 하고 있었어?', '*' + josa(n, '을', '를') + ' 가만히 바라본다*', '같이 좀 있어도 돼?'];
  }

  /* ───────── 대화 중 장소 옮기기 ───────── */
  // 대화하다가 옮겨 갈 수 있는 곳 (행사 장소는 행사 밤에만)
  function movePlaces() { return Object.keys(D.places).filter((id) => (id !== 'festival' || festNight()) && !D.places[id].hide); }
  const pnorm = (s) => String(s || '').replace(/[\s()（）「」『』"'“”‘’.,!?~·:：*]/g, '').toLowerCase();
  // 장소 이름(또는 id) → id. exact면 거의 같은 이름만
  function placeIdOf(v, exact) {
    const t = pnorm(v);
    if (!t) return '';
    const me = pnorm(ME());
    if (/^(내|제|나의|우리)방(으로|로|에)?$/.test(t) || (me && t.replace(/(으로|로|에)$/, '') === me + '의방')) return D.places.room ? 'room' : '';
    let best = '', bl = 0;
    movePlaces().forEach((id) => {
      const n = pnorm(D.places[id].n);
      if (!n) return;
      if (t === n || t === id.toLowerCase() || t.replace(/(으로|로|에)$/, '') === n) { best = id; bl = 999; return; }
      if (exact || bl >= 999) return;
      if (n.length >= 2 && t.includes(n) && n.length > bl) { best = id; bl = n.length; }
    });
    return best;
  }
  // AI가 장소 줄을 빠뜨렸을 때: 내 말·행동에 '○○(으)로 간다/이동한다' 같은 게 있으면 그곳으로
  const MOVE_VERB = '(?:같이|함께|다시|얼른|천천히|슬쩍|먼저|둘이|손잡고|\\s)*(?:나|들어|올라|내려|뛰어|걸어|돌아|따라|데리고\\s*)?\\s*(?:이동|가|간|갈|데려|옮|향)';
  function moveIn(text) {
    const t = String(text || '');
    if (!t) return '';
    let best = '', bl = 0;
    movePlaces().forEach((id) => {
      const n = D.places[id].n;
      if (!n || n.length < 2) return;
      const esc2 = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const names = id === 'room' ? [n, '내\\s*방', '나의\\s*방', '우리\\s*방', esc2(ME()) + '의\\s*방'] : [esc2(n)];
      names.forEach((nm) => {
        const re = new RegExp((id === 'room' && nm !== n ? nm : nm.replace(/\s+/g, '\\s*')) + '\\s*(?:으로|로|에|쪽으로)\\s*' + MOVE_VERB);
        if (re.test(t) && n.length > bl) { best = id; bl = n.length; }
      });
    });
    return best;
  }
  function setBg() {
    const m = G && G.meet;
    if (!m || !D.places[m.place]) return;
    const u = 'url(' + img(D.places[m.place].bg) + ')';
    if ($('#sBg').style.backgroundImage !== u) $('#sBg').style.backgroundImage = u;
  }

  /* ───────── 시간·일정 ───────── */
  function whereIs(cid) {
    if (festNight()) return isX(cid) ? null : 'festival';
    // 📍 방금 같이 있던 곳에 다음 때까지 머물러
    const sy = G.stay && G.stay[cid];
    if (sy && absNow() < sy.until && D.places[sy.p] && !D.places[sy.p].hide) return sy.p;
    if (G.slot === 3) return bedOf(cid); // 🌌 새벽엔 다들 자기 방에서 자
    const c = C(cid);
    if (isX(cid)) return c.at[G.slot] || null;
    const roll = hash(G.id + ':' + cid + ':' + G.day + ':' + G.slot) % 100;
    return roll < 22 ? c.alt[G.slot] : c.at[G.slot];
  }
  function peopleAt(place) { return D.LI.filter((c) => whereIs(c) === place); }
  function xAt(place) { return D.XLI.filter((c) => whereIs(c) === place); }
  const xKey = (cid) => G.day + ':' + G.slot + ':' + cid;
  const xDone = (cid) => !!(G.xdone && G.xdone[xKey(cid)]);
  function startDay() {
    G.slotTalk = 0;
    G.gainDay = {};
    G.xdone = {};
    G.dayStart = {};
    D.LI.forEach((c) => (G.dayStart[c] = R(c).aff));
  }
  function decay() {
    // 사흘 넘게 안 만나면 하루에 1씩 식는다 (연인은 2일부터 서운해함)
    const lost = [];
    D.LI.forEach((c) => {
      const r = R(c);
      const gap = G.day - (r.last || 0);
      const lim = r.lover ? 2 : 3;
      if (r.met > 0 && gap > lim && r.aff > 0) { r.aff = Math.max(0, r.aff - 1); lost.push(c); }
    });
    return lost;
  }
  /* ───────── 🕐 시간이 흐름 · 하루가 넘어감 ───────── */
  // 대화 중 한 줄 남기기 (혼자 있을 땐 내 기록에)
  function putMeet(e) {
    const m = G && G.meet;
    if (!m) return;
    if (m.solo) selfLog().push(e);
    else pushTo(partyOf(m), e);
  }
  // 시계를 mins분 앞으로. put이 있으면(대화 중) 그 자리 기록에 알림을 남김. 자정을 넘기면 다음 날
  function passTime(mins, put, m) {
    mins = Math.max(0, Math.min(3 * DAY_MIN, Math.round(+mins || 0))); // AI가 적은 시간은 minsOf에서 16시간까지로 자름
    const out = { mins, days: [], slotChanged: false };
    if (!mins) return out;
    const s0 = G.slot;
    let t = G.min + mins;
    while (t >= DAY_MIN) {
      t -= DAY_MIN;
      G.min = 0;
      G.slot = 3;
      const info = rollDay();
      out.days.push(info);
      if (put) put({ r: 'note', k: 'time', t: '📅 ' + G.day + '일째가 됐어' + dayLine(info) });
      if (info.fin) {
        G.finPending = true;
        if (m) m.ended = true;
        if (put) put({ r: 'note', k: 'time', t: D.FEST.e + ' ' + D.FEST.n + iga(D.FEST.n).slice(D.FEST.n.length) + ' 끝났어. 🚪 자리 뜨기를 누르면 엔딩이야' });
      }
      if (info.askEnd) { G.endPending = true; if (put) put({ r: 'note', k: 'time', t: '🎬 마지막 행사까지 끝났어. 🚪 자리를 뜨면 엔딩을 볼지 물어볼게' }); }
    }
    G.min = t;
    const ns = slotAt(t);
    out.slotChanged = ns !== s0 || out.days.length > 0;
    G.slot = ns;
    if (out.slotChanged) { G.slotTalk = 0; if (m) { m.gain = 0; m.gains = {}; } }
    if (put && m) {
      if (out.slotChanged) {
        put({ r: 'sys', t: stamp(m.place) });
        put({ r: 'note', k: 'time', t: '🕐 ' + (mins >= 60 ? durText(mins) + ' 흘러 ' : '') + iga(slotName(ns)) + ' 됐어 · ' + clockOf(t) });
        if (ns === 2 && evMode() && evToday().length) put({ r: 'note', k: 'time', t: evToday().map((e) => e.e + ' 오늘 밤은 「' + e.n + '」!').join(' ') });
      } else if (mins >= 60) put({ r: 'note', k: 'time', t: '🕐 ' + durText(mins) + ' 흘렀어 · ' + clockOf(t) });
    }
    return out;
  }
  // 어제 호감도 변화·서운함·오늘 행사 한 줄
  function dayLine(info) {
    const ch = info.sum.filter((x) => x[1]).map((x) => C(x[0]).n + (x[1] > 0 ? ' ❤️+' : ' 💔') + x[1]);
    const evs = evMode() ? evToday().map((e) => '「' + e.n + '」') : !G.free && G.day === D.DAYS ? ['「' + D.FEST.n + '」'] : [];
    return (ch.length ? ' · 어제 ' + ch.join(', ') : '') + (info.lost.length ? ' · 한동안 못 본 ' + namesOf(info.lost) + ' 조금 서운해해 (❤️ -1)' : '') + (evs.length ? ' · 오늘 밤은 ' + evs.join(', ') + '!' : '');
  }
  // 하루가 넘어감 (대화 중이든 지도에서 건너뛰든): 서운함, 하루 기록 초기화, 하루 저장점
  function rollDay() {
    const ended = G.day;
    const sum = D.LI.map((c) => [c, R(c).aff - (G.dayStart[c] == null ? R(c).aff : G.dayStart[c])]);
    G.day++;
    const lost = decay();
    const fin = !evMode() && !G.free && ended >= D.DAYS; // 축제 날이 끝나면 엔딩
    const askEnd = !fin && evMode() && !G.endAsked && D.EVENTS.length > 0 && ended >= evLast();
    if (askEnd) G.endAsked = true;
    startDay();
    snapDay();
    return { ended, sum, lost, fin, askEnd };
  }
  // 지도에서 하루가 넘어갔을 때 보여 주는 하루 정리
  function dayModal(info) {
    if (info.fin) { flush(); return finale(); }
    const rows = info.sum.map(([c, d]) => '<div class="drow"><img src="' + img(c + '_' + (d > 0 ? 'h' : d < 0 ? 's' : 'n')) + '" alt=""><b>' + C(c).n + '</b><span class="stg">' + D.STAGES[stageOf(c)].n + '</span><span class="dv ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '❤️ +' + d : d < 0 ? '💔 ' + d : '·') + '</span><span class="av">' + R(c).aff + '</span></div>').join('');
    const lost = info.lost;
    const lostTxt = lost.length ? '<p class="hint">한동안 못 본 ' + lost.map((c) => C(c).n).join('·') + iga(C(lost[lost.length - 1]).n).slice(C(lost[lost.length - 1]).n.length) + ' 조금 서운해해. (❤️ -1)</p>' : '';
    const evs = evMode() ? evToday() : [];
    const fest = evs.length ? evs.map((e) => '<p class="gold-t"><b>' + e.e + ' 오늘 밤은 「' + esc(e.n) + '」!</b> ' + esc(e.d || '') + '</p>').join('')
      : info.askEnd ? '<p class="gold-t"><b>마지막 행사까지 끝났어.</b> 엔딩을 볼 수도 있고, 이대로 계속 지낼 수도 있어. (엔딩은 나중에 ⚙️ 설정에서도 볼 수 있어)</p>'
      : !evMode() && !G.free && G.day === D.DAYS ? '<p class="gold-t"><b>' + D.FEST.e + ' 오늘 밤은 「' + esc(D.FEST.n) + '」 날이야!</b> 밤에 같이 갈 사람을 골라 봐. ' + esc(D.FEST.short) + '에서 하는 고백은 더 잘 받아들여져.</p>' : '';
    const box = K.modal('<h2>🌙 ' + info.ended + '일째 끝</h2><div class="drows">' + rows + '</div>' + lostTxt + fest + '<div class="mbtns">' + (info.askEnd ? '<button class="btn" data-a="end">📖 엔딩 보기</button>' : '') + '<button class="btn main" data-a="go">' + SLOT_E[G.slot] + ' ' + G.day + '일째 ' + clockOf(G.min) + (info.askEnd ? ' (계속하기)' : '') + '</button></div>', { box: 'small dayend' });
    box.querySelector('[data-a=go]').onclick = () => { K.closeModal(); showMap(); };
    const eb = box.querySelector('[data-a=end]');
    if (eb) eb.onclick = () => { K.closeModal(); G.endPending = false; flush(); finale(); };
    G.endPending = false;
    flush();
  }
  // 지도에서 시간 건너뛰기 (target: 오늘 0시부터 센 분, 1440을 넘으면 다음 날)
  function skipTo(target) {
    if (busy) return;
    const mins = target - G.min;
    if (mins <= 0) return showMap();
    G.meet = null;
    const info = passTime(mins, null, null);
    touch();
    if (info.days.length) return dayModal(info.days[info.days.length - 1]);
    showMap();
    K.toast(SLOT_E[G.slot] + ' ' + iga(slotName(G.slot)) + ' 됐어 · ' + clockOf(G.min), 'gold', 2200);
  }
  const nextSlotAt = () => [720, 1080, DAY_MIN, 360][G.slot]; // 다음 때가 시작하는 시각 (밤 다음은 자정)
  function sleepSkip() {
    if (busy) return;
    // 밤에 자려고 하면 마음이 있는 사람이 찾아올 때가 있다 (하루에 한 번)
    if (G.slot === 2 && G.visitDay !== G.day) {
      const cands = D.LI.filter((c) => R(c).aff >= 45 || R(c).lover);
      const roll = hash(G.id + ':visit:' + G.day) % 100;
      if (cands.length && roll < 35) {
        G.visitDay = G.day;
        const c = cands.sort((a, b) => R(b).aff - R(a).aff)[roll % Math.min(2, cands.length)];
        K.toast('똑똑… 누가 방문을 두드려', 'gold', 2200);
        return meet(c, 'room');
      }
    }
    skipTo(G.min < 360 ? WAKE : DAY_MIN + WAKE);
  }
  // 엔딩을 볼지 (마지막 행사가 대화 중에 끝났을 때, 자리를 뜨면서)
  function endAsk() {
    const box = K.modal('<h2>🎬 마지막 행사까지 끝났어</h2><p class="mtext">엔딩을 볼 수도 있고, 이대로 계속 지낼 수도 있어. (엔딩은 나중에 ⚙️ 설정에서도 볼 수 있어)</p><div class="mbtns"><button class="btn" data-a="end">📖 엔딩 보기</button><button class="btn main" data-a="go">계속 지내기</button></div>', { box: 'small' });
    box.querySelector('[data-a=go]').onclick = () => { K.closeModal(); showMap(); };
    box.querySelector('[data-a=end]').onclick = () => { K.closeModal(); flush(); finale(); };
  }
  // 차례를 되돌릴 때 쓰는 시계 모습
  const clockSnap = () => ({ day: G.day, min: G.min, slot: G.slot, slotTalk: G.slotTalk || 0, gainDay: Object.assign({}, G.gainDay), dayStart: Object.assign({}, G.dayStart), xdone: Object.assign({}, G.xdone), aff: Object.fromEntries(D.LI.map((c) => [c, R(c).aff])), endAsked: !!G.endAsked, fin: !!G.finPending, endP: !!G.endPending });
  function clockRestore(k) {
    if (k.day !== G.day) {
      D.LI.forEach((c) => { if (k.aff && k.aff[c] != null) R(c).aff = k.aff[c]; }); // 하루가 넘어가며 식은 호감도도 되돌림
      G.snaps = (G.snaps || []).filter((s) => s.d <= k.day);
    }
    G.day = k.day;
    G.min = k.min;
    G.slot = k.slot;
    G.slotTalk = k.slotTalk;
    G.gainDay = Object.assign({}, k.gainDay);
    G.dayStart = Object.assign({}, k.dayStart);
    G.xdone = Object.assign({}, k.xdone);
    G.endAsked = k.endAsked;
    G.finPending = k.fin;
    G.endPending = k.endP;
  }
  // ⏰ 시간 고치기: 시계만 바뀌고 호감도·기억은 그대로
  function setClock(day, min) {
    const d0 = G.day, m0 = G.min;
    day = Math.max(1, Math.min(999, Math.round(day)));
    min = Math.max(0, Math.min(DAY_MIN - 1, Math.round(min)));
    if (day !== G.day) { G.day = day; startDay(); G.snaps = (G.snaps || []).filter((s) => s.d < day); snapDay(); }
    G.min = min;
    G.slot = slotAt(min);
    G.finPending = false;
    G.stay = {};
    if (G.meet && (d0 !== day || m0 !== min)) {
      putMeet({ r: 'sys', t: stamp(G.meet.place) });
      putMeet({ r: 'note', k: 'time', t: '⏰ 시간을 ' + day + '일째 ' + clockOf(min) + '로 바꿨어' });
    }
    touch();
  }
  function timeModal() {
    if (busy || !G) return;
    const hh = String(Math.floor(G.min / 60)).padStart(2, '0'), mm = String(G.min % 60).padStart(2, '0');
    const box = K.modal('<h2>⏰ 시간 고치기</h2><label class="line">날짜 <span><input id="tDay" type="number" min="1" max="999" inputmode="numeric" value="' + G.day + '"> 일째</span></label><label class="line">시각 <input id="tTime" type="time" value="' + hh + ':' + mm + '"></label>' +
      '<div class="tq">' + [[7, '☀️ 아침 7시'], [12, '🌤️ 낮 12시'], [18, '🌙 저녁 6시'], [23, '🌙 밤 11시'], [2, '🌌 새벽 2시']].map((x) => '<button type="button" class="mini" data-h="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<p class="hint">시계만 바뀌고 호감도·기억은 그대로야. 그날로 기억까지 되돌리려면 ⚙️ 설정의 ⏪ 날짜로 돌아가기를 써.</p><div class="mbtns"><button class="btn ghost" data-a="x">취소</button><button class="btn main" data-a="ok">바꾸기</button></div>', { box: 'small', closeOnBg: true });
    box.querySelectorAll('[data-h]').forEach((b) => (b.onclick = () => { box.querySelector('#tTime').value = String(b.dataset.h).padStart(2, '0') + ':00'; }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelector('[data-a=ok]').onclick = () => {
      const d = parseInt(box.querySelector('#tDay').value, 10), tm = String(box.querySelector('#tTime').value || '').match(/^(\d{1,2}):(\d{2})/);
      if (!Number.isFinite(d) || d < 1) { K.toast('날짜를 1 이상으로 적어 줘', 'bad', 2000); return; }
      if (!tm) { K.toast('시각을 골라 줘', 'bad', 2000); return; }
      K.closeModal();
      setClock(d, +tm[1] * 60 + +tm[2]);
      if (G.meet && !$('#scene').hidden) { renderWhen(); renderLog(true); renderInput(); }
      else showMap();
      K.toast('⏰ ' + G.day + '일째 ' + clockOf(G.min) + '로 바꿨어', 'gold', 2000);
    };
  }

  /* ───────── 🛏️ 방 배정 ───────── */
  function roomsModal() {
    if (busy || !G) return;
    const people = ALL();
    const N = Math.max(2, people.length);
    // 지금 방 배정 → 사람마다 고른 값 ('me' = 내 방, '1'~'N' = 같이 쓰는 방, '' = 혼자)
    const pick = {}, names = {};
    let k = 0;
    roomsOf().forEach((g) => {
      const who = (g.who || []).filter((x) => x === 'me' || people.includes(x));
      const ppl = who.filter((x) => x !== 'me');
      if (!ppl.length) return;
      if (who.includes('me')) { ppl.forEach((c) => (pick[c] = 'me')); return; }
      if (ppl.length === 1 && !String(g.n || '').trim()) return;
      k++;
      ppl.forEach((c) => (pick[c] = String(k)));
      names[k] = String(g.n || '').trim();
    });
    const opts = (v) => '<option value="me"' + (v === 'me' ? ' selected' : '') + '>🛏️ 내 방 (나랑 같이)</option>' + Array.from({ length: N }, (_, i) => '<option value="' + (i + 1) + '"' + (v === String(i + 1) ? ' selected' : '') + '>' + (i + 1) + '번 방</option>').join('') + '<option value=""' + (!v ? ' selected' : '') + '>혼자 쓰는 방</option>';
    const box = K.modal('<h2>🛏️ 방 배정</h2><p class="hint">새벽(0~6시)엔 다들 자기 방에서 자. 같은 방을 쓰는 사람끼리 같은 번호를 골라 줘. 나랑 같은 방이면 「내 방」.</p>' +
      '<div class="rmrows"><div class="rmrow me"><b>' + esc(ME()) + '</b><span class="dim">🛏️ 내 방</span></div>' +
      people.map((c) => '<label class="rmrow"><img src="' + img(c + '_n') + '" alt=""><b>' + esc(C(c).n) + '</b>' + (isX(c) ? '<small class="dim">조연</small>' : '') + '<select data-c="' + c + '">' + opts(pick[c] || '') + '</select></label>').join('') + '</div>' +
      '<div id="rmNames"></div>' +
      '<div class="mbtns left"><button type="button" class="btn ghost small" data-a="ai">✨ 설정 글 보고 AI가 나누기</button><button type="button" class="btn ghost small" data-a="reset">처음대로 (한 명씩)</button></div>' +
      '<div class="mbtns"><button class="btn ghost" data-a="x">취소</button><button class="btn main" data-a="ok">저장</button></div>', { box: 'set', closeOnBg: true });
    const sels = () => Array.from(box.querySelectorAll('select[data-c]'));
    // 두 명 이상 고른 방에만 이름 칸
    const drawNames = () => {
      box.querySelectorAll('#rmNames input').forEach((x) => (names[x.dataset.rn] = x.value));
      const cnt = {};
      sels().forEach((s) => { if (s.value && s.value !== 'me') (cnt[s.value] = cnt[s.value] || []).push(C(s.dataset.c).n); });
      const ks = Object.keys(cnt).sort((a, b) => a - b);
      box.querySelector('#rmNames').innerHTML = ks.length ? '<p class="hint">방 이름 (비우면 「' + esc(cnt[ks[0]].join('·')) + '의 방」처럼)</p>' + ks.map((x) => '<label class="line">' + x + '번 방 <small class="dim">' + esc(cnt[x].join('·')) + '</small><input data-rn="' + x + '" maxlength="20" placeholder="예: 102호" value="' + esc(names[x] || '') + '"></label>').join('') : '';
    };
    drawNames();
    box.querySelectorAll('select[data-c]').forEach((s) => (s.onchange = drawNames));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelector('[data-a=reset]').onclick = () => { sels().forEach((s) => (s.value = '')); drawNames(); };
    box.querySelector('[data-a=ai]').onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '✨ 읽는 중…';
      try {
        const got = await guessRooms();
        if (!got.length) throw new Error('설정 글에서 방 나누기를 못 찾았어. 직접 골라 줘.');
        sels().forEach((s) => (s.value = ''));
        let n = 0;
        got.forEach((g) => {
          const mine = g.who.includes('me'), ppl = g.who.filter((x) => x !== 'me');
          if (mine) { ppl.forEach((c) => { const s = box.querySelector('select[data-c="' + c + '"]'); if (s) s.value = 'me'; }); return; }
          if (ppl.length < 2 && !g.n) return;
          n++;
          names[n] = g.n || '';
          ppl.forEach((c) => { const s = box.querySelector('select[data-c="' + c + '"]'); if (s) s.value = String(n); });
        });
        box.querySelectorAll('#rmNames input').forEach((x) => (x.value = names[x.dataset.rn] || ''));
        box.querySelector('#rmNames').innerHTML = '';
        drawNames();
        K.toast('✨ 나눠 봤어. 맞는지 보고 저장해 줘', 'good', 2500);
      } catch (x) { if (x.name !== 'AbortError') K.toast(esc(x.message || String(x)), 'bad', 4000); }
      btn.disabled = false;
      btn.textContent = '✨ 설정 글 보고 AI가 나누기';
    };
    box.querySelector('[data-a=ok]').onclick = () => {
      box.querySelectorAll('#rmNames input').forEach((x) => (names[x.dataset.rn] = x.value));
      const mine = [], grp = {};
      sels().forEach((s) => { if (s.value === 'me') mine.push(s.dataset.c); else if (s.value) (grp[s.value] = grp[s.value] || []).push(s.dataset.c); });
      const rooms = [];
      if (mine.length) rooms.push({ n: '', who: ['me'].concat(mine) });
      Object.keys(grp).sort((a, b) => a - b).forEach((x) => rooms.push({ n: String(names[x] || '').trim().slice(0, 20), who: grp[x] }));
      if (G.world) G.world.rooms = rooms; else G.rooms = rooms;
      ensureBeds();
      touch();
      K.closeModal();
      if (G.meet && !$('#scene').hidden) { renderName(); renderInput(); } else showMap();
      K.toast('🛏️ 방 배정을 저장했어', 'good', 2000);
    };
  }
  // ✨ 세계 설정 글을 AI가 읽고 같은 방 쓰는 사람을 묶어 봄 → [{ n, who: ['me', id…] }]
  async function guessRooms() {
    const people = ALL();
    const sys = '너는 연애 시뮬레이션 게임의 설정 담당이야. 요청한 형식만 써. 한국어로만 써.';
    const user = '[세계 설정]\n' + D.WORLD + '\n\n[사람들]\n나: ' + ME() + '\n' + people.map((c) => C(c).n + ' (' + [C(c).sp, C(c).role].filter(Boolean).join(', ') + ')').join('\n') +
      '\n\n위 설정에서 누가 누구랑 같은 방을 쓰는지 정리해 줘. 설정에 적힌 대로 쓰고, 적혀 있지 않은 사람은 혼자 쓰는 방으로 둬. 한 줄에 방 하나씩, 「방 이름: 이름, 이름」 꼴로. 방 이름을 모르면 「방」이라고만 써. ' + ME() + '도 꼭 한 방에 넣어. 다른 말은 쓰지 마.';
    const r = await ai(sys, user, { tok: 700, temp: 0.2 });
    const byName = [[ME(), 'me'], ['나', 'me']].concat(people.map((c) => [C(c).n, c])).filter((x) => x[0]).sort((a, b) => b[0].length - a[0].length);
    const out = [];
    String(r.text || '').split('\n').forEach((l) => {
      const m = l.trim().replace(/^(?:[-*•]+|\d+[.)])\s*/, '').replace(/\*\*/g, '').match(/^(.{0,24}?)\s*[:：]\s*(.+)$/);
      if (!m) return;
      const who = [];
      m[2].split(/[,，、/·|]+|\s+/).forEach((part) => {
        const raw = part.trim().replace(/\(.*?\)|[()「」"'*.]/g, '');
        if (!raw) return;
        // 이름 그대로 → 안 맞으면 뒤에 붙은 말(와·랑·이랑…)을 떼고
        const f = [raw, raw.replace(/(이랑|하고|랑|와|과|님|씨|이)$/, '')].map((t) => byName.find((x) => x[0] === t)).find(Boolean);
        if (f && !who.includes(f[1])) who.push(f[1]);
      });
      if (!who.length) return;
      const n = m[1].replace(/[*「」"]/g, '').trim();
      out.push({ n: /^(방|내\s*방|.*의\s*방)$/.test(n) ? '' : n.slice(0, 20), who });
    });
    return out;
  }

  /* ───────── ⏪ 하루 저장점 (그날이 시작될 때 모습) · 📑 복제 ───────── */
  const SNAP_MAX = 45;
  const jcopy = (x) => JSON.parse(JSON.stringify(x == null ? null : x));
  // i번째 저장점을 온전한 모습으로 (기억 노트·고정 메모·소문은 바뀐 날에만 적어 둬서, 앞에서부터 이어 붙임)
  function resolveSnap(i) {
    const list = G.snaps || [];
    const out = { rel: {}, rumors: [] };
    for (let k = 0; k <= i && k < list.length; k++) {
      const s = list[k];
      if (s.rumors) out.rumors = s.rumors;
      Object.keys(s.rel || {}).forEach((c) => {
        const o = s.rel[c], cur = out.rel[c] || (out.rel[c] = { notes: '', pins: [] });
        if (o.n != null) cur.notes = o.n;
        else if (o.na) cur.notes += o.na;
        if (o.p) cur.pins = o.p;
        ['L', 'aff', 'met', 'last', 'cool', 'lover', 'sum', 'inner'].forEach((f) => { if (f in o) cur[f] = o[f]; });
      });
      Object.assign(out, { d: s.d, self: s.self, lover: s.lover, free: s.free, fin: s.fin, endAsked: s.endAsked, at: s.at });
    }
    return out;
  }
  function snapDay() {
    if (!G) return;
    if (!Array.isArray(G.snaps)) G.snaps = [];
    G.snaps = G.snaps.filter((s) => s.d < G.day);
    const prev = G.snaps.length ? resolveSnap(G.snaps.length - 1) : null;
    const rel = {};
    ALL().forEach((c) => {
      const r = R(c), pv = prev && prev.rel[c];
      if (!r) return;
      const o = { L: r.log.length, aff: r.aff, met: r.met, last: r.last, cool: r.cool, lover: !!r.lover, sum: r.sumUpTo, inner: r.inner ? jcopy(r.inner) : null };
      const notes = String(r.notes || '');
      if (!pv) o.n = notes;
      else if (notes !== pv.notes) { if (pv.notes && notes.startsWith(pv.notes)) o.na = notes.slice(pv.notes.length); else o.n = notes; }
      const pj = JSON.stringify(r.pins || []);
      if (!pv || pj !== JSON.stringify(pv.pins)) o.p = JSON.parse(pj);
      rel[c] = o;
    });
    const s = { d: G.day, at: now(), rel, self: selfLog().length, lover: G.lover || null, free: !!G.free, fin: !!G.finished, endAsked: !!G.endAsked };
    const rj = JSON.stringify(G.rumors || []);
    if (!prev || rj !== JSON.stringify(prev.rumors)) s.rumors = JSON.parse(rj);
    G.snaps.push(s);
    // 너무 많으면 가장 오래된 날을 지우고, 그다음 날을 온전한 모습으로
    while (G.snaps.length > SNAP_MAX) {
      const full = resolveSnap(1), s1 = G.snaps[1];
      Object.keys(s1.rel).forEach((c) => { const f = full.rel[c]; if (!f) return; s1.rel[c].n = f.notes; delete s1.rel[c].na; s1.rel[c].p = jcopy(f.pins); });
      s1.rumors = jcopy(full.rumors);
      G.snaps.shift();
    }
  }
  // i번째 저장점(그날 아침)으로 되돌아감. 앨범 그림은 그대로
  function rewindTo(i) {
    const s = resolveSnap(i);
    ALL().forEach((c) => {
      const r = R(c), o = s.rel[c];
      if (!r || !o) return;
      r.log.length = Math.min(r.log.length, o.L);
      r.aff = o.aff;
      r.met = o.met;
      r.last = o.last;
      r.cool = o.cool;
      r.lover = !!o.lover;
      r.sumUpTo = Math.min(o.sum || 0, r.log.length);
      r.notes = o.notes || '';
      r.pins = jcopy(o.pins || []);
      if (o.inner) r.inner = jcopy(o.inner); else delete r.inner;
    });
    selfLog().length = Math.min(selfLog().length, s.self || 0);
    G.rumors = jcopy(s.rumors || []);
    G.lover = s.lover || null;
    G.free = !!s.free;
    G.finished = !!s.fin;
    G.endAsked = !!s.endAsked;
    G.finPending = false;
    G.endPending = false;
    G.day = s.d;
    G.min = WAKE;
    G.slot = slotAt(WAKE);
    G.meet = null;
    G.stay = {};
    confessMode = false;
    actMode = false;
    startDay();
    G.snaps = G.snaps.slice(0, i + 1);
    dirty = true;
    return flush();
  }
  function rewindModal() {
    if (busy || !G) return;
    const list = (G.snaps || []).map((s, i) => [s, i]).reverse();
    if (!list.length) { K.toast('아직 돌아갈 날이 없어. 이제부터 하루가 시작될 때마다 저장점이 생겨.', '', 3500); return; }
    const box = K.modal('<h2>⏪ 날짜로 돌아가기</h2><p class="hint">고른 날 아침(오전 7:00)으로 돌아가. 그 뒤에 있었던 대화·호감도·기억·소문은 사라져. 🖼️ 앨범 그림은 남아.</p><div class="dlist">' +
      list.map(([s, i]) => '<button class="btn ghost dday" data-i="' + i + '"><b>' + s.d + '일째</b> 아침으로' + (s.d === G.day ? ' <small>(오늘 처음부터 다시)</small>' : ' <small>(' + (G.day - s.d) + '일 전)</small>') + '</button>').join('') +
      '</div><div class="mbtns"><button class="btn ghost" data-a="x">취소</button></div>', { box: 'small', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
      const i = +b.dataset.i, d = G.snaps[i].d;
      const b2 = K.modal('<h2>⏪ ' + d + '일째 아침으로 돌아갈까?</h2><p class="mtext">' + (d === G.day ? '오늘' : d + '일째부터 지금까지') + ' 있었던 대화·호감도·기억이 사라져. 지금 모습을 남겨 두고 싶으면 먼저 복제해.</p><div class="mbtns"><button class="btn" data-a="c">📑 복제하고 돌아가기</button><button class="btn danger" data-a="go">그냥 돌아가기</button><button class="btn ghost" data-a="x">취소</button></div>', { box: 'small' });
      const go = async (copy) => {
        K.closeModal();
        try {
          if (copy) { await flush(); await cloneSave(G); K.toast('📑 지금 모습은 복제해서 남겨 뒀어', 'good', 2200); }
          await rewindTo(i);
          showMap();
          K.toast('⏪ ' + d + '일째 아침으로 돌아왔어', 'gold', 2500);
        } catch (e) { K.toast(esc(e.message || String(e)), 'bad', 4000); }
      };
      b2.querySelector('[data-a=c]').onclick = () => go(true);
      b2.querySelector('[data-a=go]').onclick = () => go(false);
      b2.querySelector('[data-a=x]').onclick = () => K.closeModal();
    }));
  }
  // 📑 저장 복제: 지금 모습 그대로 새 저장을 하나 더 만듦 (그림은 같이 씀). title을 주면 그 제목으로 (처음 화면에서)
  async function cloneSave(src, title) {
    const g = jcopy(src);
    g.id = newId();
    g.created = now();
    g.updated = now();
    const d = new Date();
    g.tag = (src.tag ? String(src.tag).replace(/ · 복제 [\d/: ]+$/, '') + ' · ' : '') + '복제 ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const t = title != null ? String(title).replace(/ · 📑 .*$/, '') + ' · 📑 ' + g.tag : titleOf(g);
    const res = await call('/api/story?id=' + g.id + '&kind=game', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent(t), 'x-updated': String(g.updated) }, body: JSON.stringify(g) });
    if (!res.ok) throw await errorOf(res);
    return g.id;
  }
  async function cloneHere() {
    if (busy || !G) return;
    try {
      await flush();
      const id = await cloneSave(G);
      const box = K.modal('<h2>📑 복제했어</h2><p class="mtext">지금 모습 그대로 새 저장을 하나 더 만들었어. 처음 화면 저장 목록에 「📑 복제」로 보여. 어느 쪽으로 할까?</p><div class="mbtns"><button class="btn" data-a="go">복제본으로 가기</button><button class="btn main" data-a="x">지금 것 계속</button></div>', { box: 'small' });
      box.querySelector('[data-a=x]').onclick = () => K.closeModal();
      box.querySelector('[data-a=go]').onclick = () => { K.closeModal(); openSave(id); };
    } catch (e) { K.toast('복제하지 못했어: ' + esc(e.message || String(e)), 'bad', 4000); }
  }

  function finale() {
    G.finished = true;
    if (evMode()) G.endAsked = true;
    touch();
    if (G.lover) showEnding(G.lover, true);
    else showEnding(null, true);
  }

  /* ───────── 화면 전환 ───────── */
  function screen(id) {
    ['title', 'prologue', 'map', 'scene', 'ending', 'builder', 'gen'].forEach((s) => ($('#' + s).hidden = s !== id));
    $('#lock').hidden = true;
  }
  function lockScreen(msg) {
    pass = '';
    st.del('sd_pass');
    ['title', 'prologue', 'map', 'scene', 'ending', 'builder', 'gen'].forEach((s) => ($('#' + s).hidden = true));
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
      lockScreen('서버에 연결하지 못했어. 인터넷 연결을 확인해 줘.');
      return false;
    }
    if (!res.ok) {
      lockScreen(d.error || ('들어가지 못했어 (' + res.status + ')'));
      return false;
    }
    pass = p;
    model = d.novelaiModel || 'glm-4-6';
    provs = Array.isArray(d.providers) ? d.providers : [];
    if (!(d.providers || []).includes('novelai')) K.toast('서버에 노벨AI 키(NOVELAI_KEY)가 없어서 대화가 안 돼. 클라우드플레어 설정에서 넣어 줘.', 'bad', 7000);
    st.del('sd_pass');
    st.set('sd_pass', p, remember);
    $('#lockPass').value = '';
    await showTitle();
    return true;
  }

  /* ───────── 시작 화면·저장 ───────── */
  async function refreshSaves() {
    try {
      const res = await call('/api/stories?kind=game');
      if (res.ok) saves = await res.json();
    } catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 4000); }
  }
  async function showTitle() {
    if (window.WORLD) window.WORLD.stop();
    useWorld(null);
    screen('title');
    $('#bWorld').innerHTML = window.WORLD && window.WORLD.hasDraft() ? '🌍 세계 이어서 만들기' : '🌍 새 세계 만들기 <small>내 캐릭터로</small>';
    if (window.WORLD && window.WORLD.hasDraft() && pass) window.WORLD.syncDraft();
    if (window.WORLD && !window.WORLD.hasDraft() && pass) window.WORLD.remoteDraft().then((d) => { if (d && !$('#title').hidden) $('#bWorld').innerHTML = '🌍 세계 이어서 만들기 <small>다른 기기에서 쓰던 것</small>'; });
    $('#tFaces').innerHTML = D.LI.map((c) => '<figure><img src="' + img(c + '_h') + '" alt=""><figcaption>' + C(c).n + '<small>' + C(c).sp + ' · ' + C(c).role + '</small></figcaption></figure>').join('');
    $('#saveList').innerHTML = '<p class="dim">저장 목록 불러오는 중…</p>';
    await refreshSaves();
    const last = st.get('ab_last');
    $('#bContinue').hidden = !saves.length;
    $('#bContinue').dataset.id = saves.length ? (saves.find((s) => s.id === last) || saves[0]).id : '';
    $('#saveList').innerHTML = saves.length ? '<h3>📂 저장된 게임</h3>' + saves.map((s) => '<div class="srow" data-id="' + esc(s.id) + '"><button class="sopen" data-id="' + esc(s.id) + '">' + esc(s.title) + '<small>' + new Date(s.updated).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</small></button><button class="scopy" data-id="' + esc(s.id) + '" title="복제">📑</button><button class="sdel" data-id="' + esc(s.id) + '" title="지우기">🗑️</button></div>').join('') : '';
  }
  async function openSave(id) {
    try {
      const res = await call('/api/story?id=' + encodeURIComponent(id));
      if (!res.ok) throw await errorOf(res);
      const g = await res.json();
      if (window.WORLD) window.WORLD.stop();
      useWorld(g && g.world ? g.world : null);
      G = fix(g);
      st.set('ab_last', G.id, true);
      if (G.world) {
        await loadArt(G.world);
        if (!G.world.ready) return window.WORLD.resume(G.world); // 그림을 다 못 그린 세계는 이어서 그리기
        if (window.WORLD.fillMissing(G.world)) K.toast('🎨 못 그린 표정을 뒤에서 마저 그릴게', '', 2500);
      }
      if (!G.dayStart || !Object.keys(G.dayStart).length) startDay();
      if (G.finished && !G.free) return showEnding(G.lover, true);
      if (G.meet) return showScene(true);
      showMap();
    } catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 5000); }
  }
  function titleOf(g) {
    g = g || G;
    const best = D.LI.slice().sort((a, b) => g.rel[b].aff - g.rel[a].aff)[0];
    return (g.world ? '🌍 ' : '') + D.TITLE + ' · ' + g.day + '일째 ' + slotName(g.slot) + (g.lover ? ' · 💕 ' + C(g.lover).n : ' · ' + C(best).n + ' ❤️' + g.rel[best].aff) + (g.tag ? ' · 📑 ' + g.tag : '');
  }
  function touch() {
    if (!G) return;
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 1500);
  }
  async function save() {
    if (!G || saving || !dirty) return;
    saving = true;
    dirty = false;
    G.updated = now();
    const text = JSON.stringify(G);
    try { localStorage.setItem('ab_cache', text); } catch (e) { }
    try {
      const res = await call('/api/story?id=' + G.id + '&kind=game', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-title': encodeURIComponent(titleOf()), 'x-updated': String(G.updated) }, body: text });
      if (!res.ok) throw await errorOf(res);
      st.set('ab_last', G.id, true);
    } catch (e) {
      dirty = true;
      if (e.name !== 'AbortError') K.toast('저장하지 못했어: ' + esc(e.message), 'bad', 4000);
    } finally {
      saving = false;
      if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 5000); }
    }
  }
  function flush() { clearTimeout(saveTimer); return save(); }

  /* ───────── 지도 ───────── */
  function heart(cid) {
    const r = R(cid), s = stageOf(cid);
    return '<span class="hbar s' + s + '"><i style="width:' + Math.min(100, r.aff) + '%"></i></span>';
  }
  function showMap() {
    if (!G) return;
    ensureBeds();
    screen('map');
    $('#map').style.backgroundImage = D.ART ? 'linear-gradient(rgba(4, 12, 26, .7), rgba(4, 12, 26, .92)), url(' + img(D.places[D.MAP[0]].bg) + ')' : '';
    $('#mWhen').innerHTML = '<b>' + G.day + '일째</b> · ' + SLOT_E[G.slot] + ' ' + (G.slot === 3 ? '' : slotName(G.slot) + ' ') + '<span class="clk">' + clockOf(G.min) + '</span>' + evTag(true);
    $('#mAlbum').hidden = !(G.album && G.album.length);
    const fest = festNight(), night = G.slot === 3 && !fest;
    // 장소 (🌌 새벽엔 다들 자는 방이 먼저)
    const beds = night ? ALL().map(bedOf).filter((p, i, a) => D.places[p] && a.indexOf(p) === i) : [];
    // 지도에 없는 곳(방금 같이 간 방, 룸메가 있는 내 방)에 누가 있으면 그 곳도
    const here = fest ? [] : ALL().map(whereIs).filter((p, i, a) => p && D.places[p] && !D.places[p].hide && p !== 'festival' && a.indexOf(p) === i && !beds.includes(p) && !D.MAP.includes(p));
    const list = fest ? ['festival'] : beds.concat(here, D.MAP.filter((p) => !beds.includes(p)));
    $('#mPlaces').innerHTML = list.map((p) => {
      const who = fest ? D.LI : peopleAt(p), xs = fest ? [] : xAt(p), zz = night ? ' zz' : '';
      const faces = who.map((c) => '<img class="' + zz + '" src="' + img(c + '_n') + '" alt="' + C(c).n + '" title="' + C(c).n + (night ? ' (자는 중)' : '') + '">').join('') + xs.map((c) => '<img class="x' + zz + (xDone(c) ? ' done' : '') + '" src="' + img(c + '_n') + '" alt="' + C(c).n + '" title="' + C(c).n + (night ? ' (자는 중)' : ' (수다)') + '">').join('');
      return '<button class="place' + (who.length ? ' busy' : xs.length ? ' xonly' : '') + (beds.includes(p) ? ' bed' : '') + '" data-place="' + p + '" style="background-image:linear-gradient(rgba(4,14,28,.15),rgba(4,14,28,.85)),url(' + img(D.places[p].bg) + ')"><b>' + D.places[p].n + '</b><span class="who">' + (faces || '<small>아무도 없어</small>') + '</span></button>';
    }).join('');
    // 사람
    $('#mPeople').innerHTML = D.LI.map((c) => {
      const p = whereIs(c), r = R(c);
      return '<div class="pcard" style="--c:' + C(c).c + '"><img src="' + img(c + '_n') + '" alt=""><div class="pinfo"><b>' + C(c).n + '</b> <small>' + C(c).sp + ' · ' + (C(c).age ? C(c).age + '살 · ' : '') + C(c).role + '</small>' +
        '<div class="prel">' + (r.lover ? '💕 연인' : D.STAGES[stageOf(c)].n) + ' · ❤️ ' + r.aff + heart(c) + '</div><div class="pwhere">지금: ' + D.places[p].n + (G.slot === 3 ? ' 💤' : '') + (r.last ? ' · 마지막으로 만난 날 ' + r.last + '일째' : ' · 아직 안 만났어') + '</div></div>' +
        '<button class="btn" data-go="' + c + '">찾아가기</button></div>';
    }).join('') + (fest ? '' : (D.XLI.length ? '<h3 class="xhead">💬 ' + esc(D.HOME) + ' 사람들 <small>수다 떨면 힌트·소문을 들을 수 있어. 시간은 안 흘러 (한 시간대에 한 번씩)</small></h3>' + D.XLI.map((c) => {
      const p = whereIs(c), done = xDone(c);
      return '<div class="pcard x" style="--c:' + C(c).c + '"><img src="' + img(c + '_n') + '" alt=""><div class="pinfo"><b>' + C(c).n + '</b> <small>' + C(c).sp + ' · ' + C(c).role + '</small><div class="pwhere">' + esc(C(c).tip) + '</div><div class="pwhere">지금: ' + (p ? D.places[p].n + (G.slot === 3 ? ' 💤' : '') : '안 보여') + '</div></div>' +
        '<button class="btn ghost" data-go="' + c + '"' + (!p || done ? ' disabled' : '') + '>' + (done ? '수다 떨었어' : '말 걸기') + '</button></div>';
    }).join('') : ''));
    setTab(curTab);
    const nx = nextSlotAt();
    const inRoom = peopleAt('room').concat(xAt('room'));
    $('#mRoom').innerHTML = '🛏️ 내 방 <small>(' + (inRoom.length ? esc(namesOf(inRoom)) + (G.slot === 3 ? ' 자는 중' : ' 있어') : '혼자 · 누가 올 수도') + ')</small>';
    $('#mSkip').innerHTML = '⏩ ' + slotName((G.slot + 1) % 4) + '까지 <small>(' + clockOf(nx) + ')</small>';
    $('#mSleep').innerHTML = (G.min < 360 ? '🌅 아침까지 자기' : '🌙 자고 내일 아침으로') + ' <small>(' + clockOf(WAKE) + ')</small>';
    $('#mRow').hidden = fest;
  }
  function setTab(t) {
    curTab = t;
    $$('#map .tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('#mPlaces').hidden = t !== 'places';
    $('#mPeople').hidden = t !== 'people';
  }
  async function goPlace(p) {
    if (busy) return;
    const fest = p === 'festival';
    const who = fest ? D.LI : peopleAt(p), xs = fest ? [] : xAt(p);
    const all = who.concat(xs);
    if (!all.length) {
      if (fest) return;
      if (await K.confirm('<b>' + esc(D.places[p].n) + '</b>에는 지금 아무도 없어. 혼자 있어 볼래?<br><small class="dim">나레이션으로 이야기가 흘러가. 누가 찾아올 수도 있어.</small>', '🛏️ 혼자 있기', '취소')) meetSolo(p);
      return;
    }
    if (all.length === 1 && !fest) return meet(all[0], p);
    // 👥 두 명 이상 있으면 다 같이 이야기할 수 있어 (연애 상대가 한 명은 있어야 함. 행사 밤은 한 사람과)
    const crowd = !fest && who.length ? all.slice(0, PARTY_MAX) : [];
    const box = K.modal('<h2>' + (fest ? D.FEST.e + ' 누구랑 ' + esc(josa(D.FEST.short, '을', '를')) + ' 볼까?' : esc(D.places[p].n) + '에서 누구한테 말 걸까?') + '</h2><div class="pick">' +
      (crowd.length > 1 ? '<button class="pickc all" data-all="1"><span class="faces">' + crowd.map((c) => '<img src="' + img(c + '_n') + '" alt="">').join('') + '</span><b>👥 다 같이 이야기하기</b><small>' + esc(namesOf(crowd)) + (all.length > crowd.length ? ' (' + crowd.length + '명까지)' : '') + '</small></button>' : '') +
      who.map((c) => '<button class="pickc" data-c="' + c + '"><img src="' + img(c + '_n') + '" alt=""><b>' + C(c).n + '</b><small>' + (R(c).lover ? '💕 연인' : D.STAGES[stageOf(c)].n) + ' · ❤️ ' + R(c).aff + '</small></button>').join('') +
      xs.map((c) => '<button class="pickc x" data-c="' + c + '"' + (xDone(c) ? ' disabled' : '') + '><img src="' + img(c + '_n') + '" alt=""><b>' + C(c).n + '</b><small>' + (xDone(c) ? '아까 수다 떨었어' : '💬 수다 (시간 안 흘러)') + '</small></button>').join('') +
      '</div><div class="mbtns"><button class="btn ghost" data-a="x">취소</button></div>', { box: 'pickbox', closeOnBg: true });
    const ab = box.querySelector('[data-all]');
    if (ab) ab.onclick = () => { K.closeModal(); meet(crowd[0], p, crowd.slice(1)); };
    box.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
      const c = b.dataset.c;
      K.closeModal();
      if (fest && R(c).aff < 30 && !R(c).lover) { K.toast(C(c).n + eunneun(C(c).n).slice(C(c).n.length) + ' 다른 사람들이랑 ' + esc(josa(D.FEST.short, '을', '를')) + ' 보기로 했대… (호감도 30 이상이면 같이 가 줘)', 'bad', 4000); return; }
      meet(c, p);
    }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
  }
  function goPerson(c) {
    if (busy) return;
    const p = whereIs(c);
    if (!p) { K.toast(C(c).n + eunneun(C(c).n).slice(C(c).n.length) + ' 지금 안 보여', '', 1800); return; }
    if (p === 'festival' && R(c).aff < 30 && !R(c).lover) { K.toast(C(c).n + eunneun(C(c).n).slice(C(c).n.length) + ' 다른 사람들이랑 ' + esc(josa(D.FEST.short, '을', '를')) + ' 보기로 했대… (호감도 30 이상이면 같이 가 줘)', 'bad', 4000); return; }
    meet(c, p);
  }

  /* ───────── 만남 ───────── */
  // others: 같이 이야기할 나머지 사람들 (있으면 단체 대화)
  async function meet(cid, place, others) {
    const r = R(cid);
    others = (others || []).filter((c, i, a) => c !== cid && C(c) && a.indexOf(c) === i).slice(0, PARTY_MAX - 1);
    const x = isX(cid) && !others.length;
    if (x) {
      if (xDone(cid)) { K.toast(C(cid).n + eunneun(C(cid).n).slice(C(cid).n.length) + ' 지금 바빠 보여. 다음 시간에 또 말 걸어 봐.', '', 2200); return; }
      G.xdone[xKey(cid)] = 1;
    }
    G.meet = { cid, place, talk: 0, gain: 0, gains: {}, start: r.log.length, starts: { [cid]: r.log.length }, with: [], to: '', moods: {}, spoke: [], turns: [], sugg: [], ended: false, x };
    // 🌌 새벽에 그 사람 방으로 찾아가면, 그 사람은 자고 있었어
    if (G.slot === 3) [cid].concat(others).forEach((c) => { if (place === bedOf(c)) (G.meet.sleep = G.meet.sleep || {})[c] = true; });
    r.log.push({ r: 'sys', t: stamp(place) });
    r.met++;
    r.last = G.day;
    others.forEach((c) => addMember(c, null));
    touch();
    showScene();
    await turn('greet');
  }
  const snapOf = (cid) => { const r = R(cid); return { logLen: r.log.length, aff: r.aff, pins: r.pins.length, cool: r.cool, dayGain: G.gainDay[cid] || 0, met: r.met, last: r.last }; };
  // 누군가 이 자리에 낌: 그 사람 기록에도 지금 때·장소를 적어 둠. rec(이번 차례 기록)이 있으면 끼기 전 모습을 남겨서 되돌릴 수 있게 함
  function addMember(c, rec) {
    const m = G.meet;
    if (!m || !C(c) || partyOf(m).includes(c)) return false;
    const r = R(c);
    if (rec && rec.who && !rec.who[c]) rec.who[c] = snapOf(c);
    if (!m.starts) m.starts = {};
    if (m.starts[m.cid] == null) m.starts[m.cid] = m.start;
    m.starts[c] = r.log.length;
    m.with = (m.with || []).concat([c]);
    r.log.push({ r: 'sys', t: stamp(m.place) });
    r.met++;
    r.last = G.day;
    if (!m.moods) m.moods = {};
    if (m.moods[m.cid] == null) m.moods[m.cid] = m.mood || 'n';
    m.moods[c] = 'n';
    return true;
  }
  // 누군가 자리를 뜸. 맨 앞 사람이 뜨면 남은 사람(연애 상대 먼저)이 맨 앞으로
  function dropMember(c) {
    const m = G.meet, p = partyOf(m);
    if (!m || p.length < 2 || !p.includes(c)) return false;
    if (m.cid === c) {
      const next = m.with.find((x) => !isX(x)) || m.with[0];
      m.with = m.with.filter((x) => x !== next);
      m.cid = next;
      m.start = meetStartOf(next);
      m.mood = (m.moods && m.moods[next]) || 'n';
    } else m.with = m.with.filter((x) => x !== c);
    if (m.to === c) m.to = '';
    m.spoke = (m.spoke || []).filter((x) => x !== c);
    return true;
  }
  // 이번 말·행동이 누구를 향했는지: 글에 이름이 한 사람만 나오면 그 사람, 아니면 이름표에서 고른 사람 (없으면 '')
  function aimOf(m, input) {
    const party = partyOf(m), hit = namesIn(String(input || ''), party);
    if (hit.length === 1) return hit[0];
    return m.to && party.includes(m.to) ? m.to : '';
  }
  // 📸 특별 장면에 그릴 사람 (연애 상대만): 장면 글에 이름이 나온 사람 → 이번 말이 향한 사람 → 방금 말한 사람 → 첫 연애 상대
  function sceneWho(note, party, aim) {
    const lis = party.filter((c) => !isX(c));
    if (!lis.length) return '';
    const m = G.meet;
    return namesIn(note, lis)[0] || (lis.includes(aim) ? aim : '') || ((m && m.spoke) || []).find((c) => lis.includes(c)) || lis[0];
  }
  function pickTarget(c) {
    const m = G && G.meet;
    if (!m || busy || !isGroup(m) || !partyOf(m).includes(c)) return;
    m.to = m.to === c ? '' : c;
    if (confessMode && !(m.to && canConfess(m.to))) confessMode = false;
    renderName();
    renderStage();
    renderInput();
    touch();
  }
  /* ───────── 🛏️ 혼자 있기: 나레이터가 주변과 흐르는 시간을 그려 ───────── */
  const selfLog = () => { if (!G.self || !Array.isArray(G.self.log)) G.self = { log: [] }; return G.self.log; };
  const SOLO_MIN = 10; // 혼자 있을 때 AI가 시간을 안 적으면 10분
  async function meetSolo(place) {
    if (busy || !G || !D.places[place]) return;
    confessMode = false;
    actMode = false;
    const L = selfLog();
    G.meet = { cid: '', solo: true, place, talk: 0, gain: 0, gains: {}, start: L.length, starts: {}, with: [], to: '', moods: {}, spoke: [], turns: [], sugg: [], ended: false, x: false };
    L.push({ r: 'sys', t: stamp(place) });
    touch();
    showScene();
    await turn('greet');
  }
  function SOLOSYS() {
    const low = narrOf() === 'low';
    return M([
      '너는 연애 시뮬레이션 게임 「' + D.TITLE + '」의 나레이터야. 지금 {나}(플레이어)는 혼자 있어.',
      '- 반드시 자연스러운 한국어로만 써. 영어·한자·일본어를 섞지 마.',
      '- 3인칭 소설 문장으로, 지금 장소의 분위기와 빛·소리, {나가} 쓴 행동이 불러온 결과, 흘러가는 시간을 그려.',
      '- {나}의 대사·생각·다음 행동은 지어내지 마. {나가} 쓴 것까지만 이어받아 그리고, {나가} 다음에 무엇을 할지 고를 틈을 남기고 끝내.',
      '- {나가} 잠들면 자는 동안의 일(꿈, 밤사이 들리는 소리, 창밖 풍경, 누군가의 기척)을 짧게 그리고, 깨어나는 순간이나 무슨 일이 생기는 순간까지 이어 가도 돼.',
      '- 다른 인물의 대사는 쓰지 마. 누가 찾아오면 나타나는 모습까지만 그리고, 합류: 줄에 그 이름을 적어.',
      '- 모든 등장인물과 {나}는 성인이야.',
      '- 나레이션은 ' + (low || lenOf() === LEN.short ? '1~2문단' : lenOf() === LEN.long ? '2~4문단' : '1~3문단') + ', 문단마다 2~4문장. 같은 표현을 되풀이하지 마.',
      '- 정해진 형식 말고는 아무것도 쓰지 마.',
    ].join('\n'));
  }
  const soloLine = (e) => (e.r === 'sys' ? e.t : e.r === 'me' ? (/^\*[^*]+\*$/.test(e.t.trim()) ? ME() + '(행동): ' + e.t.trim().slice(1, -1) : ME() + ': ' + e.t) : e.r === 'act' ? '(' + e.t + ')' : '');
  function soloJoinLine(m) {
    const js = joinables(m);
    if (!js.length) return '';
    return "합류: (이번 차례에 누군가 " + ME() + "에게 찾아왔을 때만 그 사람 이름. 약속이 있었거나, 마음이 깊거나, 볼일이 있는 것처럼 올 만한 뚜렷한 까닭이 있을 때만이야. 아주 드물게. 그럴 땐 그 사람이 나타나는 모습까지만 쓰고 그 사람의 대사는 쓰지 마(다음 차례부터 같이 이야기해). 없으면 '없음'. 올 수 있는 사람: " + namesOf(js) + ')';
  }
  function buildSoloPrompt(mode) {
    const m = G.meet, P = D.places[m.place];
    const blocks = [worldBlock()];
    let nowTxt = nowText() + ' · ' + P.n + ' (' + P.d + '). 지금 이 자리엔 ' + ME() + ' 혼자야.';
    if (G.slot === 3) nowTxt += ' 다들 자기 방에서 자는 시간이야.';
    if (G.lover) nowTxt += ' ' + eunneun(ME()) + ' ' + C(G.lover).n + josa(C(G.lover).n, '과', '와').slice(C(G.lover).n.length) + ' 사귀는 중이야.';
    nowTxt += evNow();
    blocks.push('[지금]\n' + nowTxt);
    const who = joinables(m).map((c) => C(c).n + '(' + (isX(c) ? '조연' : R(c).lover ? ME() + '의 연인' : D.STAGES[stageOf(c)].n) + ' · ' + D.places[whereIs(c)].n + (G.slot === 3 ? ' · 자는 중' : '') + ')');
    if (who.length) blocks.push('[다른 사람들이 지금 있는 곳]\n' + who.join(', '));
    const L = selfLog();
    const recent = L.slice(Math.max(0, L.length - 40)).map(soloLine).filter(Boolean).join('\n');
    if (recent) blocks.push('[최근 ' + ME() + ' 혼자 있었던 일]\n' + clipTail(recent, 3500));
    let task;
    if (mode === 'greet') task = iga(ME()) + ' 방금 ' + P.n + '에 혼자 왔어. 지금 시각에 어울리는 장소의 분위기와 ' + ME() + '의 주변을 그려. ' + ME() + '의 다음 행동은 지어내지 마.';
    else if (mode === 'cont') task = eunneun(ME()) + ' 이번 차례엔 가만히 있어. 시간이 조금 흐르며 주변에 생기는 일을 한 걸음 더 펼쳐 줘(소리, 풍경, 작은 사건). 앞에서 쓴 건 되풀이하지 마.';
    else task = iga(ME()) + ' 방금 쓴 행동·말에 이어서 무슨 일이 일어나는지 그려.';
    const fmt = [
      '[출력 형식] 아래 줄들만, 이 순서로 써. 줄마다 맨 앞에 이름표를 꼭 붙여. 다른 말·제목·설명은 쓰지 마.',
      '나레이션: (3인칭 소설 문단. 문단이 여러 개면 문단마다 「나레이션:」을 붙여)',
      '추천: (' + iga(ME()) + ' 할 만한 행동이나 혼잣말 3개를 한 줄에 | 로 나눠서. 행동은 *창밖을 본다*처럼 별표로. 각각 25자 안, 서로 다르게)',
      mode !== 'greet' ? '장소: (' + iga(ME()) + " 이번 차례에 다른 곳으로 옮겨 갔을 때만, 도착한 곳 이름을 아래 목록에서 그대로 하나. 안 옮겼으면 '그대로'." + MOVE_NOTE + ' 목록: ' + movePlaces().map((id) => D.places[id].n).join(', ') + ')' : '',
      mode !== 'greet' ? timeLine() : '',
      mode !== 'greet' ? soloJoinLine(m) : '',
    ].filter(Boolean).join('\n');
    blocks.push('[이번 차례]\n' + task + '\n\n' + fmt);
    return { system: SOLOSYS(), user: blocks.join('\n\n') };
  }
  // 혼자 있던 자리에 누가 오거나(visit), 사람 있는 곳에 들어가면(arrive) 그 사람들과 이야기하는 자리로 바뀜
  function soloToMeet(list, kind, rec, carry) {
    const m = G.meet;
    list = list.filter((c, i, a) => C(c) && a.indexOf(c) === i).slice(0, PARTY_MAX);
    if (!list.length) return false;
    const first = list[0], r = R(first);
    rec.who[first] = snapOf(first);
    m.solo = false;
    m.cid = first;
    m.with = [];
    m.start = r.log.length;
    m.starts = { [first]: r.log.length };
    m.moods = {};
    m.mood = 'n';
    m.spoke = [];
    m.to = '';
    r.log.push({ r: 'sys', t: stamp(m.place) });
    r.met++;
    r.last = G.day;
    carry.forEach((e) => r.log.push(e)); // 바로 앞 상황 (내 행동 + 나레이션)
    list.slice(1).forEach((c) => { addMember(c, rec); carry.forEach((e) => R(c).log.push(e)); });
    list.forEach((c) => (m.moods[c] = 'n'));
    if (G.slot === 3 && kind === 'arrive') list.forEach((c) => { if (m.place === bedOf(c)) (m.sleep = m.sleep || {})[c] = true; }); // 내가 들어간 방에서 자던 사람
    m.newc = list.slice();
    m.joinKind = kind;
    m.talk = 0;
    m.x = list.length === 1 && isX(first); // 조연 한 명뿐이면 수다 (시간은 안 흘러)
    if (m.x) G.xdone[xKey(first)] = 1;
    return true;
  }
  const SOLO_SUGG = () => (G.slot >= 2 ? ['*잠자리에 든다*', '*창밖을 내다본다*', '*살짝 밖으로 나가 본다*'] : ['*주위를 둘러본다*', '*잠깐 쉰다*', '*밖으로 나가 본다*']);
  async function soloTurn(mode, input) {
    const m = G.meet, L = selfLog();
    const rec = { mode, input: input || '', solo: true, place: m.place, selfLen: L.length, talk: m.talk, sugg: m.sugg, rumors: G.rumors.length, who: {}, clock: clockSnap() };
    let ok = false, chain = false;
    if (mode === 'say') { L.push({ r: 'me', t: input }); m.talk++; }
    ctrl = new AbortController();
    setBusy(true);
    try {
      const res = await aiFit(() => buildSoloPrompt(mode), { tok: lenTok() });
      const p = parseReply(res.text, '', { solo: true });
      if (!p.parts.length) throw new Error('이야기를 못 알아들었어. ↻ 다시를 눌러 줘.');
      const meLine = mode === 'say' ? L[L.length - 1] : null;
      // 🚶 장소
      let arrive = [];
      if (mode !== 'greet') {
        const to = p.move ? placeIdOf(p.move) : !p.stay && mode !== 'cont' ? moveIn(input) : '';
        if (to && to !== m.place && D.places[to]) {
          m.place = to;
          L.push({ r: 'sys', t: stamp(to) });
          L.push({ r: 'note', k: 'move', t: '🚶 ' + ro(D.places[to].n) + ' 옮겼어' });
          setBg();
          if (to !== 'festival' && !festNight()) arrive = peopleAt(to).concat(xAt(to));
        }
      }
      p.parts.forEach((x) => L.push(x));
      m.sugg = p.sugg;
      // 🕐 시간
      let back = [];
      if (mode !== 'greet') {
        const ti = passTime(p.mins != null ? p.mins : SOLO_MIN, (e) => L.push(e), m);
        if (ti.slotChanged && festNight()) { arrive = []; m.ended = true; L.push({ r: 'note', k: 'time', t: D.FEST.e + ' ' + D.FEST.n + ' 밤이 됐어! 🚪 자리 뜨기를 누르고 같이 갈 사람을 골라 봐' }); }
        // 때가 바뀌어 일정대로 이곳에 올 사람(새벽에 룸메가 자러 들어오는 것처럼)
        else if (ti.slotChanged && !arrive.length) back = peopleAt(m.place).concat(xAt(m.place));
      }
      // 🚪 누가 찾아옴 / 사람 있는 곳에 들어감
      if (!m.ended && mode !== 'greet') {
        const can = joinables(m);
        const came = arrive.length ? arrive : back.length ? back : p.join.filter((x) => can.includes(x));
        if (came.length) {
          const carry = (meLine ? [meLine] : []).concat(p.parts);
          const kind = arrive.length ? 'arrive' : back.length ? 'back' : 'visit';
          soloToMeet(came, kind, rec, carry);
          const cn = namesOf(partyOf(m));
          const note = { r: 'note', k: 'join', t: kind === 'arrive' ? '👥 ' + D.places[m.place].n + '에 있던 ' + cn + josa(cn, '과', '와').slice(cn.length) + ' 같이 있게 됐어' : kind === 'back' ? '🚪 ' + cn + iga(cn).slice(cn.length) + ' ' + (G.slot === 3 ? '자러 ' : '') + '들어왔어' : '🚪 ' + cn + iga(cn).slice(cn.length) + ' 찾아왔어' };
          L.push(note);
          pushTo(partyOf(m), note);
          chain = true;
        }
      }
      m.turns.push(rec);
      ok = true;
      touch();
    } catch (e) {
      restore(rec, true);
      if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 6000);
      else K.toast('멈췄어.', '', 1500);
      if (input && mode !== 'greet') { $('#sInput').value = input.replace(/^\*(.*)\*$/s, (_, a) => (actMode ? a : '*' + a + '*')); autoGrow(); }
    } finally {
      ctrl = null;
      setBusy(false);
      renderWhen();
      renderStage();
      renderName();
      renderLog(true);
      renderChips();
      renderInput();
    }
    if (chain && G.meet === m && !m.solo) return turn('join');
    return ok;
  }

  function renderWhen() {
    const m = G && G.meet;
    if (m) setBg();
    if (m) $('#sWhen').innerHTML = G.day + '일째 · ' + SLOT_E[G.slot] + ' <span class="clk">' + clockOf(G.min) + '</span> · ' + esc(D.places[m.place].n);
  }
  function showScene(resume) {
    const m = G.meet;
    if (!m) return showMap();
    ensureBeds();
    const c = C(m.cid);
    screen('scene');
    setBg();
    renderWhen();
    // 표정 그림 미리 불러오기
    partyOf(m).forEach((pc) => C(pc).moods.split('').forEach((md) => { const i = new Image(); i.src = img(pc + '_' + md); }));
    setMood(m.mood || 'n');
    renderName();
    renderLog(true);
    renderChips();
    renderInput();
    if (resume) K.toast(m.solo ? '이어서 하자. 지금 ' + esc(D.places[m.place].n) + '에 혼자 있었어.' : isGroup(m) ? '이어서 하자. 지금 ' + esc(namesOf(partyOf(m))) + josa(C(partyOf(m).pop()).n, '과', '와').slice(-1) + ' 이야기하던 중이었어.' : '이어서 하자. 지금 ' + c.n + iga(c.n).slice(c.n.length) + '랑 이야기하던 중이었어.', '', 2500);
  }
  // 그림을 받아 오다 실패하면(인터넷이 잠깐 끊기거나 사이트를 다시 올리는 중) 두 번 더 받아 오고, 그래도 안 되면 기본 얼굴
  function retryPortrait() {
    const el = $('#sChar');
    el.addEventListener('load', () => { el.dataset.retry = '0'; });
    el.addEventListener('error', () => {
      const m = G && G.meet;
      if (!m) return;
      const n = +(el.dataset.retry || 0);
      if (n >= 3) return;
      el.dataset.retry = String(n + 1);
      setTimeout(() => {
        if (!G || G.meet !== m) return;
        let src = img(m.cid + '_' + (n >= 2 ? 'n' : m.mood || 'n'));
        if (!/^(blob|data):/.test(src)) src += (src.includes('?') ? '&' : '?') + 'r=' + Date.now();
        el.src = src;
      }, 600 * (n + 1));
    });
    // 대화 속 📸 그림도
    $('#sLog').addEventListener('error', (e) => {
      const im = e.target;
      if (!im || im.tagName !== 'IMG' || !im.dataset.cgv || !G || !G.meet) return;
      const n = +(im.dataset.retry || 0), ent = R(G.meet.cid).log[+im.dataset.cgv];
      if (n >= 2 || !ent || !ent.k || !window.WORLD) return;
      im.dataset.retry = String(n + 1);
      setTimeout(() => window.WORLD.reload(ent.w, ent.k).then((u) => { if (im.isConnected) im.src = u; }).catch(() => { }), 800 * (n + 1));
    }, true);
  }
  // who를 안 주면 맨 앞 사람의 표정
  function setMood(md, who) {
    const m = G.meet;
    if (!m) return;
    if (m.solo) return renderStage();
    const c = who || m.cid;
    if (!m.moods) m.moods = {};
    m.moods[c] = md;
    if (c === m.cid) m.mood = md;
    renderStage(true);
  }
  // 무대: 혼자면 큰 그림 한 장, 여럿이면 나란히 조금 작게 (이번에 말한 사람은 앞으로 크고 밝게)
  function renderStage(pop) {
    const m = G && G.meet;
    if (!m) return;
    const party = partyOf(m), grp = party.length > 1, box = $('#sChars'), el = $('#sChar');
    $('#scene').classList.toggle('solo', !!m.solo);
    if (m.solo) { $('#scene').classList.remove('group'); el.hidden = true; box.hidden = true; return; } // 혼자면 배경만
    $('#scene').classList.toggle('group', grp);
    el.hidden = grp;
    box.hidden = !grp;
    if (!grp) {
      if (box.firstChild) box.innerHTML = '';
      const src = img(m.cid + '_' + (m.mood || 'n'));
      if (el.getAttribute('src') !== src) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); el.src = src; }
      el.alt = C(m.cid).n;
      return;
    }
    const spoke = (m.spoke || []).filter((c) => party.includes(c));
    const have = {};
    box.querySelectorAll('img').forEach((im) => { if (party.includes(im.dataset.c)) have[im.dataset.c] = im; else im.remove(); });
    party.forEach((c, i) => {
      let im = have[c];
      const src = img(c + '_' + ((m.moods && m.moods[c]) || (c === m.cid && m.mood) || 'n'));
      if (!im) {
        im = document.createElement('img');
        im.className = 'gchar';
        im.dataset.c = c;
        im.alt = C(c).n;
        im.addEventListener('error', () => { if (im.dataset.bad) return; im.dataset.bad = '1'; im.src = img(c + '_n'); }); // 표정 그림을 못 받으면 기본 얼굴
        box.appendChild(im);
      }
      if (im.getAttribute('src') !== src) { delete im.dataset.bad; im.src = src; if (pop) { im.classList.remove('pop'); void im.offsetWidth; im.classList.add('pop'); } }
      im.title = C(c).n + ' — 누르면 이 사람에게 말해';
      im.style.order = String(i);
      im.classList.toggle('on', spoke.includes(c));
      im.classList.toggle('to', m.to === c);
    });
    box.classList.toggle('quiet', !spoke.length); // 아직 아무도 말 안 했으면 다 같이 밝게
    box.dataset.n = String(Math.min(PARTY_MAX, party.length));
  }
  function renderName() {
    const m = G.meet;
    if (m.solo) {
      $('#sName').classList.remove('grp');
      $('#sName').title = '';
      $('#sName').innerHTML = '<b>' + (m.place === 'room' ? '🛏️ 내 방' : '🚶 ' + esc(D.places[m.place].n)) + '</b> <small>혼자</small><div class="rel">' + (G.slot === 3 ? '🌌 다들 자는 시간이야 · 누가 올 수도 있어' : '아무도 없어 · 누가 찾아올 수도 있어') + '</div>';
      $('#sConfess').hidden = true;
      return;
    }
    if (isGroup(m)) {
      const party = partyOf(m), t = m.to && party.includes(m.to) ? m.to : '';
      $('#sName').title = '';
      $('#sName').classList.add('grp');
      $('#sName').innerHTML = '<div class="gchips">' + party.map((c) => '<button type="button" class="gchip' + (t === c ? ' on' : '') + '" data-to="' + c + '" style="--c:' + C(c).c + '" title="' + esc(C(c).n) + '에게 말하기"><b>' + esc(C(c).n) + '</b>' + (isX(c) ? '<span>💬</span>' : '<span>❤️' + R(c).aff + '</span>') + '</button>').join('') +
        '<button type="button" class="gchip mem" data-mem="1" title="기억·속마음 보기">📓</button></div><div class="rel">' +
        (t ? '→ <b style="color:' + C(t).c + '">' + esc(C(t).n) + '</b>에게 · ' + (isX(t) ? '조연' : (R(t).lover ? '💕 연인' : D.STAGES[stageOf(t)].n) + ' · ❤️ <span id="sAff">' + R(t).aff + '</span>' + heart(t)) : '👥 모두에게 말하는 중 <small>· 이름을 누르면 그 사람에게</small>') + '</div>';
      $('#sConfess').hidden = !party.some(canConfess);
      return;
    }
    const c = C(m.cid), r = R(m.cid);
    $('#sName').classList.remove('grp');
    $('#sName').title = '눌러서 ' + c.n + '의 기억·속마음 보기';
    $('#sName').innerHTML = '<b style="color:' + c.c + '">' + c.n + '</b> <small>' + c.sp + ' · ' + c.role + '</small> <span class="memtip">📓</span><div class="rel">' + (m.x ? '💬 수다 중 · 시간은 안 흘러' : (r.lover ? '💕 연인' : D.STAGES[stageOf(m.cid)].n) + ' · ❤️ <span id="sAff">' + r.aff + '</span>' + heart(m.cid)) + '</div>';
    const can = canConfess(m.cid);
    $('#sConfess').hidden = !can;
  }
  function canConfess(cid) {
    if (isX(cid)) return false;
    const r = R(cid);
    return !G.lover && !r.lover && stageOf(cid) >= 3 && (r.cool || 0) <= G.day && !(G.meet && G.meet.ended);
  }
  function fmtMe(t) {
    // *행동*은 기울여서
    return esc(t).replace(/\*([^*]+)\*/g, '<i>$1</i>');
  }
  // 📖 소설 보기: 내 말은 “따옴표”, 내 행동은 문장 그대로
  function meNovel(t) {
    const out = [];
    String(t || '').split(/(\*[^*]+\*)/).forEach((seg) => {
      const a = seg.match(/^\*([^*]+)\*$/);
      if (a) out.push('<span class="ma">' + esc(a[1].trim()) + '</span>');
      else if (seg.trim()) out.push('<span class="ms">“' + esc(seg.trim()) + '”</span>');
    });
    return '<b class="nm">' + esc(ME()) + '</b>' + out.join(' ');
  }
  const narrHtml = (t) => esc(t).replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/((?:&quot;|“|「|『)[^<]{1,200}?(?:&quot;|”|」|』))/g, '<span class="q">$1</span>');
  function renderLog(toEnd) {
    const m = G.meet, solo = !!m.solo, cid = m.cid, r = solo ? { log: selfLog() } : R(cid), c = solo ? { n: ME(), c: '#9fc3e3' } : C(cid);
    const spk = (e) => (e.who && C(e.who)) || c; // 단체 대화: 그 줄을 말한 사람
    const pinB = (i) => (solo ? '' : '<button class="pin" data-pin="' + i + '" title="고정 메모로">📌</button>'); // 혼자 있을 땐 고정 메모 없음
    const toTag = (e) => (e.to && C(e.to) ? ' <small class="to">→ ' + esc(C(e.to).n) + '</small>' : '');
    const from = Math.max(0, r.log.length - 80);
    const html = [], novel = viewOf() === 'novel';
    $('#sLog').classList.toggle('novel', novel);
    $('#scene').classList.toggle('novel', novel); // 소설 보기는 글 칸을 더 넓게
    if (from > 0) html.push('<div class="lsys dim">… 더 예전 대화는 📓 기억에 정리돼 있어</div>');
    for (let i = from; i < r.log.length; i++) {
      const e = r.log[i];
      if (e.r === 'sys') html.push('<div class="lsys">' + esc(e.t.replace(/^\[|\]$/g, '')) + '</div>');
      else if (novel && e.r === 'me') html.push('<div class="nvme" data-i="' + i + '">' + meNovel(e.t) + toTag(e) + pinB(i) + '</div>');
      else if (novel && e.r === 'act') html.push('<p class="nvnarr" data-i="' + i + '">' + narrHtml(e.t) + '</p>');
      else if (novel && e.r === 'npc') html.push('<div class="nvline" data-i="' + i + '" style="--c:' + spk(e).c + '"><p>' + (e.who ? '<b class="nm sp">' + esc(spk(e).n) + '</b>' : '') + '“' + esc(e.t.replace(/^["“]+|["”]+$/g, '')) + '”</p>' + pinB(i) + '</div>');
      else if (e.r === 'me') html.push('<div class="lme" data-i="' + i + '"><div class="bub">' + fmtMe(e.t) + toTag(e) + '</div>' + pinB(i) + '</div>');
      else if (e.r === 'act') html.push('<div class="lact" data-i="' + i + '">' + esc(e.t) + '</div>');
      else if (e.r === 'npc') html.push('<div class="lnpc" data-i="' + i + '" style="--c:' + spk(e).c + '"><span class="who">' + esc(spk(e).n) + '</span><div class="bub">' + esc(e.t) + '</div>' + pinB(i) + '</div>');
      else if (e.r === 'note') html.push('<div class="lnote ' + (e.k || '') + '">' + esc(e.t) + '</div>');
      else if (e.r === 'cg') html.push(cgHtml(e, i));
    }
    if (busy && G.meet) html.push('<div class="ltyping"><span></span><span></span><span></span> ' + (solo ? '이야기를 쓰는 중…' : (isGroup(m) ? '다들' : esc(c.n) + iga(c.n).slice(c.n.length)) + ' 생각하는 중…') + '</div>');
    const box = $('#sLog');
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = html.join('');
    if (toEnd || atEnd) box.scrollTop = box.scrollHeight;
  }
  function renderChips() {
    const m = G.meet;
    const list = m && !m.ended && !busy ? m.sugg || [] : [];
    $('#sChips').innerHTML = list.map((s, i) => '<button class="chip" data-s="' + i + '">' + fmtMe(s) + '</button>').join('');
  }
  // 입력칸이 비었을 때 '▶ 이어서'로 이야기를 진행할 수 있는지 (연애 상대와 대화 중, 고백 쓰는 중이 아닐 때)
  const canCont = () => !!(G && G.meet && !G.meet.x && !G.meet.ended && !confessMode);
  function sendLabel() {
    if (busy) return;
    const empty = !$('#sInput').value.trim();
    $('#sSend').textContent = empty && canCont() ? '▶ 이어서' : '보내기';
    $('#sSend').title = empty && canCont() ? '말 없이 이야기를 이어서 진행해' : '';
  }
  function renderInput() {
    const m = G.meet;
    const done = !m || m.ended;
    const left = m ? (m.x ? D.XTALK_MAX : D.TALK_MAX) - m.talk : 0;
    $('#sInput').disabled = done || busy;
    $('#sAct').disabled = done || busy;
    $('#sSend').textContent = busy ? '멈추기' : '보내기';
    sendLabel();
    $('#sSend').classList.toggle('stop', busy);
    $('#sSend').disabled = done && !busy;
    $('#sRetry').disabled = busy || !m || !m.turns.length;
    $('#sUndo').disabled = busy || !m || !m.turns.some((t) => t.mode !== 'greet' && t.mode !== 'join');
    $('#sLeft').innerHTML = done ? '<b class="gold-t">' + (G.finPending ? '🎆 엔딩이 기다려! 위의 🚪를 눌러 줘' : '대화 끝! 위의 🚪를 눌러 줘') + '</b>' : (m && m.x ? '남은 수다 <b>' + left + '</b>번 · 시간 안 흘러' : '🕐 ' + SLOT_E[G.slot] + ' ' + clockOf(G.min) + (m && m.gain ? ' · 이번 때 ❤️ ' + (m.gain > 0 ? '+' : '') + m.gain : ''));
    const gto = m && isGroup(m) ? (m.to && partyOf(m).includes(m.to) ? C(m.to).n + '에게 ' : '모두에게 ') : '';
    $('#sInput').placeholder = confessMode ? '💌 ' + (gto && m.to ? gto : '') + '고백할 말을 써 줘 (진심을 담아서)' : actMode ? '🎭 ' + gto + '행동을 써 줘 (예: 머리를 쓰다듬는다)' : (canCont() ? (gto ? gto + '할 말 · 비우면 이어서' : '하고 싶은 말 · 비우면 이어서 진행') : gto + '하고 싶은 말을 써 줘');
    $('#sAct').setAttribute('aria-pressed', actMode ? 'true' : 'false');
    $('#sAct').classList.toggle('on', actMode);
    $('#scene').classList.toggle('confess', confessMode);
    $('#sLeave').classList.toggle('glow', done);
    const shot = $('#sShot');
    shot.hidden = !m || !!m.x || !!m.solo || !sceneOn();
    shot.disabled = busy || sceneBusy > 0;
    shot.textContent = sceneBusy > 0 ? '📸 그리는 중…' : '📸 그림';
  }
  function setBusy(on, label) {
    busy = on;
    if (G && G.meet && !$('#scene').hidden) {
      renderLog();
      renderChips();
      renderInput();
      if (on && label) { const t = $('#sLog .ltyping'); if (t) t.lastChild.textContent = ' ' + label; }
    }
  }
  function fx(text, cls) {
    const el = document.createElement('div');
    el.className = 'pop ' + (cls || '');
    el.textContent = text;
    $('#sFx').appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }
  function addPin(cid, t, auto) {
    const r = R(cid);
    t = String(t || '').trim().slice(0, 200);
    if (!t || r.pins.some((p) => p.t === t)) return false;
    r.pins.push({ id: newId(), t: '[' + G.day + '일째] ' + t.replace(/^\[\d+일째\]\s*/, ''), auto: !!auto });
    while (r.pins.length > PINS_MAX) { const i = r.pins.findIndex((p) => p.auto); r.pins.splice(i >= 0 ? i : 0, 1); }
    return true;
  }
  function addRumor(t) {
    t = String(t || '').trim().slice(0, 160);
    if (!t) return;
    G.rumors.push({ d: G.day, t });
    while (G.rumors.length > RUMORS_MAX) G.rumors.shift();
  }

  /* 한 차례: (해솔 입력 →) AI 대답. 여럿이 있는 자리면 단체로 (mode 'join' = 옮겨 온 곳에 있던 사람들이 맞아 주는 차례) */
  async function turn(mode, input) {
    if (busy || !G.meet) return;
    if (G.meet.solo) return soloTurn(mode, input);
    const m = G.meet;
    const party = partyOf(m), grp = party.length > 1;
    if (!m.gains) m.gains = {};
    if (!m.moods) m.moods = {};
    // 이번 말·행동이 향한 사람: 둘이면 그 사람, 단체면 고백은 고른 사람·말은 이름이 나온 사람이나 고른 사람
    const aim = grp ? (mode === 'confess' ? targetOf(m) : mode === 'say' ? aimOf(m, input) : '') : m.cid;
    const cid = mode === 'confess' ? aim : m.cid, r = R(cid), c = C(cid);
    const rec = { mode, input: input || '', cid: m.cid, with: (m.with || []).slice(), to: m.to || '', newc: (m.newc || []).slice(), spoke: (m.spoke || []).slice(), moods: Object.assign({}, m.moods), gains: Object.assign({}, m.gains), who: {},
      logLen: R(m.cid).log.length, aff: R(m.cid).aff, gain: m.gain, dayGain: G.gainDay[m.cid] || 0, pins: R(m.cid).pins.length, rumors: G.rumors.length, talk: m.talk, sugg: m.sugg, mood: m.mood, lover: G.lover, cool: R(m.cid).cool, scenes: m.scenes || 0, slot: G.slot, slotTalk: G.slotTalk || 0, dayOver: !!m.dayOver, place: m.place, clock: clockSnap() };
    party.forEach((pc) => (rec.who[pc] = snapOf(pc)));
    let ok = false, confessOk = false, chain = false;
    if (mode !== 'greet' && mode !== 'cont' && mode !== 'join') {
      const me = { r: 'me', t: input };
      if (grp && m.to && aim === m.to && mode !== 'confess') me.to = aim; // 이름표에서 고른 사람에게 한 말
      pushTo(party, me);
      m.talk++;
      if (mode === 'say' && m.x && m.talk >= D.XTALK_MAX) mode = 'last'; // 조연 수다만 횟수가 있어
    }
    if (mode !== 'greet' && mode !== 'join' && !m.x) G.slotTalk = (G.slotTalk || 0) + 1; // 이번 때에 나눈 대화 (시간 흐름 판단용)
    if (mode === 'confess') confessOk = r.aff >= (m.place === 'festival' ? D.CONFESS_OK - 5 : D.CONFESS_OK);
    ctrl = new AbortController();
    setBusy(true);
    try {
      for (const pc of party) await ensureMemory(pc);
      setBusy(true);
      const res = await aiFit(() => (grp ? buildGroupPrompt(party, mode, { ok: confessOk, to: aim, newc: rec.newc }) : buildPrompt(m.cid, mode, { ok: confessOk })), { tok: grp ? Math.min(2048, Math.round(lenTok() * 1.15)) : lenTok() });
      const p = parseReply(res.text, m.cid, grp ? { group: party, to: aim } : null);
      if (!p.parts.length) throw new Error((grp ? '' : c.n + '의 ') + '대답을 못 알아들었어. ↻ 다시를 눌러 줘.');
      // 🚶 장소: AI가 '장소:'에 적은 곳으로 (빠뜨렸으면 내 말·행동에 '○○로 간다'가 있을 때만). '그대로'라고 했으면 안 옮김
      let newc = [];
      if (!m.x && mode !== 'greet' && mode !== 'join') {
        const to = p.move ? placeIdOf(p.move) : !p.stay && mode !== 'cont' ? moveIn(input) : '';
        if (to && to !== m.place && D.places[to]) {
          m.place = to;
          pushTo(party, { r: 'sys', t: stamp(to) });
          pushTo(party, { r: 'note', k: 'move', t: '🚶 ' + ro(D.places[to].n) + ' 옮겼어' });
          setBg();
          // 👥 옮겨 간 곳에 이미 있던 사람들은 같이 이야기하게 돼
          if (to !== 'festival' && !festNight()) newc = peopleAt(to).concat(xAt(to)).filter((x) => !party.includes(x));
          if (newc.length) { m.joinKind = 'arrive'; if (G.slot === 3) newc.forEach((x) => { if (to === bedOf(x)) (m.sleep = m.sleep || {})[x] = true; }); }
        }
      }
      p.parts.forEach((x) => pushTo(party, x));
      if (grp) {
        Object.keys(p.moods).forEach((pc) => { if (party.includes(pc)) m.moods[pc] = p.moods[pc]; });
        m.mood = m.moods[m.cid] || m.mood || 'n';
        m.spoke = p.spoke.filter((pc) => party.includes(pc));
        renderStage(true);
      } else setMood(p.mood);
      // 호감도 (연애 상대마다 따로)
      const zero = mode === 'greet' || mode === 'cont' || mode === 'join' || m.x;
      let fxN = 0;
      party.filter((pc) => !isX(pc)).forEach((pc) => {
        const rr = R(pc), dd = grp ? p.deltas[pc] || { d: 0, why: '' } : { d: p.delta, why: p.why };
        let d = zero ? 0 : dd.d;
        if (mode === 'confess' && pc === cid) d = confessOk ? Math.max(d, 3) : -5;
        // 연인이면 스킨십 행동으로는 호감도가 안 깎임 (AI가 깎아도 0으로). 단체에선 그 행동이 향한 사람만
        if (d < 0 && (rr.lover || rr.aff >= loveAff()) && mode === 'say' && isSkin(input) && (!grp || !aim || aim === pc)) d = 0;
        // (한 때·하루에 오를 수 있는 양의 제한은 없앴어)
        if (!d) return;
        rr.aff = Math.max(0, rr.aff + d); // 100을 넘어서도 오름
        m.gain += d;
        m.gains[pc] = (m.gains[pc] || 0) + d;
        G.gainDay[pc] = (G.gainDay[pc] || 0) + d;
        const head = (d > 0 ? '❤️ ' : '💔 ') + (grp ? C(pc).n + ' ' : '') + (d > 0 ? '+' + d : d);
        pushTo(party, { r: 'note', k: d > 0 ? 'up' : 'down', t: head + (dd.why ? ' · ' + dd.why : '') });
        if (fxN) setTimeout(() => fx(head, d > 0 ? 'up' : 'down'), 420 * fxN); // 여럿이면 하나씩 차례로 떠오르게
        else fx(head, d > 0 ? 'up' : 'down');
        fxN++;
      });
      if (p.pin) { let any = false; party.forEach((pc) => { if (addPin(pc, p.pin, true)) any = true; }); if (any) pushTo(party, { r: 'note', k: 'pin', t: '📌 기억했어: ' + p.pin }); }
      if (p.rumor) addRumor(p.rumor);
      if (p.scene && !m.x && mode !== 'greet' && mode !== 'join' && mode !== 'confess' && (m.scenes || 0) < SCENE_AUTO) {
        const sc = grp ? sceneWho(p.scene, party, aim) : cid;
        if (sc) { m.scenes = (m.scenes || 0) + 1; queueScene(sc, p.scene, 'auto'); }
      }
      m.sugg = p.sugg;
      // 🕐 시간: AI가 적은 만큼 시계가 흘러 (조연 수다는 안 흘러). 자정을 넘기면 대화 중에도 다음 날
      if (!m.x && mode !== 'greet' && mode !== 'join') {
        const ti = passTime(p.mins != null ? p.mins : DEF_MIN, (e) => pushTo(partyOf(m), e), m);
        if (ti.slotChanged && festNight() && m.place !== 'festival') {
          m.ended = true;
          newc = [];
          pushTo(party, { r: 'note', k: 'time', t: D.FEST.e + ' ' + D.FEST.n + ' 밤이 됐어! 🚪 자리 뜨기를 누르고 같이 갈 사람을 골라 봐' });
        }
      }
      if (mode === 'confess') {
        if (confessOk) {
          r.lover = true;
          G.lover = cid;
          r.aff = Math.max(r.aff, D.CONFESS_OK);
          addPin(cid, josa(ME(), '과', '와') + ' ' + c.n + iga(c.n).slice(c.n.length) + ' 서로 고백하고 사귀기 시작했어.', false);
          addRumor(iga(ME()) + ' ' + c.n + '에게 고백했대! 둘이 사귄대!');
          queueScene(cid, '고백을 받아 준 순간' + (p.scene ? ' — ' + p.scene : ''), 'confess');
          if (D.ART) endingText(cid);
        } else {
          r.cool = G.day + D.CONFESS_COOL;
          addPin(cid, iga(ME()) + ' 고백했지만, ' + c.n + eunneun(c.n).slice(c.n.length) + ' 아직 마음의 준비가 안 됐다며 미뤘어.', false);
        }
        confessMode = false;
      }
      // 🚪 들고 나기: AI가 '합류:'에 적은 사람이 찾아와 끼고, '떠남:'에 적은 사람은 자리를 떠
      if (!m.x && !m.ended && mode !== 'greet' && mode !== 'join' && mode !== 'confess' && p.join.length) {
        const can = joinables(m);
        const came = p.join.filter((x) => can.includes(x) && !newc.includes(x)).slice(0, Math.max(0, PARTY_MAX - partyOf(m).length));
        came.forEach((x) => addMember(x, rec));
        if (came.length) { const cn = namesOf(came); pushTo(partyOf(m), { r: 'note', k: 'join', t: '🚪 ' + cn + iga(cn).slice(cn.length) + ' 이야기에 끼었어' }); }
      }
      if (newc.length && !m.ended) {
        newc = newc.slice(0, Math.max(0, PARTY_MAX - partyOf(m).length));
        newc.forEach((x) => addMember(x, rec));
        if (newc.length) { const nn = namesOf(newc); pushTo(partyOf(m), { r: 'note', k: 'join', t: '👥 ' + D.places[m.place].n + '에 있던 ' + nn + josa(nn, '과', '와').slice(nn.length) + ' 같이 이야기해' }); }
      } else newc = [];
      if (grp && p.leave.length) {
        const gone = p.leave.filter((x) => party.includes(x));
        if (gone.length && gone.length >= partyOf(m).length) m.ended = true; // 모두 떠나면 자리가 끝남
        else gone.forEach((x) => {
          if (partyOf(m).length < 2) return;
          const gn = C(x).n;
          pushTo(partyOf(m), { r: 'note', k: 'join', t: '🚪 ' + gn + iga(gn).slice(gn.length) + ' 자리를 떴어' });
          dropMember(x);
        });
        if (!partyOf(m).some((x) => !isX(x))) m.ended = true; // 연애 상대가 다 떠나면 끝
      }
      m.newc = newc;
      if (mode === 'join') m.newc = [];
      if (p.end || mode === 'last' || (m.x && m.talk >= D.XTALK_MAX)) m.ended = true;
      m.turns.push(rec);
      ok = true;
      chain = newc.length > 0 && !m.ended; // 옮겨 온 곳에 있던 사람들이 맞아 주는 차례로 이어짐
      touch();
    } catch (e) {
      // 실패하면 원래대로
      restore(rec, true);
      if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 6000);
      else K.toast('멈췄어.', '', 1500);
      if (input && mode !== 'greet') { $('#sInput').value = input.replace(/^\*(.*)\*$/s, (_, a) => (actMode ? a : '*' + a + '*')); autoGrow(); }
      if (mode === 'confess') confessMode = true;
    } finally {
      ctrl = null;
      setBusy(false);
      renderWhen();
      renderStage();
      renderName();
      renderLog(true);
      renderChips();
      renderInput();
      if (ok && mode === 'confess' && confessOk) setTimeout(() => celebrate(cid), 1200);
      else if (ok && m.ended) setTimeout(() => K.toast(G.finPending ? '🎆 엔딩이 기다려. 🚪 자리 뜨기를 눌러 줘' : (isGroup(m) ? '이야기가 끝났어' : C(m.cid).n + iga(C(m.cid).n).slice(C(m.cid).n.length) + ' 이야기를 마쳤어') + '. 🚪 자리 뜨기를 눌러 줘', '', 3000), 400);
    }
    if (chain && G.meet === m) return turn('join');
    return ok;
  }
  function send(text) {
    if (busy) { if (ctrl) ctrl.abort(); return; }
    const m = G.meet;
    if (!m || m.ended) return;
    let t = (text != null ? text : $('#sInput').value).trim();
    if (!t) {
      if (canCont()) return turn('cont');
      $('#sInput').focus();
      return;
    }
    if (text == null) { $('#sInput').value = ''; autoGrow(); }
    if (confessMode) return turn('confess', t);
    if (actMode && text == null && !/^\*.*\*$/s.test(t)) t = '*' + t.replace(/^\*+|\*+$/g, '') + '*';
    else if (!/^\*.*\*$/s.test(t) && looksLikeAction(t)) {
      t = '*' + t + '*';
      if (!actHint) { actHint = true; K.toast('🎭 행동을 쓴 문장이라 행동으로 넣었어', '', 2200); }
    }
    return turn('say', t);
  }
  // 스킨십 행동인지 (별표 속 행동만 봄). 때리기·밀치기처럼 아프게 하는 건 빼
  const SKIN_RE = /(안아|안는|안고|안긴|안겨|안기|껴안|끌어안|포옹|허그|키스|입맞|뽀뽀|손을\s*(꼭\s*)?잡|손잡|깍지|쓰다듬|쓰담|토닥|기대|기댄|팔짱|볼을|볼에|이마에|코를|비비|부비|머리를|귀를|꼬리를|손등|업어|업는|무릎|팔베개|어루만|감싸)/;
  const HURT_RE = /(때리|때린|때려|밀치|밀쳐|떠밀|걷어차|발로\s*차|꼬집|할퀴|뺨|주먹|넘어뜨|목을\s*조|세게\s*친|머리를\s*친)/;
  function isSkin(t) {
    const acts = (String(t || '').match(/\*[^*]+\*/g) || []).join(' ');
    return !!acts && SKIN_RE.test(acts) && !HURT_RE.test(acts);
  }
  // "도윤을 밀어서 넘어뜨린다", "도윤의 귀를 만져줘"처럼 인물을 이름으로 가리키며 행동을 쓴 문장인지
  let actHint = false;
  function looksLikeAction(t) {
    if (/[?？"“”「」『』]/.test(t)) return false; // 묻는 말이나 따옴표가 있으면 말로 둠
    const body = t.replace(/[\s.!~…ㅋㅎ♡♥]+$/u, '');
    const names = ALL().map((c) => C(c).n).filter(Boolean).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!names.length || !new RegExp('(' + names.join('|') + ')이?(을|를|의|에게|한테|와|과|랑|이랑|에)').test(body)) return false;
    if (/(해\s?줘|줘요?|주기|하기|기|함)$/.test(body)) return true; // 시키듯 쓴 말투
    const ch = body.charCodeAt(body.length - 2), last = body.slice(-1);
    if (last !== '다') return false;
    if (body.slice(-2, -1) === '는') return true; // 먹는다, 잡는다
    return ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 === 4; // 받침 ㄴ + 다: 넘어뜨린다, 안아 준다, 한다
  }
  function undoTurn() {
    const m = G.meet;
    if (busy || !m) return;
    // 마지막 '해솔 차례'를 통째로 없던 일로
    let k = m.turns.length - 1;
    while (k >= 0 && (m.turns[k].mode === 'greet' || m.turns[k].mode === 'join')) k--;
    if (k < 0) { K.toast('되돌릴 대화가 없어.', '', 1800); return; }
    const rec = m.turns[k];
    for (let i = m.turns.length - 1; i >= k; i--) restore(m.turns[i]); // 뒤에 이어진 차례(옮겨 간 곳 사람들의 인사)부터 거꾸로
    m.turns.length = k;
    $('#sInput').value = rec.input.replace(/^\*(.*)\*$/s, '*$1*');
    autoGrow();
    renderStage();
    renderName();
    renderLog(true);
    renderChips();
    renderInput();
    touch();
  }
  // 한 차례를 없던 일로. soft = 대답 받다 실패했을 때 (끝남 표시·표정 그림은 건드리지 않음)
  function restore(rec, soft) {
    const m = G.meet;
    if (rec.clock) clockRestore(rec.clock); // 시계 (하루가 넘어갔으면 날짜·식은 호감도·저장점까지)
    // 사람마다: 기록·호감도·고정 메모 (예전 저장에는 맨 앞 사람 것만 있음)
    const who = rec.solo ? rec.who || {} : rec.who && Object.keys(rec.who).length ? rec.who : { [rec.cid || m.cid]: { logLen: rec.logLen, aff: rec.aff, pins: rec.pins, cool: rec.cool, dayGain: rec.dayGain } };
    Object.keys(who).forEach((pc) => {
      const r = G.rel[pc], w = who[pc];
      if (!r) return;
      r.log.length = Math.min(r.log.length, w.logLen);
      r.aff = w.aff;
      G.gainDay[pc] = w.dayGain;
      r.pins.length = Math.min(r.pins.length, w.pins);
      r.cool = w.cool;
      if (w.met != null) { r.met = w.met; r.last = w.last; }
    });
    // 🛏️ 혼자 있던 차례: 찾아온 사람·들어간 곳도 되돌림
    if (rec.solo) {
      Object.assign(m, { solo: true, cid: '', x: false, with: [], to: '', newc: [], spoke: [], moods: {}, gains: {}, joinKind: '', sleep: undefined, talk: rec.talk, sugg: rec.sugg });
      selfLog().length = Math.min(selfLog().length, rec.selfLen);
      if (!soft) m.ended = false;
      if (rec.place && D.places[rec.place]) m.place = rec.place;
      renderStage();
      renderWhen();
      return;
    }
    // 그 자리에 있던 사람들 (끼거나 떠난 것도 되돌림)
    if (rec.cid && C(rec.cid)) {
      m.cid = rec.cid;
      m.with = (rec.with || []).filter((x) => C(x) && x !== rec.cid);
      m.start = meetStartOf(m.cid);
      m.to = rec.to || '';
      m.newc = (rec.newc || []).slice();
      m.spoke = (rec.spoke || []).slice();
      m.moods = Object.assign({}, rec.moods || {});
      m.gains = Object.assign({}, rec.gains || {});
    }
    m.gain = rec.gain;
    G.rumors.length = Math.min(G.rumors.length, rec.rumors);
    m.talk = rec.talk;
    m.sugg = rec.sugg;
    if (!soft) m.ended = false;
    if (rec.mood) { m.mood = rec.mood; if (m.moods) m.moods[m.cid] = rec.mood; }
    if (G.lover !== rec.lover) { if (G.lover) R(G.lover).lover = false; G.lover = rec.lover; }
    m.scenes = rec.scenes || 0;
    if (!rec.clock && rec.slot != null) { G.slot = rec.slot; G.slotTalk = rec.slotTalk || 0; }
    if (rec.place && D.places[rec.place]) m.place = rec.place; // 옮겨 간 것도 되돌림
    renderStage(!soft);
    renderWhen();
  }
  async function retryTurn() {
    const m = G.meet;
    if (busy || !m || !m.turns.length) return;
    const rec = m.turns.pop();
    restore(rec);
    if (rec.mode === 'confess') confessMode = true;
    renderLog(true);
    await turn(rec.mode === 'last' ? 'say' : rec.mode, rec.input || undefined);
  }
  function leave() {
    if (busy) return;
    const m = G.meet;
    if (!m) return showMap();
    const c = C(m.cid);
    confessMode = false;
    actMode = false;
    if (m.x) { G.meet = null; touch(); return showMap(); } // 조연 수다는 시간이 안 흐른다
    if (!m.solo) {
      const gs = m.gains || {}, gk = Object.keys(gs).filter((x) => gs[x] && C(x));
      if (isGroup(m) || gk.length > 1) { if (gk.length) K.toast(gk.map((x) => esc(C(x).n) + ' ' + (gs[x] > 0 ? '❤️ +' : '💔 ') + gs[x]).join(' · '), gk.some((x) => gs[x] > 0) ? 'good' : 'bad', 2600); }
      else if (m.gain) K.toast(c.n + ' ' + (m.gain > 0 ? '❤️ +' : '💔 ') + m.gain, m.gain > 0 ? 'good' : 'bad', 2200);
    }
    // 📍 같이 있던 사람들은 다음 때(아침·낮·밤·새벽이 바뀔 때)까지 이 자리에 있어
    if (!m.solo && D.places[m.place] && m.place !== 'festival') {
      const until = (G.day - 1) * DAY_MIN + nextSlotAt();
      if (!G.stay) G.stay = {};
      partyOf(m).forEach((c) => (G.stay[c] = { p: m.place, until }));
    }
    // 시간은 대화하면서 알아서 흘렀으니, 자리를 떠도 시계는 그대로
    G.meet = null;
    touch();
    if (G.finPending) { G.finPending = false; flush(); return finale(); } // 축제가 끝났으면 엔딩
    if (G.endPending) { G.endPending = false; return endAsk(); }
    showMap();
  }
  function confess() {
    const m = G.meet;
    if (!m || busy) return;
    const cands = partyOf(m).filter(canConfess);
    if (!cands.length) return;
    const go = (t) => {
      const c = C(t);
      K.confirm('💌 <b>' + c.n + '</b>에게 고백할까?<br><small class="dim">아래 칸에 고백할 말을 쓰면 돼. 마음이 충분히 쌓이지 않았으면 미뤄질 수도 있고, 그러면 사흘 동안은 다시 못 해.' + (isGroup(m) ? '<br>👥 다른 사람들도 같이 보고 있어. 저마다 반응할 거야.' : '') + (m.place === 'festival' ? '<br>' + D.FEST.e + ' ' + esc(D.FEST.short) + ' 밤이라 조금 더 잘 받아들여져.' : '') + '</small>', '고백할래', '아직').then((y) => {
        if (!y || G.meet !== m || !partyOf(m).includes(t)) return;
        if (isGroup(m)) m.to = t;
        confessMode = true;
        actMode = false;
        renderName();
        renderStage();
        renderInput();
        $('#sInput').focus();
      });
    };
    if (!isGroup(m)) return go(m.cid);
    if (cands.includes(m.to)) return go(m.to);
    if (cands.length === 1) return go(cands[0]);
    // 👥 여럿이면 누구에게 할지 고름
    const box = K.modal('<h2>💌 누구에게 고백할까?</h2><div class="pick">' + cands.map((x) => '<button class="pickc" data-c="' + x + '"><img src="' + img(x + '_n') + '" alt=""><b>' + esc(C(x).n) + '</b><small>' + D.STAGES[stageOf(x)].n + ' · ❤️ ' + R(x).aff + '</small></button>').join('') + '</div><div class="mbtns"><button class="btn ghost" data-a="x">취소</button></div>', { box: 'pickbox', closeOnBg: true });
    box.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { K.closeModal(); go(b.dataset.c); }));
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
  }

  /* ───────── 📸 특별 장면 (그록이 프롬프트 → 노벨AI가 그림) ───────── */
  let sceneBusy = 0;
  function sceneOn() { return !!(window.WORLD && G && G.ai && G.ai.scenes !== false && pass); }
  const sceneStore = (g) => (g.world ? g.world.id : g.id);
  async function meRefFor(g) {
    try {
      if (g.world) return g.world.me.ref ? { blob: await window.WORLD.artBlob(g.world.id, g.world.me.ref), tag: 'me:' + g.world.me.ref } : null;
      return g.ai.meRef ? { blob: await window.WORLD.artBlob(g.id, g.ai.meRef), tag: 'me:' + g.ai.meRef } : null;
    } catch (e) { return null; }
  }
  async function refFor(g, cid) {
    if (g.world) {
      const c = g.world.chars.find((x) => x.id === cid);
      // 기본 그림(서 있는 그림)을 참조로: 서 있는 그림과 같은 얼굴·그림체로 나와. 기본 그림이 아직 없으면 올린 레퍼런스
      const k = g.world.art[cid + '_raw'] || (c && c.ref);
      return k ? { blob: await window.WORLD.artBlob(g.world.id, k), tag: 'scene:' + k } : null;
    }
    const res = await fetch(img(cid + '_n')).catch(() => null);
    return res && res.ok ? { blob: await res.blob(), tag: 'scene:' + cid } : null;
  }
  function placeTags(g, pid) {
    if (!g.world) return '';
    if (pid === 'room' || /^bed_/.test(pid)) return (g.world.room || {}).tags || ''; // 자는 방은 내 방 그림을 같이 씀
    if (pid === 'festival') return g.world.fest.tags || '';
    return (g.world.places.find((p) => p.id === pid) || {}).tags || '';
  }
  function cgHtml(e, i) {
    let inner;
    if (e.st === 'ok' && e.k) {
      const u = window.WORLD ? window.WORLD.sceneUrl(e.w, e.k, () => { if (G && G.meet && !$('#scene').hidden) renderLog(); }) : null;
      inner = u ? '<img src="' + u + '" alt="" data-cgv="' + i + '">' : '<span class="ph"><i class="spin"></i></span>';
    } else if (e.st === 'fail') inner = '<span class="ph">⚠️ 그림을 못 그렸어<br><small>' + esc(e.err || '') + '</small><br><button type="button" class="mini" data-cgre="' + i + '">↻ 다시 그리기</button></span>';
    else inner = '<span class="ph"><i class="spin"></i><br>📸 그리는 중…</span>';
    return '<div class="lcg' + (e.p ? ' tall' : '') + '"><div class="cgbox">' + inner + '</div>' + (e.t ? '<small>📸 ' + esc(e.t) + '</small>' : '') + '</div>';
  }
  // 단체 대화의 그림 줄은 그 자리에 있던 모두의 기록에 들어 있어. 저장했다 다시 열면 서로 다른 사본이 되니, 같은 id끼리 맞춰 줌
  function syncCg(g, ent) {
    if (!ent || !ent.id) return;
    Object.keys(g.rel).forEach((x) => g.rel[x].log.forEach((e) => { if (e !== ent && e.r === 'cg' && e.id === ent.id) Object.assign(e, { st: ent.st, k: ent.k, w: ent.w, p: ent.p, pr: ent.pr, t: ent.t, err: ent.err }); }));
  }
  const cgAlive = (g, ent) => Object.keys(g.rel).some((x) => g.rel[x].log.some((e) => e === ent || (ent.id && e.r === 'cg' && e.id === ent.id)));
  // 대화 기록 끝에 그림 칸을 만들고 뒤에서 그린다 (그동안 대화는 계속할 수 있어)
  function queueScene(cid, note, why) {
    if (!sceneOn()) return;
    const ent = { r: 'cg', id: newId(), st: 'wait', t: note || '', note: note || '', why, d: G.day, place: G.meet ? G.meet.place : 'room', slot: G.slot, c: cid };
    pushTo(inMeet(cid) ? partyOf(G.meet) : [cid], ent); // 단체 대화면 그 자리에 있는 모두의 기록에
    touch();
    runScene(cid, ent);
  }
  // 그록·노벨AI에 넘길 장면 정보 (대화 기록 속 그 자리 앞의 대화를 같이 넘김)
  async function sceneCall(g, cid, ent, extra) {
    const r = g.rel[cid], c = C(cid);
    const idx = ent ? r.log.indexOf(ent) : -1;
    const recent = r.log.slice(Math.max(0, (idx < 0 ? r.log.length : idx) - 16), idx < 0 ? undefined : idx).map((e) => lineOf(cid, e)).filter(Boolean).slice(-14);
    const pid = (ent && ent.place) || (extra && extra.place) || 'room';
    const P = D.places[pid] || D.places.room;
    const wc = g.world && g.world.chars.find((x) => x.id === cid);
    const ref = await refFor(g, cid), mref = await meRefFor(g);
    return window.WORLD.makeScene(Object.assign({
      meRef: mref && mref.blob, meRefTag: mref && mref.tag,
      w: sceneStore(g), model: g.world ? g.world.model : (g.ai.imgModel || ''), furry: g.world ? g.world.furry : true, style: g.world ? g.world.style || '' : '', interactions: interactsOf(g),
      ref: ref && ref.blob, refTag: ref && ref.tag,
      world: D.WORLD, time: D.SLOTS[ent ? ent.slot : (extra && extra.slot) || 0] || '', place: { name: P.n, about: P.d, tags: placeTags(g, pid) },
      partner: { name: c.n, gender: wc ? wc.gender : c.g === 'male' ? '1boy' : c.g === 'female' ? '1girl' : '', tags: wc ? wc.tags || '' : '', look: wc ? wc.look || '' : String(c.sheet || '').split('\n')[0], own_tags: !!(wc && wc.utags) },
      me: meLook(g),
      stage: r.lover ? '연인' : D.STAGES[D.stageOf(r.aff, r.lover)].n, recent, note: (ent && ent.note) || '',
    }, extra || {}));
  }
  // 특별 장면에 나도 나올 때 쓰는 내 생김새: 설정의 '내 생김새' → 세계에서 적은 생김새 → 기본
  function meLook(g) {
    const own = String((g.ai && g.ai.meLook) || '').trim();
    return {
      name: ME(), has_reference_picture: !!(g.world ? g.world.me.ref : g.ai.meRef),
      gender: own ? '' : g.world ? g.world.me.gender || '' : '',
      tags: own ? '' : g.world ? g.world.me.tags || '' : '',
      look: own || (g.world ? g.world.me.look : '') || (D.ME && D.ME.look) || '',
      own_tags: !own && !!(g.world && g.world.me.utags),
    };
  }
  async function runScene(cid, ent) {
    const g = G, r = g.rel[cid], c = C(cid);
    ent.st = 'wait';
    sceneBusy++;
    if (G === g && G.meet) renderInput();
    try {
      const res = await sceneCall(g, cid, ent);
      ent.st = 'ok';
      ent.k = res.k;
      ent.w = sceneStore(g);
      ent.p = res.portrait ? 1 : 0;
      ent.pr = res.pr;
      if (res.cap) ent.t = res.cap;
      if (!cgAlive(g, ent)) { window.WORLD.dropScene(ent.w, res.k); return; } // 그리는 동안 되돌린 장면은 버림
      syncCg(g, ent);
      g.album.push({ w: ent.w, k: res.k, cap: ent.t || c.n, cid, d: ent.d, p: ent.p, id: ent.id, pr: res.pr });
      if (ent.why === 'confess') r.endCg = { w: ent.w, k: res.k };
      K.toast('📸 ' + esc(c.n) + ' 그림이 나왔어', 'good', 2200);
    } catch (e) {
      ent.st = 'fail';
      ent.err = String(e && e.message || e).slice(0, 120);
      syncCg(g, ent);
      if (e.name !== 'AbortError') K.toast('📸 그림을 못 그렸어: ' + esc(ent.err), 'bad', 5000);
    } finally {
      sceneBusy = Math.max(0, sceneBusy - 1);
      if (G === g) {
        touch();
        if (inMeet(cid) && !$('#scene').hidden) renderLog();
        if (G.meet) renderInput();
        if (!$('#map').hidden) $('#mAlbum').hidden = !G.album.length;
        if (ent.why === 'confess' && !$('#ending').hidden && lastEnding && lastEnding.cid === cid) showEnding(cid, lastEnding.final);
      }
    }
  }
  // 그림 창에서 "이렇게 다시 그려 줘" → 그록이 요청대로 프롬프트를 다시 쓰고 노벨AI가 새로 그림 (원래 그림은 앨범에 남음)
  async function redrawScene(rec, ask, strength) {
    const g = G, cid = rec.cid, r = g.rel[cid], c = C(cid);
    if (!r || !c) return;
    if (sceneBusy) { K.toast('다른 그림을 그리는 중이야. 조금만 기다려 줘', '', 2200); return; }
    const ent = r.log.find((e) => e.r === 'cg' && ((rec.id && e.id === rec.id) || e.k === rec.k)) || null;
    sceneBusy++;
    if (G.meet) renderInput();
    if (ent && inMeet(cid)) { ent.st = 'wait'; renderLog(); }
    K.toast('📸 다시 그리는 중… 다 되면 보여 줄게', '', 2500);
    try {
      const extra = { prev: rec.pr || null, note: (ent && ent.note) || rec.cap || '', strength };
      if (ask) extra.ask = ask;
      else { extra.reuse = rec.pr; extra.cap = rec.cap; } // 같은 프롬프트로 다시 뽑기 (그록 안 부름)
      const res = await sceneCall(g, cid, ent, extra);
      const nrec = { w: sceneStore(g), k: res.k, cap: res.cap || rec.cap || c.n, cid, d: rec.d || g.day, p: res.portrait ? 1 : 0, id: rec.id || (ent && ent.id) || '', pr: res.pr, ask: ask || rec.ask || '' };
      g.album.push(nrec);
      if (ent) { Object.assign(ent, { st: 'ok', k: nrec.k, w: nrec.w, p: nrec.p, t: nrec.cap, pr: nrec.pr }); syncCg(g, ent); }
      if (G === g) {
        touch();
        if (!document.querySelector('#modal.on')) viewPic(nrec, { album: g.album.length - 1 });
        else K.toast('📸 다시 그렸어! 앨범에서 볼 수 있어', 'good', 2500);
      }
    } catch (e) {
      if (ent && ent.k) ent.st = 'ok';
      if (e.name !== 'AbortError') K.toast('📸 다시 못 그렸어: ' + esc(String(e && e.message || e).slice(0, 120)), 'bad', 5000);
    } finally {
      sceneBusy = Math.max(0, sceneBusy - 1);
      if (G === g) {
        if (inMeet(cid) && !$('#scene').hidden) renderLog();
        if (G.meet) renderInput();
      }
    }
  }
  function shot() {
    const m = G && G.meet;
    if (!m || m.x || m.solo || busy || sceneBusy) return;
    const sc = isGroup(m) ? sceneWho('', partyOf(m), m.to || '') : m.cid; // 단체면 고른 사람(연애 상대)
    if (!sc) return;
    queueScene(sc, '', 'manual');
    renderLog(true);
  }
  function viewPic(rec, from) {
    from = from || {};
    const u = window.WORLD.sceneUrl(rec.w, rec.k) || '';
    const pr = rec.pr;
    const row = (t, v) => (v ? '<dt>' + t + '</dt><dd>' + esc(v) + '</dd>' : '');
    const box = K.modal('<div class="gbig wide pic"><img src="' + (u || window.WORLD.BLANK) + '" alt=""></div>' + (rec.cap ? '<p class="mtext">📸 ' + esc(rec.cap) + '</p>' : '') +
      (pr ? '<details class="prv"><summary>📝 그록이 쓴 프롬프트</summary><dl>' +
        row('구도', (pr.orient === 'portrait' ? '세로' : '가로') + ' · ' + (pr.both ? '둘 다 나옴' : '상대만') + ' · 참조 ' + (pr.refs || 1) + '장 · 세기 ' + (+(pr.strength || 1)).toFixed(2)) +
        (rec.ask ? row('내 요청', rec.ask) : '') + row('배경·동작', pr.base) + row(C(rec.cid) ? C(rec.cid).n : '상대', pr.partner) + row((C(rec.cid) ? C(rec.cid).n : '상대') + ' 빼기', pr.partnerNeg) + row(ME(), pr.me) + row(ME() + ' 빼기', pr.meNeg) + row('빼기', pr.negative) +
        '</dl></details>' : '<p class="dim small">이 그림은 프롬프트 기록이 없어 (기능이 생기기 전 그림).</p>') +
      (C(rec.cid) ? '<div class="redraw"><textarea id="rdAsk" rows="2" placeholder="어떻게 다시 그릴까? 예: 내가 ' + esc(josa(C(rec.cid).n, '을', '를')) + ' 밀어서 넘어뜨리는 장면"></textarea>' +
        '<label class="rng">참조 세기 <b id="rdStv">' + (pr && pr.strength ? (+pr.strength).toFixed(2) : '0.60') + '</b><input id="rdSt" type="range" min="0.3" max="1" step="0.05" value="' + (pr && pr.strength ? pr.strength : 0.6) + '"><small>낮을수록 자세·구도가 자유롭고, 높을수록 ' + esc(C(rec.cid).n) + ' 얼굴을 더 닮아</small></label>' +
        '<button class="btn" data-a="redo">🔄 다시 그리기</button><p class="hint">요청을 적으면 그록이 그대로 프롬프트를 다시 써. 비워 두면 같은 프롬프트로 다시 뽑아. 한 번에 5 Anlas고, 지금 그림은 앨범에 남아.</p></div>' : '') +
      '<div class="mbtns"><a class="btn ghost" data-a="dl" download="' + esc(String(rec.cap || 'scene').replace(/[\\/:*?"<>|]+/g, '')) + '.webp" href="' + (u || '#') + '">⬇️ 저장</a>' +
      (from.album != null ? '<button class="btn ghost" data-a="del">🗑️ 앨범에서 빼기</button>' : '') + '<button class="btn main" data-a="x">닫기</button></div>', { box: 'wide', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    if (!u) window.WORLD.ensure(rec.w, rec.k).then((x) => { const im = box.querySelector('img'); if (im) im.src = x; const a = box.querySelector('[data-a=dl]'); if (a) a.href = x; }).catch(() => { });
    const redo = box.querySelector('[data-a=redo]');
    const st = box.querySelector('#rdSt');
    if (st) st.oninput = () => (box.querySelector('#rdStv').textContent = (+st.value).toFixed(2));
    if (redo) redo.onclick = () => {
      const ask = box.querySelector('#rdAsk').value.trim();
      if (!ask && !pr) { K.toast('어떻게 다시 그릴지 적어 줘', '', 2000); box.querySelector('#rdAsk').focus(); return; }
      K.closeModal();
      redrawScene(rec, ask, st ? +st.value : 0.6);
    };
    const del = box.querySelector('[data-a=del]');
    if (del) del.onclick = () => {
      const i = G.album.indexOf(rec);
      if (i >= 0) G.album.splice(i, 1);
      touch();
      K.closeModal();
      if (!$('#map').hidden) $('#mAlbum').hidden = !G.album.length;
      K.toast('앨범에서 뺐어', '', 1500);
    };
  }
  function albumModal() {
    const list = (G.album || []).slice().reverse();
    const box = K.modal('<h2>🖼️ 앨범 <small class="dim">' + list.length + '장</small></h2>' + (list.length ? '<div class="album">' + list.map((a, i) => '<button type="button" class="ath' + (a.p ? ' tall' : '') + '" data-al="' + i + '"><img alt="" data-w="' + esc(a.w) + '" data-k="' + esc(a.k) + '"><small>' + esc(a.d + '일째 · ' + a.cap) + '</small></button>').join('') + '</div>' : '<p class="dim">아직 그림이 없어. 특별한 순간이 오면 📸 그림이 그려져.</p>') +
      '<div class="mbtns"><button class="btn main" data-a="x">닫기</button></div>', { box: 'wide', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelectorAll('img[data-k]').forEach((im) => {
      const u = window.WORLD.sceneUrl(im.dataset.w, im.dataset.k, (x) => (im.src = x));
      if (u) im.src = u;
    });
    box.querySelectorAll('[data-al]').forEach((b) => (b.onclick = () => { const a = list[+b.dataset.al]; K.closeModal(); viewPic(a, { album: G.album.indexOf(a) }); }));
  }
  // 나만의 세계: 고백이 이루어지면 엔딩 제목·한 줄을 AI가 써 줘
  async function endingText(cid) {
    const c = C(cid), r = R(cid), g = G;
    try {
      const sys = '너는 연애 시뮬레이션 게임의 엔딩 문구를 쓰는 작가야. 요청한 형식만 써. 한국어로만 써.';
      const lines = r.log.slice(-14).map((e) => lineOf(cid, e)).filter(Boolean).join('\n');
      const user = '[세계]\n' + String(D.WORLD).slice(0, 800) + '\n\n[인물] ' + c.n + '\n' + String(c.sheet).slice(0, 600) + '\n\n[고백 장면]\n' + lines + '\n\n' +
        josa(ME(), '과', '와') + ' ' + c.n + '의 연애 엔딩에 쓸 제목과 한 줄을 써 줘. 둘의 이야기와 성격이 묻어나게, 담백하고 여운 있게.\n[출력 형식]\n제목: (12자 안)\n한 줄: (45자 안, ' + ME() + '의 시점)';
      const res = await ai(sys, user, { tok: 300, temp: 0.8 });
      const t = (res.text.match(/제목\s*[:：]\s*(.+)/) || [])[1], d = (res.text.match(/한\s*줄\s*[:：]\s*(.+)/) || [])[1];
      if (t) r.endT = t.replace(/["「」『』*]/g, '').trim().slice(0, 30);
      if (d) r.endD = d.replace(/^["「]|["」]$/g, '').trim().slice(0, 90);
      if (G === g) {
        touch();
        if (!$('#ending').hidden && lastEnding && lastEnding.cid === cid) showEnding(cid, lastEnding.final);
      }
    } catch (e) { }
  }

  /* ───────── 🌍 나만의 세계 잇기 (world.js와 주고받는 것) ───────── */
  async function loadArt(W) {
    const box = K.modal('<h2>🎨 그림 불러오는 중…</h2><div class="gbar"><i id="laBar"></i></div><p class="dim" id="laTxt"></p>', { box: 'small' });
    try {
      await window.WORLD.load(W, (d, n) => { const b = box.querySelector('#laBar'), t = box.querySelector('#laTxt'); if (b) b.style.width = Math.round((d / Math.max(1, n)) * 100) + '%'; if (t) t.textContent = d + ' / ' + n; });
    } finally { K.closeModal(); }
  }
  async function createWorld(W) {
    useWorld(W);
    G = newGame();
    G.world = W;
    st.set('ab_last', G.id, true);
    dirty = true;
    await flush();
  }
  function freshStart() {
    const rel = {};
    ALL().forEach((c) => (rel[c] = relInit(c)));
    Object.assign(G, { rel, day: 1, slot: 0, min: WAKE, stay: {}, meet: null, rumors: [], lover: null, free: false, finished: false, xdone: {}, self: { log: [] }, snaps: [], finPending: false, endPending: false });
  }
  // 그림을 다 그리고 '게임 시작'을 누르면 (세계를 만든 그 저장으로)
  function startWorld(W) {
    useWorld(W);
    if (!G || G.world !== W) { G = newGame(); G.world = W; }
    else freshStart(); // 일정·처음 호감도가 세계 정리 뒤에 정해져서 새로 맞춤
    startDay();
    snapDay();
    st.set('ab_last', G.id, true);
    dirty = true;
    flush();
    showPrologue(() => { showMap(); K.toast('☀️ 1일째 아침. 누구부터 만나 볼까?', 'gold', 3000); });
  }
  // 같은 세계로 새 저장
  function startWorldGame(W) {
    useWorld(W);
    G = newGame();
    G.world = W;
    startDay();
    snapDay();
    st.set('ab_last', G.id, true);
    dirty = true;
    flush();
    showMap();
    K.toast('☀️ 1일째 아침. 누구부터 만나 볼까?', 'gold', 3000);
  }
  function backToGame() {
    if (!G) return showTitle();
    useWorld(G.world || null);
    if (G.finished && !G.free) return showEnding(G.lover, true);
    G.meet ? showScene() : showMap();
  }
  function worldChanged(W) { if (G && G.world === W) useWorld(W); }
  let artTimer = null;
  function artReady() {
    clearTimeout(artTimer);
    artTimer = setTimeout(() => {
      if (!G || !D.ART) return;
      if (!$('#map').hidden) showMap();
      else if (!$('#scene').hidden && G.meet) {
        $('#sBg').style.backgroundImage = '';
        setBg();
        $('#sChar').src = img(G.meet.cid + '_' + (G.meet.mood || 'n'));
        $('#sChars').innerHTML = '';
        renderStage();
      }
    }, 400);
  }

  /* ───────── 엔딩 ───────── */
  let lastEnding = null;
  function celebrate(cid) {
    const c = C(cid);
    const box = K.modal('<h2>💕 ' + c.n + iga(c.n).slice(c.n.length) + ' 고백을 받아 줬어!</h2><p class="mtext">이제 둘은 연인이야. 엔딩을 보고, 그다음엔 연인으로 계속 대화할 수 있어.</p><div class="mbtns"><button class="btn main" data-a="e">💌 엔딩 보기</button><button class="btn ghost" data-a="x">나중에</button></div>', { box: 'small' });
    box.querySelector('[data-a=e]').onclick = () => { K.closeModal(); showEnding(cid, false); };
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
  }
  function showEnding(cid, final) {
    screen('ending');
    lastEnding = { cid, final };
    const e = cid ? Object.assign({}, C(cid).end) : D.FRIEND_END;
    const fbg = img(D.places.festival.bg);
    let pic;
    if (cid) {
      const r = R(cid);
      if (r.endT) e.t = r.endT;
      if (r.endD) e.d = r.endD;
      if (!e.t) e.t = josa(C(cid).n, '과', '와') + ' ' + ME();
      if (!e.d) e.d = '마음이 닿았다. 이제 둘은 연인이다.';
      const cg = r.endCg && !e.cg && window.WORLD ? window.WORLD.sceneUrl(r.endCg.w, r.endCg.k, () => { if (!$('#ending').hidden) showEnding(cid, final); }) : null;
      // 손으로 만든 엔딩 그림(아비스-7)이 있으면 그걸, 없으면 고백 순간에 그린 그림
      pic = e.cg ? '<img class="cg" src="' + img(e.cg) + '" alt="">' : cg ? '<img class="cg" src="' + cg + '" alt="">' : '<div class="cg pcg" style="background-image:url(' + fbg + ')"><img src="' + img(cid + '_b') + '" alt=""></div>';
    } else pic = '<div class="cg pcg group" style="background-image:url(' + fbg + ')">' + D.LI.map((c) => '<img src="' + img(c + '_h') + '" alt="">').join('') + '</div>';
    const kind = cid ? 'LOVE ENDING · ' + C(cid).n : 'FRIEND ENDING';
    const btns = final
      ? '<button class="btn main" data-a="free">🌊 ' + (D.ART ? '이야기' : '여름') + ' 끝나고도 계속하기</button><button class="btn" data-a="title">🏠 처음 화면</button>'
      : '<button class="btn main" data-a="back">💕 연인으로 계속 대화하기</button><button class="btn" data-a="title">🏠 처음 화면</button>';
    $('#eBox').innerHTML = pic + '<div class="etxt" style="--c:' + e.c + '"><div class="ek">' + kind + '</div><h2>' + esc(e.t) + '</h2><p>' + esc(e.d) + '</p><p class="dim">' + G.day + '일째까지의 ' + (D.ART ? '이야기' : '여름') + (cid ? ' · 만난 횟수 ' + R(cid).met + '번' : '') + '</p><div class="mbtns">' + btns + '</div></div>';
    const b = (a) => $('#eBox [data-a=' + a + ']');
    if (b('free')) b('free').onclick = () => { G.free = true; G.finished = false; touch(); showMap(); };
    if (b('back')) b('back').onclick = () => (G.meet ? showScene() : showMap());
    if (b('title')) b('title').onclick = () => { flush(); showTitle(); };
  }

  /* ───────── 기억 창 ───────── */
  // 💗 연애·스킨십할 때 모습 (기억 창에서 고친 게 있으면 그걸, 없으면 세계 만들 때 적은 것)
  const loveOf = (cid) => { const r = R(cid); return String(r && r.love != null ? r.love : (C(cid).love || '')).trim(); };
  function loveText(cid, stg) {
    const t = loveOf(cid), r = R(cid);
    if (!t || isX(cid) || stg < 2) return '';
    const how = stg >= 4 ? (r.lover ? '이제 연인이니' : '이제 연인만큼 가까우니') + ' 이 모습대로 해' : stg === 3 ? '마음이 깊어져서 이 모습이 꽤 드러나기 시작했어' : '마음이 커질수록 조금씩 이렇게 변해 가. 지금은 아주 살짝만 비쳐';
    return '[연애·스킨십할 때 ' + C(cid).n + '의 모습] (' + how + ')\n' + t;
  }
  // 💗 연애·스킨십할 때 나(주인공)는: 설정에서 고친 게 있으면 그걸, 없으면 세계 만들 때 적은 것
  const meLoveOf = () => String(G.ai.meLove != null ? G.ai.meLove : (G.world && G.world.me.love) || '').trim();
  function meLoveText(cid, stg) {
    const t = meLoveOf(), r = R(cid);
    if (!t || isX(cid) || stg < 2) return '';
    const how = stg >= 4 ? (r.lover ? '연인이라 이미 잘 알아' : '아주 가까워서 이미 잘 알아') + '. 자연스럽게 맞춰 줘' : stg === 3 ? '꽤 알게 됐어. 가끔 맞춰 줘' : '조금씩 알아 가는 중이야';
    return '[연애·스킨십할 때 ' + ME() + '] (' + how + ')\n' + t;
  }
  // 💭 속마음: 지금 이 인물이 {나}에 대해 속으로 하는 생각 (그 인물의 1인칭 혼잣말)
  async function innerThought(cid) {
    const c = C(cid), r = R(cid), x = isX(cid), me = ME();
    const sys = '너는 연애 시뮬레이션 게임 「' + D.TITLE + '」에서 ' + c.n + '의 속마음을 대신 적는 작가야. 한국어로만 써. 영어·한자를 섞지 마.';
    const blocks = ['[인물: ' + c.n + ']\n' + c.sheet];
    if (!x) blocks.push('[관계]\n호감도 ' + r.aff + ' · 단계: ' + (r.lover ? '연인(사귀는 중)' : D.STAGES[stageOf(cid)].n));
    const lv = x ? '' : loveText(cid, stageOf(cid));
    if (lv) blocks.push(lv);
    if (r.pins.length) blocks.push('[고정 메모]\n' + r.pins.map((p) => '- ' + p.t).join('\n'));
    if (r.notes.trim()) blocks.push('[기억 노트]\n' + r.notes.trim().slice(-1500));
    const recent = r.log.slice(-24).map((e) => lineOf(cid, e)).filter(Boolean).join('\n');
    if (recent) blocks.push('[최근 대화]\n' + recent);
    if (r.inner && r.inner.own && r.inner.t) blocks.push('[' + ME() + '가 정해 둔 속마음] (이 마음을 바탕으로, 최근 대화에 맞게 이어서 써)\n' + r.inner.t);
    blocks.push('[할 일]\n' + iga(c.n) + ' 지금 ' + me + '에 대해 속으로 하고 있는 생각을 ' + c.n + '의 1인칭 혼잣말로 3~5문장 써. ' +
      (x ? '연애 감정 말고, ' + me + '에 대한 솔직한 인상과 요즘 생각을 담아.' : '겉으로는 말 못 한 마음, 요즘 신경 쓰이는 일, ' + me + '에게 바라는 것을 담아.') +
      ' 말투는 ' + c.n + '답게. 따옴표·제목·설명 없이 본문만.');
    const res = await ai(sys, M(blocks.join('\n\n')), { tok: 500, temp: 0.85 });
    const t = String(res.text || '').replace(/^\s*(속마음|혼잣말)\s*[:：]\s*/, '').replace(/^["“「『]+|["”」』]+$/g, '').replace(/\s*\n+\s*/g, ' ').trim().slice(0, 500);
    if (!t) throw new Error('속마음을 못 엿봤어. 다시 눌러 줘.');
    r.inner = { t, d: G.day, s: G.slot };
    touch();
    return t;
  }
  function memoryModal(first) {
    let cur = first || (G.meet && !G.meet.solo ? targetOf(G.meet) : D.LI[0]);
    const box = K.modal('<h2>📓 기억</h2><div class="mtabs">' + D.LI.map((c) => '<button data-t="' + c + '">' + C(c).n + '</button>').join('') + '<span class="msep"></span>' + D.XLI.map((c) => '<button class="xt" data-t="' + c + '">' + C(c).n + '</button>').join('') + '<button data-t="rumor">📢 소문</button></div><div id="memBody"></div><div class="mbtns"><button class="btn main" data-a="x">닫기</button></div>', { box: 'wide mem', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => { K.closeModal(); if (G.meet) { renderName(); } };
    const tabs = box.querySelectorAll('.mtabs button');
    tabs.forEach((b) => (b.onclick = () => { cur = b.dataset.t; draw(); }));
    function draw() {
      tabs.forEach((b) => b.classList.toggle('on', b.dataset.t === cur));
      const body = box.querySelector('#memBody');
      if (cur === 'rumor') {
        body.innerHTML = '<p class="hint">' + esc(D.HOME) + ' 사람들이 다 아는 일이야. 모든 인물이 대화할 때 최근 ' + RUMORS_SHOW + '개를 봐. (질투할 수도 있어)</p><div class="pins">' + (G.rumors.length ? G.rumors.map((x, i) => '<div class="pinrow"><span class="pd">' + x.d + '일째</span><input data-ru="' + i + '" value="' + esc(x.t) + '"><button data-rdel="' + i + '" title="지우기">✕</button></div>').join('') : '<p class="dim">아직 소문이 없어</p>') + '</div>';
        body.querySelectorAll('[data-ru]').forEach((el) => (el.onchange = () => { G.rumors[+el.dataset.ru].t = el.value.trim(); touch(); }));
        body.querySelectorAll('[data-rdel]').forEach((el) => (el.onclick = () => { G.rumors.splice(+el.dataset.rdel, 1); touch(); draw(); }));
        return;
      }
      const r = R(cur), c = C(cur);
      const unsum = textOf(cur, r.log.slice(r.sumUpTo)).length;
      body.innerHTML =
        '<div class="memhead"><img src="' + img(cur + '_n') + '" alt=""><div><b>' + c.n + '</b> · ' + (isX(cur) ? '💬 조연' : '<span id="stgNow">' + (r.lover ? '💕 연인' : D.STAGES[stageOf(cur)].n) + '</span> · ❤️ <input id="affEd" class="affed" type="number" inputmode="numeric" min="0" max="999" step="1" value="' + r.aff + '" title="호감도 직접 고치기">') + '<br><small class="dim">대화 ' + r.log.filter((e) => e.r === 'me').length + '번 · 아직 요약 안 한 최근 대화 ' + unsum.toLocaleString('ko-KR') + '자 (통째로 기억)</small></div></div>' +
        '<h3>💭 속마음 <small class="dim">' + (r.inner ? r.inner.d + '일째 ' + (D.SLOTS[r.inner.s] || '') + ' 기준' : 'AI가 지금 ' + esc(c.n) + '의 마음을 엿봐 줘') + '</small></h3>' +
        '<textarea id="innerEd" class="inner" rows="4" placeholder="아직 안 엿봤어. 엿보거나 직접 적어 줘. (예: 요즘 자꾸 ' + esc(ME()) + ' 생각이 나. 먼저 말 걸고 싶은데 용기가 안 나.)">' + esc(r.inner ? r.inner.t : '') + '</textarea>' +
        '<div class="row"><small class="dim" id="innerNote">' + (r.inner && r.inner.own ? '✍️ 직접 고친 속마음 · 대화에 반영 중' : '직접 고치면 대화할 때 ' + esc(c.n) + '의 속마음으로 들어가') + '</small><button class="btn ghost" id="innerGo">' + (r.inner ? '💭 다시 엿보기' : '💭 속마음 엿보기') + '</button></div>' +
        (isX(cur) ? '' : '<h3>💗 연애·스킨십할 때 <small class="dim">호감도 ' + ((D.STAGES[2] || {}).min || 45) + '(설렘)부터 살짝, ' + ((D.STAGES[3] || {}).min || 70) + '(썸)이면 꽤, 연인이면 그대로 드러나</small></h3>' +
          '<textarea id="loveEd" rows="3" placeholder="예: 마음이 커질수록 먼저 손을 잡으려 한다. 뽀뽀할 때는 수줍어하면서도 눈을 꼭 감는다.">' + esc(loveOf(cur)) + '</textarea>' +
          '<p class="hint" id="loveNow">' + (stageOf(cur) >= 2 ? '지금 단계(' + esc(D.STAGES[stageOf(cur)].n) + ')라서 대화에 들어가고 있어.' : '아직은 대화에 안 들어가. 설렘 단계부터 들어가.') + '</p>') +
        '<h3>📌 고정 메모 <small class="dim">절대 안 빠져. 이름·약속·첫 키스 같은 것</small></h3><div class="pins">' +
        (r.pins.length ? r.pins.map((p, i) => '<div class="pinrow"><span class="pd">' + (p.auto ? '자동' : '직접') + '</span><input data-pi="' + i + '" value="' + esc(p.t) + '"><button data-pdel="' + i + '" title="지우기">✕</button></div>').join('') : '<p class="dim">아직 없어. 대화 옆 📌을 누르거나 아래에 적어 줘.</p>') +
        '</div><div class="pinadd"><input id="pinNew" placeholder="새 고정 메모 (예: 토요일마다 같이 산책하기로 했다)"><button class="btn" id="pinAdd">추가</button></div>' +
        '<h3>🧠 기억 노트 <small class="dim">오래된 대화를 AI가 요약해 둔 것. 직접 고쳐도 돼</small></h3><textarea id="noteEd" rows="9" spellcheck="false">' + esc(r.notes) + '</textarea>' +
        '<div class="row"><small class="dim" id="noteLen">' + r.notes.length.toLocaleString('ko-KR') + '자</small><button class="btn ghost" id="noteNow">지금 정리하기</button></div>';
      body.querySelectorAll('[data-pi]').forEach((el) => (el.onchange = () => { const v = el.value.trim(); if (v) r.pins[+el.dataset.pi].t = v; else r.pins.splice(+el.dataset.pi, 1); touch(); }));
      body.querySelectorAll('[data-pdel]').forEach((el) => (el.onclick = () => { r.pins.splice(+el.dataset.pdel, 1); touch(); draw(); }));
      body.querySelector('#pinAdd').onclick = () => { const v = body.querySelector('#pinNew').value.trim(); if (!v) return; r.pins.push({ id: newId(), t: v, auto: false }); touch(); draw(); };
      body.querySelector('#pinNew').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); body.querySelector('#pinAdd').click(); } };
      const le = body.querySelector('#loveEd');
      if (le) le.oninput = () => { r.love = le.value; touch(); };
      // ❤️ 호감도 직접 고치기 (단계도 같이 바뀜. 연인은 고백해야 돼)
      const ae = body.querySelector('#affEd');
      if (ae) ae.onchange = () => {
        const v = Math.max(0, Math.min(999, Math.round(+ae.value)));
        if (!Number.isFinite(v)) { ae.value = r.aff; return; }
        if (v === r.aff) return;
        const was = r.aff;
        r.aff = v;
        ae.value = v;
        r.log.push({ r: 'note', k: v > was ? 'up' : 'down', t: '✍️ 호감도를 직접 ' + was + ' → ' + v + (v > was ? '로' : '으로') + ' 바꿨어' });
        touch();
        const sn = body.querySelector('#stgNow');
        if (sn) sn.textContent = r.lover ? '💕 연인' : D.STAGES[stageOf(cur)].n;
        const ln = body.querySelector('#loveNow');
        if (ln) ln.textContent = stageOf(cur) >= 2 ? '지금 단계(' + D.STAGES[stageOf(cur)].n + ')라서 대화에 들어가고 있어.' : '아직은 대화에 안 들어가. 설렘 단계부터 들어가.';
        if (inMeet(cur)) { renderName(); renderLog(); }
        K.toast('❤️ ' + c.n + ' 호감도 ' + v, 'good', 1500);
      };
      // 💭 속마음 직접 고치기 (고친 건 대화에 들어감, 다 지우면 없앰)
      const ie = body.querySelector('#innerEd');
      ie.oninput = () => {
        const v = ie.value.trim();
        if (v) r.inner = { t: ie.value.slice(0, 2000), d: G.day, s: G.slot, own: true };
        else delete r.inner;
        body.querySelector('#innerNote').textContent = v ? '✍️ 직접 고친 속마음 · 대화에 반영 중' : '직접 고치면 대화할 때 ' + c.n + '의 속마음으로 들어가';
        touch();
      };
      body.querySelector('#innerGo').onclick = async () => {
        if (busy) return;
        const bt = body.querySelector('#innerGo');
        bt.disabled = true; bt.textContent = '엿보는 중…';
        ctrl = new AbortController();
        setBusy(true, '💭 ' + C(cur).n + '의 속마음을 엿보는 중…');
        try { await innerThought(cur); }
        catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 5000); }
        finally { ctrl = null; setBusy(false); draw(); }
      };
      const ed = body.querySelector('#noteEd');
      ed.oninput = () => { r.notes = ed.value; body.querySelector('#noteLen').textContent = r.notes.length.toLocaleString('ko-KR') + '자'; touch(); };
      body.querySelector('#noteNow').onclick = async () => {
        if (busy) return;
        const bt = body.querySelector('#noteNow');
        bt.disabled = true; bt.textContent = '정리하는 중…';
        ctrl = new AbortController();
        try {
          const f = await ensureMemory(cur, true);
          K.toast(f ? '🧠 기억 노트에 정리했어' : '정리할 만큼 대화가 쌓이지 않았어', f ? 'good' : '', 2500);
        } catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 5000); }
        finally { ctrl = null; setBusy(false); draw(); }
      };
    }
    draw();
  }

  /* ───────── 버전 ───────── */
  const BUILD = { version: document.documentElement.dataset.version || '', updated: document.documentElement.dataset.updated || '' };
  const releasedAt = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d); };
  const newerThan = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  async function checkVersion(box) {
    const st = box.querySelector('#verStatus'), bt = box.querySelector('#verReload');
    if (!st) return;
    try {
      const res = await fetch('./?check=' + Date.now(), { cache: 'no-store' });
      const html = res.ok ? await res.text() : '';
      const live = (html.match(/data-version="([^"]+)"/) || [])[1], liveAt = (html.match(/data-updated="([^"]+)"/) || [])[1];
      if (!live) throw new Error('no version');
      if (newerThan(live, BUILD.version)) { st.textContent = '사이트에 새 버전 V' + live + (liveAt ? ' (' + releasedAt(liveAt) + ')' : '') + '이 올라와 있어. 아래 버튼을 누르면 받아.'; bt.hidden = false; }
      else st.textContent = '최신 버전이야.';
    } catch (e) { st.textContent = '새 버전이 있는지는 확인하지 못했어. 인터넷 연결을 확인해 줘.'; }
  }

  /* ───────── 🤝 상호작용 프롬프트 ───────── */
  // 특별 장면을 그릴 때 그록이 보는 틀. 맞는 순간이면 이 태그(가중치 그대로)로 그려
  function interactModal() {
    const a = G.ai;
    const mine = () => { if (!Array.isArray(a.interact)) a.interact = DEFAULT_INTERACT.map((t) => Object.assign({}, t)); return a.interact; };
    const hangul = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;
    let busyIA = false;
    const draw = () => {
      const list = interactsOf(G), grok = window.WORLD && window.WORLD.hasGrok();
      const box = K.modal('<h2>🤝 상호작용 프롬프트</h2>' +
        '<p class="hint small">특별 장면을 그릴 때 그록이 이 목록을 봐. 머리 쓰다듬기·포옹 같은 순간이면 그 틀의 태그를 가중치(2::…::) 그대로 써서 그려. 이름 옆은 이 틀에서 누가 하는지야. 이야기에서 반대로 하면(상대가 나를 쓰다듬으면) 그록이 역할을 바꿔서 그리고, 내 눈으로 안 보이는 장면(상대가 내 뒤에서 안기)은 둘 다 나오게 그려. 1인칭(POV)이면 내 칸에는 성별 태그만 넣어. 태그는 영어로 적어 줘.</p>' +
        '<div class="ialist">' + list.map((t, i) => '<div class="iarow"><div class="iahead"><input data-ian="' + i + '" value="' + esc(t.n) + '" placeholder="이름"><select data-iab="' + i + '" title="이 틀에서 누가 하는지">' + [['player', '내가 → 상대'], ['partner', '상대 → 나'], ['', '같이·모름']].map((o) => '<option value="' + o[0] + '"' + ((t.by || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select><button type="button" class="mini" data-iadel="' + i + '" title="지우기">✕</button></div>' +
          '<textarea data-iap="' + i + '" rows="3" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="기본 프롬프트에 들어갈 태그">' + esc(t.p) + '</textarea>' +
          '<input data-iam="' + i + '" value="' + esc(t.me || '') + '" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="(무릎베개처럼 나도 한 사람으로 나올 때만) 내 칸 태그"></div>').join('') + '</div>' +
        '<div class="mbtns left"><button type="button" class="btn ghost small" data-a="add">＋ 직접 추가</button><button type="button" class="btn ghost small" data-a="reset">기본값으로</button></div>' +
        '<h3>✨ 그록한테 만들어 달라기</h3>' +
        '<p class="hint small">위 목록을 예시로 보여 주고 같은 스타일로 만들어서 목록에 더해. 양쪽으로 할 수 있는 건(백허그 등) \'(내가)\'·\'(상대가)\' 두 개로 만들어. ' + (grok ? '' : '그록 키가 없어서 노벨AI 글 AI가 대신 써.') + '</p>' +
        '<div class="pinadd"><input id="iaAsk" placeholder="예: 백허그, 업어 주기, 이마 맞대기 (비우면 알아서 3개)"><button type="button" class="btn" data-a="gen"' + (busyIA ? ' disabled' : '') + '>' + (busyIA ? '만드는 중…' : '✨ 만들기') + '</button></div>' +
        '<div class="mbtns"><button type="button" class="btn main" data-a="x">닫기</button></div>', { box: 'wide' });
      box.querySelectorAll('[data-ian]').forEach((el) => (el.oninput = () => { mine()[+el.dataset.ian].n = el.value.trim().slice(0, 20) || '이름 없음'; touch(); }));
      box.querySelectorAll('[data-iap]').forEach((el) => (el.oninput = () => { if (hangul.test(el.value)) { K.toast('태그는 영어로 적어 줘', 'bad', 2200); return; } mine()[+el.dataset.iap].p = el.value.slice(0, 1200); touch(); }));
      box.querySelectorAll('[data-iam]').forEach((el) => (el.oninput = () => { if (hangul.test(el.value)) { K.toast('태그는 영어로 적어 줘', 'bad', 2200); return; } const t = mine()[+el.dataset.iam]; if (el.value.trim()) t.me = el.value.slice(0, 600); else delete t.me; touch(); }));
      box.querySelectorAll('[data-iab]').forEach((el) => (el.onchange = () => { const t = mine()[+el.dataset.iab]; if (el.value) t.by = el.value; else delete t.by; touch(); }));
      box.querySelectorAll('[data-iadel]').forEach((el) => (el.onclick = () => { mine().splice(+el.dataset.iadel, 1); touch(); draw(); }));
      box.querySelector('[data-a=add]').onclick = () => { mine().push({ n: '새 상호작용', p: '' }); touch(); draw(); setTimeout(() => { const t = document.querySelector('#modal.on [data-ian="' + (mine().length - 1) + '"]'); if (t) { t.focus(); t.select(); } }, 50); };
      box.querySelector('[data-a=reset]').onclick = async () => {
        if (!(await K.confirm('상호작용 프롬프트를 기본 ' + DEFAULT_INTERACT.length + '개로 되돌릴까? 더하거나 고친 건 사라져.', '되돌리기', '취소'))) { draw(); return; }
        delete a.interact; touch(); draw();
      };
      box.querySelector('[data-a=gen]').onclick = async () => {
        if (busyIA) return;
        const ask = box.querySelector('#iaAsk').value.trim();
        busyIA = true; draw();
        try {
          const items = await window.WORLD.makeInteractions(interactsOf(G), ask);
          if (!items.length) throw new Error('그록이 새 상호작용을 못 만들었어. 다시 해 줘.');
          const list = mine();
          items.forEach((x) => { if (list.some((t) => t.n === x.n)) return; const t = { n: x.n, p: x.p }; if (x.by) t.by = x.by; if (x.me) t.me = x.me; list.push(t); });
          touch();
          K.toast('✨ ' + items.map((x) => esc(x.n)).join(', ') + ' 추가했어', 'good', 3000);
        } catch (e) { if (e.name !== 'AbortError') K.toast(esc(e.message), 'bad', 5000); }
        finally { busyIA = false; draw(); }
      };
      box.querySelector('[data-a=x]').onclick = () => { K.closeModal(); settingsModal(); };
    };
    draw();
  }

  /* ───────── 설정 창 ───────── */
  function settingsModal() {
    const a = G.ai;
    const box = K.modal('<h2>⚙️ 설정</h2>' +
      '<label class="line">대답 길이 <span class="seg" id="setLen">' + Object.keys(LEN).map((k) => '<button data-len="' + k + '" class="' + (a.len === k ? 'on' : '') + '">' + LEN[k].n + '</button>').join('') + '</span></label>' +
      '<label class="line">나레이션 <span class="seg" id="setNarr">' + Object.keys(NARR).map((k) => '<button data-narr="' + k + '" class="' + (narrOf() === k ? 'on' : '') + '">' + NARR[k] + '</button>').join('') + '</span></label>' +
      '<label class="line">보기 <span class="seg" id="setView">' + [['novel', '📖 소설'], ['chat', '💬 대화창']].map((v) => '<button data-view="' + v[0] + '" class="' + (viewOf() === v[0] ? 'on' : '') + '">' + v[1] + '</button>').join('') + '</span></label>' +
      '<p class="hint small">나레이션을 늘리면 소설 책상처럼 분위기·몸짓·속마음을 문단으로 써. 다음 대답부터 바뀌어.</p>' +
      '<label class="line">상상력 (온도) <input id="setTemp" type="range" min="0.5" max="1.2" step="0.05" value="' + a.temp + '"><b id="setTempV">' + (+a.temp).toFixed(2) + '</b></label>' +
      '<label class="line">노벨AI 모델 <input id="setModel" placeholder="비우면 ' + esc(model) + '" value="' + esc(a.model || '') + '" spellcheck="false"></label>' +
      '<p class="hint">기억 공간: 한 번에 ' + BUDGET.toLocaleString('ko-KR') + '자까지 AI에게 보여 줘. 넘친다는 답이 오면 알아서 줄여. <button class="mini" id="setBudget">처음대로</button></p>' +
      '<h3>📸 특별 장면 그림</h3><label class="chk"><input id="setScene" type="checkbox"' + (a.scenes !== false ? ' checked' : '') + '> 뽀뽀·포옹 같은 특별한 순간에 노벨AI로 그림 그리기 <small class="dim">(한 장에 약 5 Anlas)</small></label>' +
      '<div class="mbtns left"><button type="button" class="btn ghost small" id="setIA">🤝 상호작용 프롬프트 (' + interactsOf(G).length + '개)</button></div>' +
      '<label class="line">그록 모델 <input id="setGrok" placeholder="비우면 자동" value="' + esc(a.grok || '') + '" spellcheck="false"></label>' +
      '<label class="line">내 생김새 <input id="setMe" placeholder="' + esc((G.world ? G.world.me.look : '') || '예: 회색 상어 수인 남자, 흰 배, 노란 우비') + '" value="' + esc(a.meLook || '') + '"></label>' +
      '<p class="hint">특별 장면에 ' + esc(ME()) + '도 나올 때 이대로 그려. 비우면 ' + (G.world ? '세계를 만들 때 적은 생김새로' : '기본(상어 수인)으로') + ' 그려.</p>' +
      '<label class="fl">💗 연애·스킨십할 때 나는<textarea id="setMeLove" rows="2" placeholder="예: 귀를 만져 주는 걸 좋아한다. 갑자기 안기면 부끄러워한다.">' + esc(meLoveOf()) + '</textarea></label>' +
      '<p class="hint">상대 호감도가 설렘(' + ((D.STAGES[2] || {}).min || 45) + ')부터 조금씩 알아 가고, 연인이 되면 자연스럽게 맞춰 줘.</p>' +
      '<div class="meref"><div class="refpic small" id="setMeRefPic"><span>🖼️</span></div><div><b>내 그림</b><p class="hint">넣어 두면 둘 다 나오는 장면을 상대 그림 + 내 그림 두 장으로 그려 (한 장에 10 Anlas). 없으면 내 모습은 글로만 그려 (5 Anlas).</p>' +
      '<div class="mbtns left"><label class="btn ghost small">' + ((G.world ? G.world.me.ref : a.meRef) ? '바꾸기' : '내 그림 넣기') + '<input type="file" accept="image/*" id="setMeRef" hidden></label>' + ((G.world ? G.world.me.ref : a.meRef) ? '<button class="btn ghost small" id="setMeRefDel">빼기</button>' : '') + '</div></div></div>' +
      '<p class="hint">' + (provs.includes('grok') ? '✍️ 그림 프롬프트는 그록이 써.' : '그록 키(XAI_KEY)가 없어서 그림 프롬프트는 노벨AI 글 AI가 대신 써.') + '</p>' +
      (G.world ? '<h3>🌍 이 세계</h3><div class="mbtns left"><button class="btn ghost" id="setArt">🎨 그림 보기·다시 그리기</button>' + (evMode() ? '<button class="btn ghost" id="setEnd">📖 지금 엔딩 보기</button>' : '') + '</div>' : '') +
      '<h3>🕐 시간 · 저장점</h3><p class="hint">지금 ' + G.day + '일째 ' + clockOf(G.min) + ' · 돌아갈 수 있는 날 ' + (G.snaps || []).length + '개</p><div class="mbtns left"><button class="btn ghost" id="setClock">⏰ 시간 고치기</button><button class="btn ghost" id="setRewind">⏪ 날짜로 돌아가기</button><button class="btn ghost" id="setClone">📑 이 이야기 복제하기</button><button class="btn ghost" id="setRooms">🛏️ 방 배정</button></div>' +
      '<label class="line">📑 이름표 <input id="setTag" placeholder="예: 고백 루트, 친구 루트" maxlength="30" value="' + esc(G.tag || '') + '"></label><p class="hint">저장 목록에 같이 보여. 복제본끼리 헷갈리지 않게 붙여 둬.</p>' +
      '<h3>💾 저장</h3><div class="mbtns left"><button class="btn ghost" id="setExport">백업 파일로 내보내기</button><label class="btn ghost">백업 파일 불러오기<input id="setImport" type="file" accept=".json,application/json" hidden></label></div>' +
      '<h3>🏠 처음으로</h3><div class="mbtns left"><button class="btn ghost" id="setTitle">처음 화면으로</button><button class="btn danger" id="setNew">' + (G.world ? '같은 세계로 처음부터' : '새 여름 시작') + '</button></div>' +
      '<div class="verbox"><b>버전</b> V' + esc(BUILD.version) + ' <small class="dim">' + (BUILD.updated ? esc(releasedAt(BUILD.updated)) + ' 업데이트' : '') + '</small><p class="hint" id="verStatus">사이트에 더 새 버전이 있는지 보는 중…</p><button type="button" class="btn small" id="verReload" hidden>새 버전 받기</button></div>' +
      '<div class="mbtns"><button class="btn main" data-a="x">닫기</button></div>', { box: 'set', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelectorAll('[data-len]').forEach((b) => (b.onclick = () => { a.len = b.dataset.len; box.querySelectorAll('[data-len]').forEach((x) => x.classList.toggle('on', x === b)); touch(); }));
    box.querySelectorAll('[data-narr]').forEach((b) => (b.onclick = () => { a.narr = b.dataset.narr; box.querySelectorAll('[data-narr]').forEach((x) => x.classList.toggle('on', x === b)); touch(); }));
    box.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { a.view = b.dataset.view; box.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b)); touch(); if (G.meet) renderLog(true); }));
    const tr = box.querySelector('#setTemp');
    tr.oninput = () => { a.temp = +tr.value; box.querySelector('#setTempV').textContent = (+tr.value).toFixed(2); touch(); };
    box.querySelector('#setModel').onchange = (e) => { a.model = e.target.value.trim(); touch(); };
    box.querySelector('#setScene').onchange = (e) => { a.scenes = e.target.checked; touch(); if (G.meet) renderInput(); };
    box.querySelector('#setIA').onclick = () => interactModal();
    box.querySelector('#setGrok').onchange = (e) => { a.grok = e.target.value.trim(); touch(); };
    box.querySelector('#setMe').onchange = (e) => { a.meLook = e.target.value.trim(); touch(); };
    box.querySelector('#setMeLove').oninput = (e) => { a.meLove = e.target.value; touch(); };
    // 내 그림 미리보기·넣기·빼기
    const meW = G.world ? G.world.id : G.id, meK = G.world ? G.world.me.ref : a.meRef;
    if (meK) window.WORLD.ensure(meW, meK).then((u) => { const pic = box.querySelector('#setMeRefPic'); if (pic) pic.innerHTML = '<img src="' + u + '" alt="">'; }).catch(() => { });
    box.querySelector('#setMeRef').onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        K.toast('🖼️ 내 그림 올리는 중…', '', 1500);
        const k = await window.WORLD.putRef(meW, 'ref_me', f);
        if (G.world) G.world.me.ref = k; else a.meRef = k;
        touch();
        K.closeModal();
        settingsModal();
        K.toast('🖼️ 내 그림을 넣었어', 'good', 1800);
      } catch (err) { K.toast(esc(err.message || String(err)), 'bad', 4000); }
    };
    const mdel = box.querySelector('#setMeRefDel');
    if (mdel) mdel.onclick = () => { if (G.world) G.world.me.ref = ''; else a.meRef = ''; touch(); K.closeModal(); settingsModal(); };
    if (box.querySelector('#setArt')) box.querySelector('#setArt').onclick = () => { K.closeModal(); flush(); window.WORLD.manage(G.world); };
    if (box.querySelector('#setEnd')) box.querySelector('#setEnd').onclick = () => { K.closeModal(); flush(); finale(); };
    box.querySelector('#setBudget').onclick = () => { BUDGET = 20000; try { localStorage.removeItem('ab_budget'); } catch (e) { } K.toast('기억 공간을 20,000자로 되돌렸어', '', 2000); };
    box.querySelector('#setExport').onclick = () => {
      const blob = new Blob([JSON.stringify(G)], { type: 'application/json' });
      const u = URL.createObjectURL(blob);
      const el = document.createElement('a');
      el.href = u; el.download = String(D.TITLE).replace(/[\\/:*?"<>|\s]+/g, '') + '_' + G.day + '일째.json';
      document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    };
    box.querySelector('#setImport').onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const g = JSON.parse(await f.text());
        if (!g || !g.rel || !g.day) throw new Error('이 게임의 백업 파일이 아니야.');
        g.id = newId();
        useWorld(g.world || null);
        G = fix(g);
        if (G.world) await loadArt(G.world);
        dirty = true;
        await flush();
        K.closeModal();
        K.toast('불러왔어. 새 저장으로 이어서 할게.', 'good', 2500);
        G.meet ? showScene(true) : showMap();
      } catch (x) { K.toast(esc(x.message || '파일을 읽지 못했어'), 'bad', 4000); }
    };
    box.querySelector('#setTitle').onclick = () => { K.closeModal(); flush(); showTitle(); };
    box.querySelector('#setClock').onclick = () => { K.closeModal(); timeModal(); };
    box.querySelector('#setRewind').onclick = () => { K.closeModal(); rewindModal(); };
    box.querySelector('#setClone').onclick = () => { K.closeModal(); cloneHere(); };
    box.querySelector('#setRooms').onclick = () => { K.closeModal(); roomsModal(); };
    box.querySelector('#setTag').onchange = (e) => { G.tag = e.target.value.trim().slice(0, 30); touch(); };
    box.querySelector('#verReload').onclick = () => { flush(); location.reload(); };
    checkVersion(box);
    box.querySelector('#setNew').onclick = async () => {
      if (!(await K.confirm('지금 저장은 그대로 두고, ' + (G.world ? '같은 세계에서' : '새 여름을') + ' 처음부터 시작할까?', '새로 시작', '취소'))) return;
      K.closeModal();
      await flush();
      if (G.world) { const W = G.world; return showPrologue(() => startWorldGame(W)); }
      showPrologue(startNew);
    };
  }

  /* ───────── 프롤로그·도움말 ───────── */
  let pro = null;
  function showPrologue(done) {
    pro = { i: 0, done };
    screen('prologue');
    drawPro();
  }
  function drawPro() {
    const pg = D.PROLOGUE[pro.i];
    $('#pBg').style.backgroundImage = 'url(' + img(pg.bg) + ')';
    $('#pText').innerHTML = pg.t; // 데이터에 적어 둔 글이라 그대로 써도 돼
    let faces = '';
    if (pg.faces === 'li') faces = D.LI.map((c) => '<div class="pf" style="--c:' + C(c).c + '"><img src="' + img(c + '_n') + '" alt=""><div><b>' + C(c).n + '</b> <small>' + C(c).sp + ' · ' + (C(c).age ? C(c).age + '살 · ' : '') + C(c).role + '</small><p>' + esc(D.INTRO[c]) + '</p></div></div>').join('');
    if (pg.faces === 'x') faces = D.XLI.map((c) => '<div class="pf x" style="--c:' + C(c).c + '"><img src="' + img(c + '_h') + '" alt=""><div><b>' + C(c).n + '</b> <small>' + C(c).sp + ' · ' + C(c).role + '</small><p>' + esc(C(c).tip) + '</p></div></div>').join('');
    $('#pFaces').innerHTML = faces;
    $('#pFaces').hidden = !faces;
    $('#pNext').textContent = pg.last ? (D.ART ? '☀️ 시작하기' : '☀️ 여름 시작하기') : '다음 ▶';
    $('#pSkip').hidden = !!pg.last;
    $('#pDots').innerHTML = D.PROLOGUE.map((_, i) => '<i class="' + (i === pro.i ? 'on' : '') + '"></i>').join('');
    const box = $('#prologue .pbox');
    box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
  }
  function proNext(skip) {
    if (!pro) return;
    if (!skip && pro.i < D.PROLOGUE.length - 1) { pro.i++; return drawPro(); }
    const cb = pro.done;
    pro = null;
    cb();
  }
  function helpModal() {
    const box = K.modal('<h2>❓ 하는 법</h2><ul class="help">' +
      '<li><b>🕐 시간은 시계로 흘러.</b> 대화하면 AI가 흐른 시간을 정해 (몇 마디는 몇 분, 같이 밥을 먹으면 2시간쯤, 잠들면 아침까지). 자정을 넘기면 대화 중에도 다음 날이 돼. 아침 6시·낮 12시·밤 6시·새벽 0시부터 사람들이 있는 곳이 바뀌어. 지도의 ⏩로 건너뛸 수 있고, 위의 날짜·시각을 누르면 시간을 직접 고칠 수 있어.</li>' +
      '<li><b>🌌 새벽(0~6시)</b>엔 다들 자기 방에서 자. 찾아가서 깨우거나 장난칠 수 있어. <b>🛏️ 내 방</b>이나 아무도 없는 곳에선 혼자 지낼 수 있어 (나레이션으로 흘러가고, 자거나 누가 찾아오기도 해).</li>' +
      '<li><b>🛏️ 방 배정</b>(⚙️ 설정)에서 같은 방을 쓰는 사람을 묶을 수 있어. 나랑 같은 방이면 새벽에 내 방에서 같이 자. 같이 옮겨 간 곳에서 자리를 뜨면, 그 사람은 다음 때까지 거기 있어.</li>' +
      '<li><b>⏪ 날짜로 돌아가기 · 📑 복제</b>는 ⚙️ 설정에 있어. 하루가 시작될 때마다 그날 아침으로 돌아갈 수 있는 저장점이 생겨.</li>' +
      '<li><b>말은 자유롭게.</b> 🎭를 켜면 행동(*별표*)으로 들어가. 노란 추천 대답을 눌러도 돼.</li>' +
      '<li><b>입력칸을 비우고 ▶ 이어서</b>를 누르면 말 없이 이야기가 이어져. 대화 횟수는 안 줄고, 호감도도 안 변해.</li>' +
      '<li><b>대화 횟수 제한은 없어.</b> 호감도는 오르는 양에 제한이 없고, 📓 기억에서 직접 고칠 수도 있어. 이야기하다 다른 곳으로 같이 옮겨 가면 배경도 바뀌어. 사흘 넘게 안 만나면 조금씩 식어. 호감도는 100을 넘어서도 오르고, ' + loveAff() + '부터는 고백 전이어도 연인처럼 대해 줘.</li>' +
      '<li><b>👥 여럿이 같이.</b> 한 곳에 두 명 이상 있으면 「다 같이 이야기하기」를 고를 수 있어. 둘이 이야기하다 다른 곳으로 옮기면 거기 있던 사람들도 같이 이야기하고, 가끔은 누가 찾아와 끼기도 해. 이름표의 이름(또는 그림)을 누르면 그 사람에게 말하고, 다시 누르면 모두에게 말해. 호감도는 사람마다 따로 변해.</li>' +
      (D.XLI.length ? '<li><b>💬 ' + esc(D.HOME) + ' 사람들</b>(' + D.XLI.map((c) => esc(C(c).n)).join('·') + ')' + josa(C(D.XLI[D.XLI.length - 1]).n, '이랑', '랑').slice(C(D.XLI[D.XLI.length - 1]).n.length) + ' 수다 떨면 좋아하는 것·소문 같은 힌트를 들을 수 있어. 시간은 안 흐르고, 한 시간대에 한 번씩.</li>' : '') +
      '<li><b>💌 고백</b>은 ❤️ 70(썸)부터 할 수 있지만 ' + D.CONFESS_OK + '는 넘어야 받아 줘 (' + esc(D.FEST.short) + ' 밤엔 ' + (D.CONFESS_OK - 5) + '). 실패하면 ' + D.CONFESS_COOL + '일 동안 다시 못 해.</li>' +
      '<li><b>21일째 밤</b>엔 ' + esc(josa(D.FEST.n, '이야', '야')) + '. 같이 갈 사람을 골라 봐.</li>' +
      (sceneOn() ? '<li><b>📸 특별한 순간</b>(뽀뽀·포옹 같은)엔 노벨AI가 그림을 그려. 대화창 아래 📸로 직접 그릴 수도 있어. 그린 그림은 🖼️ 앨범에 모여.</li>' : '') +
      '<li><b>📓 기억</b>에서 고정 메모·기억 노트를 보고 고칠 수 있어. 대사 옆 📌을 누르면 그 말을 절대 안 잊어.</li>' +
      '</ul><div class="mbtns"><button class="btn" data-a="pro">📜 프롤로그 다시 보기</button><button class="btn main" data-a="x">닫기</button></div>', { box: 'set', closeOnBg: true });
    box.querySelector('[data-a=x]').onclick = () => K.closeModal();
    box.querySelector('[data-a=pro]').onclick = () => { K.closeModal(); showPrologue(() => (G ? (G.meet ? showScene() : showMap()) : showTitle())); };
  }

  function startNew() {
    useWorld(null);
    G = newGame();
    startDay();
    snapDay();
    st.set('ab_last', G.id, true);
    dirty = true;
    flush();
    showMap();
    K.toast('☀️ 1일째 아침. 누구부터 만나 볼까?', 'gold', 3000);
  }

  /* ───────── 입력 ───────── */
  function autoGrow() {
    const t = $('#sInput');
    t.style.height = 'auto';
    t.style.height = Math.min(140, t.scrollHeight) + 'px';
  }
  function bind() {
    $('#lockForm').onsubmit = (e) => { e.preventDefault(); const p = $('#lockPass').value.trim(); if (p) login(p, $('#lockRemember').checked); };
    retryPortrait();
    $('#bNewGame').onclick = () => { useWorld(null); showPrologue(startNew); };
    $('#bWorld').onclick = () => window.WORLD.openBuilder();
    $('#bBack').onclick = () => showTitle();
    $('#mAlbum').onclick = () => albumModal();
    $('#sShot').onclick = () => shot();
    $('#pNext').onclick = () => proNext(false);
    $('#pSkip').onclick = () => proNext(true);
    $('#mHelp').onclick = () => helpModal();
    $('#bContinue').onclick = () => openSave($('#bContinue').dataset.id);
    $('#saveList').onclick = async (e) => {
      const o = e.target.closest('.sopen'), d = e.target.closest('.sdel'), cp = e.target.closest('.scopy');
      if (o) return openSave(o.dataset.id);
      if (cp) {
        // 📑 처음 화면에서 복제: 저장을 받아서 새 이름표를 달아 하나 더
        const s0 = saves.find((x) => x.id === cp.dataset.id);
        try {
          cp.disabled = true;
          const res = await call('/api/story?id=' + encodeURIComponent(cp.dataset.id));
          if (!res.ok) throw await errorOf(res);
          await cloneSave(await res.json(), s0 ? s0.title : '');
          K.toast('📑 복제했어', 'good', 1800);
          showTitle();
        } catch (x) { cp.disabled = false; K.toast('복제하지 못했어: ' + esc(x.message), 'bad', 4000); }
        return;
      }
      if (d) {
        if (!(await K.confirm('이 저장을 지울까? 되돌릴 수 없어.', '지우기', '취소'))) return;
        try { const res = await call('/api/story?id=' + encodeURIComponent(d.dataset.id), { method: 'DELETE' }); if (!res.ok) throw await errorOf(res); K.toast('지웠어', '', 1500); showTitle(); } catch (x) { K.toast(esc(x.message), 'bad', 4000); }
      }
    };
    $$('#map .tab').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
    $('#mPlaces').onclick = (e) => { const b = e.target.closest('[data-place]'); if (b) goPlace(b.dataset.place); };
    $('#mPeople').onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) goPerson(b.dataset.go); };
    $('#mRoom').onclick = () => (peopleAt('room').length || xAt('room').length ? goPlace('room') : meetSolo('room')); // 룸메가 있으면 같이, 없으면 혼자
    $('#mSkip').onclick = () => skipTo(nextSlotAt());
    $('#mSleep').onclick = () => sleepSkip();
    $('#mWhen').onclick = () => timeModal();
    $('#sWhen').onclick = () => { if (G && G.meet && !busy) timeModal(); };
    $('#mMem').onclick = () => memoryModal();
    $('#mSet').onclick = () => settingsModal();
    $('#sMem').onclick = () => memoryModal();
    $('#sName').onclick = (e) => {
      if (!G || !G.meet || busy || G.meet.solo) return;
      const m = G.meet, t = e.target.closest('[data-to]');
      if (t) return pickTarget(t.dataset.to); // 👥 단체: 이름을 누르면 그 사람에게 말해 (다시 누르면 모두에게)
      if (isGroup(m) && !e.target.closest('[data-mem]')) return;
      memoryModal(targetOf(m));
    };
    $('#sChars').onclick = (e) => { const im = e.target.closest('.gchar'); if (im) pickTarget(im.dataset.c); };
    $('#sSet').onclick = () => settingsModal();
    $('#sLeave').onclick = () => leave();
    $('#sConfess').onclick = () => confess();
    $('#sRetry').onclick = () => retryTurn();
    $('#sUndo').onclick = () => undoTurn();
    $('#sAct').onclick = () => { if (confessMode) return; actMode = !actMode; renderInput(); $('#sInput').focus(); };
    $('#sForm').onsubmit = (e) => { e.preventDefault(); send(); };
    const inp = $('#sInput');
    inp.setAttribute('enterkeyhint', 'send');
    inp.oninput = () => { autoGrow(); sendLabel(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
    $('#sChips').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b && G.meet) send(G.meet.sugg[+b.dataset.s]); };
    $('#sLog').onclick = (e) => {
      const v = e.target.closest('[data-cgv]'), re = e.target.closest('[data-cgre]');
      if ((v || re) && G.meet) {
        const ent = R(G.meet.cid).log[+(v || re).dataset[v ? 'cgv' : 'cgre']];
        if (!ent || ent.r !== 'cg') return;
        if (v) return viewPic(G.album.find((a) => a.k === ent.k) || { w: ent.w, k: ent.k, cap: ent.t, cid: ent.c || G.meet.cid, d: ent.d, p: ent.p, id: ent.id, pr: ent.pr }, {});
        if (sceneBusy) { K.toast('다른 그림을 그리는 중이야. 조금만 기다려 줘', '', 2000); return; }
        ent.st = 'wait';
        renderLog();
        return runScene(ent.c || G.meet.cid, ent);
      }
      const b = e.target.closest('[data-pin]');
      if (!b || !G.meet) return;
      const ent = R(G.meet.cid).log[+b.dataset.pin];
      if (!ent) return;
      const who = ent.r === 'me' ? ME() + ': ' : ((ent.who && C(ent.who)) || C(G.meet.cid)).n + ': ';
      if (partyOf(G.meet).map((pc) => addPin(pc, who + ent.t, false)).some(Boolean)) { K.toast('📌 고정 메모에 넣었어', 'good', 1600); touch(); } else K.toast('이미 있어', '', 1200);
    };
    window.addEventListener('beforeunload', () => { if (dirty) save(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); });
  }

  /* ───────── 시작 ───────── */
  async function boot() {
    bind();
    const p = st.get('sd_pass');
    if (p) { const ok = await login(p, !!localStorage.getItem('sd_pass'), true); if (ok) return; }
    lockScreen('');
  }
  // world.js가 쓰는 손잡이
  window.ABYSS = {
    call, errorOf, ai, screen, touch, showTitle, createWorld, startWorld, backToGame, worldChanged, artReady,
    providers: () => provs.slice(), get G() { return G; },
  };
  // 테스트용 손잡이
  window.__abyss = { get G() { return G; }, set G(v) { G = v; }, parseReply, looksLikeAction, buildPrompt, buildGroupPrompt, partyOf, pickTarget, goPlace, undoTurn, retryTurn, leave, peopleAt, xAt, meetSolo, skipTo, sleepSkip, roomsModal, guessRooms, ensureBeds, roomsOf, roomsText, passTime, rewindTo, rewindModal, cloneSave, timeModal, setClock, clockOf, resolveSnap, snapDay, bedOf, buildSoloPrompt, minsOf, D, startNew, showMap, meet, turn, send, endDay: () => skipTo(G.min < 360 ? WAKE : DAY_MIN + WAKE), rest: () => sleepSkip(), whereIs, ensureMemory, useWorld, queueScene, albumModal, showEnding, get BUDGET() { return BUDGET; } };
  boot();
})();
