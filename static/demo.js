'use strict';
/* 체험: 기록을 이 브라우저에만 두고, api/ 요청마다 함께 보내 결과를 받는다. 서버에는 저장하지 않는다.
   - 체험판 주소: 늘 켜져 있다. 회원가입·로그인도 되지만 계정이 이 브라우저 안에만 있다
   - 실제 서비스(data-optional): 소개 화면의 「가입 없이 체험하기」를 눌러야 켜지고, 끄면 회원 화면으로 돌아간다.
     회원의 로그인 열쇠(pet_token)를 건드리지 않게 체험 열쇠는 pet_demo_token 에 따로 둔다 */
(() => {
  const optional = document.currentScript.hasAttribute('data-optional'), TKEY = 'pet_demo_token', FLAG = 'pet_try';
  const KEY = 'pet_demo', PKEY = 'pet_demo_photos', DAYS = 100, SAMPLE = 'd'.repeat(32);
  const sharePage = /\/share$/.test(location.pathname);
  const real = window.fetch.bind(window), mem = {};
  let canStore = true;
  try { localStorage.setItem('pet_demo_test', '1'); localStorage.removeItem('pet_demo_test'); } catch (e) { canStore = false; }
  const read = k => { if (k in mem) return mem[k]; try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => {
    if (canStore) try { localStorage.setItem(k, JSON.stringify(v)); delete mem[k]; return; } catch (e) { /* 가득 참: 새로고침 전까지만 들고 있는다 */ }
    mem[k] = v;
  };
  function clear() {
    [KEY, PKEY].forEach(k => { delete mem[k]; if (canStore) localStorage.removeItem(k); });
    if (!canStore) return;
    if (!optional) ['pet_match', 'pet_meal', 'pet_intro'].forEach(k => localStorage.removeItem(k));
    localStorage.setItem(TKEY, 'demo');
  }
  function prepare() {
    const saved = read(KEY);
    if (!saved || !saved.state || Date.now() - saved.made > DAYS * 86400000) return clear();
    if (!canStore || localStorage.getItem(TKEY)) return;
    const old = localStorage.getItem('pet_token'); // 열쇠를 따로 두기 전에 쓰던 체험 기록
    if ((saved.state.sessions || []).some(s => s.token === old)) { localStorage.setItem(TKEY, old); localStorage.removeItem('pet_token'); }
    else if (optional) localStorage.setItem(TKEY, 'demo');
  }

  /* 사진은 서버로 보내지 않고 이름표(demo-photo:번호)만 보낸다 */
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const swap = (v, f) => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map(x => swap(x, f))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, f)])) : v;
  const show = v => { const p = read(PKEY) || {}; return swap(v, s => s.startsWith('demo-photo:') ? p[s.slice(11)] || '' : s); };
  const hide = v => {
    const p = read(PKEY) || {};
    return swap(v, s => { if (!s.startsWith('data:image/')) return s; const id = Object.keys(p).find(k => p[k] === s); return id ? 'demo-photo:' + id : ''; });
  };
  const shrink = data => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => {
      const k = Math.min(1, 720 / Math.max(i.width, i.height)), c = document.createElement('canvas');
      c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
      c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .78));
    };
    i.onerror = () => rej(new Error('사진을 열 수 없어요')); i.src = data;
  });

  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  async function send(req, keep = true) {
    const r = await real('api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
    let d = {};
    try { d = await r.json(); } catch (e) { }
    if (keep && r.ok && d.state) write(KEY, { made: req.path !== 'signup' && (read(KEY) || {}).made || Date.now(), state: d.state });
    return [r.status, show(d.data || { error: '잠시 뒤 다시 해 주세요' })];
  }

  let last = Promise.resolve(); // 쓰기는 한 번에 하나씩, 읽기는 앞선 쓰기가 끝난 뒤에
  async function call(path, opt) {
    const method = opt.method || 'GET', body = opt.body ? JSON.parse(opt.body) : undefined;
    if (path === 'upload') {
      const data = await shrink(body.data), p = read(PKEY) || {};
      p[newId()] = data; write(PKEY, p);
      return reply(200, { url: data });
    }
    const auth = (opt.headers || {}).Authorization, token = auth ? auth.slice(7) : canStore ? null : 'demo';
    const go = () => send({ state: (read(KEY) || {}).state, token, method, path, body: hide(body) });
    let [status, data] = await go();
    if (path === 'share-view' && status === 404) { // 다른 휴대폰에서 QR 을 찍은 경우
      [status, data] = await send({ method, path, body: { token: SAMPLE } }, false);
      note('체험판이라 실제로 적은 기록 대신 샘플 기록을 보여 드려요.');
    }
    return reply(status, data);
  }
  const hook = (url, opt = {}) => {
    if (typeof url !== 'string' || !url.startsWith('api/')) return real(url, opt);
    const path = url.slice(4), isRead = (opt.method || 'GET') === 'GET' && read(KEY);
    const job = last.then(() => call(path, opt));
    if (!isRead) last = job.catch(() => { });
    return job;
  };

  /* 안내 띠 */
  const bar = document.createElement('div');
  bar.id = 'demo-bar';
  bar.style.cssText = 'max-width:520px;margin:0 auto;padding:9px 16px;display:flex;align-items:center;gap:10px;background:#2b2622;color:#fff;font-size:12.5px;line-height:1.45';
  bar.innerHTML = '<div style="flex:1;min-width:0"></div>';
  const note = t => { bar.firstChild.textContent = t; };
  note(sharePage ? '체험판 · 병원에서 보게 될 화면이에요.' : optional ? '체험 중 · 적은 내용은 이 브라우저에만 저장돼요.' : '체험판 · 적은 내용은 이 브라우저에만 최대 100일 저장돼요. 실제 개인정보는 넣지 마세요.');
  const hasAccount = () => (((read(KEY) || {}).state || {}).users || []).some(u => u.pw && u.pw !== '-'); // 샘플 계정은 비밀번호가 없다
  function reset() {
    if (!confirm(hasAccount() ? '이 브라우저에서 가입한 계정과 적은 기록이 모두 지워지고 되돌릴 수 없어요. 지울까요?' : '적은 내용을 지우고 샘플 상태로 되돌릴까요?')) return;
    clear(); location.reload();
  }
  if (!sharePage) {
    const btn = (text, bg, f) => {
      const b = document.createElement('button');
      b.textContent = text; b.onclick = f;
      b.style.cssText = `flex:none;padding:7px 11px;border-radius:10px;background:${bg};color:#fff;font-size:12.5px;font-weight:700`;
      bar.appendChild(b); return b;
    };
    btn('처음부터', 'rgba(255,255,255,.18)', reset);
    btn('회원가입', '#c2502a', () => optional ? leave('signup') : A.logout('signup'));
  }

  /* 체험판 주소: 샘플로 둘러보는 중일 때만 단추를 보여 준다 */
  function who(sample) { if (!optional) bar.querySelectorAll('button').forEach(b => { b.style.display = sample ? '' : 'none'; }); }

  /* 켜기·끄기 */
  const q = new URLSearchParams(location.search);
  function on() {
    if (Try.on) return;
    prepare(); window.fetch = hook; document.body.prepend(bar); Try.on = true;
  }
  function start() { on(); if (canStore) localStorage.setItem(FLAG, '1'); return canStore ? localStorage.getItem(TKEY) : 'demo'; }
  /* mode: signup·login 이면 그 화면으로, 없으면 소개로. 체험 기록은 남겨 두어 다시 볼 수 있다 */
  function leave(mode) {
    if (canStore) [FLAG, 'pet_meal'].forEach(k => localStorage.removeItem(k)); // 집밥 메모는 아이 번호로 저장돼 회원의 아이와 섞일 수 있다
    const to = new URLSearchParams(), inv = q.get('invite');
    if (inv) to.set('invite', inv);
    to.set('auth', mode || 'intro');
    location.replace(location.pathname + '?' + to);
  }
  const Try = window.Try = { on: false, optional, key: TKEY, start, leave, reset, who, forget() { if (canStore) localStorage.removeItem(FLAG); } };
  // 실제 서비스에서 병원 화면은 체험 QR(?try)일 때만, 앱은 체험하던 사람이 초대·가입 주소로 온 것이 아닐 때만 저절로 켠다
  if (!optional || (sharePage ? q.has('try') : canStore && localStorage.getItem(FLAG) && !q.has('invite') && !q.has('auth'))) on();
})();
