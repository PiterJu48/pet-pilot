'use strict';
/* AI로 입혀 보기: 아이 사진 + 상품 사진 → 입은 사진. 「꾸미기」 안의 ✨ AI 탭과 설정의 연결 카드.
   사진 고르기·저장 같은 공통 기능은 deco.js 의 Deco.kit 을 쓴다. */
window.Tryon = (() => {
  const KINDS = { body: '👕 옷', hat: '🧢 모자', neck: '👔 목', hair: '🎀 머리핀' };
  const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9'];
  const NOTE = '실제 크기·핏·무늬와 다를 수 있어요. 살 때는 상품 사진과 치수를 꼭 확인하세요.';
  const SETUP = false; // 정식 앱에서 AI를 켤 때 true 로 바꾸면 앱 주인에게 「AI 연결하기」가 다시 보인다
  const K = new Proxy({}, { get: (_, k) => Deco.kit[k] });
  const fresh = () => ({ pet: null, item: null, kind: 'body', res: null, view: 'res', busy: false, job: 0 });
  let G = fresh(), ST = null, timer = 0;

  function reset() { const job = G.job + 1; G = fresh(); G.job = job; clearInterval(timer); }
  const redraw = () => { if (K.showing() && K.D.tab === 'ai') K.draw(); };
  const petSrc = () => G.pet && G.pet.src;
  async function state() { try { ST = await api('GET', 'tryon'); } catch (e) { ST = { error: e.message }; } }

  /* ---------- 사진 고르기 ---------- */
  async function setPet(u) {
    if (G.busy) return toast('만드는 중이에요. 잠시만 기다려 주세요');
    try { G.pet = { src: u, c: K.shrink(await K.load(u), 1024) }; G.res = null; redraw(); } catch (e) { toast(e.message); }
  }
  function flat(img) { // 투명한 곳은 흰색으로
    const s = K.shrink(img, 1024), c = K.canvas(s.width, s.height), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(s, 0, 0); return c;
  }
  async function setItem(u, kind, key = '') {
    try { G.item = { c: flat(await K.load(u)), key }; if (kind) G.kind = kind; G.res = null; redraw(); } catch (e) { toast(e.message); }
  }
  function take(src, base, item, place) { // 「사진·옷」에서 고르던 것을 그대로 가져온다
    if (G.busy) return;
    G.pet = { src, c: K.shrink(base, 1024) }; G.res = null;
    if (item) { G.item = { c: flat(item), key: '' }; if (KINDS[place]) G.kind = place; }
  }

  /* ---------- 화면 ---------- */
  function html() {
    if (G.res) return resHtml();
    const off = ST && !ST.ready, full = ST && ST.ready && !ST.left;
    return `${off && !ST.error ? `<div class="hintbox" style="margin-bottom:14px" role="note"><b>✨ AI로 입혀 보기는 정식 앱에서 만나요</b><br>체험판에서는 아직 쓸 수 없어요. 아이가 상품을 진짜 입은 듯한 사진을 만들어 주는 기능으로, 정식 앱을 만들 때 넣을 예정이에요.<br>지금은 결과 화면이 어떤 모습일지 예시로 볼 수 있어요. 고른 사진은 AI로 보내지 않아요.</div>` : ''}
      <div class="card"><h3>1. 아이 사진</h3><div class="dc-ph" id="dc-ph">${K.photoList(petSrc())}</div>
        <div class="sub">몸이 잘 보이는 정면 사진이 좋아요. 사람 얼굴이 없는 사진을 골라 주세요.</div></div>
      <div class="card"><h3>2. 입혀 볼 상품</h3>
        <div class="ty-item">${G.item ? `<img src="${G.item.c.toDataURL('image/jpeg', .8)}" alt="고른 상품">` : '<span aria-hidden="true">🛍️</span>'}
          <div class="grow"><button type="button" class="btn sm" data-d="ty-file">${G.item ? '다른 상품 사진' : '상품 사진 넣기'}</button>
          <div class="sub" style="margin-top:6px">사고 싶은 상품의 사진이나 화면 캡처를 넣으세요. 배경은 안 지워도 돼요.</div></div></div>
        <h4 class="sub" style="margin:12px 0 6px">무엇인가요?</h4><div class="dc-row">${Object.entries(KINDS).map(([k, l]) => K.opt('ty-kind', k, G.kind === k, l)).join('')}</div>
        <h4 class="sub" style="margin:14px 0 6px">상품 사진이 없으면 샘플로 해 보세요</h4>
        <div class="dc-items">${K.ITEMS.filter(i => i[2] === G.kind).map(i => `<button type="button" class="dc-it ${G.item && G.item.key === i[0] ? 'on' : ''}" data-d="ty-sample" data-v="${i[0]}"><img src="static/deco-${i[0]}.webp" alt="">${i[1]}</button>`).join('')}</div></div>
      ${G.busy ? `<div class="card ty-wait" role="status"><div class="ty-spin"></div><b>AI가 입혀 보는 중이에요</b><div class="sub"><span id="ty-sec">${sec()}</span>초 지났어요. 이 화면을 켜 두세요.</div></div>`
      : !ST ? '<div class="card sub">AI 연결을 확인하는 중이에요…</div>'
      : ST.error ? `<div class="card"><div class="sub">${esc(ST.error)}</div><button type="button" class="btn gray sm" style="margin-top:8px" data-d="ty-retry">다시 확인</button></div>`
      : off ? `<button type="button" class="btn block" data-d="ty-demo">예시 화면 보기</button>
          <div class="sub" style="text-align:center;margin-top:8px">AI 결과가 아니라 상품 사진을 겹쳐 놓은 예시예요</div>
          ${SETUP && ST.owner ? '<button type="button" class="btn ghost block" style="margin-top:8px" data-d="ty-setup">🔑 AI 연결하기</button>' : ''}`
      : `<button type="button" class="btn block" data-d="ty-go" ${full ? 'disabled' : ''}>✨ AI로 입혀 보기</button>
          <div class="sub" style="text-align:center;margin-top:8px">${ST.full ? '오늘 앱 전체에서 쓸 수 있는 횟수가 끝났어요. 내일 다시 해 주세요.' : full ? '오늘 쓸 수 있는 횟수를 다 썼어요. 내일 다시 해 주세요.' : `오늘 ${ST.left}번 더 만들 수 있어요`}</div>
          ${ST.consent ? '<div style="text-align:center"><button type="button" class="more" style="padding:10px" data-d="ty-revoke">사진 전송 동의 취소</button></div>' : ''}`}`;
  }
  function resHtml() {
    const r = G.res, src = c => c.toDataURL('image/jpeg', .85), before = G.view === 'pet';
    return `<div class="dc-stage"><img class="ty-res" src="${before ? src(G.pet.c) : r.url}" alt="${before ? '원래 사진' : r.demo ? '예시 화면' : 'AI가 만든 입어 본 사진'}"></div>
      <div class="seg">${[['res', r.demo ? '예시' : '입은 모습'], ['pet', '원래 사진']].map(([k, l]) => `<button type="button" class="${G.view === k ? 'on' : ''}" data-d="ty-view" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="card ty-item"><img src="${src(G.item.c)}" alt="원본 상품 사진"><div class="grow"><b>원본 상품 사진</b><div class="sub" style="margin-top:4px;line-height:1.5">${NOTE}</div></div></div>
      ${r.demo ? `<div class="hintbox" style="margin-bottom:14px"><b>이것은 AI 결과가 아니에요.</b><br>화면 모양을 보여 드리려고 상품 사진을 겹쳐 놓기만 했어요. 정식 앱에서는 이 자리에 AI가 만든 사진이 나올 예정이에요.</div>`
      : `<div class="sub" style="margin-bottom:10px">✨ AI로 만든 이미지예요. 저장하지 않고 닫으면 사라질 수 있어요.</div>
        <div class="dc-acts"><button type="button" class="btn" data-d="ty-out" data-v="save">📥 휴대폰에 저장</button><button type="button" class="btn" data-d="ty-out" data-v="wall">📱 바탕화면으로</button>
        <button type="button" class="btn ghost" data-d="ty-out" data-v="album">📷 앨범에 저장 ${Point.tag('album', 'left')}</button><button type="button" class="btn ghost" data-d="ty-out" data-v="post">🏆 자랑하기 ${Point.tag('post', 'left')}</button></div>
        ${ST && ST.left ? `<button type="button" class="btn ghost block" style="margin-top:8px" data-d="ty-go">🔄 다시 만들기 (오늘 ${ST.left}번 남음)</button>` : ''}`}
      <button type="button" class="btn gray block" style="margin-top:8px" data-d="ty-back">다른 상품 입혀 보기</button>`;
  }
  const sec = () => Math.round((Date.now() - (G.t0 || Date.now())) / 1000);
  function shown() { if (!ST) state().then(redraw); }

  /* ---------- 만들기 ---------- */
  function ready() {
    if (!G.pet) { toast('아이 사진을 골라 주세요'); return false; }
    if (!G.item) { toast('입혀 볼 상품을 골라 주세요'); return false; }
    return true;
  }
  function consent(then) {
    sheet(`<h2>AI로 보내기 전에<button type="button" data-x aria-label="닫기">✕</button></h2>
      <div class="ty-info"><b>보내는 것</b><span>고른 아이 사진과 상품 사진, 강아지·고양이 구분</span><b>받는 곳</b><span>${esc(ST.company)} (${esc(ST.country)})</span>
        <b>쓰는 곳</b><span>상품을 입은 사진 만들기</span><b>보관</b><span>우리 앱 서버에는 남기지 않아요. ${esc(ST.company)}에는 그 회사 정책에 따라 일정 기간 남을 수 있어요.</span></div>
      <p class="sub" style="line-height:1.55">동의하지 않아도 「사진·옷」의 겹쳐 보기는 그대로 쓸 수 있어요. 동의는 언제든 취소할 수 있어요.</p>
      <label class="ty-ck"><input type="checkbox" name="adult"><span>만 18세 이상이에요</span></label>
      <label class="ty-ck"><input type="checkbox" name="send"><span>위 내용대로 사진을 ${esc(ST.company)}에 보내는 데 동의해요</span></label>
      <button type="button" class="btn block" data-ok disabled>동의하고 만들기</button>`, el => {
      const cs = [...el.querySelectorAll('input')], ok = el.querySelector('[data-ok]');
      cs.forEach(x => { x.onchange = () => { ok.disabled = !cs.every(q => q.checked); }; });
      ok.onclick = async () => {
        ok.disabled = true;
        try { await api('POST', 'tryon/consent', { adult: cs[0].checked, send: cs[1].checked }); ST.consent = true; closeSheet(); then(); }
        catch (e) { toast(e.message); ok.disabled = false; }
      };
    });
  }
  async function go() {
    if (G.busy || !ready()) return;
    if (!ST.consent) return consent(go);
    const my = ++G.job, me = G, { pet: p, item } = G, r = p.c.width / p.c.height;
    const gap = x => { const [a, b] = x.split(':'); return Math.abs(Math.log(a / b / r)); };
    const ratio = RATIOS.reduce((a, b) => gap(b) < gap(a) ? b : a);
    G.busy = true; G.res = null; G.t0 = Date.now(); redraw();
    const w = $('.ty-wait'); if (w) w.scrollIntoView({ block: 'center', behavior: 'smooth' });
    clearInterval(timer); timer = setInterval(() => { const s = $('#ty-sec'); if (s) s.textContent = sec(); }, 1000);
    try {
      const d = await api('POST', 'tryon', { pet_id: K.D.pid, kind: G.kind, ratio, pet: p.c.toDataURL('image/jpeg', .9), item: item.c.toDataURL('image/jpeg', .9) });
      const img = await K.load(d.image);
      if (G !== me || G.job !== my) return; // 그 사이 다른 아이로 바꿨거나 로그아웃했다
      show(K.shrink(img, 2048), false);
      toast(K.showing() ? '다 됐어요 ✨' : '입혀 본 사진이 다 됐어요. 「꾸미기 › AI」에서 보세요');
    } catch (e) {
      if (G !== me || G.job !== my) return;
      toast(e.message);
    } finally {
      if (G === me && G.job === my) { clearInterval(timer); G.busy = false; await state(); redraw(); }
    }
  }
  function show(raw, demo) {
    const c = K.canvas(raw.width, raw.height); c.getContext('2d').drawImage(raw, 0, 0);
    K.mark(c, demo ? '예시 화면 · AI 결과 아님' : K.AI_MARK);
    G.res = { raw, c, url: c.toDataURL('image/jpeg', .92), demo, sample: G.pet.src === K.SAMPLE }; G.view = 'res'; redraw();
    const el = document.getElementById('deco-root'); if (el) el.scrollTop = 0;
  }
  function demo() {
    if (!ready()) return;
    const p = G.pet.c, c = K.canvas(p.width, p.height), g = c.getContext('2d'), cut = K.cutout(G.item.c, 30), it = cut ? cut.img : G.item.c;
    const [x, y, w] = K.PLACE[G.kind], iw = Math.min(w * c.width, c.height * .6 * it.width / it.height), ih = iw * it.height / it.width;
    g.drawImage(p, 0, 0); g.drawImage(it, x * c.width - iw / 2, y * c.height - ih / 2, iw, ih);
    show(c, true);
  }

  function click(a, v) {
    if (!a.startsWith('ty-')) return false;
    if (G.busy) { toast('만드는 중이에요. 잠시만 기다려 주세요'); return true; }
    if (a === 'ty-file') K.pick(async u => { await setItem(u); URL.revokeObjectURL(u); });
    if (a === 'ty-sample') setItem(`static/deco-${v}.webp`, G.kind, v);
    if (a === 'ty-kind') { G.kind = v; if (G.item && G.item.key) G.item = null; redraw(); }
    if (a === 'ty-go') go();
    if (a === 'ty-demo') demo();
    if (a === 'ty-view') { G.view = v; redraw(); }
    if (a === 'ty-back') { G.res = null; redraw(); }
    if (a === 'ty-retry') { ST = null; redraw(); }
    if (a === 'ty-setup') setup();
    if (a === 'ty-out') K.out(v, G.res.c, { raw: G.res.raw, sample: G.res.sample });
    if (a === 'ty-revoke' && confirm('동의를 취소할까요? 다시 쓰려면 새로 동의해야 해요.')) {
      api('DELETE', 'tryon/consent').then(() => { ST.consent = false; toast('동의를 취소했어요'); redraw(); }).catch(e => toast(e.message));
    }
    return true;
  }

  /* ---------- 설정: 앱 주인만 ---------- */
  async function card() {
    try {
      await state(); if (!ST.owner) return;
      const s = await api('GET', 'tryon/setup'), box = $('#aibox'); if (!box || !(SETUP || s.ready)) return;
      box.innerHTML = `<div class="card"><h3>✨ AI로 입혀 보기</h3><div class="sub" style="margin-bottom:10px;line-height:1.55">${s.ready
        ? `${esc(s.label)}에 연결됨 ✅<br>오늘 ${s.used}번 사용 · 하루 1인 ${s.user_limit}번, 앱 전체 ${s.total_limit}번까지` : '이미지 AI를 연결하면 상품을 진짜 입은 듯한 사진을 만들 수 있어요.'}</div>
        <button type="button" class="btn sm" data-ai>${s.ready ? '한도·키 바꾸기' : 'AI 연결하기'}</button></div>`;
      box.querySelector('[data-ai]').onclick = setup;
    } catch (e) { }
  }
  async function setup() {
    let s; try { s = await api('GET', 'tryon/setup'); } catch (e) { return toast(e.message); }
    const done = async msg => { closeSheet(); toast(msg); await state(); redraw(); card(); };
    if (s.env) return sheet(`<h2>AI 연결<button type="button" data-x aria-label="닫기">✕</button></h2>
      <p style="line-height:1.7">이 주소에서는 서버 환경변수로 연결해요.<br><code>GEMINI_API_KEY</code>: AI 이용 키<br><code>TRYON_ON</code>: 1 (약관을 확인한 뒤 켜기)<br><code>TRYON_USER_LIMIT</code>, <code>TRYON_TOTAL_LIMIT</code>: 하루 한도</p>`);
    const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener" style="color:inherit;font-weight:700;text-decoration:underline">${t}</a>`;
    // 샌드박스 iframe 에서 연 새 탭은 제한을 물려받아 구글이 막는다(ERR_BLOCKED_BY_RESPONSE). 그때는 주소를 복사하게 한다.
    const boxed = window.self !== window.top;
    const go = (u, t) => boxed ? `<b>${t}</b>` : link(u, t);
    const addr = (u, t) => boxed ? `<div style="display:flex;gap:8px;margin-top:8px"><input readonly value="${u}" aria-label="${t} 주소" style="flex:1;min-width:0"><button type="button" class="btn sm" data-copy>주소 복사</button></div><div class="hint">이 화면에서는 구글 페이지가 바로 열리지 않아요. 주소를 복사해 브라우저 새 탭에 붙여 넣으세요.</div>` : '';
    sheet(`<h2>AI 연결<button type="button" data-x aria-label="닫기">✕</button></h2><form novalidate>
      <div class="f"><label for="ty-key">1. ${esc(s.label)} 이용 키</label><input id="ty-key" name="key" type="password" autocomplete="off" placeholder="${s.ready ? '바꿀 때만 넣으세요' : '여기에 붙여 넣기'}">
        <div class="hint">${go('https://aistudio.google.com/apikey', '구글 AI Studio')}에서 만들고 결제 수단을 등록하세요. 키는 앱 서버에만 저장돼요. 채팅이나 다른 사람에게 보내지 마세요.</div>${addr('https://aistudio.google.com/apikey', '구글 AI Studio')}</div>
      <div class="f"><label for="ty-u">2. 한 사람이 하루에 만들 수 있는 횟수</label><input id="ty-u" name="user_limit" type="number" inputmode="numeric" min="1" max="50" value="${s.user_limit}"></div>
      <div class="f"><label for="ty-t">3. 앱 전체에서 하루에 만들 수 있는 횟수</label><input id="ty-t" name="total_limit" type="number" inputmode="numeric" min="1" max="5000" value="${s.total_limit}"><div class="hint" data-won></div></div>
      <div class="hintbox" style="margin:0 0 6px"><b>켜기 전에 확인하세요</b><br>구글은 18세 미만이 쓸 가능성이 큰 앱에 이 AI를 넣지 못하게 해요. 이 앱은 쓰기 전에 만 18세 이상인지 묻지만, 그것으로 충분한지는 ${go('https://ai.google.dev/gemini-api/terms', '구글 약관')}을 보고 직접 확인해 주세요.${addr('https://ai.google.dev/gemini-api/terms', '구글 약관')}</div>
      <label class="ty-ck"><input type="checkbox" name="terms"><span>약관을 확인했고 이 앱에서 써도 된다고 판단했어요</span></label>
      <button type="submit" class="btn block">${s.ready ? '저장' : '확인하고 연결하기'}</button>
      ${s.ready ? '<button type="button" class="btn red block" style="margin-top:8px" data-off>연결 끊기</button>' : ''}</form>`, el => {
      el.querySelectorAll('[data-copy]').forEach(c => { c.onclick = async () => {
        const t = c.previousElementSibling;
        try { await navigator.clipboard.writeText(t.value); toast('주소를 복사했어요. 새 탭에 붙여 넣으세요'); }
        catch (e) { t.focus(); t.select(); toast(document.execCommand('copy') ? '주소를 복사했어요. 새 탭에 붙여 넣으세요' : '주소를 직접 선택해 복사해 주세요'); }
      }; });
      const f = el.querySelector('form'), x = f.elements, b = f.querySelector('[type=submit]'), label = b.textContent;
      const cost = () => { const n = Math.max(1, Math.min(5000, Number(x.total_limit.value) || 1)), w = n * s.won; el.querySelector('[data-won]').textContent = `다 쓰면 하루 약 ${won(w)}, 30일이면 약 ${won(w * 30)} (1장 약 ${s.won}원, 1달러 1,450원 기준 어림값)`; };
      x.total_limit.oninput = cost; cost();
      f.onsubmit = async e => {
        e.preventDefault();
        if (!x.terms.checked) return toast('약관을 확인했다는 칸을 눌러 주세요');
        b.disabled = true; b.textContent = '확인하는 중…';
        try { await api('POST', 'tryon/setup', { key: x.key.value, user_limit: x.user_limit.value, total_limit: x.total_limit.value, terms: true }); await done(s.ready ? '저장했어요' : 'AI를 연결했어요 ✨'); }
        catch (err) { toast(err.message); b.disabled = false; b.textContent = label; }
      };
      const off = el.querySelector('[data-off]');
      if (off) off.onclick = async () => { if (!confirm('AI 연결을 끊을까요? 저장한 키도 지워져요.')) return; try { await api('DELETE', 'tryon/setup'); await done('연결을 끊었어요'); } catch (e) { toast(e.message); } };
    });
  }

  return { on: () => !!(ST && ST.ready), html, shown, click, setPet, petSrc, take, card, reset() { reset(); ST = null; } };
})();
