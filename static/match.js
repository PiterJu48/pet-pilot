'use strict';
/* 성향 매칭 화면. 주소 끝 #match 로 열고 닫는다(휴대폰 뒤로 가기로도 닫힘).
   답은 이 브라우저에만 두고 서버로 보내지 않는다. $·esc·S·toast·sheet·geneOf 등은 app.js 의 것을 쓴다. */
(() => {
  const D = window.MATCH, KEY = 'pet_match', FUN = D.QUESTIONS.filter(q => q.fun), HASH = '#match';
  const valid = (q, v) => q.multi ? Array.isArray(v) && v.every(x => q.o.some(o => o[0] === x)) : q.o.some(o => o[0] === v);
  let mem = null;
  function load() {
    let r = mem;
    try { r = JSON.parse(localStorage.getItem(KEY)) || mem; } catch (e) { }
    if (!r || !r.ans) return null;
    const ok = qs => qs.every(q => valid(q, r.ans[q.k]));
    if (!ok(FUN)) return null;
    return { ans: r.ans, full: ok(D.QUESTIONS) };
  }
  function save(ans) { mem = { ans }; try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { } }

  const M = { view: 'intro', ans: {}, list: [], i: 0, full: false, sp: '', lock: false, pushed: false };
  const root = () => document.getElementById('match-root');
  const myPets = () => (S.me && S.pets) || [];

  /* ---------- 열기·닫기 ---------- */
  function show() {
    if (root()) return;
    const el = document.createElement('div');
    el.id = 'match-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '나와 맞는 반려동물 찾기');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    el.addEventListener('click', onClick);
    const s = load();
    if (s) Object.assign(M, { ans: s.ans, full: s.full, view: 'result', sp: '' }); else Object.assign(M, { ans: {}, view: 'intro', sp: '' });
    draw();
  }
  function hide() {
    if (!root()) return;
    root().remove(); document.body.style.overflow = ''; M.lock = false;
    if (S.me && S.tab === 'home') renderPage();
  }
  const sync = () => location.hash === HASH ? show() : hide();
  function open() { if (location.hash === HASH) return show(); M.pushed = true; location.hash = HASH; }
  function close() {
    if (M.pushed) { M.pushed = false; history.back(); return; }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    hide();
  }
  window.addEventListener('hashchange', sync);
  document.addEventListener('DOMContentLoaded', sync);

  /* ---------- 진행 ---------- */
  function start(full, keep) {
    if (!keep) M.ans = {};
    if (full && !M.ans.with && myPets().length) M.ans.with = ['pets', 'exp'];
    M.full = full; M.i = 0; M.sp = ''; M.view = 'q';
    M.list = (full ? D.QUESTIONS : FUN).filter(q => !keep || q.multi || !valid(q, M.ans[q.k]));
    draw();
  }
  function next() {
    if (M.i < M.list.length - 1) { M.i++; return draw(); }
    if (M.full && !M.ans.with) M.ans.with = [];
    save(M.ans); M.view = 'result'; draw();
  }
  function onClick(e) {
    const b = e.target.closest('[data-m]'); if (!b || M.lock) return;
    const v = b.dataset.v, q = M.list[M.i];
    switch (b.dataset.m) {
      case 'close': return close();
      case 'fun': return start(false);
      case 'full': return start(true);
      case 'more': return start(true, true);
      case 'again': M.view = 'intro'; return draw();
      case 'back': if (M.i) M.i--; else M.view = load() ? 'result' : 'intro'; if (M.view === 'result') { const s = load(); M.ans = s.ans; M.full = s.full; } return draw();
      case 'pick': {
        const val = q.o[v][0];
        if (q.multi) {
          const w = M.ans[q.k] || []; M.ans[q.k] = w.includes(val) ? w.filter(x => x !== val) : [...w, val];
          const on = M.ans[q.k].includes(val); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); return;
        }
        M.ans[q.k] = val; M.lock = true; // 두 번 눌러 다음 질문까지 골라지지 않게 잠깐 막는다
        root().querySelectorAll('.m-opt').forEach(x => x.classList.toggle('on', x === b));
        return setTimeout(() => { M.lock = false; if (root()) next(); }, 260);
      }
      case 'next': return next();
      case 'sp': { M.sp = v; const el = document.getElementById('m-recs'); el.innerHTML = recs(); return; }
      case 'share': return share();
    }
  }

  /* ---------- 화면 ---------- */
  function draw() {
    const el = root(); if (!el) return;
    el.innerHTML = `<div class="m-in">${{ intro, q: question, result }[M.view]()}</div>`;
    el.scrollTop = 0;
    const h = el.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  const head = (left, mid = '') => `<div class="m-head">${left}<div class="grow">${mid}</div><button class="m-x" data-m="close" aria-label="닫기">✕</button></div>`;

  function intro() {
    const has = myPets().length;
    return `${head('')}<div class="m-hero"><div class="e">🐶💛🐱</div><h1>나와 맞는<br>반려동물은 누구일까?</h1>
        <p>정답은 없어요. 평소의 나와 가까운 쪽을 골라 주세요.</p></div>
      <button class="m-mode main" data-m="full"><b>제대로 찾아보기</b><span>12문항 · 생활 조건까지 살펴서 추천해요</span></button>
      <button class="m-mode" data-m="fun"><b>가볍게 해 보기</b><span>6문항 · 성향만 보고 재미로 알아봐요</span></button>
      <p class="sub m-note">${has ? `어느 쪽을 골라도 ${myPets().map(p => esc(p.name)).join('·')}와(과) 나의 궁합을 함께 볼 수 있어요.<br>` : ''}답은 이 브라우저에만 저장되고 서버로 보내지 않아요.</p>`;
  }

  function question() {
    const q = M.list[M.i], cur = M.ans[q.k], n = M.list.length;
    const on = v => q.multi ? (cur || []).includes(v) : cur === v;
    return `${head('<button class="m-x" data-m="back" aria-label="이전">‹</button>', `<div class="m-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${M.i + 1}"><i style="width:${(M.i + 1) / n * 100}%"></i></div>`)}
      <div class="m-q"><div class="sub">${M.i + 1} / ${n}</div><div class="e">${q.e}</div><h1>${q.q}</h1>${q.s ? `<p>${q.s}</p>` : ''}</div>
      <div class="m-opts">${q.o.map((o, i) => `<button class="m-opt ${on(o[0]) ? 'on' : ''}" aria-pressed="${on(o[0])}" data-m="pick" data-v="${i}">${o[1]}</button>`).join('')}</div>
      ${q.multi ? '<button class="btn block" style="margin-top:16px" data-m="next">결과 보기</button>' : ''}`;
  }

  const TRAIT_BARS = [['energy', '활동량'], ['affection', '애정 표현'], ['indep', '독립성'], ['train', '인내심'], ['shed', '털 너그러움'], ['noise', '소리 너그러움'], ['care', '꼼꼼한 돌봄']];
  const ulHtml = (cls, list) => `<ul class="m-ul ${cls}">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;

  function recCard(r, i) {
    const b = r.b, why = D.reasons(b, M.ans), gene = ((window.BREEDS || {})[b.species] || {})[b.name] || [];
    return `<div class="card m-rec"><div class="row"><div class="av md">${SPECIES[b.species]}</div><div class="grow"><div class="sub">${i + 1}순위</div><b class="n">${esc(b.name)}</b></div><div class="m-score"><b>${r.score}</b>점</div></div>
      <p>${esc(b.good)}.</p>
      ${why.length ? `<h4>이래서 맞아요</h4>${ulHtml('ok', why)}` : ''}
      <h4>힘들 수 있는 점</h4>${ulHtml('no', [b.hard, ...r.warn])}
      ${gene.length ? `<details><summary>조심할 유전병 ${gene.length}가지</summary>${gene.map(x => `<p><b>${esc(x.n)}</b> · ${esc(x.d)}</p>`).join('')}</details>` : ''}</div>`;
  }
  function recs() {
    const list = D.rank(M.ans, M.sp).slice(0, 3);
    const same = list.length > 1 ? list[0].warn.filter(w => list.every(r => r.warn.includes(w))) : []; // 모두에게 해당하는 주의는 한 번만
    list.forEach(r => { r.warn = r.warn.filter(w => !same.includes(w)); });
    return `<div class="chips">${[['', '전체'], ['dog', '🐶 강아지'], ['cat', '🐱 고양이']].map(([k, l]) => `<button class="${M.sp === k ? 'on' : ''}" aria-pressed="${M.sp === k}" data-m="sp" data-v="${k}">${l}</button>`).join('')}</div>
      ${same.length ? `<div class="card m-prep" style="margin-top:0"><b>누구를 만나든 챙길 점</b>${ulHtml('no', same)}</div>` : ''}
      ${list.length ? list.map(recCard).join('') : `<div class="card empty">지금 생활 조건으로는 ${M.sp === 'cat' ? '고양이' : '강아지'}를 추천하기 어려워요.<br>조건이 바뀌면 다시 해 보세요.</div>`}`;
  }

  function compatCard(p) {
    const g = geneOf(p), c = D.compat(p, g && g.breed, ageYears(p.birthday), M.ans);
    return `<div class="card"><div class="row">${av(p, 'md')}<div class="grow"><div class="sub">나와 ${esc(p.name)}</div><b class="n">${c.level[0]} ${c.level[1]}</b></div><div class="m-score"><b>${c.score}</b>점</div></div>
      ${c.same.length ? `<h4>잘 맞는 점</h4><div class="tags">${c.same.map(x => `<span class="tag mint">${x}</span>`).join('')}</div>` : ''}
      <h4>더 잘 지내는 팁</h4>${ulHtml('tip', c.tips)}
      ${c.known ? '' : `<div class="sub">품종 정보가 없어 일반적인 ${p.species === 'cat' ? '고양이' : '강아지'} 기준으로 봤어요.</div>`}</div>`;
  }

  function result() {
    const t = D.TYPES[D.typeOf(M.ans)], pets = myPets(), all = D.rank(M.ans), need = M.full ? D.prep(M.ans) : [];
    const mixOk = !need.length || all.length;
    return `${head('')}
      <div class="m-type"><div class="sub">나의 유형</div><div class="e">${t[0]}</div><h1>${t[1]}</h1><p>${t[2]}</p>
        <div class="m-bars">${TRAIT_BARS.filter(([k]) => M.ans[k]).map(([k, l]) => `<div><span>${l}</span><div class="bar"><i style="width:${M.ans[k] * 20}%"></i></div></div>`).join('')}</div>
        <button class="btn block" data-m="share">결과 공유하기</button></div>
      ${pets.length ? `<h2>우리 아이와 나의 궁합</h2>${pets.map(compatCard).join('')}
        <p class="sub m-note">점수가 낮아도 나쁜 사이라는 뜻이 아니에요. 함께 지낸 시간이 점수보다 중요해요.</p>` : ''}
      ${M.full ? '' : `<div class="card m-more"><b>생활 조건까지 보면 추천이 달라질 수 있어요</b><div class="sub">지금은 성향만 봤어요. ${D.QUESTIONS.length - FUN.length}문항만 더 답하면 집, 시간, 예산까지 살펴봐요.</div><button class="btn block" data-m="more">이어서 답하기</button></div>`}
      ${all.length ? `<h2>${pets.length ? '새 가족을 맞는다면' : '나와 잘 맞는 친구들'}</h2><div id="m-recs">${recs()}</div>` : ''}
      ${need.length ? `<div class="card m-prep"><b>${all.length ? '먼저 준비하면 좋아요' : '지금은 준비가 더 필요해요'}</b>
        ${all.length ? '' : '<div class="sub">지금 조건에서는 억지로 추천하지 않을게요. 아래를 준비한 뒤 다시 해 보세요.</div>'}
        <div class="list">${need.map(x => `<div class="item" style="align-items:flex-start"><div class="ic">${x[0]}</div><div class="grow"><div class="t">${x[1]}</div><div class="sub">${x[2]}</div></div></div>`).join('')}</div></div>` : ''}
      ${mixOk ? `<div class="card"><b>🏡 보호소에도 나와 맞는 친구가 있어요</b><div class="sub" style="margin:6px 0 12px;line-height:1.6">믹스견·믹스묘는 성격이 저마다 달라 순위에 넣지 않았어요. 직접 만나 보면 품종보다 훨씬 정확하게 알 수 있어요.</div>
        <a class="btn ghost block" style="text-decoration:none" href="https://www.animal.go.kr" target="_blank" rel="noopener">국가동물보호정보시스템 열기</a></div>` : ''}
      <p class="sub m-note">※ 재미와 참고용이에요. 점수는 품종의 일반적인 경향으로 계산했고, 같은 품종도 성격이 달라요. 스코티시 폴드와 먼치킨은 생김새를 만드는 유전자가 통증으로 이어질 수 있어 추천하지 않아요.</p>
      <button class="btn gray block" data-m="again">다시 하기</button>`;
  }

  /* ---------- 공유 ---------- */
  async function share() {
    const t = D.TYPES[D.typeOf(M.ans)], top = D.rank(M.ans).slice(0, 3).map(r => r.b.name);
    const url = location.origin + location.pathname + HASH;
    const text = `${t[0]} 나는 「${t[1]}」!\n${top.length ? `나와 잘 맞는 친구: ${top.join(', ')}\n` : ''}나와 맞는 반려동물 찾아보기`;
    if (navigator.share) {
      try { return await navigator.share({ text, url }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    sheet(`<h2>결과 공유하기<button type="button" data-x>✕</button></h2>
      ${location.hostname.startsWith('gf-pv-') ? '<div class="tag red" style="display:block;border-radius:12px;padding:10px;margin-bottom:12px;line-height:1.5">지금은 나만 열 수 있는 미리보기 주소예요. 친구에게는 배포한 주소에서 공유해 주세요.</div>' : ''}
      <div class="f"><textarea id="m-text" readonly rows="5">${esc(text + '\n' + url)}</textarea></div><button class="btn block" data-copy>복사하기</button>`, el => {
      el.querySelector('[data-copy]').onclick = async () => {
        const a = el.querySelector('#m-text');
        try { await navigator.clipboard.writeText(a.value); toast('복사했어요. 친구에게 붙여 넣어 보세요'); }
        catch (e) { a.focus(); a.select(); toast(document.execCommand('copy') ? '복사했어요' : '글을 길게 눌러 복사해 주세요'); }
      };
    });
  }

  /* 홈·로그인 화면에 넣는 입구 */
  function card() {
    const s = load(), t = s && D.TYPES[D.typeOf(s.ans)];
    return `<button class="card row m-entry" onclick="Match.open()"><div style="font-size:30px">${t ? t[0] : '💛'}</div>
      <div class="grow"><b>${t ? `나는 「${t[1]}」` : '나와 맞는 반려동물 찾기'}</b><div class="sub">${t ? '내 결과와 궁합 다시 보기' : myPets().length ? '내 성향과 우리 아이의 궁합도 볼 수 있어요' : '성향 테스트 · 가입 없이 1~2분'}</div></div><span class="muted">›</span></button>`;
  }
  window.Match = { open, card, forget() { mem = null; try { localStorage.removeItem(KEY); } catch (e) { } } };
})();
