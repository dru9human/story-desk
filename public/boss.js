/* 보스키: Esc 또는 ` 를 누르면 엑셀 화면으로 위장 (글 쓰는 칸에서는 ` 대신 Esc만) */
(function (root) {
  'use strict';
  const K = root.K;
  const Boss = { on: false };
  const FILE = '2026_4분기_업무현황_최종.xlsx';
  let built = false, sel = null, opts = {}, fav = null;
  const XL_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="2" y="2" width="28" height="28" rx="4" fill="#217346"/><path d="M10 9l5 7-5 7h4l3-4.5 3 4.5h4l-5-7 5-7h-4l-3 4.5L14 9z" fill="#fff"/></svg>');
  function gameIcon() { return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="26" font-size="26">' + (opts.icon || '🦈') + '</text></svg>'); }
  function build() {
    const tasks = ['고객 문의 응대 프로세스 개선', '주간 KPI 리포트 자동화', '협력사 단가 재협상', '신규 거래처 계약 검토', '사내 교육 프로그램 운영', '4분기 예산 집행 점검',
      '물류 동선 효율화', '재고 실사 및 정리', '홈페이지 리뉴얼 1차', '영업 자료 표준화', '품질 이슈 원인 분석', '설비 정기 점검', '전산 장비 교체', '법무 검토 요청 건 정리',
      'ESG 보고서 초안', '고객 만족도 조사', '채용 공고 및 면접', '연말 행사 준비', '보안 점검 결과 조치', '내년도 사업계획 초안', '매출 채권 회수 관리', '원가 절감 TF',
      '데이터 백업 정책 수립', '협업툴 도입 검토', '현장 안전 교육'];
    const people = ['김민준', '이서연', '박지호', '최유진', '정도윤', '강하은', '조현우', '윤서아', '장민서', '임지환'];
    const sts = ['진행 중', '완료', '검토 중', '지연', '대기', '진행 중', '완료'];
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const cols = 'ABCDEFGHIJKLMN'.split('');
    const widths = [46, 230, 70, 86, 86, 64, 96, 96, 64, 70, 150, 70, 70, 70];
    const rows = [];
    rows.push([['', ''], ['2026년 4분기 부서별 업무 추진 현황', 't']]);
    rows.push([['', ''], ['작성: 기획팀 · 기준일 ' + new Date().toLocaleDateString('ko-KR'), '']]);
    rows.push([]);
    rows.push(['No', '과제명', '담당', '시작일', '종료일', '진행률', '예산(천원)', '집행(천원)', '집행률', '상태', '비고'].map(h => [h, 'h']));
    let sb = 0, se = 0;
    tasks.forEach((t, i) => {
      const bud = Math.round(rnd() * 90 + 5) * 1000, pr = Math.round(rnd() * 100), ex = Math.round(bud * Math.min(1, pr / 100 * (0.7 + rnd() * 0.4)));
      sb += bud; se += ex;
      const m = 10 + Math.floor(rnd() * 3), d1 = 1 + Math.floor(rnd() * 27), m2 = Math.min(12, m + 1 + Math.floor(rnd() * 2));
      rows.push([[String(i + 1), 'n'], [t, ''], [people[i % people.length], ''], ['2026-' + K.pad(m) + '-' + K.pad(d1), ''], ['2026-' + K.pad(m2) + '-' + K.pad(Math.min(28, d1 + 3)), ''],
        [pr + '%', 'n'], [bud.toLocaleString('ko-KR'), 'n'], [ex.toLocaleString('ko-KR'), 'n'], [(bud ? (ex / bud * 100).toFixed(1) : '0.0') + '%', 'n'],
        [pr >= 100 ? '완료' : sts[i % sts.length], ''], [i % 4 === 0 ? '주간회의 보고' : i % 5 === 1 ? '협조 요청 필요' : '', '']]);
    });
    rows.push([['', ''], ['합계', 'h'], ['', 'h'], ['', 'h'], ['', 'h'], ['', 'h'], [sb.toLocaleString('ko-KR'), 'n h'], [se.toLocaleString('ko-KR'), 'n h'], [(se / sb * 100).toFixed(1) + '%', 'n h'], ['', 'h'], ['', 'h']]);
    while (rows.length < 46) rows.push([]);
    let html = '<div class="bt" id="bossBar"><b>' + FILE + '</b><span>· 저장됨</span><span class="r">검색 (Alt+Q)</span></div>' +
      '<div class="menu">' + ['파일', '홈', '삽입', '그리기', '페이지 레이아웃', '수식', '데이터', '검토', '보기', '도움말'].map((m, i) => '<span' + (i === 1 ? ' class="on"' : '') + '>' + m + '</span>').join('') + '</div>' +
      '<div class="ribbon">' + ['붙여넣기', '글꼴', '맞춤', '표시 형식'].map(x => '<div class="g"><i></i>' + x + '</div>').join('') + '<div class="sep"></div>' +
      ['조건부 서식', '표 서식', '셀 스타일'].map(x => '<div class="g"><i></i>' + x + '</div>').join('') + '<div class="sep"></div>' +
      ['삽입', '삭제', '서식', '정렬 및 필터', '찾기 및 선택'].map(x => '<div class="g"><i></i>' + x + '</div>').join('') + '</div>' +
      '<div class="fx"><div class="ref" id="bossRef">B4</div><div class="fxi">fx</div><div class="val" id="bossVal">과제명</div></div>' +
      '<div class="gridwrap"><table><colgroup><col style="width:40px">' + widths.map(w => '<col style="width:' + w + 'px">').join('') + '</colgroup>' +
      '<tr><th class="rh"></th>' + cols.map(c => '<th>' + c + '</th>').join('') + '</tr>';
    rows.forEach((r, ri) => {
      html += '<tr><td class="rh">' + (ri + 1) + '</td>';
      for (let ci = 0; ci < cols.length; ci++) { const cell = r[ci] || ['', '']; html += '<td class="' + cell[1] + '" data-r="' + (ri + 1) + '" data-c="' + ci + '">' + K.esc(cell[0]) + '</td>'; }
      html += '</tr>';
    });
    html += '</table></div><div class="tabsb"><span>요약</span><span class="on">4분기</span><span>부서별</span><span>+</span></div>' +
      '<div class="status"><span>준비</span><span id="bossStat"></span><span class="r">⊟ ⊞ ─────●───── 100%</span></div>';
    const bx = K.$('#boss'); bx.innerHTML = html;
    bx.addEventListener('mousedown', e => { const td = e.target.closest('td[data-c]'); if (td) pick(td); });
    K.$('#bossBar').addEventListener('dblclick', () => Boss.toggle(false));
    built = true;
    pick(bx.querySelector('td[data-r="4"][data-c="1"]'));
  }
  function pick(td) {
    if (!td) return;
    if (sel) sel.classList.remove('sel');
    sel = td; td.classList.add('sel');
    const r = +td.dataset.r, c = +td.dataset.c, L = 'ABCDEFGHIJKLMN';
    K.$('#bossRef').textContent = L[c] + r;
    let v = td.textContent;
    if (c === 8 && r > 4 && r < 30) v = '=H' + r + '/G' + r;
    if (r === 30 && (c === 6 || c === 7)) v = '=SUM(' + L[c] + '5:' + L[c] + '29)';
    K.$('#bossVal').textContent = v;
    const num = parseFloat(td.textContent.replace(/[,%]/g, ''));
    K.$('#bossStat').textContent = isNaN(num) ? '' : '평균: ' + td.textContent + '   개수: 1   합계: ' + td.textContent;
  }
  function move(dr, dc) {
    if (!sel) return;
    const r = K.clamp(+sel.dataset.r + dr, 1, 46), c = K.clamp(+sel.dataset.c + dc, 0, 13);
    const td = K.$('#boss').querySelector('td[data-r="' + r + '"][data-c="' + c + '"]');
    if (td) { pick(td); td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  Boss.title = function () {
    document.title = Boss.on ? FILE + ' - Excel' : (opts.title ? opts.title() : '게임');
    if (fav) fav.href = Boss.on ? XL_ICON : gameIcon();
  };
  Boss.toggle = function (on) {
    Boss.on = on == null ? !Boss.on : !!on;
    if (Boss.on && !built) build();
    K.$('#boss').classList.toggle('on', Boss.on);
    Boss.title();
    if (opts.onToggle) opts.onToggle(Boss.on);
  };
  Boss.install = function (o) {
    opts = o || {};
    if (!K.$('#boss')) { const d = document.createElement('div'); d.id = 'boss'; document.body.appendChild(d); }
    fav = document.querySelector('link[rel=icon]');
    if (!fav) { fav = document.createElement('link'); fav.rel = 'icon'; document.head.appendChild(fav); }
    window.addEventListener('keydown', e => {
      const t = e.target, typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable);
      if (e.code === 'Escape' || (e.code === 'Backquote' && !typing && !Boss.on)) { e.preventDefault(); e.stopImmediatePropagation(); Boss.toggle(); return; }
      if (e.code === 'Backquote' && Boss.on) { e.preventDefault(); e.stopImmediatePropagation(); Boss.toggle(); return; }
      if (!Boss.on) return;
      e.stopImmediatePropagation();
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] }[e.code];
      if (mv) { e.preventDefault(); move(mv[0], mv[1]); }
    }, true);
    Boss.title();
  };
  root.Boss = Boss;
})(typeof window !== 'undefined' ? window : globalThis);
