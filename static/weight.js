'use strict';
/* 적정 몸무게: 품종·성별·나이로 어림한 참고 범위 (진단이 아니다)
   - 강아지 어른 몸무게: AKC 품종별 몸무게표와 각 품종 표준(FCI 등)에 적힌 값을 합친 범위
   - 고양이 어른 몸무게: 코리안 숏헤어·믹스묘는 아래 연구의 9~91% 범위, 나머지는 품종 소개 자료(PetMD·Purina·Wikipedia 등)
   - 자라는 시기: 성장 연구 그래프의 가운데(50%) 선을 읽어 '다 컸을 때의 몇 %인지'로 바꾼 값
     강아지 Salt 2017 (doi 10.1371/journal.pone.0182064), 고양이 Salt 2022 (doi 10.1371/journal.pone.0277531)
   정식 공개 전 수의사 검토가 필요하다. */
const Weight = (() => {
  /* 같은 값이면 [최소, 최대], 성별로 다르면 { m, f }. 최소 0 은 '이하'만 정해진 품종. slow 는 3~4살까지 크는 고양이 */
  const ADULT = {
    dog: {
      '말티즈': [1.8, 4], '포메라니안': [1.4, 3.2], '시츄': [4, 7.5], '치와와': [1.5, 3], '비숑 프리제': [5, 8.2], '요크셔테리어': [0, 3.2],
      '진돗개': { m: [18, 23], f: [15, 19] }, '골든 리트리버': { m: [29.5, 34], f: [25, 29.5] }, '래브라도 리트리버': { m: [29.5, 36], f: [25, 32] },
      '웰시코기': { m: [10, 14], f: [10, 13] }, '프렌치 불독': { m: [9, 14], f: [8, 13] }, '비글': [9, 13.6], '시바견': { m: [8, 11], f: [6.8, 9] },
      '보더콜리': { m: [14, 25], f: [12, 19] }, '사모예드': { m: [20.5, 29.5], f: [16, 22.5] }, '퍼그': [6.3, 8.2]
    },
    cat: {
      '코리안 숏헤어': { m: [3.6, 5.8], f: [2.7, 4.7] }, '믹스묘': { m: [3.6, 5.8], f: [2.7, 4.7] }, '페르시안': [3.2, 5.9],
      '스코티시 폴드': { m: [4, 6], f: [2.7, 4] }, '브리티시 숏헤어': { m: [4, 7.7], f: [3, 5.4] }, '러시안 블루': [3.6, 6.8],
      '렉돌': { m: [5.4, 9.1], f: [3.6, 6.8], slow: 1 }, '메인쿤': { m: [8, 11.3], f: [4.5, 7], slow: 1 }, '아메리칸 숏헤어': { m: [5, 7], f: [2.5, 5.5] },
      '샴': { m: [3.6, 6.5], f: [2.7, 5] }, '벵갈': [3.6, 6.8], '노르웨이 숲': { m: [4.5, 9], f: [3.6, 8], slow: 1 }, '먼치킨': { m: [2.7, 4.1], f: [1.8, 3.6] },
      '아비시니안': [3.6, 5.4], '스핑크스': [2.5, 6]
    }
  };
  /* 크기가 여러 가지인 품종: [붙일 이름, 알아보는 말, 범위] */
  const SIZES = {
    '푸들': [['토이', /토이|toy/i, [1.8, 3]], ['미니어처', /미니|mini/i, [4.5, 7]], ['미디엄', /미디엄|medium/i, [9, 13]], ['스탠더드', /스탠|standard/i, [18, 32]]],
    '닥스훈트': [['미니어처', /미니|mini|카닌헨/i, [0, 5]], ['스탠더드', /스탠|standard/i, [7.3, 14.5]]],
    '슈나우저': [['미니어처', /미니|mini/i, [4, 9]], ['스탠더드', /스탠|standard/i, { m: [16, 23], f: [14, 20.5] }]]
  };
  /* 주령별로 다 컸을 때 몸무게의 몇 %인지 [수컷, 암컷]. 강아지는 다 컸을 때 몸무게(kg)로 다섯 무리 */
  const DOG_W = [12.5, 17, 22, 26, 30, 35, 39, 43, 52, 65, 78, 99];
  const DOG = [
    [6.5, [40, 52, 62, 69, 74, 79, 81, 84, 87, 91, 95, 100], [41, 53, 62, 68, 73, 77, 80, 82, 86, 91, 94, 100]],
    [9, [39, 53, 65, 72, 78, 82, 85, 88, 91, 94, 97, 100], [39, 52, 64, 70, 76, 80, 83, 85, 89, 93, 96, 100]],
    [15, [34, 47, 60, 68, 74, 79, 83, 85, 89, 93, 96, 100], [34, 47, 58, 65, 71, 76, 80, 82, 87, 92, 95, 100]],
    [30, [32, 46, 61, 71, 79, 85, 89, 92, 95, 98, 99, 100], [32, 47, 61, 70, 77, 84, 87, 89, 93, 96, 98, 100]],
    [999, [32, 47, 61, 71, 79, 86, 90, 93, 95, 97, 98, 100], [31, 46, 61, 70, 77, 83, 87, 89, 93, 95, 97, 100]]
  ];
  const CAT_W = [8.5, 12, 17, 22, 26, 30, 35, 39, 43, 52, 61, 70, 77];
  const CAT = [[20, 32, 48, 62, 70, 76, 82, 86, 89, 93, 96, 99, 100], [27, 40, 54, 64, 71, 75, 80, 83, 86, 91, 95, 98, 100]];

  const f1 = n => String(Math.round(n * 10) / 10);
  const span = ([a, b]) => a ? `${f1(a)}~${f1(b)}kg` : `${f1(b)}kg 이하`;
  const weeksAt = (b, day) => (new Date(day + 'T00:00:00') - new Date(b + 'T00:00:00')) / 604800000;
  function at(xs, ys, x) {
    const i = xs.findIndex(v => x <= v);
    if (i < 0) return 1;
    if (!i) return ys[0] / 100;
    return (ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1])) / 100;
  }

  /* 품종·성별로 본 어른 몸무게. why: none 품종 모름, mix 믹스견, size 크기를 골라야 함 */
  function adult(p) {
    const sp = p.species === 'cat' ? 'cat' : 'dog', raw = p.breed || '', g = geneOf(p);
    if (/믹스|잡종|mix/i.test(raw) && sp === 'dog') return { why: 'mix' };
    const breed = /믹스|잡종|mix/i.test(raw) ? '믹스묘' : g && g.breed;
    if (!breed) return { why: 'none' };
    let v = ADULT[sp][breed], name = breed;
    const sizes = sp === 'dog' && SIZES[breed];
    if (sizes) {
      const s = sizes.find(x => x[1].test(raw));
      if (!s) return { why: 'size', breed, sizes };
      v = s[2]; name = `${s[0]} ${breed}`;
    }
    if (!v) return { why: 'none' };
    const sex = p.gender === '남아' ? 'm' : p.gender === '여아' ? 'f' : '';
    const range = Array.isArray(v) ? v : sex ? v[sex] : [Math.min(v.m[0], v.f[0]), Math.max(v.m[1], v.f[1])];
    return { sp, name, range, sex, split: !Array.isArray(v), slow: !!v.slow };
  }

  /* 그날 나이에 맞는 범위. 자라는 동안은 아이마다 크는 속도가 달라 위아래로 10%씩 넓힌다 */
  function rangeAt(p, day, a = adult(p)) {
    if (a.why) return null;
    const w = p.birthday ? weeksAt(p.birthday, day) : NaN;
    if (!(w >= 0)) return { range: a.range, stage: 'unknown' };
    const cat = a.sp === 'cat', xs = cat ? CAT_W : DOG_W;
    if (w < (cat ? 8 : 12)) return { range: null, stage: 'baby' };
    if (w >= xs[xs.length - 1]) return { range: a.slow && w < 156 ? [a.range[0] * .8, a.range[1]] : a.range, stage: a.slow && w < 156 ? 'slow' : w >= 365 ? 'senior' : 'adult' };
    const mid = a.range[0] ? (a.range[0] + a.range[1]) / 2 : a.range[1] * .8;
    const [m, f] = cat ? CAT : DOG.find(x => mid < x[0]).slice(1);
    const k = a.sex === 'm' ? at(xs, m, w) : a.sex === 'f' ? at(xs, f, w) : (at(xs, m, w) + at(xs, f, w)) / 2;
    return { range: [a.range[0] * k * .9 * (a.slow ? .8 : 1), Math.min(a.range[1], a.range[1] * k * 1.1)], stage: 'grow', pct: Math.round(k * 100) };
  }

  /* 기록한 몸무게가 그날 범위의 어디인지 */
  function judge(p, w) {
    const kg = w && Number(w.kg), r = kg > 0 && w.date ? rangeAt(p, Math.abs(diffDays(w.date)) <= 7 ? today() : w.date) : null; // 며칠 안 된 기록은 오늘 나이로 본다
    if (!r || !r.range) return null;
    const [lo, hi] = r.range.map(n => Math.round(n * 10) / 10);
    return { kg, lo, hi, at: kg < lo ? 'low' : kg > hi ? 'high' : 'ok', stage: r.stage };
  }
  const LABEL = { ok: ['mint', '참고 범위 안'], high: ['yel', '참고 범위보다 높음'], low: ['yel', '참고 범위보다 낮음'] };

  const tag = (p, w) => {
    const j = judge(p, w);
    return `<button class="tag ${j ? LABEL[j.at][0] : 'gray'}" onclick="A.goRec('weight')">⚖️ ${esc(w.kg)}kg${j ? ' · ' + LABEL[j.at][1] : ''}</button>`;
  };

  function bar(j) {
    const pad = Math.max((j.hi - j.lo) * .45, j.hi * .08), a = Math.max(0, Math.min(j.lo, j.kg) - pad), b = Math.max(j.hi, j.kg) + pad;
    const x = v => ((v - a) / (b - a) * 100).toFixed(1);
    return `<div class="wt-bar" aria-hidden="true"><i style="left:${x(j.lo)}%;width:${(x(j.hi) - x(j.lo)).toFixed(1)}%"></i><b style="left:${x(j.kg)}%"></b>
      ${j.lo ? `<span style="left:${x(j.lo)}%">${f1(j.lo)}</span>` : ''}<span style="left:${x(j.hi)}%">${f1(j.hi)}</span></div>`;
  }

  function advice(j, stage) {
    const young = stage === 'grow' || stage === 'slow';
    if (j.at === 'ok') return stage === 'senior' ? '범위 안이에요. 나이 든 아이는 몸무게가 줄어드는지를 더 눈여겨봐 주세요.' : '범위 안이에요. 아래 방법으로 체형도 함께 확인해 보세요.';
    if (j.at === 'high') return young ? '또래보다 큰 편이에요. 체구가 큰 아이일 수도 있어요. 밥을 갑자기 줄이지 말고 다음 접종 때 병원에서 확인해 보세요.'
      : '체구가 커서 그럴 수도 있어요. 아래 방법으로 갈비뼈를 만져 보고, 잘 안 만져지면 병원에서 목표 몸무게를 정해 보세요.';
    return young ? '또래보다 작은 편이에요. 체구가 작은 아이일 수도 있어요. 몸무게가 늘지 않거나 잘 먹지 않으면 병원에 가 보세요.'
      : `체구가 작아서 그럴 수도 있어요. 갈비뼈나 등뼈가 도드라지거나 요즘 살이 빠졌다면 병원에서 확인해 보세요.`;
  }

  const FEEL = `<details class="wt-feel"><summary>🖐️ 손으로 체형 확인하기</summary>
      <p>갈비뼈 위에 손바닥을 가볍게 대고 쓸어 보세요. 몸무게 숫자보다 이 방법이 더 정확해요.</p>
      <ul><li><b>마른 편:</b> 살이 거의 없이 뼈가 바로 만져지거나 눈에 보여요.</li>
      <li><b>알맞아요:</b> 얇은 살 아래로 갈비뼈가 쉽게 만져지고, 위에서 보면 허리가 들어가 있어요.</li>
      <li><b>통통한 편:</b> 꾹 눌러야 갈비뼈가 만져지고 허리선이 흐려요.</li></ul>
      <p>털이 긴 아이는 눈으로 알기 어려우니 꼭 만져 보세요.</p></details>`;

  function card(p, w) {
    const a = adult(p), wrap = h => `<div class="card"><h3>🎯 우리 아이 적정 몸무게</h3>${h}</div>`;
    const edit = t => `<button class="btn ghost block" style="margin-top:10px" onclick="A.petForm(${p.id})">${t}</button>`;
    if (a.why === 'mix') return wrap(`<div class="sub">믹스견은 크기가 저마다 달라서 품종 기준이 없어요. 체형으로 확인하고, 목표 몸무게는 병원에서 정해 보세요.</div>${FEEL}`);
    if (a.why === 'none') return wrap(`<div class="sub">${p.breed ? `「${esc(p.breed)}」의 몸무게 기준이 아직 없어요. 체형으로 확인해 주세요.` : '품종과 생일을 적으면 나이에 맞는 몸무게를 알려 드려요.'}</div>${p.breed ? '' : edit('품종 적기')}${FEEL}`);
    if (a.why === 'size') return wrap(`<div class="sub">크기에 따라 기준이 달라요. 우리 아이는 어느 쪽인가요? 고르면 품종 이름에도 적어 둘게요.</div>
      <div class="wt-sizes">${a.sizes.map((s, i) => `<button class="btn ghost" onclick="Weight.size(${p.id},${i})">${s[0]}<small>다 크면 ${span(Array.isArray(s[2]) ? s[2] : [s[2].f[0], s[2].m[1]])}</small></button>`).join('')}</div>`);
    const now = rangeAt(p, today(), a), j = judge(p, w), who = [a.name, a.split && a.sex ? p.gender : '', now.stage === 'unknown' ? '' : ageText(p.birthday)].filter(Boolean).join(' · ');
    let h = `<div class="sub">${esc(who)}</div>`;
    if (now.stage === 'baby') h += `<div style="margin-top:8px;line-height:1.6">아직 많이 어려서 범위를 정하기 어려워요. 몸무게가 꾸준히 늘고 있는지 봐 주세요. 늘지 않거나 줄면 바로 병원에 가세요.</div><div class="sub" style="margin-top:6px">다 크면 보통 ${span(a.range)}${a.range[0] ? '이에요' : '예요'}.</div>`;
    else {
      h += `<div class="wt-num">${span(now.range)}</div>`;
      if (now.stage === 'grow') h += `<div class="sub">지금은 다 컸을 때의 약 ${now.pct}%인 시기예요. 다 크면 보통 ${span(a.range)}${a.range[0] ? '이에요' : '예요'}.</div>`;
      if (a.slow && now.stage !== 'adult' && now.stage !== 'senior') h += '<div class="sub">이 품종은 3~4살까지 천천히 자라요.</div>';
      if (j) {
        const old = -diffDays(w.date);
        h += `${bar(j)}<div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag ${LABEL[j.at][0]}">${LABEL[j.at][1]}</span><span class="sub">${esc(f1(j.kg))}kg · ${md(w.date)} 기록</span></div>
          <div style="margin-top:8px;line-height:1.6">${advice(j, j.stage)}</div>`;
        if (old > (j.stage === 'grow' ? 14 : 60)) h += `<div class="sub" style="margin-top:6px">${old}일 전 기록이라 그날 나이로 비교했어요. 다시 재면 더 정확해요.</div>`;
      } else h += '<div class="sub" style="margin-top:8px">몸무게를 기록하면 범위와 비교해 드려요.</div>';
    }
    if (now.stage === 'unknown') h += `<div class="sub" style="margin-top:8px">생일이 없어서 다 큰 아이 기준으로 보여 드려요.</div>${edit('생일 적기')}`;
    else if (a.split && !a.sex) h += `<div class="sub" style="margin-top:8px">성별을 적으면 범위가 더 정확해져요.</div>${edit('성별 적기')}`;
    return wrap(`${h}${FEEL}<div class="sub" style="margin-top:8px">※ 품종 자료와 성장 연구로 어림한 참고값이에요. 같은 품종도 체구가 달라요. 임신했거나 아픈 아이에게는 맞지 않을 수 있으니 병원과 상의하세요.</div>`);
  }

  async function size(pid, i) {
    const p = petById(pid), a = p && adult(p);
    if (!a || a.why !== 'size') return;
    try { await api('PUT', `pets/${pid}`, { breed: `${a.sizes[i][0]} ${a.breed}` }); await loadPets(); toast('저장했어요'); render(); } catch (e) { toast(e.message); }
  }

  /* 그래프 뒤에 깔 범위: 기록마다 그날 나이의 [최소, 최대] */
  function band(p, pts) {
    const b = pts.map(x => (rangeAt(p, x.date) || {}).range);
    return b.length && b.every(Boolean) ? b : null;
  }
  return { card, tag, band, size, adult, rangeAt, judge };
})();
window.Weight = Weight;
