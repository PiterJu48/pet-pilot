'use strict';
/* 포인트: 앱을 쓰며 모으고 꾸미기에 쓴다. 주소 끝 #points 로 열고 닫는다. 잔액·가격·받을 자격은 모두 서버(points.py)가 정한다.
   $·esc·S·A·pet·api·toast·hideSnack·sheet·closeSheet·md 는 app.js 의 것을 쓴다. */
window.Point = (() => {
  const HASH = '#points';
  const KINDS = { theme: '🎨 화면 색', frame: '⭕ 사진 테두리', wall: '📱 바탕화면 무늬' };
  let ST = null, day = '', loading = false, tab = 'earn', pushed = false, popTimer;
  const root = () => document.getElementById('point-root');
  const num = n => Number(n || 0).toLocaleString('ko-KR');
  const item = id => ST && ST.shop.find(x => x.id === id);
  const locked = id => !!item(id) && !ST.owned.includes(id);
  const price = id => locked(id) ? item(id).price : 0;

  /* ---------- 잔액 ---------- */
  const chip = () => `<button type="button" class="pt-chip" onclick="Point.open()" title="포인트" aria-label="포인트" ${ST ? '' : 'hidden'}>🪙 <b class="pt-n">${ST ? num(ST.balance) : ''}</b></button>`;
  function sync() {
    document.querySelectorAll('.pt-chip').forEach(b => { b.hidden = !ST; });
    document.querySelectorAll('.pt-n').forEach(b => { b.textContent = ST ? num(ST.balance) : ''; });
    document.querySelectorAll('.pt-tag').forEach(b => { b.outerHTML = tag(b.dataset.k, b.dataset.m); });
    document.querySelectorAll('.pt-streak').forEach(b => { b.outerHTML = streakLine(); });
  }
  async function load() { // 처음 한 번 받는 포인트도 이때 들어온다
    const d = await api('POST', 'points', {});
    ST = d; day = today(); sync(); return ST;
  }
  /* ---------- 포인트를 받는 곳에 붙이는 표시 ----------
     mode: '' 받은 뒤 「받음」으로 바뀐다 / left 받을 수 있을 때만 / dot 받을 수 있을 때만 작은 동전.
     양과 받았는지는 서버가 준 값만 쓴다. date 를 주면 서버가 세지 않는 지난 날짜에는 붙이지 않는다 */
  const fresh = () => { // 앱을 켜 둔 채 날이 바뀌면 받은 표시를 새로 읽는다
    if (ST && day !== today() && !loading) { loading = true; load().catch(() => { }).finally(() => { loading = false; }); }
  };
  function tag(key, mode = '', date) {
    if (date && Math.abs(diffDays(date)) > 1) return '';
    fresh();
    const x = ST && ST.earn.find(e => e.key === key), at = `data-k="${key}" data-m="${mode}"`;
    if (!x || (x.done && (mode || x.cycle === 'once'))) return `<span class="pt-tag" ${at} hidden></span>`;
    if (x.done) return `<span class="pt-tag done" ${at}>✓ ${x.cycle === 'week' ? '이번 주' : '오늘'} 받음</span>`;
    return `<span class="pt-tag ${mode}" ${at} role="img" aria-label="${x.amount}포인트 받을 수 있어요">${mode === 'dot' ? 'P' : `🪙 +${x.amount}P`}</span>`;
  }
  function streakLine() {
    const x = ST && ST.earn.find(e => e.key === 'streak'), c = ST && ST.earn.find(e => e.key === 'check');
    if (!x || !c || c.done) return '<div class="pt-streak" hidden></div>';
    const n = ST.streak % 7;
    return `<div class="pt-streak">🔥 ${n === 6 ? `오늘 확인하면 7일 달성! <b>+${x.amount}P 더</b>` : `7일 이어서 확인하면 <b>+${x.amount}P 더</b>${n ? ` · 지금 ${n}일` : ''}`}</div>`;
  }
  /* 서버 답에 earned 가 있으면 api() 가 부른다 */
  function gained(list) {
    const sum = list.reduce((a, x) => a + x.amount, 0);
    if (ST) { ST.balance += sum; ST.free += sum; list.forEach(g => { const x = ST.earn.find(e => e.key === g.key); if (x) x.done = true; }); sync(); }
    let el = $('#pt-pop');
    if (!el) { el = document.createElement('div'); el.id = 'pt-pop'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = `<b>🪙 +${num(sum)}P</b><span>${esc(list.map(x => x.title).join(' · '))}</span>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(popTimer); popTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  /* ---------- 화면 ---------- */
  function show() {
    if (root() || !S.me) return;
    hideSnack(); const old = $('#pt-pop'); if (old) old.classList.remove('show');
    const el = document.createElement('div');
    el.id = 'point-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '포인트');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    el.addEventListener('click', onClick);
    draw();
    load().then(draw).catch(e => { if (!ST) { el.querySelector('#pt-body').innerHTML = `<div class="card empty">${esc(e.message)}</div>`; } else toast(e.message); });
  }
  function hide() { if (root()) { root().remove(); document.body.style.overflow = ''; } }
  function open(t) {
    tab = t || 'earn';
    if (location.hash === HASH) show(); else { pushed = true; location.hash = HASH; show(); }
  }
  function clearHash() { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } }
  function close() { hide(); if (pushed) { pushed = false; history.back(); } else clearHash(); }
  const leave = fn => { close(); setTimeout(fn, 80); }; // 주소가 되돌아온 뒤에 다음 화면을 연다
  window.addEventListener('hashchange', () => { if (location.hash === HASH) show(); else { pushed = false; hide(); } });
  document.addEventListener('DOMContentLoaded', () => { if (location.hash === HASH) clearHash(); });

  function draw() {
    const el = root(); if (!el) return;
    const y = el.scrollTop;
    el.innerHTML = `<div class="m-in"><div class="m-head"><button type="button" class="m-x" data-p="close" aria-label="닫기">✕</button><h1 style="font-size:20px">🪙 포인트</h1></div>
      <div id="pt-body">${ST ? body() : '<div class="empty">불러오는 중…</div>'}</div></div>`;
    el.scrollTop = y;
  }
  function body() {
    return `<div class="card pt-top"><div class="sub">지금 쓸 수 있는 포인트</div><div class="pt-big"><span class="pt-n">${num(ST.balance)}</span>P</div>
        <div class="sub">모은 포인트 ${num(ST.free)}P · 충전한 포인트 ${num(ST.paid)}P</div>
        <button type="button" class="btn ghost block" style="margin-top:12px" data-p="charge">충전하기 (정식 앱 예정)</button></div>
      <div class="seg">${[['earn', '모으기'], ['shop', '쓰기'], ['log', '내역']].map(([k, l]) => `<button type="button" class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-p="tab" data-v="${k}">${l}</button>`).join('')}</div>
      ${tab === 'earn' ? earnHtml() : tab === 'shop' ? shopHtml() : logHtml()}`;
  }
  function earnHtml() {
    const row = x => {
      const n = ST.streak % 7 || (ST.streak && ST.earn.find(e => e.key === 'check').done ? 7 : 0), st = x.key === 'streak';
      return `<button type="button" class="item pt-row" data-p="go" data-v="${x.key}" ${x.done ? 'disabled' : ''}><span class="ic">${x.icon}</span><span class="grow"><span class="t">${esc(x.title)}</span>
        <span class="sub">${esc(x.desc)}</span>${st ? `<span class="pt-dots" role="img" aria-label="7일 중 ${n}일">${[0, 1, 2, 3, 4, 5, 6].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}<em>${n}/7일</em></span>` : ''}</span>
        <span class="tag ${x.done ? 'mint' : ''}">${x.done ? '✓ 받음' : `+${x.amount}P`}</span></button>`;
    };
    const iv = ST.invite;
    const group = (title, cs) => { const l = ST.earn.filter(x => cs.includes(x.cycle)); return `<div class="card"><h3>${title}</h3><div class="list">${l.map(row).join('')}</div></div>`; };
    return `<div class="card"><h3>💌 친구 초대하기</h3>${inviteText(iv)}
        <button type="button" class="btn block" style="margin-top:12px" data-p="invite">초대장 보내기</button></div>
      ${group('오늘', ['day'])}${group('꾸준히', ['week', 'streak'])}${group('처음 한 번', ['once'])}
      <div class="hintbox" style="margin:0 0 12px"><b>약 먹이기와 병원 기록에는 포인트가 없어요</b><br>포인트 때문에 약을 더 주거나 없는 일을 적는 일이 없도록 했어요. 같은 기록을 여러 번 적어도 포인트는 정해진 횟수만 드려요.</div>`;
  }
  /* 초대 코드는 그 코드를 만든 서버에서만 통한다. 공개 주소(SITE)가 체험판이거나 다른 서버면 코드를 빼고 보낸다 */
  const codeOf = iv => !iv.demo && location.origin === new URL(SITE).origin ? iv.code : '';
  function inviteText(iv) {
    return trying() && Try.optional
      ? '<div class="sub" style="line-height:1.6"><b>회원가입하면</b> 내 초대 코드가 생기고, 친구가 그 코드로 가입할 때마다 포인트를 받아요. 지금은 앱 소개 포인트만 드려요.</div>'
      : !codeOf(iv)
      ? '<div class="sub" style="line-height:1.6">친구 초대 포인트는 <b>정식 앱에서 받을 수 있어요</b>. 지금 초대장은 가입 없이 써 보는 체험판으로 연결돼서 누가 초대했는지 알 수 없어요. 초대장을 보내면 받는 앱 소개 포인트는 지금도 드려요.</div>'
      : `<div class="sub" style="line-height:1.6">친구가 내 초대로 처음 가입해 들어오면 <b>친구 ${iv.friend}P, 나 ${iv.me}P</b>를 드려요.</div>
        <div class="ty-info" style="margin-top:10px"><b>초대한 친구</b><span>모두 ${num(iv.friends)}명</span><b>이번 달 포인트</b><span>${iv.month}/${iv.max}명</span></div>`;
  }
  /* 초대장: 설정과 포인트 화면에서 연다 */
  async function invite() {
    try { if (!ST) await load(); } catch (e) { return toast(e.message); }
    const iv = ST.invite, code = codeOf(iv), url = SITE + (code ? '?invite=' + code : '');
    const text = '🐾 우리 아이 건강과 일상을 함께 기록하는 「펫관리앱」을 써 보세요!' + (code ? `\n초대 코드 ${code}로 처음 가입하면 ${num(iv.friend + iv.welcome)}P를 받아요. 가입 없이 먼저 체험해 볼 수도 있어요.` : '\n가입 없이 바로 체험할 수 있어요.');
    sheet(`<h2>💌 친구 초대하기<button type="button" data-x aria-label="닫기">✕</button></h2>
      ${code ? `<div class="sub">내 초대 코드</div><div class="code" id="iv-code" style="margin-bottom:10px">${esc(code)}</div>` : inviteText(iv)}
      <div class="f" style="margin-top:10px"><textarea id="iv-text" readonly rows="5" aria-label="초대장">${esc(text + '\n' + url)}</textarea></div>
      <button type="button" class="btn block" data-send>${navigator.share ? '친구에게 보내기' : '초대장 복사하기'}</button>
      ${navigator.share ? '<button type="button" class="btn ghost block" style="margin-top:8px" data-copy>복사하기</button>' : ''}
      ${code ? `<p class="sub" style="line-height:1.6;margin-bottom:0">· 처음 가입하는 친구만 받을 수 있어요.<br>· 나는 한 달에 ${iv.max}명까지 포인트를 받아요. 그 뒤에도 친구는 받아요.<br>· 가족은 「설정」의 가족 코드로 초대해 주세요. 나와 같은 가족으로 가입하면 초대 포인트가 없어요.</p>` : ''}`, el => {
      const done = async () => { try { ST = await api('POST', 'points/share', {}); sync(); draw(); } catch (e) { /* 보내기는 끝났으니 그대로 둔다 */ } };
      const copy = async () => {
        const a = el.querySelector('#iv-text'); let ok = true;
        try { await navigator.clipboard.writeText(a.value); } catch (e) { a.focus(); a.select(); ok = document.execCommand('copy'); }
        toast(ok ? '복사했어요. 친구에게 붙여 넣어 주세요' : '글을 길게 눌러 복사해 주세요');
        if (ok) await done();
      };
      const c = el.querySelector('[data-copy]'); if (c) c.onclick = copy;
      el.querySelector('[data-send]').onclick = async () => {
        if (!navigator.share) return copy();
        try { await navigator.share({ title: '펫관리앱', text, url }); } catch (e) { return e.name === 'AbortError' ? undefined : copy(); }
        await done();
      };
    });
  }
  function pic(x) {
    const [k, v] = x.id.split(':');
    if (k === 'theme') return `<i class="pt-sw" style="background:${Deco.color(v)}"></i>`;
    if (k === 'frame') return Deco.wrap(pet() || {}, `<div class="av md">${pet() && pet().photo ? `<img src="${esc(pet().photo)}" alt="">` : '🐾'}</div>`, 'md', { frame: v, sticker: '' });
    return `<canvas class="pt-wl" width="84" height="112" data-wall="${esc(v)}" role="img" aria-label="무늬 미리보기"></canvas>`;
  }
  function shopHtml() {
    setTimeout(() => document.querySelectorAll('#point-root [data-wall]').forEach(c => Deco.swatch(c, c.dataset.wall)), 0);
    const row = x => `<div class="item"><div class="pt-pic">${pic(x)}</div><div class="grow"><div class="t">${esc(x.name.replace(/ (화면 색|테두리|바탕화면)$/, ''))}</div><div class="sub">${locked(x.id) ? `${num(x.price)}P` : '✓ 가족 모두 쓸 수 있어요'}</div></div>
      <button type="button" class="btn ghost sm" data-p="try" data-v="${x.id}">${locked(x.id) ? '써 보기' : '쓰러 가기'}</button>${locked(x.id) ? `<button type="button" class="btn sm" data-p="buy" data-v="${x.id}">열기</button>` : ''}</div>`;
    return `${Object.entries(KINDS).map(([k, l]) => `<div class="card"><h3>${l}</h3><div class="list">${ST.shop.filter(x => x.id.startsWith(k + ':')).map(row).join('')}</div></div>`).join('')}
      <div class="card"><h3>✨ AI로 입혀 보기 <span class="tag gray">정식 앱 예정</span></h3><div class="sub" style="line-height:1.55">정식 앱에서 AI 사진을 만들 때도 포인트를 쓸 수 있게 할 예정이에요.</div></div>
      <div class="hintbox" style="margin:0 0 12px"><b>건강 기능은 포인트 없이 쓸 수 있어요</b><br>기록, 약 먹이기, 건강 신호, 집밥 계산, 병원에 보여주기와 지금까지 무료였던 꾸미기는 그대로 무료예요.</div>`;
  }
  function logHtml() {
    if (!ST.history.length) return '<div class="card empty">아직 내역이 없어요.</div>';
    return `<div class="card"><div class="list">${ST.history.map(x => `<div class="item"><div class="grow"><div class="t">${esc(x.title)}</div><div class="sub">${md(x.created.slice(0, 10))} ${esc(x.created.slice(11, 16))}</div></div>
      <div class="amt" style="color:${x.amount > 0 ? '#24826c' : 'var(--text)'}">${x.amount > 0 ? '+' : '−'}${num(Math.abs(x.amount))}P</div></div>`).join('')}</div>
      ${ST.history.length >= 60 ? '<div class="sub" style="text-align:center;padding-top:10px">최근 60개만 보여요</div>' : ''}</div>`;
  }

  /* ---------- 열기(쓰기) ---------- */
  function buy(id, then) {
    const x = item(id), left = ST.balance - x.price, trial = !!document.getElementById('deco-root');
    sheet(`<h2>${x.icon} ${esc(x.name)}<button type="button" data-x aria-label="닫기">✕</button></h2>
      <div class="ty-info"><b>가격</b><span>${num(x.price)}P</span><b>지금 포인트</b><span>${num(ST.balance)}P</span>${left >= 0 ? `<b>열고 나면</b><span>${num(left)}P</span>` : `<b>모자란 포인트</b><span>${num(-left)}P</span>`}</div>
      <p class="sub" style="line-height:1.6">${left >= 0 ? '한 번 열면 계속 쓸 수 있고, 같은 가족도 함께 써요. 연 뒤에는 포인트로 되돌릴 수 없어요.' : '하루 확인과 기록으로 포인트를 모을 수 있어요.'}</p>
      ${left >= 0 ? `<button type="button" class="btn block" data-ok>${num(x.price)}P로 열기</button>` : `<button type="button" class="btn block" data-how>${trial ? '확인' : '모으는 방법 보기'}</button>`}`, el => {
      const ok = el.querySelector('[data-ok]'), how = el.querySelector('[data-how]');
      if (how) how.onclick = () => { closeSheet(); if (!trial) { tab = 'earn'; draw(); } };
      if (ok) ok.onclick = async () => {
        ok.disabled = true;
        try {
          const d = await api('POST', 'points/buy', { item: id, price: x.price });
          ST = d; sync(); closeSheet(); draw(); toast(`「${x.name}」을(를) 열었어요 🎉`);
          if (then) await then();
        } catch (e) { toast(e.message); ok.disabled = false; if (e.data && e.data.code === 'price') { await load().catch(() => { }); closeSheet(); draw(); } }
      };
    });
  }
  /* 꾸미기에서 저장하기 직전: 잠긴 것을 차례로 연 뒤 then 을 부른다 */
  async function ensure(ids, then) {
    if (!ST) await load();
    const id = ids.find(locked);
    return id ? buy(id, () => ensure(ids, then)) : then();
  }
  function charge() {
    sheet(`<h2>포인트 충전<button type="button" data-x aria-label="닫기">✕</button></h2>
      <p style="line-height:1.7;margin-top:0">포인트를 사는 기능은 <b>정식 앱에서 제공할 예정</b>이에요. 지금은 결제되지 않고, 앱을 쓰면서 모은 포인트만 쓸 수 있어요.</p>
      <button type="button" class="btn block" data-ok>확인</button>`, el => { el.querySelector('[data-ok]').onclick = closeSheet; });
  }
  const GO = {
    check: () => A.tab('home'), daily: () => A.tab('home'), streak: () => A.tab('home'), album: () => A.goRec('album'),
    post: () => A.tab('feed'), weight: () => A.goRec('weight'), pet: () => A.petForm(), routine: () => pet() ? A.routineForm() : A.petForm()
  };
  function onClick(e) {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const a = b.dataset.p, v = b.dataset.v;
    if (a === 'close') return close();
    if (a === 'tab') { tab = v; return draw(); }
    if (a === 'charge') return charge();
    if (a === 'invite' || (a === 'go' && v === 'share')) return invite();
    if (a === 'go') return GO[v] && leave(GO[v]);
    if (a === 'buy') return buy(v);
    if (a === 'try') {
      if (!pet()) return toast('먼저 우리 아이를 등록해 주세요');
      return leave(() => Deco.open(v.startsWith('wall:') ? 'wall' : 'me', null, v));
    }
  }

  return { chip, tag, streakLine, load, gained, open, invite, ensure, price, forget() { ST = null; hide(); } };
})();
