'use strict';
/* 집밥 계산기 화면. 주소 끝 #meal 로 열고 닫는다(휴대폰 뒤로 가기로도 닫힘). 자료와 계산식은 meal-data.js.
   고른 재료는 이 브라우저에만 남긴다. $·esc·S·api·toast·pet·ageYears·routineOf 등은 app.js 의 것을 쓴다. */
(() => {
  const D = window.MEAL, KEY = 'pet_meal', HASH = '#meal';
  const OFFICIAL = 'https://www.nongsaro.go.kr/portal/ps/psx/psxf/makingHomemadePetFood.ps?menuId=PS04088';
  const M = { pid: null, sp: 'dog', kg: null, level: 'low', use: 'main', keys: [], adj: {}, shell: true, snack: [], days: 1, pushed: false, from: '' };
  let mem = {};
  const root = () => document.getElementById('meal-root');
  const P = () => petById(M.pid);
  const blocked = f => D.bad(f, P() && P().allergies);

  const shellName = () => blocked(D.F.egg) ? '탄산칼슘 가루' : '난각칼슘 가루'; // 달걀 알레르기면 달걀 껍데기를 피한다

  /* ---------- 저장: 아이마다 마지막으로 고른 것 ---------- */
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || mem; } catch (e) { return mem; } }
  function save() {
    const { sp, kg, from, level, use, keys, adj, shell, snack } = M;
    mem = { ...read(), [M.pid]: { sp, kg: from ? null : kg, level, use, keys, adj, shell, snack } };
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { }
  }

  /* ---------- 열기·닫기 ---------- */
  function show() {
    if (root() || !pet()) return;
    const el = document.createElement('div');
    el.id = 'meal-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '집밥 만들기');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    el.addEventListener('click', onClick); el.addEventListener('change', onChange);
    load(S.petId);
  }
  function hide() { if (root()) { root().remove(); document.body.style.overflow = ''; } }
  const sync = () => location.hash === HASH ? show() : hide();
  function open() { if (location.hash === HASH) return show(); M.pushed = true; location.hash = HASH; }
  function clearHash() { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } }
  function close() {
    if (M.pushed) { M.pushed = false; history.back(); return; }
    clearHash(); hide();
  }
  window.addEventListener('hashchange', sync);
  document.addEventListener('DOMContentLoaded', () => { if (location.hash === HASH) clearHash(); }); // 반려동물 정보를 받기 전이라 홈부터 연다

  async function load(pid) {
    const p = petById(pid), sp = p.species === 'cat' ? 'cat' : 'dog', s = read()[pid], ok = s && s.sp === sp ? s : {};
    const known = list => (list || []).filter(k => D.F[k]);
    const young = p.birthday && ageYears(p.birthday) < 1;
    Object.assign(M, { pid, sp, kg: ok.kg || null, from: '', days: 1, use: ok.use || 'main', adj: ok.adj || {}, shell: ok.shell !== false,
      level: young ? 'special' : D.LEVELS[sp].some(l => l[0] === ok.level) ? ok.level : 'low' });
    M.keys = known(ok.keys).filter(k => !blocked(D.F[k])); M.snack = known(ok.snack).filter(k => D.F[k].snack && !blocked(D.F[k]));
    if (!M.keys.length) preset(D.PRESETS[sp].findIndex(x => x[1].every(k => !blocked(D.F[k]))));
    draw();
    try {
      const w = (await api('GET', `t/weights?pet_id=${pid}`))[0];
      if (M.pid !== pid || !root()) return;
      if (!M.kg && w && Number(w.kg) > 0) { M.kg = Number(w.kg); M.from = w.date; draw(true); }
    } catch (e) { if (e.status !== 401) toast('몸무게를 불러오지 못했어요. 직접 적어 주세요'); }
  }
  function preset(i) {
    const x = D.PRESETS[M.sp][Math.max(0, i)];
    M.keys = x[1].filter(k => !blocked(D.F[k])); M.adj = { ...(x[2] || {}) };
  }

  /* ---------- 누르기 ---------- */
  function onClick(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const v = b.dataset.v;
    switch (b.dataset.a) {
      case 'close': return close();
      case 'pet': return load(Number(v));
      case 'use': M.use = v; break;
      case 'preset': preset(Number(v)); break;
      case 'food': {
        if (blocked(D.F[v])) return toast(`${P().name}의 알레르기 정보와 겹쳐서 뺐어요`);
        const list = M.use === 'snack' ? M.snack : M.keys, on = list.includes(v);
        if (!on && M.use === 'snack' && list.length >= 3) return toast('간식은 3가지까지만 고를 수 있어요');
        // 비타민 D 가 많은 생선은 강아지에게 조금만 섞는 것으로 시작한다
        if (!on && M.use === 'main' && M.sp === 'dog' && ['salmon', 'mackerel'].includes(v) && M.keys.length) M.adj[v] = .3;
        on ? list.splice(list.indexOf(v), 1) : list.push(v);
        if (on) delete M.adj[v];
        break;
      }
      case 'shell': M.shell = !M.shell; break;
      case 'more': case 'less': {
        const n = (M.adj[v] || 1) * (b.dataset.a === 'more' ? 1.2 : 1 / 1.2);
        if (n > 6 || n < .1) return toast('더 바꿀 수 없어요');
        M.adj[v] = n; break;
      }
      case 'days': M.days = Number(v); break;
      case 'copy': return copy();
      case 'log': return log(b);
      default: return;
    }
    save(); draw(true, b);
  }
  function onChange(e) {
    const t = e.target;
    if (t.name === 'kg') {
      const n = Number(t.value), max = M.sp === 'cat' ? 20 : 100;
      if (!(n >= .5 && n <= max)) { toast(`몸무게는 0.5~${max}kg으로 적어 주세요`); return draw(true); }
      M.kg = n; M.from = '';
    } else if (t.name === 'level') M.level = t.value;
    else return;
    save(); draw(true);
  }

  /* ---------- 화면 ---------- */
  const g1 = n => n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString('ko-KR');
  const amt = n => n >= 100 ? Math.round(n).toLocaleString('ko-KR') : n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2);
  const meals = () => Math.min(6, (routineOf(P()).food || {}).n || 2);
  const calc = () => D.analyse(M.sp, M.keys, M.adj, D.energy(M.sp, M.kg, M.level), M.level, M.shell);

  function draw(keep, from) {
    const el = root(); if (!el) return;
    const top = el.scrollTop, opened = [...el.querySelectorAll('details[open]')].map(d => d.dataset.d);
    // 위쪽 내용이 늘거나 줄어도 누른 단추가 제자리에 있게 한다
    const sel = from && from.dataset.a ? `[data-a="${from.dataset.a}"]${from.dataset.v !== undefined ? `[data-v="${from.dataset.v}"]` : ''}` : '';
    const y = sel && from.isConnected ? from.getBoundingClientRect().top : null;
    el.innerHTML = `<div class="m-in">${body()}</div>`;
    opened.forEach(d => { const x = el.querySelector(`details[data-d="${d}"]`); if (x) x.open = true; });
    el.scrollTop = keep ? top : 0;
    const again = sel && el.querySelector(sel);
    if (again) { if (y !== null) el.scrollTop += again.getBoundingClientRect().top - y; again.focus({ preventScroll: true }); }
  }

  function body() {
    const p = P(), special = M.level === 'special', main = M.use === 'main';
    return `<div class="m-head"><div class="grow"></div><button class="m-x" data-a="close" aria-label="닫기">✕</button></div>
      <h1>🍲 집밥 만들기</h1><p class="sub" style="margin:6px 0 16px">몸무게에 맞는 양과 모자란 영양소를 계산해 드려요.</p>
      ${S.pets.length > 1 ? `<div class="chips">${S.pets.map(x => `<button class="${x.id === M.pid ? 'on' : ''}" aria-pressed="${x.id === M.pid}" data-a="pet" data-v="${x.id}">${SPECIES[x.species] || '🐾'} ${esc(x.name)}</button>`).join('')}</div>` : ''}
      <div class="card">
          <div class="f"><label for="meal-kg">몸무게 (kg)</label><input id="meal-kg" name="kg" type="number" step="any" inputmode="decimal" value="${M.kg || ''}" placeholder="예) 4.2">${M.from ? `<div class="hint">${md(M.from)} 기록</div>` : ''}</div>
          <div class="f"><label for="meal-lv">생활 모습</label><select id="meal-lv" name="level">${D.LEVELS[M.sp].map(([k, l]) => `<option value="${k}" ${k === M.level ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        ${M.level === 'diet' ? '<div class="hint sub" style="margin:-4px 0 12px">지금 몸무게 말고 <b>목표 몸무게</b>를 적어 주세요. 목표는 병원에서 정하는 게 안전해요.</div>' : ''}
        <div class="seg" style="margin:0"><button class="${main ? 'on' : ''}" aria-pressed="${main}" data-a="use" data-v="main">🍚 주식</button><button class="${main ? '' : 'on'}" aria-pressed="${!main}" data-a="use" data-v="snack">🦴 간식</button></div></div>
      ${p.diseases ? `<div class="card m-prep"><b>먼저 수의사에게 물어보세요</b><div class="sub" style="margin-top:4px">「${esc(p.diseases)}」 기록이 있어요. 이 계산은 건강한 아이 기준이라, 병이 있으면 맞는 재료와 양이 달라질 수 있어요.</div></div>` : ''}
      ${special ? specialCard() : `${picker(main)}${M.kg ? main ? mainResult() : snackResult() : '<div class="card empty">몸무게를 적으면 양을 계산해 드려요.</div>'}`}
      ${neverCard()}
      <p class="sub m-note" style="text-align:left">※ 참고용 계산이고 수의사의 처방이 아니에요. 재료 성분은 미국 농무부(USDA) 식품 자료, 필요한 열량과 영양은 유럽펫푸드산업연합(FEDIAF) 2025 기준으로 계산했어요. 같은 재료도 산지와 조리법에 따라 성분이 달라요.<br><br>
        더 자세히 계산하려면 농촌진흥청의 <a href="${OFFICIAL}" target="_blank" rel="noopener">농사로 「반려동물 집밥 만들기」</a>를 써 보세요.</p>`;
  }

  const specialCard = () => `<div class="card m-prep"><b>이 시기에는 집밥 양을 계산해 드리지 않아요</b>
    <p style="margin:8px 0 12px;font-size:14px">자라는 중이거나 임신·수유 중일 때는 칼슘이 조금만 어긋나도 뼈 성장과 건강에 문제가 생길 수 있어요. 성장기용 사료를 먹이고, 집밥을 원하면 수의사와 식단을 짜 주세요.</p>
    <a class="btn ghost block" style="text-decoration:none" href="${OFFICIAL}" target="_blank" rel="noopener">농사로에서 성장 단계별로 보기</a></div>`;

  function picker(main) {
    const list = main ? M.keys : M.snack, al = P().allergies;
    const foods = D.FOODS.filter(f => main ? true : f.snack), out = foods.filter(blocked);
    return `<div class="card"><h3>${main ? '🧺 재료 고르기' : '🧺 간식 고르기'}</h3>
      ${main ? `<div class="sub" style="margin-bottom:6px">기본 조합으로 시작하기</div><div class="chips">${D.PRESETS[M.sp].map((x, i) => {
      const no = x[1].some(k => blocked(D.F[k])); return no ? '' : `<button data-a="preset" data-v="${i}">${x[0]}</button>`;
    }).join('')}</div>` : '<div class="sub" style="margin-bottom:8px">3가지까지 고를 수 있어요.</div>'}
      ${al ? `<div class="hintbox" style="margin:0 0 12px">알레르기 「${esc(al)}」${out.length ? ` → ${out.map(f => f.n.replace(/\(.*/, '')).join(', ')}${out.length ? ' 뺐어요.' : ''}` : '와 겹치는 재료를 찾지 못했어요.'} 적힌 글자로만 찾으니 재료를 한 번 더 확인하세요.</div>` : '<div class="sub" style="margin-bottom:10px">알레르기가 있다면 반려동물 정보에 적어 주세요. 그 재료를 빼 드려요.</div>'}
      ${D.CATS.map(([c, l]) => {
      const fs = foods.filter(f => f.c === c); if (!fs.length) return '';
      return `<div class="meal-cat"><div class="sub">${l}</div><div class="opts">${fs.map(f => { const no = blocked(f), on = list.includes(f.k); return `<button class="meal-opt ${on ? 'on' : ''} ${no ? 'no' : ''}" aria-pressed="${on}" ${no ? 'aria-disabled="true"' : ''} data-a="food" data-v="${f.k}">${f.n}</button>`; }).join('')}</div></div>`;
    }).join('')}
      ${main ? `<div class="meal-cat"><div class="sub">칼슘</div><div class="opts"><button class="meal-opt ${M.shell ? 'on' : ''}" aria-pressed="${M.shell}" data-a="shell">${shellName()}</button></div></div>` : ''}</div>`;
  }

  function mainResult() {
    if (!M.keys.length) return '<div class="card empty">재료를 고르면 양을 계산해 드려요.</div>';
    const r = calc(), kcal = D.energy(M.sp, M.kg, M.level), n = meals(), prot = M.keys.some(k => ['meat', 'fish', 'egg'].includes(D.F[k].c));
    const low = r.rows.filter(x => x.st === 'low'), over = r.rows.filter(x => x.st === 'over'), ok = r.rows.filter(x => x.st === 'ok');
    const organ = M.keys.filter(k => ['chliver', 'beliver'].includes(k)).reduce((s, k) => s + r.g[k], 0) / r.total;
    const line = k => `<div class="item"><div class="grow"><div class="t">${D.F[k].n}</div></div>
      <button class="meal-step" data-a="less" data-v="${k}" aria-label="${D.F[k].n} 줄이기">−</button><b class="meal-g">${g1(r.g[k] * M.days)}g</b><button class="meal-step" data-a="more" data-v="${k}" aria-label="${D.F[k].n} 늘리기">＋</button></div>`;
    const order = [...M.keys].sort((a, b) => D.CATS.findIndex(c => c[0] === D.F[a].c) - D.CATS.findIndex(c => c[0] === D.F[b].c));
    const add = k => {
      if (k === 'ca' && !M.shell) return `<button class="btn ghost sm" data-a="shell">＋ ${shellName()}</button>`;
      const f = (D.HELP[k] || []).find(x => !M.keys.includes(x) && !blocked(D.F[x]));
      if (f) return `<button class="btn ghost sm" data-a="food" data-v="${f}">＋ ${D.F[f].n.replace(/\(.*/, '')}</button>`;
      return '<span class="sub">재료만으로는 어려워요</span>';
    };
    const warn = [];
    if (!prot) warn.push('고기·생선·달걀·두부가 하나도 없어요. 단백질 재료를 꼭 넣어 주세요.');
    if (M.sp === 'cat' && prot && !M.keys.some(k => ['meat', 'fish'].includes(D.F[k].c))) warn.push('고양이는 고기나 생선을 꼭 먹어야 해요.');
    if (organ > .1) warn.push('간이 전체의 10%를 넘어요. 비타민 A와 구리가 지나칠 수 있으니 줄여 주세요.');
    if (r.ratio && r.ratio < 1) warn.push(`칼슘이 인보다 적어요 (칼슘:인 = ${r.ratio.toFixed(1)}:1). 오래 먹이면 뼈가 약해질 수 있어요.`);
    if (r.ratio > 2) warn.push(`칼슘이 인보다 너무 많아요 (칼슘:인 = ${r.ratio.toFixed(1)}:1). 2:1을 넘지 않게 맞춰 주세요.`);
    over.forEach(x => warn.push(`${josa(x.n)} 권장 상한을 넘어요. ${x.k === 'd' ? '연어나 고등어를' : x.k === 'a' || x.k === 'cu' ? '간을' : '많이 든 재료를'} 줄여 주세요.`));
    return `<div class="card meal-sum"><div class="sub">${esc(P().name)}의 하루 필요 열량 약 ${Math.round(kcal).toLocaleString('ko-KR')}kcal</div>
        <div class="big">하루 ${g1(r.total)}g</div><div>${n}번 나눠서 한 번에 약 <b>${g1(r.total / n)}g</b></div></div>
      <div class="card"><h3>⚖️ 재료별 양</h3>
        <div class="seg">${[[1, '하루치'], [3, '3일치'], [7, '7일치']].map(([d, l]) => `<button class="${M.days === d ? 'on' : ''}" aria-pressed="${M.days === d}" data-a="days" data-v="${d}">${l}</button>`).join('')}</div>
        <div class="sub">소금 없이 <b>익혀서 물기를 뺀 뒤</b> 잰 무게예요. ＋−를 눌러도 하루 열량은 그대로이고 비율만 바뀌어요.</div>
        <div class="list">${order.map(line).join('')}${M.shell ? `<div class="item"><div class="grow"><div class="t">${shellName()}</div><div class="sub">칼슘 38% 제품 기준 · 인의 양에 맞춰 자동 계산</div></div><b class="meal-g">${(r.shellG * M.days).toFixed(1)}g</b></div>` : ''}</div>
        <div class="f2" style="margin-top:12px"><button class="btn ghost" data-a="copy">재료표 복사</button><button class="btn" data-a="log"><span>오늘 밥으로 기록</span> ${Point.tag('daily', 'left')}</button></div></div>
      ${warn.length ? `<div class="card m-prep" style="margin-top:0"><b>바꿔야 할 점</b><ul class="m-ul no" style="margin-top:6px">${warn.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      <div class="card"><h3>🔬 영양 확인</h3>
        <div class="meal-verdict"><b>${low.length ? `${r.rows.length}가지 중 ${low.length}가지가 모자라요` : `계산한 ${r.rows.length}가지는 최소 기준을 채웠어요`}</b>
          <div class="sub">${low.length ? '이 조합만 매일 주면 영양이 부족해질 수 있어요. 가끔 주는 특식으로만 쓰세요.' : '아래 「계산하지 못한 영양」은 따로 확인해야 해요.'}</div></div>
        ${low.map(x => bar(x, add(x.k))).join('')}${over.map(x => bar(x, '')).join('')}
        ${ok.length ? `<details data-d="ok"><summary>충분한 영양 ${ok.length}가지 보기</summary>${ok.map(x => bar(x, '')).join('')}</details>` : ''}
        <div class="hintbox" style="background:#fff8e4"><b>계산하지 못한 영양</b><br>${M.sp === 'cat' ? '<b>타우린</b>, 요오드, 아라키돈산, 아미노산 등이에요. 고양이는 타우린이 모자라면 심장병과 실명으로 이어질 수 있어요. <b>보충제 없이 이 집밥만 먹이지 마세요.</b>' : '요오드, 오메가3(EPA·DHA), 아미노산 등이에요.'} 집밥을 주식으로 계속 먹이려면 종합 영양 보충제와 양을 수의사와 꼭 정하세요.</div></div>
      <div class="card"><h3>👩‍🍳 만드는 법</h3><ol class="meal-steps">
        <li>고기·생선·달걀은 속까지 완전히 익히고, 뼈와 가시, 껍질을 모두 빼요.</li>
        <li>밥·감자류와 채소는 푹 익혀 잘게 다져요. 소금, 간장, 양념은 넣지 않아요.</li>
        <li>익힌 재료의 무게를 재서 섞어요.</li>
        <li>식힌 뒤 ${M.shell ? `기름과 ${shellName()}를` : '기름을'} 섞어요.</li>
        <li>하루치씩 나눠 냉장은 3일 안에 먹이고, 나머지는 얼려요.</li>
        <li>처음에는 원래 사료에 조금만 섞고, 7~10일에 걸쳐 천천히 늘려요. 2주마다 몸무게를 재서 양을 맞춰요.</li></ol></div>`;
  }
  const josa = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return w + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };

  function bar(x, action) {
    const pct = x.x / x.min * 100, cls = { low: 'low', over: 'over', ok: '' }[x.st];
    return `<div class="meal-nut ${cls}"><div class="row"><span class="grow">${x.n}</span><span class="sub">${x.st === 'over' ? `상한의 ${Math.round(x.x / x.max * 100)}%` : `최소 기준의 ${pct > 999 ? '999% 이상' : Math.floor(pct) + '%'}`}</span></div>
      <div class="bar"><i style="width:${Math.min(100, x.st === 'over' ? 100 : pct)}%"></i></div>
      <div class="row"><span class="sub grow">1000kcal당 ${amt(x.x)} / ${amt(x.min)}${x.u}</span>${action}</div></div>`;
  }

  function snackResult() {
    const kcal = D.energy(M.sp, M.kg, M.level);
    if (!M.snack.length) return '<div class="card empty">간식을 고르면 하루에 줄 수 있는 양을 알려 드려요.</div>';
    const g = D.snack(M.snack, kcal, M.kg), used = M.snack.reduce((s, k) => s + g[k] * D.F[k].kcal / 100, 0);
    return `<div class="card meal-sum"><div class="sub">간식은 하루 열량의 10%까지</div><div class="big">하루 ${Math.floor(kcal * .1)}kcal 안에서</div><div>${M.snack.length > 1 ? '고른 간식을 모두 줄 때의 양이에요' : '하루에 줄 수 있는 가장 많은 양이에요'}</div></div>
      <div class="card"><h3>🦴 하루 최대 양</h3><div class="list">${M.snack.map(k => `<div class="item"><div class="grow"><div class="t">${D.F[k].n}</div><div class="sub">${Math.round(g[k] * D.F[k].kcal / 100)}kcal</div></div><b class="meal-g">${g1(g[k])}g</b></div>`).join('')}</div>
        <div class="sub" style="margin-top:8px">익힌 무게예요(과일은 생것). 채소와 과일은 배탈이 나지 않게 몸무게 1kg당 5g까지로 낮췄어요. 처음 먹는 재료는 아주 조금만 주고 하루 지켜보세요. 다른 간식을 줬다면 그만큼 빼고, 밥도 약 ${Math.round(used)}kcal 줄여 주세요.</div></div>`;
  }

  const neverCard = () => `<div class="card urgent"><h3>🚫 절대 넣지 마세요</h3><div class="tags">${['양파·대파·쪽파', '마늘·부추', '포도·건포도', '초콜릿·커피·차', '자일리톨', '마카다미아', '술·생반죽', '익힌 뼈', '아보카도'].map(x => `<span class="tag red" style="background:#fff">${x}</span>`).join('')}</div>
    <div style="margin-top:10px;font-size:13.5px;line-height:1.55">양파와 마늘은 가루나 국물도 위험해요. 먹었다면 증상을 기다리지 말고 바로 병원에 전화하세요.</div>${vetCall(P())}</div>`;

  /* ---------- 복사·기록 ---------- */
  async function copy() {
    const r = calc(), n = meals();
    const text = [`🍲 ${P().name} 집밥 ${M.days}일치 (${M.kg}kg, 하루 ${Math.round(D.energy(M.sp, M.kg, M.level))}kcal)`,
      ...M.keys.map(k => `- ${D.F[k].n} ${g1(r.g[k] * M.days)}g`), ...(M.shell ? [`- ${shellName()}(칼슘 38%) ${(r.shellG * M.days).toFixed(1)}g`] : []),
      `한 번에 약 ${g1(r.total / n)}g, 하루 ${n}번`, '※ 소금 없이 익혀 물기를 뺀 무게', `※ 모자란 영양: ${r.rows.filter(x => x.st === 'low').map(x => x.n).join(', ') || '계산한 항목 중에는 없음'}`, '※ 참고용 계산이에요. 주식으로 계속 먹이려면 수의사와 상의하세요.'].join('\n');
    try { await navigator.clipboard.writeText(text); toast('재료표를 복사했어요'); }
    catch (e) {
      sheet(`<h2>재료표<button type="button" data-x>✕</button></h2><div class="f"><textarea readonly rows="12">${esc(text)}</textarea></div><p class="sub">글을 길게 눌러 복사해 주세요.</p>`, el => el.querySelector('textarea').select());
    }
  }
  async function log(b) {
    const r = calc();
    b.disabled = true;
    try { // 집밥은 물기가 많아 사료의 g 과 비교하면 안 되므로, 양은 메모에만 적는다
      await api('POST', 't/daily', { pet_id: M.pid, date: today(), time: nowTime(), kind: 'food', value: null, level: 'normal', src: 'tap',
        memo: `집밥 약 ${g1(r.total / meals())}g: ${M.keys.map(k => D.F[k].n.replace(/\(.*/, '')).join(', ')}` });
      toast('오늘 밥 한 번으로 기록했어요'); refresh();
    } catch (e) { toast(e.message); }
    b.disabled = false;
  }

  const card = () => `<button class="card row m-entry" onclick="Meal.open()"><div style="font-size:30px">🍲</div><div class="grow"><b>집밥 만들기</b><div class="sub">재료를 고르면 양과 모자란 영양을 계산해요</div></div><span class="muted">›</span></button>`;
  window.Meal = { open, card, forget() { mem = {}; hide(); try { localStorage.removeItem(KEY); } catch (e) { } } };
})();
