/* 소설 책상 — 등장인물 글 ↔ 인물 카드
   카드 하나: { id, name 이름, desc 설명(글 AI가 읽음), prompt 메인 프롬프트(그림 태그), pa(AI가 프롬프트를 채울 때 본 설명, 직접 적었으면 ''), ref 레퍼런스 시트 {k,w,h,on} }
   split: 한꺼번에 적은 글을 인물마다 나누기 (못 나누면 []) · text: 카드를 다시 글로 (글 AI에게 보여 줄 것) */
(function (root) {
  'use strict';
  // 인물 이름이 아니라 설명 칸 이름
  const LABEL = /^(이름|성명|본명|별명|호칭|나이|연령|생일|성별|종족|종|직업|하는 ?일|직책|계급|역할|포지션|소속|출신|국적|외모|외형|외관|생김새|겉모습|인상|첫 ?인상|키|신장|몸무게|체격|체형|몸|머리|머리색|머리카락|눈|눈색|눈동자|털|털색|피부|옷|옷차림|의상|복장|소지품|무기|장비|능력|특기|기술|초능력|필살기|약점|강점|장점|단점|성격|성향|말투|어조|말버릇|목소리|대사|대사 ?예시|예시|예|습관|버릇|특징|취미|좋아하는 ?것|싫어하는 ?것|좋아함|싫어함|바라는 ?것|원하는 ?것|목표|동기|욕망|두려움|두려워하는 ?것|숨기는 ?것|비밀|과거|배경|배경 ?이야기|사연|서사|관계|인물 ?관계|주인공과의 ?관계|상황|현재|현재 ?상황|기타|참고|주의|메모|비고|설명|소개|한 ?줄 ?소개|요약|mbti|tmi|name|age|gender|species|job|look|appearance|personality|speech|tone|role)$/i;
  const LIKE = /(과의|와의|이랑|하고의|에 ?대한|관계|감정|말투|성격|설정|특징)/; // "마루에 대한 감정: …" 같은 줄도 설명이다
  const HEADING = /^(주요 ?|조연 ?)?(등장 ?인물|인물|캐릭터|characters?)( ?(설정|소개|목록|정보))?$/i;
  const NAME = '[^\\s:：,，(（\\[\\]"“.!?~–—|]{1,14}(?:\\s(?!-\\s)[^\\s:：,，(（\\[\\]"“.!?~–—|]{1,12}){0,2}';
  const RE = {
    label: /^([^:：,，.]{1,16}?)\s*[:：]\s*(.*)$/,
    colon: new RegExp('^(' + NAME + ')\\s*([(（][^)）]{0,60}[)）])?\\s*[:：]\\s*(.*)$'),
    paren: new RegExp('^(' + NAME + ')\\s*([(（][^)）]{1,60}[)）])\\s*(.*)$'),
    age: new RegExp('^(' + NAME + ')\\s*[,，.]?\\s+(\\d{1,4}\\s*(?:세|살).*)$'),
    dash: new RegExp('^(' + NAME + ')\\s*[-–—|]\\s+(.+)$'),
    alone: new RegExp('^(' + NAME + ')$'),
  };
  const strip = (l) => l.replace(/\*\*|__/g, '').replace(/^\s*(?:#{1,6}\s*)?(?:[-*•·▪■◆●★☆○◇▷]\s*)?(?:\(?\d{1,2}[.)]\s+)?/, '').trim();
  const marked = (l) => /^\s*(#{1,6}\s|\*\*|__|\(?\d{1,2}[.)]\s|[■◆●★☆○◇▷【[<])/.test(l); // 눈에 띄게 꾸민 줄 = 제목일 가능성
  const isLabel = (l) => { const m = strip(l).match(RE.label); return !!m && (LABEL.test(m[1].trim()) || LIKE.test(m[1])); };

  // 이 줄이 새 인물의 시작이면 {name, rest, solo}. solo: 이름만 있는 줄(그 아래 줄들은 모두 이 사람 설명)
  function head(line, next) {
    const l = strip(line).replace(/^[【[<](.{1,24})[】\]>]\s*/, '$1 ').trim();
    let m = l.match(/^(?:이름|성명|name)\s*[:：]\s*(.+)$/i);
    if (m) { const v = m[1].trim(), p = v.match(RE.paren) || v.match(RE.age); return p ? { name: p[1], rest: p.slice(2).filter(Boolean).join(' ').trim(), solo: true } : { name: v.split(/[,，.]/)[0].trim().slice(0, 40), rest: v.split(/[,，.]/).slice(1).join(',').trim(), solo: true }; }
    if (!l || isLabel(l)) return null;
    if ((m = l.match(RE.colon)) && !LABEL.test(m[1].trim())) return { name: m[1].trim(), rest: [m[2], m[3]].filter(Boolean).join(' ').trim(), solo: !m[3] };
    if ((m = l.match(RE.age))) return { name: /^\d+\s*(세|살)의/.test(m[2]) ? m[1].trim().replace(/(.{2,})[은는]$/, '$1') : m[1].trim(), rest: m[2].trim() };
    if ((m = l.match(RE.paren)) && !LABEL.test(m[1].trim())) return { name: m[1].trim(), rest: (m[2] + ' ' + m[3].replace(/^([-–—:：|]\s*|[은는이가]\s+)/, '')).trim(), solo: !m[3] };
    if ((m = l.match(RE.dash)) && !LABEL.test(m[1].trim())) return { name: m[1].trim(), rest: m[2].trim() };
    if (RE.alone.test(l) && l.length <= 20 && (marked(line) || (next && (isLabel(next) || /^\s*[-*•·]\s/.test(next))))) return { name: l, rest: '', solo: true };
    return null;
  }

  function split(text) {
    const blocks = String(text || '').replace(/\r/g, '').split(/\n[ \t]*\n+/).map((b) => b.split('\n').filter((l) => l.trim())).filter((b) => b.length);
    const out = [];
    let lead = [];
    const add = (l) => { const t = l.replace(/\*\*|__/g, '').replace(/\s+$/, ''); if (out.length) out[out.length - 1].d.push(t); else lead.push(t); };
    blocks.forEach((b, bi) => {
      let solo = false;
      if (bi && out.length && !head(b[0], b[1] || (blocks[bi + 1] || [])[0])) add(''); // 같은 사람 설명이 이어지는 문단
      b.forEach((l, i) => {
        if (HEADING.test(strip(l).replace(/^[【[<]|[】\]>]$/g, '').replace(/[:：]$/, '').trim())) return;
        const h = solo ? (/^(?:이름|성명|name)\s*[:：]/i.test(strip(l)) ? head(l) : null) : head(l, b[i + 1] || (blocks[bi + 1] || [])[0]);
        if (!h) return add(l);
        const last = out[out.length - 1];
        if (last && last.name === h.name && !last.d.join('').trim()) { if (h.rest) last.d.push(h.rest); } // "블루" 아래 "이름: 블루"
        else out.push({ name: h.name, d: h.rest ? [h.rest] : [] });
        solo = !!h.solo;
      });
    });
    if (!out.length) return [];
    lead = lead.join('\n').trim();
    const cards = out.map((c) => ({ name: c.name, desc: c.d.join('\n').replace(/\n{3,}/g, '\n\n').trim() }));
    return lead ? [{ name: '', desc: lead }].concat(cards) : cards;
  }
  const text = (cast) => cast.map((c) => { const n = c.name.trim(), d = c.desc.trim(); return n ? (d ? n + (d.includes('\n') ? ':\n' : ': ') + d : n) : d; }).filter(Boolean).join('\n\n');
  const norm = (s) => String(s || '').replace(/[(（].*$/, '').replace(/[\s'"“”‘’·]/g, '').toLowerCase();
  const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const card = (c) => ({ id: c.id || newId(), name: String(c.name || ''), desc: String(c.desc || ''), prompt: String(c.prompt || ''), pa: String(c.pa || ''), ref: c.ref && c.ref.k ? c.ref : null });
  // 새로 나눈 카드에, 이름이 같은 옛 카드의 시트와 프롬프트를 옮긴다
  function merge(old, fresh) {
    const left = old.slice();
    return fresh.map((f) => {
      const i = left.findIndex((c) => norm(c.name) && norm(c.name) === norm(f.name)), o = i >= 0 ? left.splice(i, 1)[0] : {};
      return card(Object.assign({}, o, f, { id: o.id }));
    });
  }
  // 그림 계획에 나온 이름 → 카드
  function find(cast, name) {
    const n = norm(name);
    if (!n) return null;
    return cast.find((c) => norm(c.name) === n) || cast.find((c) => { const m = norm(c.name); return m.length > 1 && n.length > 1 && (m.includes(n) || n.includes(m)); }) || null;
  }

  root.Cast = { split, text, merge, find, card };
})(typeof window !== 'undefined' ? window : globalThis);
