/* 소설 책상 — 글쓰기 규칙
   늘 지킬 것(BASE)은 AI에게 맨 앞에서, 느낌·길이·시점은 이번 차례 맨 끝에서 말한다.
   (끝에 두어야 잘 따른다. 앞에만 두면 앞부분 글의 문체에 끌려간다 — 딥시크로 재 봄)
   느낌은 모든 이야기에 똑같이 적용되고(글쓰기 설정), 이야기마다 다른 말은 작가 지시 칸에 적는다. */
(function (root) {
  'use strict';

  const BASE = [
    '너는 한국어로 소설을 쓰는 작가이자, 사용자와 함께 이야기를 만들어 가는 이야기꾼이야.',
    '- [소설 배경]과 [등장인물]의 설정·성격·말투·관계를 그대로 지켜. 새 설정을 만들 땐 앞 내용과 어긋나지 않게 해.',
    '- [지난 줄거리]와 [꼭 기억할 것]은 이미 있었던 일이야. 앞에 나온 물건·약속·버릇·말을 잊지 말고, 어울릴 때 다시 꺼내 써.',
    '- [지금까지 내용]의 바로 다음부터 써. 앞 내용을 다시 쓰거나 요약하지 마.',
    "- '▶'로 시작하는 줄은 사용자가 정한 주인공의 행동·말이야. 그 행동을 하는 모습부터 소설 문장으로 풀어 쓰고, 그 때문에 바로 벌어지는 일을 이어 가.",
    '- 차례마다 새로운 일이 하나는 일어나게 해: 새로 알게 된 것, 뜻밖의 반응, 방해, 위험. 같은 자리에서 맴돌지 마.',
    '- 인물마다 말투가 다르게. 등장인물 설명에 적힌 대사 예시는 그대로 베끼지 마.',
    '- 자연스러운 한국어로 써. 한자나 다른 나라 글자를 섞지 마.',
    "- 제목, 해설, 인사말, 선택지 목록, '▶' 줄 없이 본문만 써.",
  ].join('\n');

  // 퍼챈스 글을 재 보니: 문단 하나 200자 남짓, 문장 40자 안팎, 대사는 10%도 안 되고, 감정과 비유를 아끼지 않는다
  const FEEL = {
    deep: {
      n: '퍼챈스처럼', d: '긴 문단, 진한 분위기, 속마음까지', paras: true,
      rules: [
        '문체 (장면과 감정이 짙은 서술 중심):',
        '- 서술이 중심이야. 한 문단은 서너 문장에서 다섯 문장, 200자 안팎으로 꽉 채워 써. 한두 줄짜리 문단을 늘어놓지 마.',
        '- 문장은 대체로 30~50자야. "~하며", "~했지만", "~하자", "~한 채"로 행동과 느낌을 엮어 이어 가고, 뚝뚝 끊는 짧은 문장은 가끔만 써.',
        '- 주인공의 행동을 눈앞에 그려 주고, 몸에 오는 느낌(떨림, 열기, 숨, 심장 소리)과 속마음, 감정을 직접 써. 주변의 소리·냄새·빛·온도도 장면마다 진하게 깔아.',
        "- '마치 ~처럼', '~인 듯' 같은 비유를 한 차례에 서너 번 써서 분위기를 키워. 앞에서 쓴 비유와 몸짓은 되풀이하지 말고 새로 지어.",
        '- 대사는 한 차례에 한두 번만, 짧고 인상 깊게. 대사 뒤에는 그 목소리나 말한 사람의 모습, 그 말이 주는 느낌을 이어 써.',
        '- 가운데쯤 흐름이 바뀌는 순간을 하나 넣고, 마지막은 장르에 어울리는 여운(풍경, 느낌, 풀리지 않은 의문)으로 맺어.',
      ],
    },
    talk: {
      n: '대사 많이', d: '주고받는 말이 중심인 웹소설',
      rules: [
        '문체 (대사가 많은 웹소설):',
        '- 대사가 중심이야. 인물끼리 주고받는 말이 글의 절반쯤 되게 써. 한 사람이 길게 말하기보다 짧게 툭툭 주고받게 해.',
        '- 대사는 큰따옴표로 감싸고 줄을 바꿔. 대사 사이에는 표정이나 손짓, 속마음을 한두 문장만 넣어.',
        '- 문장은 짧고 빠르게. 설명이 길어지면 대사나 행동으로 바꿔.',
        '- 말장난, 오해, 티격태격, 설렘처럼 주고받는 재미를 살려. 마지막은 다음 말이 궁금해지는 대사나 순간에서 끊어.',
      ],
    },
    dry: {
      n: '짧고 담백하게', d: '짧은 문장, 감정은 행동으로만',
      rules: [
        '문체 (짧고 담백하게):',
        '- 짧은 문장으로 빠르게 써. 문단도 한두 문장으로 짧게 나눠.',
        "- 감정은 '설렜다'처럼 설명하지 말고 행동·표정·대사로 드러내. 비유는 거의 쓰지 마.",
        '- 시각이나 날씨 설명으로 시작하지 말고, 대사나 움직임, 이상한 점으로 바로 들어가.',
        '- 대사와 서술을 반반쯤 섞어. 대사는 큰따옴표로 감싸고 줄을 바꿔.',
      ],
    },
    mine: { n: '본보기 글처럼', d: '붙여 넣은 글이랑 비슷하게', rules: [] },
  };

  const LEN = {
    short: { n: '짧게', chars: 350, paras: '2개', tok: 900 },
    mid: { n: '보통', chars: 700, paras: '3~4개', tok: 1600 },
    long: { n: '길게', chars: 1200, paras: '5~6개', tok: 2048 },
  };
  const POV = {
    '': { n: '알아서' },
    i: { n: '나는', r: '- 시점: 주인공이 "나는 …"이라고 말하는 1인칭. 주인공이 보고 듣고 느낀 것만 써.' },
    you: { n: '당신은', r: '- 시점: 주인공을 "당신"이라고 부르는 2인칭. 주인공 이름은 다른 인물의 대사에서만 써.' },
    name: { n: '이름으로', r: '- 시점: 주인공을 이름으로 부르는 3인칭. 서술에서 "나는"이나 "당신은"을 쓰지 마.' },
  };
  const DEF = { feel: 'deep', len: 'mid', pov: '', wish: '', sample: '' };
  const SAMPLE_MAX = 1800, WISH_MAX = 1500;

  function fix(w) {
    w = Object.assign({}, DEF, w && typeof w === 'object' ? w : {});
    if (!FEEL[w.feel]) w.feel = DEF.feel;
    if (!LEN[w.len]) w.len = DEF.len;
    if (!POV[w.pov]) w.pov = '';
    w.wish = String(w.wish || '').slice(0, WISH_MAX);
    w.sample = String(w.sample || '').slice(0, 6000);
    return w;
  }

  // 본보기 글을 재서(문단·문장 길이, 대사·비유 비율) 말로 된 규칙으로 바꾼다. 글만 보여 주면 잘 안 따라 한다
  function measure(t) {
    const ps = t.split(/\n+/).map((x) => x.trim()).filter(Boolean), talks = (p) => /^["“'‘「]/.test(p) && p.length < 90, np = ps.filter((p) => !talks(p));
    const s = t.replace(/["“”'‘’]/g, '').split(/(?<=[.!?…])\s+/).filter((x) => x.trim().length > 1);
    const said = (t.match(/["“「][^"”」\n]*["”」]/g) || []).join('').length / Math.max(1, t.length);
    return {
      para: Math.round(np.reduce((a, p) => a + p.length, 0) / Math.max(1, np.length) / 10) * 10,
      sent: Math.round(t.length / Math.max(1, s.length) / 5) * 5,
      talk: Math.round(said * 20) * 5,
      like: Math.round(((t.match(/처럼|마치|듯/g) || []).length / Math.max(1, t.length)) * 700),
    };
  }
  function rulesOf(m) {
    return [
      m.para >= 140 ? '- 서술이 중심이야. 한 문단은 서너 문장에서 다섯 문장, ' + m.para + '자 안팎으로 꽉 채워 써. 한두 줄짜리 문단을 늘어놓지 마.' : m.para <= 70 ? '- 문단은 한두 문장으로 짧게 나눠.' : '- 문단은 두세 문장, ' + m.para + '자 안팎으로.',
      m.sent >= 32 ? '- 문장은 대체로 ' + (m.sent - 10) + '~' + (m.sent + 10) + '자야. "~하며", "~했지만", "~하자"로 엮어 길게 이어 가.' : m.sent <= 22 ? '- 문장은 ' + Math.max(8, m.sent - 5) + '~' + (m.sent + 5) + '자로 짧게 끊어 써.' : '- 문장은 ' + m.sent + '자 안팎으로.',
      m.talk <= 10 ? '- 대사는 한 차례에 한두 번만, 짧고 인상 깊게.' : m.talk >= 40 ? '- 대사가 중심이야. 주고받는 말이 글의 절반쯤 되게 써.' : '- 대사는 글의 ' + m.talk + '%쯤만.',
      m.like >= 3 ? "- '마치 ~처럼', '~인 듯' 같은 비유를 한 차례에 서너 번 써." : m.like <= 1 ? '- 비유는 거의 쓰지 마.' : '',
    ].filter(Boolean);
  }
  function clip(t) {
    t = String(t || '').replace(/\r/g, '').trim();
    if (t.length <= SAMPLE_MAX) return t;
    t = t.slice(0, SAMPLE_MAX);
    const end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('.\n'), t.lastIndexOf('"\n'));
    return end > SAMPLE_MAX * 0.6 ? t.slice(0, end + 1) : t;
  }

  // 이번 차례 맨 끝에 붙일 말 (w: 글쓰기 설정, own: 이 이야기의 작가 지시)
  function tail(w, own) {
    w = fix(w);
    const sample = w.feel === 'mine' ? clip(w.sample) : '', L = LEN[w.len];
    const f = w.feel === 'mine' && !sample ? FEEL.deep : FEEL[w.feel];
    const out = ['분량: 약 ' + L.chars + '자' + (f.paras ? ', 문단 ' + L.paras : '') + '.', ''];
    if (sample) {
      out.push('[본보기 글]', '"""', sample, '"""', '문체 (본보기 글을 따라):', ...rulesOf(measure(sample)),
        '- 말끝, 속마음과 감정을 드러내는 방식, 혼잣말이나 농담이 끼어드는 방식도 본보기를 쓴 사람처럼.',
        '- 본보기의 인물·사건·물건·문장은 가져오지 마.');
    } else out.push(...f.rules);
    if (POV[w.pov].r) out.push(POV[w.pov].r);
    else if (sample) out.push('- 시점은 [지금까지 내용]을 따라.');
    out.push('- 앞부분의 문체' + (w.pov ? '나 시점이' : '가') + ' 이와 달라도 지금부터는 이대로 써.');
    if (w.wish.trim()) out.push('', '[글쓰기 바람] (위와 다르면 이걸 먼저 따라)', w.wish.trim());
    if (own && own.trim()) out.push('', '[작가 지시] (이 이야기에만. 위와 다르면 이걸 먼저 따라)', own.trim());
    return out.join('\n');
  }

  root.Style = { BASE, FEEL, LEN, POV, DEF, fix, measure, tail };
})(typeof window !== 'undefined' ? window : globalThis);
