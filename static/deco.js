'use strict';
/* 꾸미기: 프로필(색·테두리·스티커·한 줄 소개), 사진에 실제 소품 사진 입혀 보기, 휴대폰 바탕화면.
   주소 끝 #deco 로 열고 닫는다(휴대폰 뒤로 가기로도 닫힘). 사진 편집은 모두 이 기기 안에서 한다.
   $·esc·S·api·toast·pet·sheet·closeSheet·uploadPhoto·today 등은 app.js 의 것을 쓴다. */
window.Deco = (() => {
  const HASH = '#deco';
  // 이름, 주색, 연한 주색, 주색 바탕, 화면 바탕, 선, 글자색
  const THEMES = {
    base: ['살구', '#ff8a5b', '#ffb38f', '#fff1e9', '#fffaf6', '#f0e6de', '#c2582c'],
    pink: ['딸기', '#e8638c', '#f5a9c0', '#ffeaf1', '#fff8fa', '#f3e0e7', '#b5345f'],
    sky: ['하늘', '#4a93d9', '#a3cbef', '#e6f2fd', '#f7fbff', '#dde8f2', '#2465a3'],
    mint: ['민트', '#2f9e84', '#93d3c3', '#e2f5ef', '#f6fcfa', '#dcebe6', '#1d7560'],
    purple: ['라벤더', '#8a6fd8', '#c3b4ee', '#f0ebfd', '#fbf9ff', '#e6e0f3', '#6243b5'],
    lemon: ['레몬', '#c98a00', '#f0cc74', '#fff5d9', '#fffdf5', '#f1e8cf', '#8a5f00'],
    choco: ['초코', '#8d6348', '#cfb09c', '#f5ebe4', '#fdfaf7', '#eadfd7', '#6f4830'],
    // 아래는 포인트로 여는 것 (값은 points.py 의 SHOP)
    night: ['밤하늘', '#3f4fa8', '#a9b3e6', '#e9ecfb', '#f7f8fe', '#dfe3f4', '#2f3c8a'],
    sea: ['깊은 바다', '#0e7c93', '#8fcbd6', '#dff2f5', '#f5fbfc', '#d5e8ec', '#0b5f71'],
    forest: ['숲속', '#4f7a3a', '#b4cfa4', '#eaf3e4', '#f9fcf6', '#dfe9d8', '#3a5c2a']
  };
  const VARS = ['--p', '--p2', '--pbg', '--bg', '--line', '--pt'];
  const PETALS = { flower: '🌸', heart: '💗', star: '⭐', paw: '🐾', clover: '🍀', snow: '❄️' };
  const FRAMES = { none: '없음', ring: '동그라미', double: '두 줄', dash: '점선', rainbow: '무지개', flower: '🌸 꽃', heart: '💗 하트', star: '⭐ 별', paw: '🐾 발바닥', clover: '🍀 클로버', gold: '금빛', neon: '네온', snow: '❄️ 눈꽃' };
  const STICKERS = ['', '👑', '🎀', '🎩', '🧢', '🎓', '🎅', '🌸', '🌻', '⭐', '💎', '💖', '🦋', '🍓', '🎂'];
  const POS = { top: ['위', .5, .02], tl: ['왼쪽 위', .15, .13], tr: ['오른쪽 위', .85, .13], br: ['오른쪽 아래', .86, .86] };
  const ITEMS = [
    ['bow-pink', '분홍 리본핀', 'hair'], ['bow-red', '빨강 리본핀', 'hair'], ['bow-yellow', '노랑 리본핀', 'hair'], ['bow-blue', '파랑 리본핀', 'hair'],
    ['clip', '똑딱핀', 'hair'], ['rosette', '긴 리본', 'hair'],
    ['hat-cream', '크림 털모자', 'hat'], ['hat-pink', '분홍 털모자', 'hat'], ['hat-sky', '하늘 털모자', 'hat'],
    ['tie-black', '검정 나비넥타이', 'neck'], ['tie-red', '빨강 리본 목걸이', 'neck'], ['cape-gold', '금빛 망토', 'neck'],
    ['knit-blue', '강아지 니트', 'body'], ['sweater-stripe', '줄무늬 스웨터', 'body'], ['cardigan-white', '흰 가디건', 'body'],
    ['cardigan-pink', '분홍 가디건', 'body'], ['jacket-green', '초록 재킷', 'body']
  ];
  const CATS = { hair: '🎀 머리핀', hat: '🧢 모자', neck: '👔 목', body: '👕 옷', emoji: '⭐ 스티커', text: '✏️ 글자' };
  const PLACE = { hair: [.5, .16, .24], hat: [.5, .14, .42], neck: [.5, .5, .3], body: [.5, .7, .55], mine: [.5, .5, .45] }; // 가운데 x·y, 너비
  const EMOJI = ['💗', '⭐', '🌸', '✨', '🎂', '🎉', '👑', '🕶️', '🐾', '🍀', '🌈', '💤', '❄️', '🎄', '🦴', '🐟'];
  const FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
  const SAMPLE = 'static/deco-sample-dog.webp';

  const WALLS = { paw: '발바닥', none: '무늬 없음', stars: '✨ 별밤', hearts: '💕 하트', check: '🧺 체크' };
  const lock = id => { const n = Point.price(id); return n ? ` <small>🔒${n}P</small>` : ''; };
  const pro = (...ids) => { const o = of(P()), mine = ['theme:' + o.theme, 'frame:' + o.frame]; return ids.filter(i => !mine.includes(i)); }; // 이미 쓰던 것은 다시 묻지 않는다
  const D = { tab: 'me', pid: null, draft: null, pushed: false, cat: 'hair', album: [], busy: false };
  let E = null; // 사진 꾸미기: { src, base, w, h, layers, sel, erase, brush }
  let W = null; // 바탕화면: { src, img, style, clock, name, intro, zoom, px, py }
  const root = () => document.getElementById('deco-root');
  const P = () => petById(D.pid);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- 저장된 꾸밈 읽기: 목록에 있는 값만 받는다 ---------- */
  function of(p) {
    let d = {};
    try { d = JSON.parse((p && p.deco) || '{}') || {}; } catch (e) { }
    const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    return {
      theme: own(THEMES, d.theme) ? d.theme : 'base', frame: own(FRAMES, d.frame) ? d.frame : 'none',
      sticker: STICKERS.includes(d.sticker) ? d.sticker : '', pos: own(POS, d.pos) ? d.pos : 'top', intro: String(d.intro || '').slice(0, 40)
    };
  }
  function setVars(el, key) {
    VARS.forEach((v, i) => key === 'base' ? el.style.removeProperty(v) : el.style.setProperty(v, THEMES[key][i + 1]));
  }
  function theme(p) {
    const k = of(p).theme, m = document.querySelector('meta[name=theme-color]');
    setVars(document.documentElement, k);
    if (m) m.content = THEMES[k][1];
  }
  function wrap(p, html, cls, d = of(p)) {
    if (!p || (d.frame === 'none' && !d.sticker)) return html;
    const size = cls || 'sm', petal = PETALS[d.frame], n = size === 'sm' ? 0 : 12;
    let extra = '';
    if (petal) for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      extra += `<span class="petal" style="transform:translate(-50%,-50%) translate(${(Math.sin(a) * 3.05).toFixed(2)}em,${(-Math.cos(a) * 3.05).toFixed(2)}em)">${petal}</span>`;
    }
    if (d.sticker) extra += `<span class="stk" style="left:${POS[d.pos][1] * 100}%;top:${POS[d.pos][2] * 100}%">${d.sticker}</span>`;
    return `<div class="av-w s-${size} f-${petal && !n ? 'ring' : d.frame}">${html}${extra}</div>`;
  }
  const intro = p => { const t = of(p).intro; return t ? `<div class="intro">“${esc(t)}”</div>` : ''; };

  /* ---------- 열기·닫기 ---------- */
  function show() {
    if (root() || !pet()) return;
    if (D.pid !== S.petId) { E = null; W = null; D.album = []; Tryon.reset(); }
    D.pid = S.petId; D.draft = of(pet());
    const el = document.createElement('div');
    el.id = 'deco-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '꾸미기');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    el.addEventListener('click', onClick); el.addEventListener('input', onInput);
    draw();
    const pid = D.pid;
    api('GET', `t/album?pet_id=${pid}`).then(a => { if (D.pid === pid) { D.album = a.filter(x => x.photo); if (root() && D.tab !== 'me') photos(); } }).catch(() => { });
  }
  function hide() { if (root()) { root().remove(); document.body.style.overflow = ''; } }
  function open(tab, photo, trial) { // trial: 포인트 상점에서 「써 보기」로 온 물건
    if (!pet()) return;
    D.tab = tab || 'me';
    if (location.hash === HASH) show(); else { D.pushed = true; location.hash = HASH; show(); }
    if (photo) setBase(photo);
    if (trial) {
      const [k, v] = trial.split(':');
      if (k === 'wall') { W.bg = v; if (W.style === 'full') W.style = 'circle'; } else D.draft[k] = v;
      draw();
    }
  }
  function clearHash() { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } }
  function close() {
    hide();
    if (D.pushed) { D.pushed = false; history.back(); } else clearHash();
  }
  window.addEventListener('hashchange', () => { if (location.hash === HASH) show(); else { D.pushed = false; hide(); } });
  document.addEventListener('DOMContentLoaded', () => { if (location.hash === HASH) clearHash(); });

  /* ---------- 화면 ---------- */
  const opt = (act, v, on, label, cls = '') => `<button type="button" class="dc-o ${cls} ${on ? 'on' : ''}" aria-pressed="${!!on}" data-d="${act}" data-v="${esc(v)}">${label}</button>`;
  const slider = (k, label, min, max, v, step = 1) => `<label class="dc-sl"><span>${label}</span><input type="range" data-s="${k}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;

  function draw() {
    const el = root(); if (!el) return;
    setVars(el, D.draft.theme);
    // 저장 전 미리보기 색이 바깥 테마에 가려지지 않게 기본색도 직접 적는다
    if (D.draft.theme === 'base') VARS.forEach((v, i) => el.style.setProperty(v, THEMES.base[i + 1]));
    const y = el.scrollTop;
    el.innerHTML = `<div class="m-in"><div class="m-head"><button type="button" class="m-x" data-d="close" aria-label="닫기">✕</button><h1 style="font-size:20px">🎨 ${esc(P().name)} 꾸미기</h1></div>
      <div class="seg" style="margin-top:8px">${[['me', '프로필'], ['photo', '사진·옷'], ['ai', '✨ AI'], ['wall', '바탕화면']].map(([k, l]) => `<button type="button" class="${D.tab === k ? 'on' : ''}" data-d="tab" data-v="${k}">${l}</button>`).join('')}</div>
      <div id="dc-body">${D.tab === 'me' ? meHtml() : D.tab === 'photo' ? photoHtml() : D.tab === 'ai' ? Tryon.html() : wallHtml()}</div></div>`;
    el.scrollTop = y;
    if (D.tab === 'photo' && E) { bindStage(); paint(); }
    if (D.tab === 'ai') Tryon.shown();
    if (D.tab === 'wall') { bindWall(); wallInit(); }
  }

  /* ---------- 1. 프로필 ---------- */
  function meHtml() {
    const d = D.draft, p = P();
    return `<div class="dc-pv" id="dc-me">${mePv()}</div>
      <div class="card"><h3>화면 색</h3><div class="dc-row">${Object.entries(THEMES).map(([k, t]) => opt('theme', k, d.theme === k, `<i style="background:${t[1]}"></i>${t[0]}${lock('theme:' + k)}`)).join('')}</div>
        <div class="sub" style="margin-top:8px">이 아이를 고르면 앱 전체가 이 색으로 바뀌어요. 빨간 경고 색은 그대로예요.</div></div>
      <div class="card"><h3>사진 테두리</h3><div class="dc-row">${Object.entries(FRAMES).map(([k, l]) => opt('frame', k, d.frame === k, l + lock('frame:' + k))).join('')}</div></div>
      <div class="card"><h3>스티커</h3><div class="dc-row">${STICKERS.map(s => opt('sticker', s, d.sticker === s, s || '없음', s ? 'e' : '')).join('')}</div>
        ${d.sticker ? `<h4 class="sub" style="margin:12px 0 6px">스티커 자리</h4><div class="dc-row">${Object.entries(POS).map(([k, x]) => opt('pos', k, d.pos === k, x[0])).join('')}</div>` : ''}</div>
      <div class="card"><h3>한 줄 소개</h3><input class="dc-t" id="dc-intro" maxlength="40" aria-label="한 줄 소개" placeholder="예) 간식 앞에서는 천재견" value="${esc(d.intro)}"></div>
      <button type="button" class="btn block" data-d="save">${Point.price('theme:' + d.theme) || Point.price('frame:' + d.frame) ? '🔒 포인트로 열고 저장' : '저장'}</button>
      <button type="button" class="btn ghost block" style="margin-top:8px" data-d="towall">📱 이 프로필로 바탕화면 만들기</button>`;
  }
  function mePv() {
    const p = P(), d = D.draft;
    const inner = `<div class="av xl">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : SPECIES[p.species] || '🐾'}</div>`;
    const w = wrap(p, inner, 'xl', d);
    return `${w === inner ? `<div class="av-w s-xl">${inner}</div>` : w}<div class="name">${esc(p.name)}</div><div id="dc-ipv" class="intro">${d.intro ? `“${esc(d.intro)}”` : ''}</div>`;
  }
  async function saveMe() {
    const pid = D.pid, d = { ...D.draft, intro: D.draft.intro.trim() };
    await api('PUT', `pets/${pid}`, { deco: JSON.stringify(d) });
    await loadPets(); render();
  }

  /* ---------- 사진 고르는 줄 ---------- */
  function photoList(cur) {
    const p = P(), seen = new Set(), list = [];
    [[p.photo, '프로필'], ...D.album.map(a => [a.photo, '앨범'])].forEach(([u, l]) => { if (u && !seen.has(u)) { seen.add(u); list.push([u, l]); } });
    return `<button type="button" data-d="file" aria-label="휴대폰에서 사진 고르기"><span style="font-size:22px">📷</span><br>새 사진</button>
      ${cur && cur.startsWith('blob:') ? `<button type="button" class="on"><img src="${cur}" alt="지금 사진"></button>` : ''}
      ${list.map(([u, l], i) => `<button type="button" class="${u === cur ? 'on' : ''}" data-d="base" data-i="${i}" aria-label="${l} 사진"><img src="${esc(u)}" alt=""></button>`).join('')}
      ${D.tab !== 'wall' ? `<button type="button" class="${cur === SAMPLE ? 'on' : ''}" data-d="sample" aria-label="샘플 강아지 사진"><img src="${SAMPLE}" alt=""></button>` : ''}`;
  }
  function photos() { const el = $('#dc-ph'); if (el) el.innerHTML = photoList(D.tab === 'photo' ? E && E.src : D.tab === 'ai' ? Tryon.petSrc() : W && W.src); }
  function load(u) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('사진을 열 수 없어요 (JPG·PNG로 올려 주세요)')); i.src = u; });
  }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function shrink(img, max) {
    const w = img.naturalWidth || img.width || 800, h = img.naturalHeight || img.height || 800, k = max / Math.max(w, h);
    const s = /\.svg|^data:image\/svg/.test(img.src || '') ? k : Math.min(1, k), c = canvas(w * s, h * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
  }
  function pick(fn) {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.style.display = 'none';
    i.onchange = () => { const f = i.files[0]; i.remove(); if (f) fn(URL.createObjectURL(f)); };
    document.body.appendChild(i); i.click();
  }

  /* ---------- 2. 사진·옷 ---------- */
  async function setBase(u) {
    if (E && E.layers.length && E.src !== u && !confirm('사진을 바꾸면 지금 붙인 것이 지워져요. 바꿀까요?')) return;
    if (E && E.src === u) return;
    try {
      const c = shrink(await load(u), 1280);
      E = { src: u, base: c, w: c.width, h: c.height, layers: [], sel: null, erase: false, brush: 24 };
      draw();
    } catch (e) { toast(e.message); }
  }
  function photoHtml() {
    const ph = `<div class="dc-ph" id="dc-ph">${photoList(E && E.src)}</div>`;
    if (!E) return `<div class="card"><h3>어떤 사진을 꾸밀까요?</h3>${ph}
      <div class="sub" style="line-height:1.6">정면을 보고 앉은 사진이 가장 잘 어울려요. 맨 끝의 샘플 강아지로 먼저 해 볼 수도 있어요.<br>옷·머리핀은 실제 물건을 찍은 사진이에요. 크기와 핏은 실제와 다를 수 있어요.</div></div>`;
    return `<div class="dc-stage"><canvas id="dc-cv" tabindex="0" aria-label="꾸미는 사진. 붙인 것을 끌어서 옮기세요"></canvas></div>
      <div id="dc-tool">${toolHtml()}</div>
      <div class="card"><div class="chips">${Object.entries(CATS).map(([k, l]) => `<button type="button" class="${D.cat === k ? 'on' : ''}" data-d="cat" data-v="${k}">${l}</button>`).join('')}</div>
        ${catHtml()}
        <button type="button" class="btn ghost block" data-d="mine">🛍️ 내가 고른 옷·머리핀 사진 넣기</button>
        <div class="sub" style="margin-top:6px;line-height:1.5">사고 싶은 상품의 사진이나 화면 캡처를 넣으면 배경을 지우고 입혀 볼 수 있어요.</div>
        <button type="button" class="btn block" style="margin-top:10px" data-d="toai">✨ AI로 진짜 입은 것처럼 만들기${Tryon.on() ? '' : ' (정식 앱 예정)'}</button></div>
      <div class="dc-acts"><button type="button" class="btn" data-d="out" data-v="save">📥 휴대폰에 저장</button><button type="button" class="btn" data-d="out" data-v="wall">📱 바탕화면으로</button>
        <button type="button" class="btn ghost" data-d="out" data-v="album">📷 앨범에 저장 ${Point.tag('album', 'left')}</button><button type="button" class="btn ghost" data-d="out" data-v="post">🏆 자랑하기 ${Point.tag('post', 'left')}</button>
        <button type="button" class="btn ghost" style="grid-column:1/-1" data-d="out" data-v="profile">🙂 프로필 사진으로 쓰기</button></div>
      <h2>다른 사진 꾸미기</h2>${ph}`;
  }
  function catHtml() {
    if (D.cat === 'emoji') return `<div class="dc-row" style="margin-bottom:12px">${EMOJI.map(e => opt('emoji', e, false, e, 'e')).join('')}</div>`;
    if (D.cat === 'text') return `<div class="row" style="margin-bottom:12px"><input class="dc-t grow" id="dc-text" maxlength="30" aria-label="넣을 글자" placeholder="예) 오늘의 주인공"><button type="button" class="btn sm" data-d="text">넣기</button></div>`;
    return `<div class="dc-items">${ITEMS.filter(i => i[2] === D.cat).map(i => `<button type="button" class="dc-it" data-d="item" data-v="${i[0]}"><img src="static/deco-${i[0]}.webp" alt="">${i[1]}</button>`).join('')}</div>`;
  }
  const sel = () => E && E.layers.find(l => l.id === E.sel);
  function toolHtml() {
    const l = sel();
    if (!l) return `<div class="sub" style="text-align:center;margin-bottom:12px">${E.layers.length ? '붙인 것을 누르면 크기와 모양을 고칠 수 있어요.' : '아래에서 골라 붙인 뒤 손가락으로 끌어 맞추세요.'}</div>`;
    const photo = l.kind === 'item';
    return `<div class="card">${slider('size', '크기', 4, 160, Math.round(l.w / E.w * 100))}
      ${slider('rot', '기울기', -180, 180, Math.round(l.rot * 180 / Math.PI))}
      ${photo ? slider('wide', '폭', 50, 180, Math.round(l.wide * 100)) + slider('tone', '밝기', -60, 60, l.tone) : ''}
      <div class="dc-row" style="margin-top:8px">${photo ? `<button type="button" class="btn gray sm" data-d="flip">좌우 뒤집기</button>` : ''}
        ${E.layers.length > 1 ? '<button type="button" class="btn gray sm" data-d="front">맨 앞으로</button>' : ''}
        ${photo ? `<button type="button" class="btn ${E.erase ? '' : 'gray'} sm" aria-pressed="${E.erase}" data-d="erase">🧽 가려진 곳 지우기</button>` : ''}
        <button type="button" class="btn red sm" data-d="del">빼기</button></div>
      ${E.erase && photo ? `${slider('brush', '지우개', 8, 80, E.brush)}<div class="row"><div class="sub grow">귀나 털이 앞으로 나와야 할 곳을 문지르세요.</div><button type="button" class="btn gray sm" data-d="unerase">되돌리기</button></div>` : ''}</div>`;
  }
  const tool = () => { const t = $('#dc-tool'); if (t) t.innerHTML = toolHtml(); };

  let uid = 0;
  function add(l) {
    E.layers.push({ id: ++uid, rot: 0, wide: 1, tone: 0, flip: false, ...l }); E.sel = uid; E.erase = false;
    tool(); paint(); $('#dc-cv').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function addItem(src, place) {
    const [x, y, w] = PLACE[place], img = canvas(src.width, src.height);
    img.getContext('2d').drawImage(src, 0, 0);
    const width = Math.min(w * E.w, E.h * .6 * src.width / src.height);
    add({ kind: 'item', place, src, img, ar: src.height / src.width, x: x * E.w, y: y * E.h, w: width });
  }
  function addText(text, emoji) {
    const s = 160, c0 = canvas(1, 1).getContext('2d'); c0.font = `800 ${s}px ${FONT}`;
    const c = canvas(c0.measureText(text).width + 50, s * 1.4), g = c.getContext('2d');
    g.font = c0.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (!emoji) { g.lineWidth = 26; g.strokeStyle = '#fff'; g.strokeText(text, c.width / 2, c.height / 2); g.fillStyle = THEMES[D.draft.theme][6]; }
    g.fillText(text, c.width / 2, c.height / 2);
    add({ kind: 'text', src: c, img: c, ar: c.height / c.width, x: E.w * (emoji ? .8 : .5), y: E.h * (emoji ? .2 : .88), w: E.w * (emoji ? .16 : Math.min(.86, .11 * [...text].length + .06)) });
  }
  function toned(l) { // 사진 밝기에 맞춘 그림. 바뀔 때만 다시 만든다
    if (!l.tone) return l.img;
    if (l.tc && l.tk === l.tone) return l.tc;
    const c = canvas(l.img.width, l.img.height), g = c.getContext('2d');
    g.drawImage(l.img, 0, 0); g.globalCompositeOperation = 'source-atop';
    g.fillStyle = l.tone < 0 ? `rgba(0,0,0,${-l.tone / 100})` : `rgba(255,255,255,${l.tone / 100})`; g.fillRect(0, 0, c.width, c.height);
    l.tc = c; l.tk = l.tone; return c;
  }
  const dims = l => [l.w * l.wide, l.w * l.ar];
  function compose(g) {
    g.drawImage(E.base, 0, 0);
    for (const l of E.layers) {
      const [w, h] = dims(l);
      g.save(); g.translate(l.x, l.y); g.rotate(l.rot); if (l.flip) g.scale(-1, 1);
      if (l.kind === 'item') { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = E.w * .012; g.shadowOffsetY = E.w * .005; }
      g.drawImage(toned(l), -w / 2, -h / 2, w, h); g.restore();
    }
  }
  const px = () => { const c = $('#dc-cv'), r = c.getBoundingClientRect(); return r.width ? E.w / r.width : 1; }; // 화면 1px = 그림 몇 px
  let raf = 0;
  function paint() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const c = $('#dc-cv'); if (!c || !E) return;
      if (c.width !== E.w || c.height !== E.h) { c.width = E.w; c.height = E.h; }
      const g = c.getContext('2d'); g.clearRect(0, 0, E.w, E.h); compose(g);
      const l = sel(); if (!l) return;
      const [w, h] = dims(l), k = px();
      g.save(); g.translate(l.x, l.y); g.rotate(l.rot);
      g.lineWidth = 2 * k; g.strokeStyle = '#fff'; g.strokeRect(-w / 2, -h / 2, w, h);
      g.setLineDash([6 * k, 5 * k]); g.strokeStyle = '#3b6fd4'; g.strokeRect(-w / 2, -h / 2, w, h); g.setLineDash([]);
      if (!E.erase) {
        g.beginPath(); g.arc(w / 2, h / 2, 13 * k, 0, 7); g.fillStyle = '#3b6fd4'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = '#fff'; g.stroke();
        g.fillStyle = '#fff'; g.font = `700 ${15 * k}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⤡', w / 2, h / 2);
      }
      g.restore();
    });
  }
  function local(l, x, y) { // 그림 좌표 → 붙인 것 안쪽 좌표
    const dx = x - l.x, dy = y - l.y, c = Math.cos(-l.rot), s = Math.sin(-l.rot);
    return [dx * c - dy * s, dx * s + dy * c];
  }
  function bindStage() {
    const c = $('#dc-cv'), pts = new Map(); let act = null;
    const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * E.w / r.width, (e.clientY - r.top) * E.h / r.height]; };
    const two = () => { const [a, b] = [...pts.values()]; return [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const rub = (l, p, q) => {
      const [w, h] = dims(l), g = l.img.getContext('2d'), m = t => { const v = local(l, ...t); return [((l.flip ? -v[0] : v[0]) / w + .5) * l.img.width, (v[1] / h + .5) * l.img.height]; };
      const a = m(p), b = m(q);
      g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = E.brush * px() * l.img.width / w;
      g.beginPath(); g.moveTo(...a); g.lineTo(b[0] + .01, b[1]); g.stroke(); g.restore(); l.tc = null; paint();
    };
    c.onpointerdown = e => {
      if (e.button) return;
      try { c.setPointerCapture(e.pointerId); } catch (x) { }
      const p = at(e); pts.set(e.pointerId, p); const l = sel(), k = px();
      if (E.erase && l) { act = { t: 'rub', last: p }; rub(l, p, p); return; }
      if (pts.size === 2 && l) { const [d, a, x, y] = two(); act = { t: 'pinch', d, a, x, y, l: { ...l } }; return; }
      if (l) {
        const [w, h] = dims(l), [x, y] = local(l, ...p);
        if (Math.hypot(x - w / 2, y - h / 2) < 24 * k) { act = { t: 'grip', d: Math.hypot(p[0] - l.x, p[1] - l.y), a: Math.atan2(p[1] - l.y, p[0] - l.x), l: { ...l } }; return; }
      }
      const hit = [...E.layers].reverse().find(q => { const [w, h] = dims(q), [x, y] = local(q, ...p), m = 8 * k; return Math.abs(x) < w / 2 + m && Math.abs(y) < h / 2 + m; });
      const id = hit ? hit.id : null; if (E.sel !== id) { E.sel = id; tool(); }
      act = hit ? { t: 'move', p, l: { ...hit } } : null; paint();
    };
    c.onpointermove = e => {
      if (!pts.has(e.pointerId)) return;
      const p = at(e); pts.set(e.pointerId, p); const l = sel(); if (!act || !l) return;
      if (act.t === 'rub') { rub(l, act.last, p); act.last = p; return; }
      if (act.t === 'move') { l.x = clamp(act.l.x + p[0] - act.p[0], 0, E.w); l.y = clamp(act.l.y + p[1] - act.p[1], 0, E.h); }
      if (act.t === 'grip') {
        l.w = clamp(act.l.w * Math.hypot(p[0] - l.x, p[1] - l.y) / Math.max(1, act.d), E.w * .04, E.w * 1.6);
        l.rot = norm(act.l.rot + Math.atan2(p[1] - l.y, p[0] - l.x) - act.a);
      }
      if (act.t === 'pinch' && pts.size === 2) {
        const [d, a, x, y] = two();
        l.w = clamp(act.l.w * d / Math.max(1, act.d), E.w * .04, E.w * 1.6); l.rot = norm(act.l.rot + a - act.a);
        l.x = clamp(act.l.x + x - act.x, 0, E.w); l.y = clamp(act.l.y + y - act.y, 0, E.h);
      }
      paint();
    };
    c.onpointerup = c.onpointercancel = e => {
      pts.delete(e.pointerId); const t = act && act.t; act = null;
      if (t === 'grip' || t === 'pinch') tool();
    };
    c.onkeydown = e => {
      const l = sel(), m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!l) return;
      if (m) { e.preventDefault(); l.x = clamp(l.x + m[0] * E.w * .01, 0, E.w); l.y = clamp(l.y + m[1] * E.w * .01, 0, E.h); paint(); }
      if (e.key === 'Delete') remove();
    };
  }
  const norm = r => Math.atan2(Math.sin(r), Math.cos(r));
  function remove() { E.layers = E.layers.filter(l => l.id !== E.sel); E.sel = null; E.erase = false; tool(); paint(); }
  function result() { const c = canvas(E.w, E.h); compose(c.getContext('2d')); return c; }

  /* ---------- 상품 사진 배경 지우기: 가장자리와 이어진 비슷한 색만 지운다 ---------- */
  function cutout(src, tol) {
    const w = src.width, h = src.height, c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, w, h), d = im.data, n = w * h;
    let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 20) clear++;
    if (clear < n * .05 && tol > 0) { // 이미 배경이 투명한 사진은 그대로 쓴다
      const ref = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2], [w >> 1, 1], [w >> 1, h - 2], [1, h >> 1], [w - 2, h >> 1]].map(([x, y]) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; });
      const far = i => { let m = 1e9; for (const r of ref) { const a = d[i * 4] - r[0], b = d[i * 4 + 1] - r[1], e = d[i * 4 + 2] - r[2], v = a * a + b * b + e * e; if (v < m) m = v; } return m; };
      const bg = new Uint8Array(n), q = new Int32Array(n), T = tol * tol; let a = 0, b = 0;
      const push = i => { if (!bg[i] && far(i) < T) { bg[i] = 1; q[b++] = i; } };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (a < b) { const i = q[a++], x = i % w; if (x) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // 가장자리는 이웃 9칸 평균으로 부드럽게
        const i = y * w + x; if (bg[i]) { d[i * 4 + 3] = 0; continue; }
        let s = 0, t = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < w && Y < h) { t++; s += bg[Y * w + X]; } }
        if (s) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * Math.max(0, 1 - s / t * 1.4));
      }
      g.putImageData(im, 0, 0);
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1, left = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { left++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (left < n * .004) return null;
    const o = canvas(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(c, -x0, -y0);
    return { img: o, left: left / n };
  }
  async function mine(u) {
    let src; try { src = shrink(await load(u), 700); } catch (e) { return toast(e.message); }
    URL.revokeObjectURL(u);
    let out = null, tol = 36;
    sheet(`<h2>배경 지우기<button type="button" data-x aria-label="닫기">✕</button></h2><div class="dc-chk"></div>
      <label class="dc-sl"><span>세기</span><input type="range" min="0" max="140" value="${tol}"></label>
      <p class="sub" id="dc-cn" style="line-height:1.5;min-height:3em"></p><button type="button" class="btn block" data-ok>입혀 보기</button>`, el => {
      const go = () => {
        out = cutout(src, tol);
        const box = el.querySelector('.dc-chk'); box.innerHTML = ''; if (out) box.appendChild(out.img);
        el.querySelector('[data-ok]').disabled = !out;
        el.querySelector('#dc-cn').textContent = !out ? '다 지워졌어요. 세기를 줄여 주세요.' : out.left > .93 && tol ? '배경이 거의 안 지워졌어요. 세기를 올리거나, 흰 배경에 물건만 찍힌 사진을 써 보세요.'
          : '배경이 남으면 세기를 올리고, 물건까지 지워지면 내리세요. 사람이 입은 사진은 잘 안 돼요.';
      };
      let t; el.querySelector('input').oninput = e => { tol = Number(e.target.value); clearTimeout(t); t = setTimeout(go, 60); };
      el.querySelector('[data-ok]').onclick = () => { if (!out) return; closeSheet(); addItem(out.img, 'mine'); };
      go();
    });
  }

  /* ---------- 3. 바탕화면 ---------- */
  function phoneSize() {
    const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), k = window.devicePixelRatio || 1;
    const phone = b / a > 1.6 && a < 600 && matchMedia('(pointer:coarse)').matches;
    return phone ? [Math.round(a * k), Math.round(b * k), true] : [1080, 2340, false];
  }
  const STYLES = { circle: '동그란 프로필', full: '사진 가득', card: '사진 카드' };
  function wallHtml() {
    const [w, h, mineSize] = phoneSize(), v = W || { style: 'circle', bg: 'paw', clock: true, name: true, zoom: 100 };
    return `<div class="dc-stage" style="background:none"><canvas id="dc-wl" style="border-radius:22px;box-shadow:var(--shadow)" role="img" aria-label="바탕화면 미리보기. 끌어서 사진 위치를 맞추세요"></canvas></div>
      <div class="sub" style="text-align:center;margin-bottom:12px">${mineSize ? `이 휴대폰 크기(${w}×${h})에 맞췄어요.` : `일반 휴대폰 크기(${w}×${h})예요.`} 사진을 끌어서 위치를 맞추세요.</div>
      <div class="card"><h3>사진</h3><div class="dc-ph" id="dc-ph">${photoList(W && W.src)}</div>
        <div id="dc-zoom">${slider('zoom', '사진 크기', 100, 300, v.zoom)}</div>
        <h3 style="margin-top:12px">모양</h3><div class="dc-row">${Object.entries(STYLES).map(([k, l]) => opt('style', k, v.style === k, l)).join('')}</div>
        ${v.style === 'full' ? '' : `<h3 style="margin-top:14px">무늬</h3><div class="dc-row">${Object.entries(WALLS).map(([k, l]) => opt('bg', k, v.bg === k, l + lock('wall:' + k))).join('')}</div>`}
        <h3 style="margin-top:14px">넣을 것</h3><div class="dc-row">${opt('wt', 'name', v.name, '이름과 한 줄 소개')}${opt('wt', 'clock', v.clock, '시계 자리 비우기')}</div>
        <div class="sub" style="margin-top:8px">색·테두리·스티커는 「프로필」에서 고른 대로 들어가요.</div></div>
      <button type="button" class="btn block" data-d="wsave">📥 바탕화면 저장하기</button>`;
  }
  async function wallInit() {
    if (!W) W = { src: null, img: null, style: 'circle', bg: 'paw', clock: true, name: true, zoom: 100, px: 0, py: 0 };
    if (!W.img && P().photo) await wallPhoto(P().photo); else wallPaint();
  }
  async function wallPhoto(u) {
    try { const img = shrink(await load(u), 2000); Object.assign(W, { ai: false, src: u, img, zoom: 100, px: 0, py: 0 }); photos(); const z = $('#dc-zoom input'); if (z) z.value = 100; }
    catch (e) { toast(e.message); }
    wallPaint();
  }
  function wallPaint() {
    const c = $('#dc-wl'); if (!c || !W) return;
    const [w, h] = phoneSize(), k = Math.min(1, 540 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); wallDraw(c);
  }
  function photoIn(g, x, y, w, h) { // 칸을 가득 채우고, 옮긴 만큼(px·py: -1~1) 민다
    const p = P();
    if (!W.img) {
      g.fillStyle = THEMES[D.draft.theme][3]; g.fillRect(x, y, w, h); g.fillStyle = '#000';
      g.font = `${Math.min(w, h) * .6}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SPECIES[p.species] || '🐾', x + w / 2, y + h / 2); return;
    }
    const s = Math.max(w / W.img.width, h / W.img.height) * W.zoom / 100, iw = W.img.width * s, ih = W.img.height * s;
    W.slack = [(iw - w) / 2, (ih - h) / 2];
    g.drawImage(W.img, x + (w - iw) / 2 + W.px * W.slack[0], y + (h - ih) / 2 + W.py * W.slack[1], iw, ih);
  }
  function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function fit(g, text, max, size, weight) { do { g.font = `${weight} ${size}px ${FONT}`; size *= .95; } while (g.measureText(text).width > max && size > 8); }
  function lines(g, text, max) { // 긴 소개는 두 줄로
    if (g.measureText(text).width <= max) return [text];
    const ch = [...text]; let a = ''; while (ch.length && g.measureText(a + ch[0]).width <= max) a += ch.shift();
    const sp = a.lastIndexOf(' '); if (sp > a.length * .5 && ch.length) { ch.unshift(...a.slice(sp + 1)); a = a.slice(0, sp); }
    return [a, ch.join('')];
  }
  const AI_MARK = 'AI로 만든 이미지';
  function mark(c, text, up = 0) { // 저장한 사진에도 남도록 그림 안에 적는다
    const g = c.getContext('2d'), s = Math.max(12, c.width * .026), m = s * .8;
    g.save(); g.font = `600 ${s}px ${FONT}`; const w = g.measureText(text).width + s * 1.2, h = s * 1.9, x = c.width - w - m, y = c.height - h - m - up;
    g.fillStyle = 'rgba(0,0,0,.55)'; round(g, x, y, w, h, s * .5); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + w / 2, y + h / 2); g.restore();
    return c;
  }
  function wallDraw(c) { wallBody(c); if (W.ai) mark(c, AI_MARK, c.height * .05); }
  function wallBody(c) {
    const g = c.getContext('2d'), w = c.width, h = c.height, d = D.draft, t = THEMES[d.theme], p = P(), top = W.clock ? .3 : .12;
    const emoji = (e, x, y, s, r = 0) => { g.save(); g.translate(x, y); g.rotate(r); g.fillStyle = '#000'; g.font = `${s}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 0, 0); g.restore(); };
    g.clearRect(0, 0, w, h);
    const names = (y, col, col2) => {
      if (!W.name) return;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; fit(g, p.name, w * .8, w * .1, 800); g.fillText(p.name, w / 2, y);
      if (d.intro) { g.fillStyle = col2; g.font = `500 ${w * .044}px ${FONT}`; lines(g, d.intro, w * .8).forEach((x, i) => { g.fillText(x, w / 2, y + w * (.105 + i * .062), w * .86); }); }
    };
    if (W.style === 'full') {
      photoIn(g, 0, 0, w, h);
      const s = g.createLinearGradient(0, h * .62, 0, h); s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.6)');
      if (W.name) { g.fillStyle = s; g.fillRect(0, h * .6, w, h * .4); }
      if (W.clock) { const u = g.createLinearGradient(0, 0, 0, h * .3); u.addColorStop(0, 'rgba(0,0,0,.35)'); u.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = u; g.fillRect(0, 0, w, h * .3); }
      names(h * .8, '#fff', 'rgba(255,255,255,.92)');
      if (d.sticker && W.name) emoji(d.sticker, w / 2, h * .8 - w * .13, w * .12);
      return;
    }
    backdrop(g, w, h, t, W.bg);
    if (W.style === 'card') {
      const cw = w * .78, ch = cw * 1.22, x = (w - cw) / 2, y = Math.min(h * (top + .03), h * .86 - ch);
      g.save(); g.shadowColor = 'rgba(60,40,20,.25)'; g.shadowBlur = w * .05; g.shadowOffsetY = w * .015; g.fillStyle = '#fff'; round(g, x, y, cw, ch, w * .04); g.fill(); g.restore();
      const m = w * .035, ih = W.name ? ch * .74 : ch - 2 * m;
      g.save(); round(g, x + m, y + m, cw - 2 * m, ih, w * .025); g.clip(); photoIn(g, x + m, y + m, cw - 2 * m, ih); g.restore();
      if (W.name) {
        g.textAlign = 'center'; g.textBaseline = 'middle'; const mid = y + m + ih + (ch - ih - m) / 2;
        g.fillStyle = t[6]; fit(g, p.name, cw * .8, w * .075, 800); g.fillText(p.name, w / 2, mid - (d.intro ? w * .032 : 0));
        if (d.intro) { g.fillStyle = '#6f645c'; fit(g, d.intro, cw * .86, w * .036, 500); g.fillText(d.intro, w / 2, mid + w * .038); }
      }
      if (d.sticker) emoji(d.sticker, x + POS[d.pos][1] * cw, y + (d.pos === 'br' ? ih : 0), w * .17);
      return;
    }
    const R = w * .32, X = w / 2, Y = Math.max(h * (top + .04) + R, h * (W.clock ? .52 : .45)), ring = (r, lw, col) => { g.beginPath(); g.arc(X, Y, r, 0, 7); g.lineWidth = lw; g.strokeStyle = col; g.stroke(); };
    if (d.frame === 'rainbow') {
      const cs = ['#ff6b6b', '#ffb84d', '#ffe66d', '#5ed3a0', '#5aa9f5', '#b088f0'];
      if (g.createConicGradient) { const q = g.createConicGradient(-Math.PI / 2, X, Y); [...cs, cs[0]].forEach((x, i) => q.addColorStop(i / 6, x)); ring(R * 1.06, R * .12, q); }
      else cs.forEach((x, i) => { g.beginPath(); g.arc(X, Y, R * 1.06, i * Math.PI / 3, (i + 1) * Math.PI / 3); g.lineWidth = R * .12; g.strokeStyle = x; g.stroke(); });
    }
    g.save(); g.beginPath(); g.arc(X, Y, R, 0, 7); g.clip(); photoIn(g, X - R, Y - R, 2 * R, 2 * R); g.restore();
    if (d.frame === 'gold') { const q = g.createLinearGradient(X - R, Y - R, X + R, Y + R); [[0, '#f9e08b'], [.3, '#c8932a'], [.5, '#fff3c0'], [.7, '#c8932a'], [1, '#f2cf69']].forEach(x => q.addColorStop(...x)); ring(R * 1.06, R * .12, q); }
    if (d.frame === 'neon') { g.save(); g.shadowColor = t[1]; g.shadowBlur = R * .22; ring(R * 1.07, R * .05, t[1]); ring(R * 1.07, R * .05, t[1]); g.shadowBlur = 0; ring(R * 1.07, R * .018, '#fff'); g.restore(); }
    if (d.frame === 'ring') { ring(R * 1.03, R * .07, '#fff'); ring(R * 1.1, R * .08, t[1]); }
    if (d.frame === 'double') { ring(R * 1.03, R * .05, t[1]); ring(R * 1.08, R * .05, '#fff'); ring(R * 1.13, R * .05, t[2]); }
    if (d.frame === 'dash') { g.setLineDash([R * .13, R * .1]); ring(R * 1.09, R * .055, t[1]); g.setLineDash([]); }
    if (PETALS[d.frame]) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; emoji(PETALS[d.frame], X + Math.sin(a) * R * 1.08, Y - Math.cos(a) * R * 1.08, R * .24, a); }
    if (d.sticker) emoji(d.sticker, X + (POS[d.pos][1] - .5) * 2 * R, Y + (POS[d.pos][2] - .5) * 2 * R, R * .55);
    names(Y + R * 1.42, W.bg === 'stars' ? '#fff' : t[6], W.bg === 'stars' ? 'rgba(255,255,255,.88)' : '#5f544c');
  }
  function backdrop(g, w, h, t, kind) {
    const b = g.createLinearGradient(0, 0, 0, h), at = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; // 늘 같은 자리
    if (kind === 'stars') { b.addColorStop(0, '#141a3c'); b.addColorStop(.6, '#2c3670'); b.addColorStop(1, '#5a5a9c'); } else { b.addColorStop(0, t[3]); b.addColorStop(1, t[2]); }
    g.save(); g.fillStyle = b; g.fillRect(0, 0, w, h);
    if (kind === 'stars') {
      for (let i = 0; i < 130; i++) { g.globalAlpha = .35 + at(i, 3) * .6; g.fillStyle = '#fff'; g.beginPath(); g.arc(at(i, 1) * w, at(i, 2) * h, w * (.0015 + at(i, 4) * .003), 0, 7); g.fill(); }
      for (let i = 0; i < 9; i++) { // 반짝이는 큰 별
        const x = at(i, 5) * w, y = (i + at(i, 6)) / 9 * h, s = w * (.014 + at(i, 7) * .016); g.globalAlpha = .9; g.fillStyle = '#ffe9a8'; g.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? s * .28 : s; g.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r); } g.closePath(); g.fill();
      }
    } else if (kind === 'hearts') {
      for (let r = 0; r * w * .2 < h + w * .2; r++) for (let q = 0; q < 6; q++) heart(g, (q + (r % 2 ? .5 : 0)) * w * .2, r * w * .2, w * (.022 + at(r, q) * .03), t[1], .12 + at(q, r) * .2, (at(r + 9, q) - .5) * .8);
    } else if (kind === 'check') {
      const s = w / 9; g.fillStyle = t[1]; g.globalAlpha = .13;
      for (let x = 0; x < w; x += s * 2) g.fillRect(x, 0, s, h);
      for (let y = 0; y < h; y += s * 2) g.fillRect(0, y, w, s);
    } else if (kind !== 'none') { // 옅은 발바닥 무늬
      g.globalAlpha = .1;
      for (let r = 0; r * w * .3 < h + w * .3; r++) for (let q = 0; q < 4; q++) paw(g, (q + (r % 2 ? .5 : 0)) * w * .33, r * w * .3, w * .045, t[1], ((r * 7 + q * 3) % 5 - 2) * .25);
    }
    g.restore();
  }
  function heart(g, x, y, s, col, alpha, r) {
    g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s); g.globalAlpha = alpha; g.fillStyle = col; g.beginPath(); g.moveTo(0, .9);
    g.bezierCurveTo(-1.5, -.1, -.9, -1.1, 0, -.4); g.bezierCurveTo(.9, -1.1, 1.5, -.1, 0, .9); g.fill(); g.restore();
  }
  function paw(g, x, y, s, col, r) {
    g.save(); g.translate(x, y); g.rotate(r); g.fillStyle = col;
    [[0, .35, .62, .5], [-.72, -.25, .24, .32], [-.26, -.68, .25, .34], [.26, -.68, .25, .34], [.72, -.25, .24, .32]].forEach(([a, b, u, v]) => { g.beginPath(); g.ellipse(a * s, b * s, u * s, v * s, 0, 0, 7); g.fill(); });
    g.restore();
  }
  function bindWall() {
    const c = $('#dc-wl'); let s = null;
    c.onpointerdown = e => { if (W && W.img && W.slack) { try { c.setPointerCapture(e.pointerId); } catch (x) { } s = [e.clientX, e.clientY, W.px, W.py]; } };
    c.onpointermove = e => {
      if (!s) return; const k = c.width / c.getBoundingClientRect().width, [a, b] = W.slack;
      if (a > 1) W.px = clamp(s[2] + (e.clientX - s[0]) * k / a, -1, 1);
      if (b > 1) W.py = clamp(s[3] + (e.clientY - s[1]) * k / b, -1, 1);
      wallPaint();
    };
    c.onpointerup = c.onpointercancel = () => { s = null; };
  }

  /* ---------- 휴대폰에 저장 ---------- */
  function saveSheet(c, name, wall) {
    c.toBlob(b => {
      if (!b) return toast('사진을 만들지 못했어요. 다시 해 주세요');
      const url = URL.createObjectURL(b), file = new File([b], name + '.jpg', { type: 'image/jpeg' });
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      let share = false; try { share = !!(navigator.canShare && navigator.canShare({ files: [file] })) && matchMedia('(pointer:coarse)').matches; } catch (e) { }
      const down = `<a class="btn ${ios && share ? 'ghost' : ''} block" style="text-decoration:none;margin-top:8px" href="${url}" download="${esc(file.name)}">📥 ${ios && share ? '파일로 저장' : '사진 저장'}</a>`;
      const send = share ? `<button type="button" class="btn ${ios ? '' : 'ghost'} block" style="margin-top:8px" data-share>${ios ? '📥 저장하기 (「이미지 저장」을 누르세요)' : '📤 다른 앱으로 보내기'}</button>` : '';
      sheet(`<h2>${wall ? '바탕화면이 완성됐어요' : '사진이 완성됐어요'}<button type="button" data-x aria-label="닫기">✕</button></h2>
        <img class="dc-out" src="${url}" alt="완성된 사진">${ios ? send + down : down + send}
        <p class="sub" style="line-height:1.6;margin-top:12px">저장이 안 되면 위 사진을 길게 눌러 저장하세요.</p>
        ${wall ? `<div class="hintbox"><b>바탕화면으로 바꾸기</b><br>앱이 직접 바꿀 수는 없어서, 저장한 뒤 한 번만 설정해 주세요.<br>
          <b>갤럭시</b>: 갤러리에서 사진 열기 → 더보기(⋮) → 배경화면으로 설정<br><b>아이폰</b>: 사진 앱에서 사진 열기 → 공유 → 배경화면으로 사용</div>` : ''}`, el => {
        const s = el.querySelector('[data-share]');
        if (s) s.onclick = async () => { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('여기서는 보낼 수 없어요. 사진을 길게 눌러 저장하세요'); } };
      });
    }, 'image/jpeg', .93);
  }
  const fileName = t => `${P().name}-${t}-${today()}`.replace(/[\\/:*?"<>|\s]+/g, '-');

  /* ai: { raw: 표시 없는 그림, sample } 이 있으면 AI 결과, 없으면 겹쳐 꾸민 사진 */
  async function out(kind, c = result(), ai = null) {
    const sample = ai ? ai.sample : E.src === SAMPLE;
    if (kind === 'save') return saveSheet(c, fileName(ai ? 'AI입혀보기' : '꾸민사진'));
    if (kind === 'wall') {
      W = { clock: true, bg: 'paw', ...(W || {}), style: 'full', name: false, ai: !!ai, src: 'made', img: ai ? ai.raw : c, zoom: 100, px: 0, py: 0 };
      D.tab = 'wall'; draw(); root().scrollTop = 0; return;
    }
    if (sample && kind !== 'album' && !confirm('샘플 강아지 사진이에요. 그래도 쓸까요?')) return;
    if (kind === 'profile' && !confirm('프로필 사진을 이 사진으로 바꿀까요?')) return;
    if (D.busy) return; D.busy = true; toast('저장하는 중이에요…');
    try {
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)), url = await uploadPhoto(blob), pid = D.pid;
      if (kind === 'post') { close(); setTimeout(() => A.postForm({ photo: url }), 60); return; }
      if (kind === 'album') {
        const r = await api('POST', 't/album', { pet_id: pid, date: today(), photo: url, text: ai ? 'AI로 입혀 본 사진' : '' });
        D.album.unshift({ ...r, photo: url }); photos(); toast('앨범에 저장했어요 📷');
      } else { await api('PUT', `pets/${pid}`, { photo: url }); await loadPets(); W = null; photos(); toast('프로필 사진을 바꿨어요'); }
      render();
    } catch (e) { toast(e.message); } finally { D.busy = false; }
  }

  /* ---------- 누르기 ---------- */
  async function onClick(e) {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const a = b.dataset.d, v = b.dataset.v, l = sel();
    if (a === 'close') return close();
    if (a === 'tab') { D.tab = v; draw(); root().scrollTop = 0; return; }
    if (['theme', 'frame', 'sticker', 'pos'].includes(a)) { D.draft[a] = v; return draw(); }
    if (a === 'save') {
      b.disabled = true;
      try { await Point.ensure(pro('theme:' + D.draft.theme, 'frame:' + D.draft.frame), async () => { await saveMe(); toast('꾸미기를 저장했어요 🎨'); close(); }); } catch (x) { toast(x.message); }
      b.disabled = false; return;
    }
    if (a === 'towall') { D.tab = 'wall'; draw(); root().scrollTop = 0; return; }
    if (D.tab === 'ai' && Tryon.click(a, v, b)) return;
    const use = u => D.tab === 'wall' ? wallPhoto(u) : D.tab === 'ai' ? Tryon.setPet(u) : setBase(u);
    if (a === 'file') return pick(use);
    if (a === 'base') { const i = b.querySelector('img'); return use(i.getAttribute('src')); }
    if (a === 'sample') return use(SAMPLE);
    if (a === 'style') { W.style = v; W.px = W.py = 0; return draw(); }
    if (a === 'bg') { W.bg = v; return draw(); }
    if (a === 'wt') { W[v] = !W[v]; return draw(); }
    if (a === 'wsave') { // 실제로 그림에 들어간 것만 묻는다
      const full = W.style === 'full', ids = full ? [] : pro('wall:' + W.bg, 'theme:' + D.draft.theme, ...(W.style === 'circle' ? ['frame:' + D.draft.frame] : []));
      try { await Point.ensure(ids, () => { draw(); const [w, h] = phoneSize(), c = canvas(w, h); wallDraw(c); saveSheet(c, fileName('바탕화면'), true); }); } catch (x) { toast(x.message); }
      return;
    }
    if (!E) return;
    if (a === 'cat') { D.cat = v; return draw(); }
    if (a === 'item') { try { addItem(shrink(await load(`static/deco-${v}.webp`), 480), ITEMS.find(i => i[0] === v)[2]); } catch (x) { toast(x.message); } return; }
    if (a === 'emoji') return addText(v, true);
    if (a === 'text') { const t = $('#dc-text').value.trim(); if (!t) return toast('글자를 적어 주세요'); $('#dc-text').value = ''; return addText(t); }
    if (a === 'toai') {
      const it = l && l.kind === 'item' ? l : [...E.layers].reverse().find(x => x.kind === 'item');
      Tryon.take(E.src, E.base, it && it.src, it && it.place); D.tab = 'ai'; draw(); root().scrollTop = 0; return;
    }
    if (a === 'mine') return pick(mine);
    if (a === 'out') return out(v);
    if (!l) return;
    if (a === 'flip') { l.flip = !l.flip; paint(); }
    if (a === 'front') { E.layers = E.layers.filter(x => x !== l).concat(l); paint(); }
    if (a === 'del') remove();
    if (a === 'erase') { E.erase = !E.erase; tool(); paint(); }
    if (a === 'unerase') { const g = l.img.getContext('2d'); g.clearRect(0, 0, l.img.width, l.img.height); g.drawImage(l.src, 0, 0); l.tc = null; paint(); }
  }
  function onInput(e) {
    if (e.target.id === 'dc-intro') { D.draft.intro = e.target.value.slice(0, 40); $('#dc-ipv').textContent = D.draft.intro ? `“${D.draft.intro}”` : ''; return; }
    const k = e.target.dataset.s, v = Number(e.target.value), l = sel(); if (!k) return;
    if (k === 'zoom') { W.zoom = v; return wallPaint(); }
    if (k === 'brush') { E.brush = v; return; }
    if (!l) return;
    if (k === 'size') l.w = v / 100 * E.w;
    if (k === 'rot') l.rot = v * Math.PI / 180;
    if (k === 'wide') l.wide = v / 100;
    if (k === 'tone') l.tone = v;
    paint();
  }

  const kit = { D, P, SAMPLE, AI_MARK, ITEMS, PLACE, load, shrink, canvas, pick, cutout, mark, out, opt, photoList, draw, showing: () => !!root() };
  const color = k => THEMES[k] ? THEMES[k][1] : '#ccc';
  const swatch = (c, kind) => backdrop(c.getContext('2d'), c.width, c.height, THEMES[pet() ? of(pet()).theme : 'base'], kind);
  return { open, wrap, intro, theme, kit, color, swatch, forget() { E = W = null; Tryon.reset(); D.pid = null; D.album = []; hide(); } };
})();
