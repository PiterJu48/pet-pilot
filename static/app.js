'use strict';
/* ================= 공통 도구 ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const diffDays = s => Math.round((new Date(s + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
const won = n => (Number(n) || 0).toLocaleString('ko-KR') + '원';
const md = s => s ? `${s.slice(0, 4) !== today().slice(0, 4) ? s.slice(0, 4) + '년 ' : ''}${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일` : '';

/* 체험 중(demo.js)에는 열쇠를 따로 두어 회원 로그인과 섞이지 않게 한다 */
const trying = () => !!(window.Try && Try.on), tryOnly = () => trying() && !Try.optional; // tryOnly: 저장소가 없어 계정도 이 브라우저에만 두는 체험판 주소
const sampling = () => trying() && (Try.optional || !!S.me && S.me.user.username === 'demo'); // 샘플 계정으로 둘러보는 중
const tokenKey = () => trying() ? Try.key : 'pet_token';
let TOKEN = null;
try { TOKEN = localStorage.getItem(tokenKey()); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
function saveToken(t) {
  TOKEN = t;
  try { t ? localStorage.setItem(tokenKey(), t) : localStorage.removeItem(tokenKey()); } catch (e) { }
  if (t && window.Try && !Try.on) Try.forget(); // 로그인했으면 다음부터 체험으로 열지 않는다
}

async function api(method, path, body) {
  const opt = { method, headers: {}, credentials: 'include' };
  if (TOKEN) opt.headers.Authorization = 'Bearer ' + TOKEN;
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch('api/' + path, opt);
  let data = {};
  try { data = await r.json(); } catch (e) { }
  if (!r.ok) { const err = new Error(data.error || '요청에 실패했어요'); err.status = r.status; err.data = data; throw err; }
  if (data.earned) Point.gained(data.earned);
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ================= 상수 ================= */
const SPECIES = { dog: '🐶', cat: '🐱' };
const HEALTH_TYPES = {
  vaccine: ['💉', '예방접종'], deworm: ['💊', '구충제'], heartworm: ['❤️', '심장사상충'],
  visit: ['🏥', '병원 진료'], checkup: ['🩺', '건강검진'], etc: ['📋', '기타']
};
const HEALTH_NEXT = { vaccine: 365, deworm: 90, heartworm: 30, checkup: 365 };
const VACCINES = {
  dog: ['종합백신(DHPPL)', '코로나 장염', '켄넬코프', '인플루엔자', '광견병', '항체가 검사'],
  cat: ['종합백신(FVRCP)', '광견병', '백혈병(FeLV)', '항체가 검사']
};
const DAILY = { food: ['🍚', '밥', 'g'], walk: ['🦮', '산책', '분'], poop: ['💩', '배변', ''], water: ['💧', '물', 'ml'] };
const POOP = ['정상', '묽음', '설사', '변비', '혈변', '구토'];
const LV_TEXT = {
  food: { normal: '평소만큼', less: '적게', none: '거의 안 먹음', more: '많이' },
  water: { normal: '평소만큼', less: '적게', none: '거의 안 마심', more: '많이' },
  walk: { normal: '평소만큼', less: '짧게', none: '안 함', more: '길게' }
};
// 원터치로 적은 뒤 바로 고를 수 있는 '평소와 다름'
const QUICK_FIX = { food: ['less', 'none'], walk: ['less', 'more'], water: ['less', 'more'], poop: ['묽음', '설사'] };
const SIGN_TEXT = {
  energy: '기운 없음', vomit: '구토', cough: '기침', limp: '절뚝거림', itch: '가려움', urine_more: '소변이 많음', urine_less: '소변이 적음',
  breath: '숨쉬기 힘들어함', seizure: '발작·쓰러짐', no_urine: '소변을 못 봄'
};
const URGENT = ['breath', 'seizure', 'no_urine'];
const SIG_TAG = { urgent: ['red', '바로 병원으로'], vet: ['red', '병원 권장'], watch: ['yel', '주의'] };
const EXP_CATS = {
  food: ['🍖', '사료·간식'], hospital: ['🏥', '병원'], goods: ['🧸', '용품'],
  grooming: ['✂️', '미용'], insurance: ['🛡️', '보험'], etc: ['📦', '기타']
};
const SCHED_KINDS = { health: ['💉', '건강'], med: ['💊', '약'], grooming: ['✂️', '미용'], walk: ['🦮', '산책'], etc: ['📌', '기타'] };
const REPEATS = [[0, '반복 없음'], [1, '매일'], [7, '매주'], [14, '2주마다'], [30, '한 달마다'], [90, '3개월마다'], [365, '1년마다']];
const TABS = [['home', '🏠', '홈'], ['records', '📒', '기록'], ['schedule', '📅', '일정'], ['money', '💰', '가계부'], ['feed', '🏆', '자랑']];

const SHARE_ITEMS = [['caution', '알레르기·앓는 병'], ['meds', '먹는 약과 먹인 기록 (메모 포함, 준 사람 제외)'], ['signals', '건강 신호·상태 체크 (메모 포함)'], ['health', '접종·진료 기록 (메모 포함, 비용 제외)'], ['weights', '몸무게'], ['reg_no', '동물등록번호'], ['daily', '밥·산책·배변·물 (최근 14일)']];
const SHARE_HOURS = [[1, '1시간'], [24, '24시간'], [72, '3일'], [168, '7일']];
const stamp = t => new Date(t * 1000).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ================= 상태 ================= */
const S = {
  me: null, pets: [], petId: null, tab: 'home', rec: 'health', hfilter: 'all',
  ddate: today(), month: today().slice(0, 7), authMode: 'login', joinMode: 'create',
  feed: [], album: [], due: [], notified: {}, with: new Set()
};
const pet = () => S.pets.find(p => p.id === S.petId);
const petById = id => S.pets.find(p => p.id === id);

function av(p, cls = '') {
  const inner = p && p.photo ? `<img src="${esc(p.photo)}" alt="">` : (p ? (SPECIES[p.species] || '🐾') : '🐾');
  return Deco.wrap(p, `<div class="av ${cls}">${inner}</div>`, cls);
}
function ageText(b) {
  if (!b) return '';
  const d = new Date(b + 'T00:00:00'), n = new Date();
  let m = (n.getFullYear() - d.getFullYear()) * 12 + (n.getMonth() - d.getMonth());
  if (n.getDate() < d.getDate()) m--;
  if (m < 0) return '';
  if (m < 12) return `${m}개월`;
  return `${Math.floor(m / 12)}살` + (m % 12 ? ` ${m % 12}개월` : '');
}
const ageYears = b => b ? (Date.now() - new Date(b + 'T00:00:00')) / (365.25 * 86400000) : 0;

function geneOf(p) {
  if (!p || !p.breed) return null;
  const list = (window.BREEDS || {})[p.species] || {};
  const b = p.breed.replace(/\s/g, '');
  if (list[p.breed]) return { breed: p.breed, items: list[p.breed] };
  for (const k of Object.keys(list)) {
    const kk = k.replace(/\s/g, '');
    if (b.includes(kk) || kk.includes(b)) return { breed: k, items: list[k] };
  }
  return null;
}

function ddayHtml(date) {
  const d = diffDays(date);
  if (d < 0) return `<span class="dday over">${-d}일 지남</span>`;
  if (d === 0) return `<span class="dday today">오늘</span>`;
  return `<span class="dday">D-${d}</span>`;
}

function dueItems(sch, health) {
  const items = sch.filter(s => !s.done && s.date).map(s => ({
    src: 's', id: s.id, pet_id: s.pet_id, date: s.date, time: s.time || '',
    title: s.title, icon: (SCHED_KINDS[s.kind] || SCHED_KINDS.etc)[0]
  }));
  const latest = {};
  for (const h of health) {
    const key = h.pet_id + '|' + h.type + '|' + (h.title || '');
    if (!latest[key] || (h.date || '') > (latest[key].date || '')) latest[key] = h;
  }
  for (const h of Object.values(latest)) {
    if (!h.next_date) continue;
    const t = HEALTH_TYPES[h.type] || HEALTH_TYPES.etc;
    items.push({ src: 'h', id: h.id, pet_id: h.pet_id, date: h.next_date, time: '', title: `${t[1]} ${h.title || ''}`.trim(), icon: t[0] });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

function dueHtml(x) {
  const p = petById(x.pet_id);
  const chk = x.src === 's'
    ? `<button class="chk" onclick="event.stopPropagation();A.doneSched(${x.id})" title="완료"></button>`
    : `<button class="chk" onclick="event.stopPropagation();A.healthDone(${x.id})" title="완료 기록"></button>`;
  return `<div class="item">${chk}<div class="ic">${x.icon}</div>
    <div class="grow"><div class="t">${esc(x.title)}</div>
    <div class="sub">${p ? esc(p.name) + ' · ' : ''}${md(x.date)}${x.time ? ' ' + esc(x.time) : ''}${x.src === 'h' ? ' · 건강 기록 예정일' : ''}</div></div>
    ${ddayHtml(x.date)}</div>`;
}

/* ================= 사진 ================= */
function loadImg(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => res(i); i.onerror = () => rej(new Error('사진을 열 수 없어요 (JPG·PNG로 올려 주세요)')); i.src = u;
  });
}
async function uploadPhoto(file) {
  const img = await loadImg(file);
  const max = 1280, s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const r = await api('POST', 'upload', { data: c.toDataURL('image/jpeg', 0.85) });
  return r.url;
}

/* ================= 시트(입력창) ================= */
function sheet(html, onMount) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-bg"><div class="sheet">${html}</div></div>`;
  const bg = root.firstChild;
  bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
  const x = bg.querySelector('[data-x]'); if (x) x.onclick = closeSheet;
  onMount && onMount(bg.querySelector('.sheet'));
}
function closeSheet() { $('#sheet-root').innerHTML = ''; }

/* 병원 화면 미리보기: 열린 창 위에 겹쳐 띄워, 닫으면 고르던 항목이 그대로 남는다 */
async function sharePreview(petId, items, expires, label, onGo) {
  let d;
  try { d = await api('POST', 'shares/preview', { pet_id: petId, items }); } catch (e) { return toast(e.message); }
  if ($('#pv-root')) return;
  const el = document.createElement('div'), before = document.activeElement;
  el.id = 'pv-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '병원 화면 미리보기');
  el.innerHTML = `<div class="pv-head"><b>👀 병원 화면 미리보기</b><button type="button" data-close aria-label="미리보기 닫기">✕</button></div>
    <div class="pv-body" tabindex="0">${shareHtml({ ...d, expires })}</div>
    <div class="pv-foot">${onGo ? '<button type="button" class="btn gray" data-close>항목 고치기</button>' : ''}<button type="button" class="btn" data-go>${label}</button></div>`;
  let pushed = false;
  const hide = () => {
    el.remove(); document.body.style.overflow = '';
    window.removeEventListener('popstate', hide); document.removeEventListener('keydown', key);
    if (before && before.isConnected) before.focus();
  };
  const close = () => { hide(); if (pushed) history.back(); };
  const key = e => { if (e.key === 'Escape') close(); };
  el.querySelectorAll('[data-close]').forEach(b => { b.onclick = close; });
  el.querySelector('[data-go]').onclick = () => { close(); if (onGo) onGo(); };
  document.body.appendChild(el); document.body.style.overflow = 'hidden';
  try { history.pushState({ pv: 1 }, ''); pushed = true; } catch (e) { } // 휴대폰 뒤로 가기로도 닫힌다
  window.addEventListener('popstate', hide); document.addEventListener('keydown', key);
  el.querySelector('.pv-body').focus();
}

function fieldHtml(f, v) {
  const val = v ?? f.def ?? '';
  const lab = f.label ? `<label>${esc(f.label)}${f.req ? ' *' : ''}</label>` : '';
  const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '';
  let input;
  switch (f.type) {
    case 'select':
      input = `<select name="${f.k}">${f.options.map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      break;
    case 'textarea':
      input = `<textarea name="${f.k}" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea>`;
      break;
    case 'photo':
      input = `<div class="photo-pick" data-photo="${f.k}"><div class="pv">${val ? `<img src="${esc(val)}">` : '📷'}</div>
        <div><input type="hidden" name="${f.k}" value="${esc(val)}"><input type="file" accept="image/*" hidden>
        <button type="button" class="btn ghost sm" data-pick>사진 고르기</button>
        <button type="button" class="btn gray sm" data-clear ${val ? '' : 'hidden'}>지우기</button></div></div>`;
      break;
    case 'checkbox':
      return `<div class="f"><label class="cb" style="color:var(--text)"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}> ${esc(f.text || '')}</label>${hint}</div>`;
    default:
      input = `<input name="${f.k}" type="${f.type || 'text'}" value="${esc(val)}" placeholder="${esc(f.ph || '')}"
        ${f.type === 'number' ? 'step="any" inputmode="decimal"' : ''} ${f.list ? `list="dl-${f.k}"` : ''}>` +
        (f.list ? `<datalist id="dl-${f.k}">${f.list.map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : '');
  }
  return `<div class="f" data-f="${f.k}">${lab}${input}${hint}</div>`;
}

function openForm({ title, fields, init = {}, submit = '저장', onSubmit, onDelete, mount }) {
  let body = '', i = 0;
  while (i < fields.length) {
    const f = fields[i];
    if (f.half && fields[i + 1] && fields[i + 1].half) {
      body += `<div class="f2">${fieldHtml(f, init[f.k])}${fieldHtml(fields[i + 1], init[fields[i + 1].k])}</div>`; i += 2;
    } else { body += fieldHtml(f, init[f.k]); i++; }
  }
  sheet(`<h2>${esc(title)}<button type="button" data-x>✕</button></h2><form novalidate>${body}
    <button class="btn block" type="submit">${esc(submit)}</button>
    ${onDelete ? '<button type="button" class="btn red block" data-del style="margin-top:8px">삭제</button>' : ''}</form>`, el => {
    const form = el.querySelector('form');
    let uploading = 0;
    el.querySelectorAll('[data-photo]').forEach(w => {
      const file = w.querySelector('input[type=file]'), hid = w.querySelector('input[type=hidden]'),
        pv = w.querySelector('.pv'), clr = w.querySelector('[data-clear]');
      w.querySelector('[data-pick]').onclick = () => file.click();
      clr.onclick = () => { hid.value = ''; pv.innerHTML = '📷'; clr.hidden = true; };
      file.onchange = async () => {
        if (!file.files[0]) return;
        uploading++; pv.innerHTML = '⏳';
        try { const url = await uploadPhoto(file.files[0]); hid.value = url; pv.innerHTML = `<img src="${esc(url)}">`; clr.hidden = false; }
        catch (e) { toast(e.message); pv.innerHTML = hid.value ? `<img src="${esc(hid.value)}">` : '📷'; }
        uploading--; file.value = '';
      };
    });
    mount && mount(form);
    form.onsubmit = async e => {
      e.preventDefault();
      if (uploading) return toast('사진을 올리는 중이에요. 잠시만요!');
      const v = {};
      for (const f of fields) {
        const inp = form.elements[f.k];
        if (!inp) continue;
        let x;
        if (f.type === 'checkbox') x = inp.checked ? 1 : 0;
        else if (f.type === 'number') x = inp.value === '' ? null : Number(inp.value);
        else x = inp.value.trim();
        if (f.req && (x === '' || x === null)) return toast(`${f.label}을(를) 입력해 주세요`);
        v[f.k] = x;
      }
      const btn = form.querySelector('[type=submit]'); btn.disabled = true;
      try { await onSubmit(v); closeSheet(); } catch (err) { toast(err.message); btn.disabled = false; }
    };
    if (onDelete) el.querySelector('[data-del]').onclick = async () => {
      if (!confirm('정말 삭제할까요?')) return;
      try { await onDelete(); closeSheet(); } catch (err) { toast(err.message); }
    };
  });
}

/* ================= 시작 / 로그인 ================= */
/* 친구에게 알리는 공개 주소. 초대장과 성향 테스트 공유는 어디서 열었든 이 주소로 보낸다. 주소가 바뀌면 여기만 고친다 */
const SITE = 'https://pet-pilot-five.vercel.app/';
/* 친구 초대 링크(?invite=코드). 가입할 때까지 들고 있다가 주소에서 지운다 */
S.invite = (new URLSearchParams(location.search).get('invite') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12).toUpperCase();
if (S.invite) S.authMode = 'signup';
function dropInvite() { S.invite = ''; dropQuery('invite'); }
function dropQuery(k) {
  const q = new URLSearchParams(location.search); if (!q.has(k)) return;
  q.delete(k);
  try { history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash); } catch (e) { }
}
/* 체험을 끝내고 온 주소(?auth=signup). 한 번 쓰고 지운다 */
let goAuth = new URLSearchParams(location.search).get('auth');
dropQuery('auth');
async function boot() {
  if (S.gid === undefined) { try { S.gid = (await api('GET', 'config')).google_client_id || ''; } catch (e) { } }
  const had = S.me; // 쓰던 중에 로그인이 풀렸으면 소개를 건너뛴다
  try { S.me = await api('GET', 'me'); } catch (e) { S.me = null; }
  if (Intro.needed() && sampling()) S.me = null; // 체험판은 샘플로 들어가 있지만 처음에는 소개부터 보여 준다
  if (trying()) Try.who(sampling() && !!S.me);
  const to = goAuth; goAuth = null;
  if (!S.me && (to === 'signup' || to === 'login')) return Intro.auth(to);
  if (!S.me) return had || Intro.onAuth() ? renderAuth() : Intro.render();
  if (S.invite && !trying()) { dropInvite(); toast('이미 가입한 계정이에요. 초대 포인트는 처음 가입할 때만 드려요'); }
  await loadPets();
  render();
  Point.load().catch(() => { }); // 포인트를 못 읽어도 앱은 그대로 쓴다
  notifyCheck(true);
}
async function loadPets() {
  S.pets = await api('GET', 'pets');
  if (!S.pets.find(p => p.id === S.petId)) S.petId = S.pets[0] ? S.pets[0].id : null;
}

/* ----- 구글 로그인 ----- */
let gsiReady;
function loadGsi() {
  return gsiReady ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client?hl=ko'; s.async = true;
    s.onload = () => { google.accounts.id.initialize({ client_id: S.gid, callback: onGoogle }); res(); };
    s.onerror = () => { gsiReady = null; s.remove(); rej(new Error('load')); };
    document.head.appendChild(s);
  });
}
async function mountGoogle() {
  const el = $('#gbtn'); if (!el) return;
  if (!S.gid) {
    el.innerHTML = '<button type="button" class="btn gray block" onclick="A.googleSetup()">Google 계정으로 계속하기</button>';
    return;
  }
  try {
    await loadGsi();
    if (el.isConnected) google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'ko', width: Math.min(400, el.clientWidth || 300) });
  } catch (e) { if (el.isConnected) el.innerHTML = '<div class="sub">구글 로그인을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</div>'; }
}
async function onGoogle(r) {
  try {
    if (S.me) {
      await api('POST', 'google/link', { credential: r.credential });
      toast('구글 계정을 연결했어요'); return refresh();
    }
    const d = await api('POST', 'google', { credential: r.credential });
    if (d.need_signup) { S.google = { credential: r.credential, name: d.name, email: d.email }; S.authMode = 'google'; return renderAuth(); }
    saveToken(d.token); await boot();
  } catch (e) { toast(e.message); }
}

function renderAuth() {
  if (trying() && Try.optional) return Try.leave(S.authMode === 'login' ? 'login' : 'signup'); // 체험 안에서 가입하면 진짜 계정이 아니다
  Deco.theme(null);
  const login = S.authMode === 'login', goog = S.authMode === 'google';
  $('#app').innerHTML = `<div class="auth"><button class="in-back" onclick="Intro.back()">‹ 앱 소개</button>
    <div class="hi"><div class="e">🐶🐱</div><h1>펫관리앱</h1><div class="muted">우리 가족 반려동물 건강·일상을 함께 기록해요</div></div>
    <div class="card">${tryOnly() ? `<div class="hintbox" style="margin-bottom:14px">${login ? '<b>이 브라우저에서 가입한 계정만 로그인돼요.</b><br>다른 휴대폰에서 만든 계정은 아직 불러올 수 없어요.' : '<b>계정과 기록은 이 브라우저에만 저장돼요.</b><br>가입한 날부터 최대 100일 보관하고, 다른 휴대폰에서는 볼 수 없어요. 다른 곳에서 쓰지 않는 비밀번호를 적어 주세요.'}</div>` : goog ? `<div style="margin-bottom:14px"><b>거의 다 됐어요!</b><div class="sub">${esc(S.google.email)} 계정으로 가입해요. 이미 쓰던 아이디가 있다면 그 아이디로 로그인한 뒤 「설정」에서 구글을 연결해 주세요.</div></div>`
      : '<div id="gbtn" class="gbtn"></div><div class="or">또는</div>'}<form id="authf" novalidate>
      ${login ? '' : `<div class="f"><label>닉네임</label><input name="nickname" placeholder="예) 엄마, 아빠, 민지" value="${goog ? esc(S.google.name) : ''}"></div>`}
      ${goog ? '' : `
      <div class="f"><label>아이디</label><input name="username" autocomplete="username" autocapitalize="off" placeholder="영문·숫자 3~20자"></div>
      <div class="f"><label>비밀번호</label><input name="password" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" placeholder="4자 이상"></div>`}
      ${login ? '' : `
      ${tryOnly() ? '' : `<div class="seg" style="margin-top:6px">
        <button type="button" class="${S.joinMode === 'create' ? 'on' : ''}" onclick="A.joinMode('create')">새 가족 만들기</button>
        <button type="button" class="${S.joinMode === 'join' ? 'on' : ''}" onclick="A.joinMode('join')">가족 코드로 참여</button>
      </div>`}
      ${S.joinMode === 'create'
        ? `<div class="f"><label>가족 이름</label><input name="family_name" placeholder="예) 초코네 가족"></div>`
        : `<div class="f"><label>가족 코드 (6자리)</label><input name="code" autocapitalize="characters" placeholder="가족에게 받은 코드"><div class="hint">먼저 가입한 가족의 「설정」 화면에서 코드를 볼 수 있어요.</div></div>`}
      ${tryOnly() ? '' : `<div class="f"><label>친구 초대 코드 (선택)</label><input name="invite" autocapitalize="characters" autocomplete="off" maxlength="12" placeholder="없으면 비워 두세요" value="${esc(S.invite)}">
        ${S.invite ? '<div class="hint">💌 친구 초대로 오셨네요! 가입하면 초대 포인트를 드려요.</div>' : ''}</div>`}`}
      <button class="btn block" type="submit">${login ? '로그인' : '가입하고 시작하기'}</button>
    </form></div>
    <div class="switch">${login ? '처음이신가요? <button onclick="A.authMode(\'signup\')">회원가입</button>' : '이미 계정이 있나요? <button onclick="A.authMode(\'login\')">로그인</button>'}</div>
    <div style="margin-top:20px">${Match.card()}</div>
  </div>`;
  mountGoogle();
  $('#authf').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    fd.mode = S.joinMode;
    try {
      const r = await api('POST', goog ? 'google' : login ? 'login' : 'signup', goog ? { ...fd, signup: true, credential: S.google.credential } : fd);
      saveToken(r.token); if (tryOnly()) Intro.done(); dropInvite(); S.google = null; S.authMode = 'login';
      await boot();
      if (!login) toast(r.same_family ? '가입을 환영해요! 같은 가족은 초대 포인트가 없어요' : '가입을 환영해요! 🎉');
    } catch (err) { toast(err.message); }
  };
}

/* ================= 화면 틀 ================= */
function render() {
  Deco.theme(pet());
  const showPets = S.tab !== 'feed' && S.tab !== 'settings' && S.tab !== 'money';
  $('#app').innerHTML = `
    <div class="top"><div class="top-row">
      <div class="logo">${S.tab === 'settings' ? '<button onclick="A.tab(\'home\')">‹</button> 설정' : '🐾 펫<span>관리</span>'}</div>
      ${Point.chip()}
      <button class="icon-btn" onclick="A.tab('settings')" title="설정">⚙️</button>
    </div>
    ${showPets ? `<div class="pets">${S.pets.map(p => `<button class="pet-chip ${p.id === S.petId ? 'on' : ''}" onclick="A.selPet(${p.id})">${av(p)}${esc(p.name)}</button>`).join('')}
      <button class="pet-chip add" onclick="A.petForm()">＋ 추가</button></div>` : ''}
    </div>
    <div class="page" id="page"></div>
    <nav class="nav"><div class="nav-in">${TABS.map(([k, e, l]) => `<button class="${S.tab === k ? 'on' : ''}" onclick="A.tab('${k}')"><span class="e">${e}</span>${l}</button>`).join('')}</div></nav>`;
  renderPage();
}

async function renderPage() {
  const el = $('#page');
  if (!el) return;
  const fn = PAGES[S.tab] || PAGES.home;
  if (!el.innerHTML) el.innerHTML = '<div class="empty">불러오는 중…</div>';
  try { await fn(el); }
  catch (e) {
    if (e.status === 401) { saveToken(null); return boot(); }
    el.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
}

function needPet(el) {
  el.innerHTML = `<div class="card empty"><span class="big">🐾</span>아직 등록된 반려동물이 없어요.<br>먼저 우리 아이를 등록해 주세요!<br><br>
    <button class="btn" onclick="A.petForm()">반려동물 등록하기</button><div style="margin-top:10px">${Point.tag('pet')}</div></div>${S.tab === 'home' ? Match.card() : ''}`;
}

/* ================= 페이지: 홈 ================= */
function sumDaily(list) {
  const s = { food: 0, walk: 0, poop: 0, water: 0 };
  for (const d of list) {
    if (d.kind === 'poop') s.poop++;
    else if (s[d.kind] !== undefined) s[d.kind] += Number(d.value) || 0;
  }
  return s;
}
const isBad = d => d.kind === 'poop' ? !!d.value && d.value !== '정상' : ['less', 'none', 'more'].includes(d.level);
function dailyText(d) {
  const [, l, unit] = DAILY[d.kind] || ['', d.kind, ''], has = d.value !== null && d.value !== undefined && d.value !== '';
  const lv = (LV_TEXT[d.kind] || {})[d.level];
  return [l, has ? d.value + unit : '', lv && (!has || d.level !== 'normal') ? lv : ''].filter(Boolean).join(' ');
}
function routineOf(p) {
  try { const r = JSON.parse(p.routine || '{}'); return r && typeof r === 'object' ? r : {}; } catch (e) { return {}; }
}
/* 같이 기록할 반려동물: 지금 고른 아이 + 「함께」로 켠 아이들 */
const targets = () => S.pets.filter(p => p.id === S.petId || S.with.has(p.id));

function quickHtml(list) {
  const sum = sumDaily(list);
  const cell = k => {
    const mine = list.filter(d => d.kind === k);
    if (!mine.length) return ['-', ''];
    const last = mine.filter(d => d.time).sort((a, b) => b.time.localeCompare(a.time))[0];
    const amount = k !== 'poop' && sum[k] ? `${Math.round(sum[k] * 10) / 10}${DAILY[k][2]}` : '';
    const n = mine.filter(d => !(d.src === 'check' && isBad(d))).length; // 하루 확인에서 고른 '적게'·'설사' 표시는 횟수로 세지 않는다
    const mark = k === 'poop' ? mine[0].value : (LV_TEXT[k] || {})[mine[0].level];
    return [n ? `${n}번` : esc(mark || '-'), [amount, last ? `${last.time} ${last.by_name || ''}` : ''].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')];
  };
  return `<div class="quick">${Object.entries(DAILY).map(([k, [e, l]]) => {
    const [v, s] = cell(k);
    return `<button class="qbtn" data-quick="${k}"><span class="e">${e}</span><span class="l">${l}</span><div class="v">${v}</div><div class="s">${s}</div></button>`;
  }).join('')}</div>`;
}

/* 오늘 기록 카드: 원터치 기록 + 하루 한 번 확인 */
function dayCard(p, date, list, check, head) {
  const isToday = date === today(), future = date > today(), tg = targets(), names = tg.map(x => esc(x.name)).join('·');
  const signs = check ? (check.signs || '').split(',').filter(Boolean) : [];
  const bad = list.filter(isBad);
  const diff = [...signs.map(s => SIGN_TEXT[s] || s), ...new Set(bad.map(dailyText))];
  return `<div class="card">${head}
    ${S.pets.length > 1 ? `<div class="chips" style="align-items:center"><span class="sub">함께 기록</span>${S.pets.map(x => `<button class="${tg.includes(x) ? 'on' : ''}" aria-pressed="${tg.includes(x)}" onclick="A.withPet(${x.id})">${tg.includes(x) ? '✓ ' : ''}${esc(x.name)}</button>`).join('')}</div>` : ''}
    ${future ? '<div class="empty">아직 오지 않은 날이에요.</div>' : `${quickHtml(list)}
    <div class="sub" style="margin-top:8px;text-align:center">누르면 바로 기록 · 길게 누르면 양을 직접 입력</div>
    <div class="pt-line">하루 첫 기록 ${Point.tag('daily', '', date)}</div>
    <div class="daycheck">${check ? `<div class="row"><div style="font-size:22px">${diff.length ? '📝' : '✅'}</div><div class="grow"><b>${diff.length ? '평소와 달랐어요' : '평소대로 보냈어요'}</b>
        <div class="sub">${diff.length ? esc(diff.join(', ')) + '<br>' : ''}${esc([check.time, check.by_name].filter(Boolean).join(' '))} 확인${check.memo ? ' · ' + esc(check.memo) : ''}</div></div>
        <button class="btn gray sm" onclick="A.checkForm('${date}')">고치기</button></div>`
      : `<b>🌙 ${names}, ${isToday ? '오늘' : '이날'} 하루 어땠나요?</b> ${Point.tag('check', '', date)}
        <div class="sub">「평소대로」를 누르면 아직 안 적은 기록을 평소 루틴으로 채워요</div>${isToday ? Point.streakLine() : ''}
        <div class="f2" style="margin-top:10px"><button class="btn" onclick="A.checkSame('${date}', this)">평소대로예요</button><button class="btn ghost" onclick="A.checkForm('${date}')">달랐어요</button></div>`}</div>
    ${p.routine ? '' : `<div class="hintbox row"><div class="grow">밥·산책 양을 한 번만 정해 두면 다음부터 숫자를 안 적어도 돼요. ${Point.tag('routine')}</div><button class="btn sm" onclick="A.routineForm()">루틴 정하기</button></div>`}`}
  </div>`;
}

/* 건강 신호 카드 */
function signalCard(s, p, urgentOnly) {
  const list = s.signals.filter(x => (x.level === 'urgent') === urgentOnly);
  const row = x => `<div class="item" style="align-items:flex-start"><div class="ic">${x.icon}</div><div class="grow"><div class="t">${esc(x.title)} <span class="tag ${SIG_TAG[x.level][0]}">${SIG_TAG[x.level][1]}</span></div>
    <div class="sub">${esc(x.why)}</div><div style="font-size:13.5px;line-height:1.5;margin-top:3px">${esc(x.tip)}</div></div></div>`;
  if (urgentOnly) return list.length ? `<div class="card urgent"><h3>🚨 ${esc(p.name)}, 바로 병원으로</h3><div class="list">${list.map(row).join('')}</div>${vetCall(p)}</div>` : '';
  const none = s.signals.length ? '' : s.known < 3
    ? `<div class="sub">아직 살펴볼 기록이 부족해요. 최근 14일 중 ${s.known}일만 기록이 있어요. 하루 한 번 확인을 이어 가면 평소와 달라진 점을 알려 드려요.</div>`
    : '<div class="sub">최근 기록에서 눈에 띄는 변화는 없어요.</div>';
  return `<div class="card"><h3>🩺 건강 신호 <span class="more">최근 14일</span></h3>
    ${list.length ? `<div class="list">${list.map(row).join('')}</div>` : none}
    <div class="days">${s.days.map(d => `<i class="${d.state}" title="${d.date}">${Number(d.date.slice(8))}</i>`).join('')}</div>
    <div class="sub legend"><span><i class="same"></i>평소대로</span><span><i class="diff"></i>달랐음</span><span><i class="some"></i>일부만 기록</span><span><i class="none"></i>기록 없음</span></div>
    ${list.some(x => x.level === 'vet') ? `<button class="btn ghost block" style="margin-top:10px" onclick="A.shares()">🏥 병원에 보여주기</button>` : ''}
    <div class="sub" style="margin-top:8px">※ 병을 진단하는 기능이 아니에요. 신호가 없어도 건강하다는 뜻은 아니니, 걱정되면 병원에 가세요.</div></div>`;
}
const vetCall = p => p.vet_phone
  ? `<a class="btn red-solid block" href="tel:${esc(p.vet_phone)}">📞 ${esc(p.vet_name || '동물병원')} 전화하기</a>`
  : `<a class="btn red-solid block" href="https://map.naver.com/p/search/${encodeURIComponent('24시 동물병원')}" target="_blank" rel="noopener">가까운 24시 동물병원 찾기</a>`;

/* 되돌리기·고치기 단추가 있는 알림 */
let snackTimer;
function snack(msg, btns = []) {
  let el = $('#snack');
  if (!el) { el = document.createElement('div'); el.id = 'snack'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = `<div>${esc(msg)}</div><div class="sb">${btns.map(([l], i) => `<button data-i="${i}">${esc(l)}</button>`).join('')}</div>`;
  el.querySelectorAll('button').forEach(b => b.onclick = async () => {
    hideSnack();
    try { await btns[b.dataset.i][1](); } catch (e) { toast(e.message); }
  });
  $('#toast').classList.remove('show');
  el.classList.add('show');
  clearTimeout(snackTimer); snackTimer = setTimeout(hideSnack, 8000);
}
function hideSnack() { clearTimeout(snackTimer); const el = $('#snack'); if (el) { el.classList.remove('show'); el.innerHTML = ''; } }

function geneCard(p, full) {
  const g = geneOf(p);
  const senior = ageYears(p.birthday) >= 7;
  if (!g && !senior) {
    if (!full) return '';
    return `<div class="card gene"><h3>🧬 유전병 알림</h3><div class="sub">${p.breed ? `「${esc(p.breed)}」 품종 정보가 아직 없어요.` : '품종이 비어 있어요.'}
      반려동물 정보에서 목록에 있는 품종을 고르면 잘 걸리는 유전병과 관리법을 알려 드려요.</div></div>`;
  }
  let h = `<div class="card gene"><h3>🧬 ${g ? esc(g.breed) + ' 유전병 알림' : '건강 알림'}${full ? '' : `<button class="more" onclick="A.goRec('health')">자세히 ›</button>`}</h3>`;
  if (senior) h += `<div class="tag red" style="margin-bottom:8px">👵 ${Math.floor(ageYears(p.birthday))}살 노령기 — 6개월마다 건강검진을 권해요</div>`;
  if (g) {
    if (full) {
      h += g.items.map(x => `<details><summary>${esc(x.n)}</summary><p>${esc(x.d)}</p><p class="tip">✅ ${esc(x.c)}</p></details>`).join('');
      h += `<div class="sub" style="margin-top:8px">※ 품종에서 잘 알려진 경향일 뿐, 우리 아이가 꼭 걸린다는 뜻은 아니에요. 진단은 수의사와 상의하세요.</div>`;
    } else {
      h += `<div class="sub">이 품종이 조심해야 할 질환</div><div class="tags">${g.items.map(x => `<span class="tag">${esc(x.n)}</span>`).join('')}</div>`;
    }
  }
  return h + '</div>';
}

async function pageHome(el) {
  const p = pet();
  if (!p) return needPet(el);
  const [sch, health, daily, weights, checks, sig] = await Promise.all([
    api('GET', 't/schedules'), api('GET', 't/health'),
    api('GET', `t/daily?pet_id=${p.id}&date=${today()}`), api('GET', `t/weights?pet_id=${p.id}`),
    api('GET', `t/checks?pet_id=${p.id}&date=${today()}`), api('GET', `signals?pet_id=${p.id}&date=${today()}`), Med.load()
  ]);
  if (p.id !== S.petId || S.tab !== 'home') return; // 불러오는 사이 다른 화면으로 옮겼다
  S.dailyCache = daily; S.checkCache = checks;
  S.due = dueItems(sch, health);
  const due = S.due.filter(x => diffDays(x.date) <= 14).slice(0, 6);
  const w = weights[0];
  el.innerHTML = `${signalCard(sig, p, true)}
    <div class="card"><div class="hero">${av(p, 'lg')}
      <div class="grow"><div class="name">${esc(p.name)}</div>
      <div class="tags">
        ${p.breed ? `<span class="tag">${esc(p.breed)}</span>` : ''}
        ${p.birthday ? `<span class="tag mint">${ageText(p.birthday)}</span>` : ''}
        ${p.gender ? `<span class="tag blue">${esc(p.gender)}${p.neutered === '했음' ? '·중성화' : ''}</span>` : ''}
        ${w ? Weight.tag(p, w) : ''}
      </div>${Deco.intro(p)}</div>
      <button class="btn gray sm" onclick="A.petForm(${p.id})">수정</button></div>
      ${p.vet_phone ? `<a class="btn ghost block" style="margin-top:12px;text-decoration:none" href="tel:${esc(p.vet_phone)}">📞 ${esc(p.vet_name || '동물병원')} 전화하기</a>` : ''}
      <button class="btn ghost block" style="margin-top:8px" onclick="A.shares()">🏥 병원에 보여주기</button>
      <button class="btn ghost block" style="margin-top:8px" onclick="Deco.open('me')">🎨 꾸미기 · 옷 입혀 보기</button>
    </div>
    ${Med.card(p)}
    ${dayCard(p, today(), daily, checks[0], `<h3>✏️ 오늘 기록 <button class="more" onclick="A.routineForm()">평소 루틴 ›</button></h3>`)}
    ${signalCard(sig, p, false)}
    <div class="card"><h3>📅 다가오는 일정 <button class="more" onclick="A.tab('schedule')">전체 ›</button></h3>
      ${due.length ? `<div class="list">${due.map(dueHtml).join('')}</div>` : `<div class="empty">2주 안에 예정된 일정이 없어요.<br><button class="btn ghost sm" style="margin-top:8px" onclick="A.schedForm()">＋ 일정 추가</button></div>`}
    </div>
    ${Med.entry(p)}
    ${Meal.card()}
    ${geneCard(p, false)}
    ${Match.card()}
    <div class="card row" onclick="A.postForm()" style="cursor:pointer"><div style="font-size:30px">🏆</div>
      <div class="grow"><b>${esc(p.name)} 자랑하기</b> ${Point.tag('post')}<div class="sub">다른 집사들에게 우리 아이를 자랑해 보세요</div></div><span class="muted">›</span></div>`;
}

/* ================= 페이지: 기록 ================= */
async function pageRecords(el) {
  const p = pet();
  if (!p) return needPet(el);
  const seg = `<div class="seg">${[['health', '🩺 건강'], ['daily', '📝 일상'], ['weight', '⚖️ 몸무게'], ['album', '📷 앨범']].map(([k, l]) =>
    `<button class="${S.rec === k ? 'on' : ''}" onclick="A.goRec('${k}')">${l}${k === 'health' ? '' : Point.tag(k, 'dot')}</button>`).join('')}</div>`;
  const fn = { health: recHealth, daily: recDaily, weight: recWeight, album: recAlbum }[S.rec];
  const html = await fn(p);
  el.innerHTML = seg + html;
}

async function recHealth(p) {
  const list = await api('GET', `t/health?pet_id=${p.id}`);
  const shown = S.hfilter === 'all' ? list : list.filter(h => h.type === S.hfilter);
  const info = [['🆔 동물등록번호', p.reg_no], ['🤧 알레르기', p.allergies], ['🩹 앓는 병·주의', p.diseases], ['🏥 동물병원', p.vet_name]];
  return `
    <div class="card"><h3>📋 건강 정보 <button class="more" onclick="A.petForm(${p.id})">수정 ›</button></h3>
      <div class="list">${info.map(([l, v]) => `<div class="item"><div class="grow sub">${l}</div><div style="text-align:right;white-space:pre-wrap">${v ? esc(v) : '<span class="muted">-</span>'}</div></div>`).join('')}
      ${p.vet_phone ? `<div class="item"><div class="grow sub">📞 병원 전화</div><a href="tel:${esc(p.vet_phone)}">${esc(p.vet_phone)}</a></div>` : ''}</div>
      <button class="btn ghost block" style="margin-top:8px" onclick="A.shares()">🏥 병원에 보여주기</button>
    </div>
    ${geneCard(p, true)}
    <div class="card"><h3>💉 건강 기록</h3>
      <div class="chips"><button class="${S.hfilter === 'all' ? 'on' : ''}" onclick="A.hfilter('all')">전체</button>
      ${Object.entries(HEALTH_TYPES).map(([k, [e, l]]) => `<button class="${S.hfilter === k ? 'on' : ''}" onclick="A.hfilter('${k}')">${e} ${l}</button>`).join('')}</div>
      ${shown.length ? `<div class="list">${shown.map(h => {
    const t = HEALTH_TYPES[h.type] || HEALTH_TYPES.etc;
    return `<div class="item" onclick="A.healthForm(${h.id})" style="cursor:pointer"><div class="ic">${t[0]}</div>
          <div class="grow"><div class="t">${esc(t[1])}${h.title ? ' · ' + esc(h.title) : ''}</div>
          <div class="sub">${esc(h.date || '')}${h.hospital ? ' · ' + esc(h.hospital) : ''}${h.cost ? ' · ' + won(h.cost) : ''}</div>
          ${h.memo ? `<div class="sub">${esc(h.memo)}</div>` : ''}</div>
          ${h.next_date ? `<div style="text-align:right"><div class="sub">다음</div><div style="font-size:13px;font-weight:600">${md(h.next_date)}</div></div>` : ''}</div>`;
  }).join('')}</div>` : '<div class="empty">아직 기록이 없어요.<br>아래 ＋ 버튼으로 접종·구충·진료를 기록하세요.</div>'}
    </div>
    <button class="fab" onclick="A.healthForm()">＋</button>`;
}

async function recDaily(p) {
  const [all, checks] = await Promise.all([api('GET', `t/daily?pet_id=${p.id}`), api('GET', `t/checks?pet_id=${p.id}&date=${S.ddate}`)]);
  S.dailyCache = all; S.checkCache = checks;
  const day = all.filter(d => d.date === S.ddate).sort((a, b) => (b.time || '').localeCompare(a.time || ''));
  const days = [...Array(7)].map((_, i) => addDays(today(), i - 6));
  const walks = days.map(d => sumDaily(all.filter(x => x.date === d)).walk);
  const mx = Math.max(30, ...walks);
  return `
    ${dayCard(p, S.ddate, day, checks[0], `<div class="row" style="margin-bottom:12px">
      <button class="btn gray sm" onclick="A.ddate(-1)">‹</button>
      <input type="date" value="${S.ddate}" onchange="A.ddateSet(this.value)" style="flex:1;border:0;background:none;text-align:center;font-weight:700;font-size:16px">
      <button class="btn gray sm" onclick="A.ddate(1)">›</button></div>`)}
    <div class="card"><h3>📝 ${S.ddate === today() ? '오늘' : md(S.ddate)} 기록</h3>
      ${day.length ? `<div class="list">${day.map(d => {
    const k = DAILY[d.kind] || ['📝', d.kind, ''];
    return `<div class="item" onclick="A.dailyForm('${d.kind}', ${d.id})" style="cursor:pointer"><div class="ic">${k[0]}</div>
          <div class="grow"><div class="t">${esc(dailyText(d))}</div>
          <div class="sub">${esc([d.time, d.src === 'check' ? '하루 확인으로 채움' : '', d.by_name, d.memo].filter(Boolean).join(' · '))}</div></div></div>`;
  }).join('')}</div>` : '<div class="empty">이 날의 기록이 없어요. 위 버튼을 눌러 기록하세요.</div>'}
    </div>
    <div class="card"><h3>🦮 최근 7일 산책</h3>
      ${days.map((d, i) => `<div class="row" style="margin:6px 0"><span class="sub" style="width:44px">${Number(d.slice(8))}일</span>
        <div class="bar"><i style="width:${walks[i] / mx * 100}%;background:var(--mint)"></i></div><span style="width:52px;text-align:right;font-size:13px">${walks[i]}분</span></div>`).join('')}
    </div>`;
}

function chartSvg(pts, band) { // band: 기록마다 [최소, 최대] 참고 범위
  if (pts.length < 2) return '<div class="empty">몸무게를 2번 이상 기록하면 그래프가 그려져요.</div>';
  const W = 340, H = 170, L = 34, R = 10, T = 14, B = 26;
  const ys = [...pts.map(p => p.kg), ...(band || []).flat().filter(v => v > 0)], mn = Math.min(...ys), mxv = Math.max(...ys);
  const lo = mn - (mxv - mn || 1) * .2, hi = mxv + (mxv - mn || 1) * .2;
  const x = i => L + i * (W - L - R) / (pts.length - 1);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const area = `${L},${H - B} ${line} ${x(pts.length - 1)},${H - B}`;
  const grid = [0, .5, 1].map(r => { const v = lo + (hi - lo) * r; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#f0e6de"/><text x="${L - 4}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#857a72">${v.toFixed(1)}</text>`; }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--p)" stop-opacity=".3"/><stop offset="1" stop-color="var(--p)" stop-opacity="0"/></linearGradient></defs>
    ${grid}${band ? `<polygon points="${[...band.map((b, i) => [i, b[1]]), ...band.map((b, i) => [i, b[0]]).reverse()].map(([i, v]) => `${x(i).toFixed(1)},${Math.min(H - B, y(v)).toFixed(1)}`).join(' ')}" fill="var(--mint)" opacity=".2"/>` : `<polygon points="${area}" fill="url(#g)"/>`}<polyline points="${line}" fill="none" stroke="var(--p)" stroke-width="2.5" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.kg)}" r="3.5" fill="#fff" stroke="var(--p)" stroke-width="2"/>`).join('')}
    <text x="${L}" y="${H - 8}" font-size="10" fill="#857a72">${md(pts[0].date)}</text>
    <text x="${W - R}" y="${H - 8}" font-size="10" fill="#857a72" text-anchor="end">${md(pts[pts.length - 1].date)}</text></svg>`;
}

async function recWeight(p) {
  const list = await api('GET', `t/weights?pet_id=${p.id}`);
  const pts = list.filter(w => w.kg !== null && w.kg !== '').map(w => ({ date: w.date, kg: Number(w.kg) })).reverse().slice(-20);
  const cur = list[0], prev = list[1], band = Weight.band(p, pts);
  const diff = cur && prev ? (Number(cur.kg) - Number(prev.kg)) : null;
  return `
    <div class="card"><div class="row"><div class="grow"><div class="sub">현재 몸무게 ${Point.tag('weight')}</div>
      <div style="font-size:28px;font-weight:800">${cur ? esc(cur.kg) + '<span style="font-size:16px"> kg</span>' : '-'}</div></div>
      ${diff !== null ? `<span class="tag ${diff > 0 ? 'red' : diff < 0 ? 'blue' : 'gray'}">지난번보다 ${diff > 0 ? '+' : ''}${diff.toFixed(2)}kg</span>` : ''}</div>
      ${chartSvg(pts, band)}${band && pts.length > 1 ? '<div class="sub wt-key"><i></i>품종·나이로 어림한 참고 범위</div>' : ''}</div>
    ${Weight.card(p, cur)}
    <div class="card"><h3>📋 기록</h3>${list.length ? `<div class="list">${list.map(w =>
    `<div class="item" onclick="A.weightForm(${w.id})" style="cursor:pointer"><div class="ic">⚖️</div><div class="grow"><div class="t">${esc(w.kg)} kg</div>
      <div class="sub">${esc(w.date)}${w.memo ? ' · ' + esc(w.memo) : ''}</div></div></div>`).join('')}</div>` : '<div class="empty">＋ 버튼으로 몸무게를 기록해 보세요.</div>'}</div>
    <button class="fab" onclick="A.weightForm()" aria-label="몸무게 기록">＋${Point.tag('weight', 'left')}</button>`;
}

async function recAlbum(p) {
  S.album = await api('GET', `t/album?pet_id=${p.id}`);
  return `<div class="card"><h3>📷 ${esc(p.name)}의 앨범·일기 ${Point.tag('album')}</h3>
    ${S.album.length ? `<div class="grid3">${S.album.map(a => `<div class="ph" onclick="A.viewAlbum(${a.id})" style="cursor:pointer">
      ${a.photo ? `<img src="${esc(a.photo)}" loading="lazy">` : esc((a.text || '').slice(0, 40))}</div>`).join('')}</div>`
      : '<div class="empty"><span class="big">📸</span>사진과 일기를 남겨 보세요.</div>'}</div>
    <button class="fab" onclick="A.albumForm()" aria-label="앨범 추가">＋${Point.tag('album', 'left')}</button>`;
}

/* ================= 페이지: 일정 ================= */
async function pageSchedule(el) {
  if (!S.pets.length) return needPet(el);
  const [sch, health] = await Promise.all([api('GET', 't/schedules'), api('GET', 't/health'), Med.load()]);
  const pid = S.petId;
  S.schCache = sch;
  S.due = dueItems(sch, health);
  const due = S.due.filter(x => x.pet_id === pid);
  const over = due.filter(x => diffDays(x.date) < 0), tod = due.filter(x => diffDays(x.date) === 0), up = due.filter(x => diffDays(x.date) > 0);
  const done = sch.filter(s => s.done && s.pet_id === pid).slice(0, 10);
  const sec = (t, arr) => arr.length ? `<div class="card"><h3>${t}</h3><div class="list">${arr.map(dueHtml).join('')}</div></div>` : '';
  const canNotify = 'Notification' in window;
  el.innerHTML = `
    ${canNotify && Notification.permission !== 'granted' ? `<div class="card row"><div style="font-size:26px">🔔</div><div class="grow"><b>알림 켜기</b>
      <div class="sub">앱을 열어 두면 오늘 할 일과 정해진 시간에 알려 드려요.</div></div><button class="btn sm" onclick="A.askNotify()">켜기</button></div>` : ''}
    ${Med.card(pet())}${Med.entry(pet())}
    ${sec('⚠️ 지난 일정 (아직 안 함)', over)}${sec('☀️ 오늘', tod)}${sec('📅 다가오는 일정', up)}
    ${!due.length ? `<div class="card empty"><span class="big">📅</span>${esc(pet().name)}의 예정된 일정이 없어요.<br>접종·미용 일정을 등록해 보세요.<br>
      <span class="sub">건강 기록에 「다음 예정일」을 넣으면 여기에 자동으로 나와요.</span></div>` : ''}
    ${done.length ? `<div class="card"><h3>✅ 완료한 일정</h3><div class="list">${done.map(s => `<div class="item done">
      <button class="chk on" onclick="A.undoSched(${s.id})">✓</button><div class="grow"><div class="t">${esc(s.title)}</div><div class="sub">${esc(s.date)}</div></div>
      <button class="sub" onclick="A.schedForm(${s.id})">수정</button></div>`).join('')}</div></div>` : ''}
    <div class="sub" style="text-align:center;margin:8px 0 20px">일정을 누르면 고칠 수 있어요 · 동그라미를 누르면 완료</div>
    <button class="fab" onclick="A.schedForm()">＋</button>`;
  // 일정 항목 클릭 → 수정 (화면에 나온 순서와 같음)
  const allShown = [...over, ...tod, ...up];
  let idx = 0;
  el.querySelectorAll('.item:not(.done)').forEach(it => {
    const x = allShown[idx++]; if (!x) return;
    it.style.cursor = 'pointer';
    it.onclick = () => x.src === 's' ? A.schedForm(x.id) : A.healthForm(x.id);
  });
}

/* ================= 페이지: 가계부 ================= */
async function pageMoney(el) {
  const list = await api('GET', `t/expenses?month=${S.month}`);
  const total = list.reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const byCat = {};
  list.forEach(x => byCat[x.category] = (byCat[x.category] || 0) + (Number(x.amount) || 0));
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const [y, m] = S.month.split('-').map(Number);
  el.innerHTML = `
    <div class="card"><div class="row" style="margin-bottom:10px"><button class="btn gray sm" onclick="A.month(-1)">‹</button>
      <div class="grow" style="text-align:center;font-weight:700;font-size:16px">${y}년 ${m}월</div><button class="btn gray sm" onclick="A.month(1)">›</button></div>
      <div class="sub" style="text-align:center">이번 달 지출</div><div style="text-align:center;font-size:30px;font-weight:800;margin:4px 0 12px">${won(total)}</div>
      ${cats.map(([k, v]) => { const c = EXP_CATS[k] || EXP_CATS.etc; return `<div class="row" style="margin:7px 0"><span style="width:96px;font-size:13px">${c[0]} ${c[1]}</span>
        <div class="bar"><i style="width:${total ? v / total * 100 : 0}%"></i></div><span style="width:84px;text-align:right;font-size:13px;font-weight:600">${won(v)}</span></div>`; }).join('')}
    </div>
    <div class="card"><h3>🧾 내역</h3>${list.length ? `<div class="list">${list.map(x => {
    const c = EXP_CATS[x.category] || EXP_CATS.etc, p = petById(x.pet_id);
    return `<div class="item" onclick="A.expForm(${x.id})" style="cursor:pointer"><div class="ic">${c[0]}</div>
        <div class="grow"><div class="t">${esc(x.memo || c[1])}</div><div class="sub">${md(x.date)} · ${p ? esc(p.name) : '공통'}${x.by_name ? ' · ' + esc(x.by_name) : ''}</div></div>
        <div class="amt">${won(x.amount)}</div></div>`;
  }).join('')}</div>` : '<div class="empty">이 달의 지출 기록이 없어요.</div>'}</div>
    <button class="fab" onclick="A.expForm()">＋</button>`;
  S.expCache = list;
}

/* ================= 페이지: 자랑하기 ================= */
function timeAgo(s) {
  const t = new Date(s.replace(' ', 'T')), d = (Date.now() - t) / 1000;
  if (d < 60) return '방금'; if (d < 3600) return Math.floor(d / 60) + '분 전';
  if (d < 86400) return Math.floor(d / 3600) + '시간 전'; if (d < 86400 * 7) return Math.floor(d / 86400) + '일 전';
  return md(s.slice(0, 10));
}
function postHtml(x) {
  const pp = { photo: x.pet_photo, species: x.species };
  return `<div class="post"><div class="ph">${av(pp, 'md')}<div class="grow"><b>${esc(x.pet_name || '반려동물')}</b>
      <span class="sub">${x.breed ? ' · ' + esc(x.breed) : ''}</span><div class="sub">${esc(x.nickname)} · ${esc(x.family_name || '')} · ${timeAgo(x.created)}</div></div>
      ${x.mine ? `<button class="sub" onclick="A.delPost(${x.id})">삭제</button>` : ''}</div>
    ${x.photo ? `<img class="pimg" src="${esc(x.photo)}" loading="lazy" ondblclick="A.like(${x.id}, true)">` : ''}
    <div class="body"><div class="acts"><button class="heart ${x.liked ? 'on' : ''}" onclick="A.like(${x.id})">${x.liked ? '❤️' : '🤍'} ${x.likes}</button>
      <button onclick="A.focusCmt(${x.id})">💬 ${x.comments.length}</button></div>
      ${x.text ? `<div class="txt">${esc(x.text)}</div>` : ''}
      <div class="cmts">${x.comments.map(c => `<div class="cmt"><b>${esc(c.nickname)}</b>${esc(c.text)}
        ${c.user_id === S.me.user.id ? ` <button class="sub" onclick="A.delCmt(${c.id})">✕</button>` : ''}</div>`).join('')}
        <form class="cmt-form" onsubmit="A.comment(event, ${x.id})"><input id="cmt-${x.id}" placeholder="칭찬 댓글 달기…" maxlength="300"><button class="btn sm">등록</button></form></div>
    </div></div>`;
}
async function pageFeed(el) {
  S.feed = await api('GET', 'feed');
  drawFeed(el);
}
function drawFeed(el = $('#page')) {
  if (!el) return;
  el.innerHTML = `<div class="card row"><div style="font-size:32px">🏆</div><div class="grow"><b>우리 아이 자랑하기</b> ${Point.tag('post')}
      <div class="sub">앱을 쓰는 모든 집사들과 함께 보는 공간이에요</div></div><button class="btn sm" onclick="A.postForm()">글쓰기</button></div>
    ${S.feed.length ? S.feed.map(postHtml).join('') : '<div class="card empty"><span class="big">🐾</span>아직 자랑 글이 없어요. 첫 번째로 자랑해 보세요!</div>'}`;
}

/* ================= 페이지: 설정 ================= */
async function pageSettings(el) {
  S.me = await api('GET', 'me');
  const f = S.me.family || {}, tr = sampling(), local = tryOnly() && !tr; // local: 이 브라우저에만 있는 계정
  el.innerHTML = `
    <div class="card row"><div class="av md">🙂</div><div class="grow"><b>${esc(S.me.user.nickname)}</b><div class="sub">${tr ? '샘플 계정으로 체험 중' : S.me.user.has_pw ? '@' + esc(S.me.user.username) : esc(S.me.user.google_email || '구글 계정')}</div></div>
      <button class="btn gray sm" onclick="A.logout()">${tr ? '체험 끝내기' : '로그아웃'}</button></div>
    ${tr ? `<div class="card"><h3>내 아이 기록을 시작해 보세요</h3><div class="sub" style="margin-bottom:10px;line-height:1.6">${tryOnly() ? '가입하면 샘플 대신 내 아이의 기록을 적을 수 있어요. 기록은 이 브라우저에만 저장돼요.' : '가입하면 다른 휴대폰에서도 보고, 가족과 함께 기록할 수 있어요.'} 체험에서 적은 내용은 새 계정으로 옮겨지지 않아요.</div>
      <button class="btn block" onclick="${tryOnly() ? "A.logout('signup')" : "Try.leave('signup')"}">회원가입하기</button></div>` : local ? `<div class="card"><h3>📱 이 브라우저에만 저장돼요</h3><div class="sub" style="margin-bottom:10px;line-height:1.6">가입한 날부터 최대 100일 보관해요. 브라우저 기록을 지우면 계정과 기록도 함께 지워지고, 비밀번호를 잊으면 찾을 수 없어요.</div>
      <button class="btn gray sm" onclick="Try.reset()">계정과 기록 모두 지우기</button></div>` : `<div class="card"><h3>Google 계정</h3>${S.me.user.google ? `<div class="sub">연결됨 · ${esc(S.me.user.google_email || '')}</div>`
      : '<div class="sub" style="margin-bottom:10px">연결해 두면 비밀번호 없이 구글로 로그인할 수 있어요.</div><div id="gbtn" class="gbtn"></div>'}</div>`}
    <div class="card"><h3>👨‍👩‍👧 ${esc(f.name || '우리 가족')} <button class="more" onclick="A.familyName()">이름 바꾸기 ›</button></h3>
      ${tryOnly() ? '<div class="sub" style="margin-bottom:12px">가족과 함께 기록하기는 정식 앱에서 열려요.</div>' : tr ? '<div class="sub" style="margin-bottom:12px">가입하면 가족 초대 코드가 나와요. 그 코드로 가족이 같은 기록을 함께 보고 쓸 수 있어요.</div>' : `<div class="sub">가족 초대 코드</div><div class="row"><div class="code grow">${esc(f.code || '')}</div><button class="btn ghost sm" onclick="A.copyCode()">복사</button></div>
      <div class="sub" style="margin:6px 0 12px">가족이 회원가입할 때 「가족 코드로 참여」를 고르고 이 코드를 넣으면, 같은 반려동물 기록을 함께 보고 쓸 수 있어요.</div>`}
      <div class="sub">가족 구성원 (${S.me.members.length}명)</div>
      <div class="tags">${S.me.members.map(m => `<span class="tag ${m.id === S.me.user.id ? '' : 'mint'}">${esc(m.nickname)}</span>`).join('')}</div>
    </div>
    <div class="card"><h3>💌 친구 초대하기 ${Point.tag('share')}</h3><div class="sub" style="margin-bottom:10px">다른 반려인에게 앱을 소개하고 포인트를 받아요.${tryOnly() ? '' : ' 함께 기록할 가족은 위의 가족 코드로 초대해 주세요.'}</div>
      <button class="btn sm" onclick="Point.invite()">초대장 보내기</button></div>
    <div class="card"><h3>🐾 반려동물</h3><div class="list">${S.pets.map(p => `<div class="item" onclick="A.petForm(${p.id})" style="cursor:pointer">${av(p, 'md')}
      <div class="grow"><div class="t">${esc(p.name)}</div><div class="sub">${esc(p.breed || (p.species === 'cat' ? '고양이' : '강아지'))}${p.birthday ? ' · ' + ageText(p.birthday) : ''}</div></div><span class="muted">›</span></div>`).join('')}</div>
      <button class="btn ghost block" style="margin-top:8px" onclick="A.petForm()">＋ 반려동물 추가</button></div>
    <div class="card"><h3>🔔 알림</h3><div class="sub" style="margin-bottom:8px">${'Notification' in window ? (Notification.permission === 'granted' ? '알림이 켜져 있어요. 앱을 열어 두면 일정 시간에 알려 드려요.' : '알림을 켜면 앱을 열 때 오늘 할 일과 정해진 시간에 알려 드려요.') : '이 브라우저는 알림을 지원하지 않아요. 앱 안의 「일정」에서 확인해 주세요.'}</div>
      ${'Notification' in window && Notification.permission !== 'granted' ? '<button class="btn sm" onclick="A.askNotify()">알림 켜기</button>' : ''}</div>
    ${tr || local ? '' : `<div class="card"><h3>🔑 다른 가족에 참여하기</h3><div class="sub" style="margin-bottom:8px">이미 가입했는데 가족과 합치고 싶다면 가족의 코드를 넣으세요. (지금 가족의 기록은 그대로 남아요)</div>
      <div class="row"><input id="joincode" placeholder="가족 코드 6자리" style="flex:1;border:1.5px solid var(--line);border-radius:12px;padding:10px;background:var(--bg)"><button class="btn sm" onclick="A.joinFamily()">참여</button></div></div>`}
    <div id="aibox"></div><div id="supabox"></div>`;
  mountGoogle();
  Tryon.card();
  try {
    const s = S.supa = await api('GET', 'supabase'), box = $('#supabox');
    if (box && s.owner) box.innerHTML = `<div class="card"><h3>🗄️ 데이터 저장소</h3>${s.connected
      ? `<div class="sub">Supabase에 연결됨 ✅<br>${esc(s.url)}</div>`
      : '<div class="sub" style="margin-bottom:10px">지금은 앱 서버 안에 저장하고 있어요. Supabase를 연결하면 회원·기록·사진을 모두 옮겨서 저장해요.</div><button class="btn sm" onclick="A.supaForm()">Supabase 연결하기</button>'}</div>`;
  } catch (e) { }
}

const PAGES = { home: pageHome, records: pageRecords, schedule: pageSchedule, money: pageMoney, feed: pageFeed, settings: pageSettings };

/* ================= 알림 ================= */
async function notifyCheck(first) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !S.me) return;
  try {
    if (first || !S.due.length) {
      const [sch, health] = await Promise.all([api('GET', 't/schedules'), api('GET', 't/health')]);
      S.due = dueItems(sch, health);
    }
    if (first) {
      const n = S.due.filter(x => diffDays(x.date) <= 0);
      if (n.length) new Notification('🐾 펫관리앱', { body: `오늘 할 일·지난 일정이 ${n.length}개 있어요: ` + n.slice(0, 3).map(x => `${petById(x.pet_id)?.name || ''} ${x.title}`).join(', ') });
    }
    const t = nowTime(), d = today();
    for (const x of S.due) {
      const key = x.src + x.id + x.date;
      if (x.date === d && x.time === t && !S.notified[key]) {
        S.notified[key] = 1;
        new Notification('⏰ ' + x.title, { body: `${petById(x.pet_id)?.name || ''} · 지금 할 시간이에요` });
      }
    }
    await Med.notify();
  } catch (e) { }
}
setInterval(() => notifyCheck(false), 30000);

/* ================= 동작 ================= */
const petOpts = (withNone) => (withNone ? [['', '공통 (반려동물 없음)']] : []).concat(S.pets.map(p => [p.id, p.name]));
const refresh = () => renderPage();

const A = {
  authMode(m) { S.authMode = m; renderAuth(); },
  googleSetup() {
    if (trying()) return toast('체험판에서는 구글 로그인을 쓸 수 없어요');
    sheet(`<h2>구글 로그인 설정이 필요해요<button type="button" data-x>✕</button></h2>
      <p class="sub">구글에서 발급받은 「클라이언트 ID」를 넣으면 켜져요. 발급할 때 「승인된 JavaScript 원본」에 아래 주소를 넣어 주세요.</p>
      <div class="f"><input readonly value="${esc(location.origin)}" onfocus="this.select()"></div>`);
  },
  joinMode(m) {
    const keep = {}; const f = $('#authf');
    if (f) ['nickname', 'username', 'password', 'invite'].forEach(k => f.elements[k] && (keep[k] = f.elements[k].value));
    S.joinMode = m; renderAuth();
    const g = $('#authf'); Object.entries(keep).forEach(([k, v]) => g.elements[k] && (g.elements[k].value = v));
  },
  async logout(to) { const sample = sampling(); if (trying() && Try.optional) return Try.leave(); try { await api('POST', 'logout'); } catch (e) { } saveToken(null); Match.forget(); Meal.forget(); Med.forget(); Deco.forget(); Point.forget(); S.me = null; S.tab = 'home'; if (trying()) Try.who(false); if (to) return Intro.auth(to); sample ? Intro.render() : renderAuth(); },
  tab(t) { S.tab = t; render(); window.scrollTo(0, 0); },
  selPet(id) { if (!S.with.has(id)) S.with.clear(); else S.with.add(S.petId); S.petId = id; hideSnack(); render(); },
  goRec(k) { S.rec = k; S.tab = 'records'; render(); },
  hfilter(k) { S.hfilter = k; refresh(); },
  ddate(n) { S.ddate = addDays(S.ddate, n); refresh(); },
  ddateSet(v) { if (v) { S.ddate = v; refresh(); } },
  month(n) { const [y, m] = S.month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); S.month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; refresh(); },

  /* 반려동물 */
  petForm(id) {
    const p = id ? petById(id) : null;
    const species = p ? p.species : 'dog';
    openForm({
      title: p ? `${p.name} 정보 수정` : '반려동물 등록', init: p || { species: 'dog' }, submit: p ? '저장' : '등록하기',
      fields: [
        { k: 'photo', type: 'photo', label: '사진' },
        { k: 'name', label: '이름', req: true, ph: '예) 초코' },
        { k: 'species', type: 'select', label: '종류', options: [['dog', '🐶 강아지'], ['cat', '🐱 고양이']], half: true },
        { k: 'breed', label: '품종', list: Object.keys(BREEDS[species]), ph: '목록에서 고르거나 입력', half: true },
        { k: 'birthday', type: 'date', label: '생일 (추정 가능)', half: true },
        { k: 'gender', type: 'select', label: '성별', options: [['', '선택'], ['남아', '남아'], ['여아', '여아']], half: true },
        { k: 'neutered', type: 'select', label: '중성화', options: [['', '선택'], ['했음', '했음'], ['안 했음', '안 했음']], half: true },
        { k: 'reg_no', label: '동물등록번호', ph: '15자리', half: true },
        { k: 'allergies', type: 'textarea', label: '알레르기', ph: '예) 닭고기, 특정 약' },
        { k: 'diseases', type: 'textarea', label: '앓는 병·주의할 점', ph: '예) 슬개골 2기, 심장약 복용 중' },
        { k: 'vet_name', label: '다니는 동물병원', half: true },
        { k: 'vet_phone', type: 'tel', label: '병원 전화번호', half: true },
        { k: 'memo', type: 'textarea', label: '메모' }
      ],
      mount(form) {
        form.elements.species.onchange = () => {
          const dl = form.querySelector('#dl-breed');
          dl.innerHTML = Object.keys(BREEDS[form.elements.species.value]).map(o => `<option value="${esc(o)}">`).join('');
        };
      },
      async onSubmit(v) {
        const r = p ? await api('PUT', `pets/${p.id}`, v) : await api('POST', 'pets', v);
        await loadPets(); S.petId = r.id;
        toast(p ? '저장했어요' : `${r.name}(이)가 등록됐어요! 🎉`);
        render();
      },
      onDelete: p ? async () => {
        if (!confirm(`${p.name}의 모든 기록이 지워져요. 계속할까요?`)) return;
        await api('DELETE', `pets/${p.id}`); await loadPets(); render(); toast('삭제했어요');
      } : null
    });
  },

  /* 병원에 보여주기 */
  async shares() { // 공유 중이면 QR 부터 보여 준다
    const p = pet(); if (!p) return;
    try { S.shares = await api('GET', `shares?pet_id=${p.id}`); } catch (e) { return toast(e.message); }
    const on = S.shares.find(s => s.active);
    if (on) A.shareQr(on.id); else A.shareForm();
  },
  async shareList() {
    const p = pet(); if (!p) return;
    try { S.shares = await api('GET', `shares?pet_id=${p.id}`); } catch (e) { return toast(e.message); }
    const on = S.shares.filter(s => s.active), off = S.shares.filter(s => !s.active);
    const row = s => `<div class="item" style="align-items:flex-start"><div class="grow">
        <div class="t">${s.active ? stamp(s.expires) + '까지' : s.revoked ? '직접 끊음' : '기간 끝남'}</div>
        <div class="sub">${SHARE_ITEMS.filter(([k]) => s.items.includes(k)).map(([, l]) => esc(l.split(' (')[0])).join(', ')}</div>
        <div class="sub">${stamp(s.created)}${s.by_name ? ' · ' + esc(s.by_name) : ''}</div>
        ${s.views ? `<details class="sub"><summary style="cursor:pointer;color:var(--text)">👁 ${s.views}번 열람 · 마지막 ${stamp(s.seen[0])}</summary>${s.seen.map(stamp).join('<br>')}${s.views > s.seen.length ? '<br>…' : ''}</details>` : '<div class="sub">👁 아직 열어 보지 않았어요</div>'}</div>
      ${s.active ? `<div style="display:grid;gap:6px"><button class="btn sm" onclick="A.shareQr(${s.id})">QR 보기</button><button class="btn red sm" onclick="A.shareStop(${s.id})">끊기</button></div>` : ''}</div>`;
    sheet(`<h2>🏥 공유 목록<button type="button" data-x>✕</button></h2>
      <div class="f"><label>지금 공유 중</label>${on.length ? `<div class="list">${on.map(row).join('')}</div>` : '<div class="empty">공유 중인 링크가 없어요.</div>'}</div>
      <button class="btn block" onclick="A.shareForm()">＋ 새 QR 만들기</button>
      ${off.length ? `<div class="f" style="margin-top:16px"><label>끝난 공유</label><div class="list">${off.map(row).join('')}</div></div>` : ''}`);
  },
  shareForm() {
    const p = pet(); if (!p) return;
    sheet(`<h2>🏥 ${esc(p.name)} 기록 보여주기<button type="button" data-x>✕</button></h2>
      <p class="sub" style="margin-top:0">QR을 찍은 사람은 로그인 없이 아래에서 고른 기록을 볼 수 있어요. 고칠 수는 없고, 언제든 끊을 수 있어요.</p>
      <form novalidate><div class="f"><label>보여줄 항목</label>${SHARE_ITEMS.map(([k, l]) =>
      `<label class="cb" style="color:var(--text);padding:6px 0;margin:0"><input type="checkbox" name="items" value="${k}" ${k === 'daily' ? '' : 'checked'}> ${l}</label>`).join('')}
        <div class="hint">이름·사진·품종·생일·성별은 함께 보여요. 가족 정보, 지출, 앨범, 반려동물 메모는 보이지 않아요.</div></div>
      <div class="f"><label>기간</label><select name="hours">${SHARE_HOURS.map(([h, l]) => `<option value="${h}" ${h === 24 ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <button class="btn ghost block" type="button" data-pv style="margin-bottom:8px">👀 병원 화면 미리보기</button>
      <button class="btn block" type="submit">QR 만들기</button></form>
      ${(S.shares || []).some(s => s.pet_id === p.id) ? '<button class="btn gray block" style="margin-top:8px" onclick="A.shareList()">공유 목록·열람 기록</button>' : ''}`, el => {
      const f = el.querySelector('form'), btn = f.querySelector('[type=submit]'), pv = f.querySelector('[data-pv]');
      pv.onclick = async () => {
        const fd = new FormData(f); pv.disabled = true;
        await sharePreview(p.id, fd.getAll('items'), Date.now() / 1000 + fd.get('hours') * 3600, 'QR 만들기', () => f.requestSubmit());
        pv.disabled = false;
      };
      f.onsubmit = async e => {
        e.preventDefault();
        if (btn.disabled) return;
        const fd = new FormData(f); btn.disabled = true;
        try {
          const r = await api('POST', 'shares', { pet_id: p.id, items: fd.getAll('items'), hours: Number(fd.get('hours')) });
          S.shares = await api('GET', `shares?pet_id=${p.id}`);
          A.shareQr(r.id);
        } catch (err) { toast(err.message); btn.disabled = false; }
      };
    });
  },
  shareQr(id) {
    const s = S.shares.find(x => x.id === id); if (!s || !s.token) return;
    const url = new URL((trying() && Try.optional ? 'share?try#' : 'share#') + s.token, location.href).href;
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    sheet(`<h2>병원에서 이 QR을 찍어 주세요<button type="button" data-x>✕</button></h2>
      <div id="qrbox" style="max-width:260px;margin:0 auto">${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}</div>
      <div class="sub" style="text-align:center;margin:8px 0 14px;line-height:1.6"><b style="color:var(--text)">${esc((petById(s.pet_id) || {}).name)}</b> · ${stamp(s.expires)}까지<br>${SHARE_ITEMS.filter(([k]) => s.items.includes(k)).map(([, l]) => esc(l.split(' (')[0])).join(', ')}</div>
      ${location.hostname.startsWith('gf-pv-') ? '<div class="tag red" style="display:block;border-radius:12px;padding:10px;margin-bottom:12px;line-height:1.5">지금은 나만 열 수 있는 미리보기 주소예요. 병원에서는 열리지 않아요. 다른 휴대폰으로 찍어 보려면 체험판(${esc(new URL(SITE).host)})에서 QR을 만들어 주세요. 체험판 QR은 샘플 기록을 보여 줘요.</div>' : ''}
      <button class="btn block" style="margin-bottom:12px" onclick="A.sharePreview(${s.id})">👀 병원 화면 미리보기</button>
      <div class="f"><input id="shareurl" readonly value="${esc(url)}" onfocus="this.select()"></div>
      <div class="f2"><button class="btn ghost" onclick="A.shareCopy()">링크 복사</button><button class="btn ghost" onclick="A.shareForm()">새 QR 만들기</button></div>
      <button class="btn gray block" style="margin-top:10px" onclick="A.shareList()">공유 목록·열람 기록</button>`);
  },
  sharePreview(id) {
    const s = S.shares.find(x => x.id === id); if (!s) return;
    return sharePreview(s.pet_id, s.items, s.expires, 'QR 보기');
  },
  async shareCopy() {
    const t = $('#shareurl');
    try { await navigator.clipboard.writeText(t.value); toast('링크를 복사했어요'); }
    catch (e) { t.focus(); t.select(); toast(document.execCommand('copy') ? '링크를 복사했어요' : '링크를 길게 눌러 복사해 주세요'); }
  },
  async shareStop(id) {
    if (!confirm('이 공유를 끊을까요? 병원에서 더 이상 열 수 없어요.')) return;
    try { await api('DELETE', `shares/${id}`); toast('공유를 끊었어요'); A.shareList(); } catch (e) { toast(e.message); }
  },

  /* 건강 */
  async healthForm(id, preset) {
    const p = pet(); if (!p) return toast('먼저 반려동물을 등록해 주세요');
    let rec = null;
    if (id) { rec = (await api('GET', `t/health?pet_id=${p.id}`)).find(h => h.id === id); if (!rec) { const all = await api('GET', 't/health'); rec = all.find(h => h.id === id); } }
    const forPet = rec ? petById(rec.pet_id) : p;
    const init = rec || preset || { type: 'vaccine', date: today(), next_date: addDays(today(), HEALTH_NEXT.vaccine) };
    openForm({
      title: rec ? '건강 기록 수정' : `${forPet.name} 건강 기록`, init,
      fields: [
        { k: 'type', type: 'select', label: '종류', options: Object.entries(HEALTH_TYPES).map(([k, [e, l]]) => [k, `${e} ${l}`]), half: true },
        { k: 'title', label: '내용', list: VACCINES[forPet.species] || VACCINES.dog, ph: '예) 종합백신 3차', half: true },
        { k: 'date', type: 'date', label: '날짜', req: true, half: true },
        { k: 'next_date', type: 'date', label: '다음 예정일', half: true, hint: '' },
        { k: 'hospital', label: '병원', def: forPet.vet_name || '', half: true },
        { k: 'cost', type: 'number', label: '비용(원)', half: true },
        ...(rec ? [] : [{ k: 'to_exp', type: 'checkbox', text: '비용을 가계부에도 기록하기', def: 1 }]),
        { k: 'memo', type: 'textarea', label: '메모', ph: '증상, 처방약, 수의사 소견 등' }
      ],
      mount(form) {
        const hint = form.querySelector('[data-f=next_date]');
        const h = document.createElement('div'); h.className = 'hint'; hint.appendChild(h);
        const sug = () => {
          const n = HEALTH_NEXT[form.elements.type.value];
          h.textContent = n ? `보통 ${n >= 365 ? '1년' : n >= 90 ? '3개월' : '1달'} 뒤 · 비우면 일정에 안 나와요` : '필요하면 적어 주세요';
          if (!rec && n && form.elements.date.value) form.elements.next_date.value = addDays(form.elements.date.value, n);
          if (!rec && !n) form.elements.next_date.value = '';
        };
        form.elements.type.onchange = sug; form.elements.date.onchange = sug; sug();
        if (preset) form.elements.next_date.value = preset.next_date || form.elements.next_date.value;
      },
      async onSubmit(v) {
        const toExp = v.to_exp; delete v.to_exp;
        if (rec) await api('PUT', `t/health/${rec.id}`, v);
        else {
          await api('POST', 't/health', { ...v, pet_id: forPet.id });
          if (toExp && v.cost > 0) await api('POST', 't/expenses', { pet_id: forPet.id, date: v.date, category: 'hospital', amount: v.cost, memo: `${HEALTH_TYPES[v.type][1]} ${v.title || ''}`.trim() });
        }
        toast('기록했어요 ✅'); refresh();
      },
      onDelete: rec ? async () => { await api('DELETE', `t/health/${rec.id}`); refresh(); } : null
    });
  },
  async healthDone(id) {
    const all = await api('GET', 't/health'); const h = all.find(x => x.id === id); if (!h) return;
    S.petId = h.pet_id;
    const n = HEALTH_NEXT[h.type];
    A.healthForm(null, { type: h.type, title: h.title, date: today(), hospital: h.hospital, next_date: n ? addDays(today(), n) : '' });
  },

  /* 간편 기록 */
  withPet(id) {
    if (id === S.petId) return toast('지금 보고 있는 아이예요. 다른 아이를 눌러 함께 기록하세요');
    S.with.has(id) ? S.with.delete(id) : S.with.add(id); refresh();
  },
  async quick(kind) {
    if (S.busy) return;
    const date = S.tab === 'records' ? S.ddate : today(), [e, l] = DAILY[kind];
    let who = targets();
    if (kind === 'walk' && who.length > 1) who = who.filter(p => p.id === S.petId || p.species !== 'cat' || routineOf(p).walk);
    const ids = [], time = date === today() ? nowTime() : '';
    S.busy = true;
    try {
      for (const p of who) {
        const v = (routineOf(p)[kind] || {}).v ?? null;
        const r = await api('POST', 't/daily', { pet_id: p.id, date, time, kind, src: 'tap', memo: '', ...(kind === 'poop' ? { value: '정상' } : { value: v, level: 'normal' }) });
        ids.push(r.id);
      }
    } catch (err) { toast(err.message); }
    S.busy = false;
    if (!ids.length) return;
    await refresh();
    const names = who.slice(0, ids.length).map(p => p.name).join('·');
    const undo = ['되돌리기', async () => { for (const i of ids) await api('DELETE', `t/daily/${i}`); await refresh(); toast('되돌렸어요'); }];
    const fix = v => [kind === 'poop' ? v : LV_TEXT[kind][v], async () => {
      for (const i of ids) await api('PUT', `t/daily/${i}`, kind === 'poop' ? { value: v } : { level: v, value: null });
      await refresh();
      snack(`${e} ${names} 「${dailyText({ kind, ...(kind === 'poop' ? { value: v } : { level: v }) })}」 기록으로 바꿨어요`, [undo]);
    }];
    // 가족이 방금 이미 밥을 줬다면 알려 준다
    const min = t => t.split(':')[0] * 60 + Number(t.split(':')[1]);
    const near = kind === 'food' && time ? (S.dailyCache || []).find(d => d.kind === 'food' && d.date === date && d.time && !ids.includes(d.id) && Math.abs(min(d.time) - min(time)) < 60) : null;
    snack(`${e} ${names} ${l} 기록했어요${near ? `. ${near.time}에도 ${near.by_name || '가족'} 님이 기록했어요!` : ''}`,
      [...QUICK_FIX[kind].map(fix), ...(ids.length === 1 && kind !== 'poop' ? [['양 입력', () => A.dailyForm(kind, ids[0])]] : []), undo]);
  },
  async checkSame(date, btn) {
    if (S.busy) return;
    S.busy = true; btn.disabled = true;
    const who = targets();
    try {
      const r = await api('POST', 'checkin', { pet_ids: who.map(p => p.id), date, time: nowTime(), same: true });
      await refresh();
      const names = r.done.map(i => petById(i)?.name).join('·');
      if (!names) toast('이미 가족이 확인했어요');
      else snack(`✅ ${names} 확인했어요`, [['되돌리기', async () => {
        for (const i of r.done) await api('DELETE', `checkin?pet_id=${i}&date=${date}`);
        await refresh(); toast('되돌렸어요');
      }]]);
    } catch (e) { toast(e.message); btn.disabled = false; }
    S.busy = false;
  },
  checkForm(date) {
    const p = pet(); if (!p) return;
    const check = (S.checkCache || [])[0], signs = check ? (check.signs || '').split(',') : [];
    const list = (S.dailyCache || []).filter(d => d.date === date);
    const cur = k => { const b = list.filter(d => d.kind === k && isBad(d)).sort((a, b) => (b.src === 'check') - (a.src === 'check'))[0]; return b ? (k === 'poop' ? b.value : b.level) : k === 'poop' ? '정상' : 'normal'; };
    const opt = (type, name, v, l, on) => `<label class="opt"><input type="${type}" name="${name}" value="${v}" ${on ? 'checked' : ''}><span>${l}</span></label>`;
    const pick = (k, order) => `<div class="f"><label>${DAILY[k][0]} ${DAILY[k][1]}</label><div class="opts">${order.map(v => opt('radio', 'lv_' + k, v, v === 'skip' ? '못 봤어요' : k === 'poop' ? v : LV_TEXT[k][v], v === cur(k))).join('')}</div></div>`;
    const walk = p.species !== 'cat' || routineOf(p).walk || list.some(d => d.kind === 'walk');
    const poops = ['정상', '묽음', '설사', '변비', '혈변', ...(cur('poop') === '구토' ? ['구토'] : []), 'skip'];
    const pee = signs.includes('urine_more') ? 'urine_more' : signs.includes('urine_less') ? 'urine_less' : '';
    sheet(`<h2>${esc(p.name)}, ${date === today() ? '오늘' : md(date)} 어땠나요?<button type="button" data-x>✕</button></h2>
      <p class="sub" style="margin-top:0">달랐던 것만 고르세요. 나머지는 평소대로 저장돼요.</p>
      <form novalidate>
      <div class="f urgentbox"><label>🚨 하나라도 있으면 바로 병원으로</label><div class="opts">${URGENT.map(k => opt('checkbox', 'signs', k, SIGN_TEXT[k], signs.includes(k))).join('')}</div>
        <div data-call hidden><p>지켜보지 말고 지금 바로 전화하세요. 기록은 나중에 해도 돼요.</p>${vetCall(p)}</div></div>
      <div class="f"><label>증상</label><div class="opts">${['energy', 'vomit', 'cough', 'limp', 'itch'].map(k => opt('checkbox', 'signs', k, SIGN_TEXT[k], signs.includes(k))).join('')}</div></div>
      ${pick('food', ['normal', 'less', 'none', 'more'])}${pick('water', ['normal', 'less', 'none', 'more'])}
      ${pick('poop', poops)}
      <div class="f"><label>🚽 소변</label><div class="opts">${[['', '평소만큼'], ['urine_less', '적음'], ['urine_more', '많음']].map(([v, l]) => opt('radio', 'pee', v, l, v === pee)).join('')}</div></div>
      ${walk ? pick('walk', ['normal', 'less', 'none', 'more']) : ''}
      <div class="f"><label>메모</label><input name="memo" maxlength="500" value="${esc(check ? check.memo : '')}" placeholder="예) 산책 뒤 왼쪽 뒷다리를 들었어요"></div>
      <button class="btn block" type="submit">저장</button>
      ${check ? '<button type="button" class="btn gray block" data-cancel style="margin-top:8px">이날 확인 취소</button>' : ''}</form>`, el => {
      const f = el.querySelector('form'), btn = f.querySelector('[type=submit]'), call = el.querySelector('[data-call]');
      const hot = () => [...f.querySelectorAll('[name=signs]:checked')].some(i => URGENT.includes(i.value));
      const sync = () => { call.hidden = !hot(); }; f.onchange = sync; sync();
      f.onsubmit = async e => {
        e.preventDefault(); btn.disabled = true;
        const fd = new FormData(f), levels = {};
        for (const k of Object.keys(DAILY)) if (fd.get('lv_' + k)) levels[k] = fd.get('lv_' + k);
        try {
          await api('POST', 'checkin', { pet_ids: [p.id], date, time: nowTime(), signs: [...fd.getAll('signs'), fd.get('pee')].filter(Boolean), levels, memo: fd.get('memo') });
          const h = hot(); closeSheet(); await refresh();
          if (h && date === today()) { S.tab === 'home' ? window.scrollTo(0, 0) : A.tab('home'); toast('지금 바로 동물병원에 전화하세요'); } else toast('저장했어요');
        } catch (err) { toast(err.message); btn.disabled = false; }
      };
      const x = el.querySelector('[data-cancel]');
      if (x) x.onclick = async () => {
        x.disabled = true;
        try { await api('DELETE', `checkin?pet_id=${p.id}&date=${date}`); closeSheet(); await refresh(); toast('확인을 취소했어요'); } catch (e) { toast(e.message); x.disabled = false; }
      };
    });
  },
  routineForm() {
    const p = pet(); if (!p) return;
    const r = routineOf(p), first = !p.routine, init = {};
    const walk = p.species !== 'cat' || r.walk;
    for (const [k, n] of [['food', 2], ['walk', 1], ['poop', 2], ['water', 1]]) { init[k + '_n'] = r[k] ? r[k].n : first ? n : ''; init[k + '_v'] = r[k]?.v ?? ''; }
    const two = (k, a, b, ph) => [{ k: k + '_n', type: 'number', label: a, half: true }, { k: k + '_v', type: 'number', label: b, ph, half: true }];
    openForm({
      title: `${p.name}의 평소 루틴`, init,
      fields: [...two('food', '🍚 밥 하루 몇 번', '한 번에 (g)', '몰라도 돼요'), ...two('water', '💧 물 하루 몇 번', '한 번에 (ml)', '몰라도 돼요'),
        ...(walk ? two('walk', '🦮 산책 하루 몇 번', '한 번에 (분)', '몰라도 돼요') : []),
        { k: 'poop_n', type: 'number', label: '💩 배변 하루 몇 번', hint: '횟수를 비우면 「평소대로」를 눌러도 그 항목은 채우지 않아요. 언제든 바꿀 수 있어요.' }],
      async onSubmit(v) {
        const out = {};
        for (const k of Object.keys(DAILY)) {
          const n = v[k + '_n'], a = v[k + '_v'];
          if (n === null || n === undefined || n === 0) continue;
          if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error(`${DAILY[k][1]} 횟수는 1~10번으로 적어 주세요`);
          if (a < 0) throw new Error(`${DAILY[k][1]} 양을 다시 확인해 주세요`);
          out[k] = { n, v: a || null };
        }
        await api('PUT', `pets/${p.id}`, { routine: JSON.stringify(out) });
        await loadPets(); toast('루틴을 저장했어요'); refresh();
      }
    });
  },

  /* 일상 */
  dailyForm(kind, id) {
    const p = pet(); if (!p) return;
    const rec = id ? (S.dailyCache || []).find(d => d.id === id) : null;
    const [e, l, unit] = DAILY[kind];
    const date = S.tab === 'records' && S.rec === 'daily' ? S.ddate : today();
    openForm({
      title: `${e} ${p.name} ${l} 기록`, init: rec || { date, time: nowTime(), value: kind === 'poop' ? '정상' : '' },
      fields: [
        kind === 'poop' ? { k: 'value', type: 'select', label: '상태', options: POOP.map(x => [x, x]) }
          : { k: 'value', type: 'number', label: `${l} (${unit})`, ph: kind === 'food' ? '예) 80' : kind === 'walk' ? '예) 30' : '예) 200', half: true },
        ...(kind === 'poop' ? [] : [{ k: 'level', type: 'select', label: '평소와 비교', options: [['', '고르지 않음'], ...Object.entries(LV_TEXT[kind])], half: true }]),
        { k: 'date', type: 'date', label: '날짜', half: true },
        { k: 'time', type: 'time', label: '시간', half: true },
        { k: 'memo', label: '메모', ph: kind === 'food' ? '사료 이름, 남긴 양 등' : '' }
      ],
      async onSubmit(v) {
        v.kind = kind;
        if (kind !== 'poop') {
          if (v.value === null && !v.level) throw new Error('양을 적거나 「평소와 비교」를 골라 주세요');
          // 직접 잰 양과 루틴으로 채운 양을 구분한다
          v.src = rec && rec.src && v.value === (rec.value === null || rec.value === '' ? null : Number(rec.value)) ? 'tap' : null;
        } else if (rec) v.src = rec.src ? 'tap' : null;
        if (rec) await api('PUT', `t/daily/${rec.id}`, v); else await api('POST', 't/daily', { ...v, pet_id: p.id });
        toast(`${l} 기록 완료!`); refresh();
      },
      onDelete: rec ? async () => { await api('DELETE', `t/daily/${rec.id}`); refresh(); } : null
    });
  },

  /* 몸무게 */
  async weightForm(id) {
    const p = pet(); if (!p) return;
    const rec = id ? (await api('GET', `t/weights?pet_id=${p.id}`)).find(w => w.id === id) : null;
    openForm({
      title: `⚖️ ${p.name} 몸무게`, init: rec || { date: today() },
      fields: [{ k: 'kg', type: 'number', label: '몸무게 (kg)', req: true, ph: '예) 4.35', half: true }, { k: 'date', type: 'date', label: '날짜', half: true }, { k: 'memo', label: '메모' }],
      async onSubmit(v) { if (rec) await api('PUT', `t/weights/${rec.id}`, v); else await api('POST', 't/weights', { ...v, pet_id: p.id }); toast('저장했어요'); refresh(); },
      onDelete: rec ? async () => { await api('DELETE', `t/weights/${rec.id}`); refresh(); } : null
    });
  },

  /* 앨범 */
  albumForm(id) {
    const p = pet(); if (!p) return;
    const rec = id ? S.album.find(a => a.id === id) : null;
    openForm({
      title: rec ? '앨범 수정' : `📷 ${p.name} 앨범·일기`, init: rec || { date: today() },
      fields: [{ k: 'photo', type: 'photo', label: '사진' }, { k: 'date', type: 'date', label: '날짜' }, { k: 'text', type: 'textarea', label: '일기', ph: '오늘 있었던 일을 적어 보세요' }],
      async onSubmit(v) {
        if (!v.photo && !v.text) throw new Error('사진이나 일기를 넣어 주세요');
        if (rec) await api('PUT', `t/album/${rec.id}`, v); else await api('POST', 't/album', { ...v, pet_id: p.id });
        toast('저장했어요'); refresh();
      },
      onDelete: rec ? async () => { await api('DELETE', `t/album/${rec.id}`); refresh(); } : null
    });
  },
  viewAlbum(id) {
    const a = S.album.find(x => x.id === id); if (!a) return;
    const v = document.createElement('div'); v.className = 'viewer';
    v.innerHTML = `${a.photo ? `<img src="${esc(a.photo)}">` : ''}<div class="vt"><b>${esc(a.date || '')}</b><br>${esc(a.text || '')}</div>
      <div class="va">${a.photo ? '<button class="btn sm" data-a="deco">🎨 꾸미기</button>' : ''}<button class="btn sm" data-a="post">🏆 자랑하기 ${Point.tag('post', 'left')}</button><button class="btn gray sm" data-a="edit">수정</button><button class="btn gray sm" data-a="close">닫기</button></div>`;
    v.onclick = e => {
      const act = e.target.dataset.a;
      if (e.target === v || act === 'close') v.remove();
      if (act === 'edit') { v.remove(); A.albumForm(id); }
      if (act === 'deco') { v.remove(); Deco.open('photo', a.photo); }
      if (act === 'post') { v.remove(); A.postForm({ photo: a.photo, text: a.text }); }
    };
    document.body.appendChild(v);
  },

  /* 일정 */
  schedForm(id) {
    if (!S.pets.length) return toast('먼저 반려동물을 등록해 주세요');
    const rec = id ? (S.schCache || []).find(s => s.id === id) : null;
    openForm({
      title: rec ? '일정 수정' : '📅 일정 추가', init: rec || { pet_id: S.petId, date: today(), kind: 'health', repeat_days: 0 },
      fields: [
        { k: 'pet_id', type: 'select', label: '반려동물', options: petOpts(false) },
        { k: 'title', label: '할 일', req: true, ph: '예) 심장사상충 약 먹이기', list: ['심장사상충 약', '외부 구충제', '종합백신', '미용', '목욕', '발톱 깎기', '양치', '건강검진', '약 먹이기'] },
        { k: 'kind', type: 'select', label: '분류', options: Object.entries(SCHED_KINDS).map(([k, [e, l]]) => [k, `${e} ${l}`]), half: true },
        { k: 'repeat_days', type: 'select', label: '반복', options: REPEATS, half: true },
        { k: 'date', type: 'date', label: '날짜', req: true, half: true },
        { k: 'time', type: 'time', label: '시간 (알림)', half: true },
        { k: 'memo', label: '메모' }
      ],
      async onSubmit(v) {
        v.pet_id = Number(v.pet_id); v.repeat_days = Number(v.repeat_days);
        if (rec) await api('PUT', `t/schedules/${rec.id}`, v); else await api('POST', 't/schedules', { ...v, done: 0 });
        toast('일정을 저장했어요 📅'); refresh();
      },
      onDelete: rec ? async () => { await api('DELETE', `t/schedules/${rec.id}`); refresh(); } : null
    });
  },
  async doneSched(id) {
    const all = await api('GET', 't/schedules'); const s = all.find(x => x.id === id); if (!s) return;
    await api('PUT', `t/schedules/${id}`, { done: 1 });
    const r = Number(s.repeat_days) || 0;
    if (r > 0) {
      await api('POST', 't/schedules', { pet_id: s.pet_id, title: s.title, kind: s.kind, date: addDays(s.date, r), time: s.time, repeat_days: r, done: 0, memo: s.memo });
      toast(`완료! 다음 일정은 ${md(addDays(s.date, r))}이에요`);
    } else toast('완료했어요 👏');
    refresh();
  },
  async undoSched(id) { await api('PUT', `t/schedules/${id}`, { done: 0 }); refresh(); },
  async askNotify() {
    try { const r = await Notification.requestPermission(); toast(r === 'granted' ? '알림을 켰어요 🔔' : '알림이 허용되지 않았어요 (브라우저 설정에서 바꿀 수 있어요)'); }
    catch (e) { toast('이 화면에서는 알림을 켤 수 없어요'); }
    refresh(); notifyCheck(true);
  },

  /* 가계부 */
  expForm(id) {
    const rec = id ? (S.expCache || []).find(x => x.id === id) : null;
    openForm({
      title: rec ? '지출 수정' : '💰 지출 기록', init: rec || { date: today(), category: 'food', pet_id: S.petId || '' },
      fields: [
        { k: 'category', type: 'select', label: '분류', options: Object.entries(EXP_CATS).map(([k, [e, l]]) => [k, `${e} ${l}`]), half: true },
        { k: 'amount', type: 'number', label: '금액(원)', req: true, ph: '예) 35000', half: true },
        { k: 'date', type: 'date', label: '날짜', half: true },
        { k: 'pet_id', type: 'select', label: '누구 것?', options: petOpts(true), half: true },
        { k: 'memo', label: '내용', ph: '예) 로얄캐닌 2kg' }
      ],
      async onSubmit(v) {
        v.pet_id = v.pet_id ? Number(v.pet_id) : null;
        if (rec) await api('PUT', `t/expenses/${rec.id}`, v); else await api('POST', 't/expenses', v);
        S.month = (v.date || today()).slice(0, 7); toast('저장했어요'); refresh();
      },
      onDelete: rec ? async () => { await api('DELETE', `t/expenses/${rec.id}`); refresh(); } : null
    });
  },

  /* 자랑하기 */
  postForm(preset) {
    if (!S.pets.length) return toast('먼저 반려동물을 등록해 주세요');
    openForm({
      title: '🏆 우리 아이 자랑하기', submit: '올리기', init: { pet_id: S.petId, ...(preset || {}) },
      fields: [
        { k: 'pet_id', type: 'select', label: '누구를 자랑할까요?', options: petOpts(false) },
        { k: 'photo', type: 'photo', label: '사진' },
        { k: 'text', type: 'textarea', label: '자랑 한마디', ph: '예) 오늘 처음으로 "앉아" 성공했어요!' }
      ],
      async onSubmit(v) {
        v.pet_id = Number(v.pet_id);
        await api('POST', 'feed', v);
        toast('자랑 글을 올렸어요 🎉'); S.tab = 'feed'; render();
      }
    });
  },
  async like(id, onlyOn) {
    const x = S.feed.find(p => p.id === id); if (!x || (onlyOn && x.liked)) return;
    try { await api('POST', `feed/${id}/like`); x.liked = x.liked ? 0 : 1; x.likes += x.liked ? 1 : -1; drawFeed(); } catch (e) { toast(e.message); }
  },
  focusCmt(id) { const i = $('#cmt-' + id); i && i.focus(); },
  async comment(e, id) {
    e.preventDefault();
    const i = $('#cmt-' + id), t = i.value.trim(); if (!t) return;
    try { await api('POST', `feed/${id}/comments`, { text: t }); S.feed = await api('GET', 'feed'); drawFeed(); } catch (err) { toast(err.message); }
  },
  async delCmt(id) { if (!confirm('댓글을 지울까요?')) return; await api('DELETE', `comments/${id}`); S.feed = await api('GET', 'feed'); drawFeed(); },
  async delPost(id) { if (!confirm('이 글을 지울까요?')) return; await api('DELETE', `feed/${id}`); S.feed = S.feed.filter(p => p.id !== id); drawFeed(); },

  /* Supabase */
  supaForm() {
    const link = (p, t) => `<a href="https://supabase.com/dashboard${p}" target="_blank" rel="noopener" style="color:inherit;font-weight:700;text-decoration:underline">${t}</a>`;
    sheet(`<h2>Supabase 연결<button type="button" data-x>✕</button></h2>
      <div class="f"><label>1. 프로젝트 만들기</label><div class="sub">${link('', 'Supabase')}에서 새 프로젝트를 만들어요. 지역은 Seoul이 가까워요.</div></div>
      <div class="f"><label>2. 표 만들기</label><div class="sub" style="margin-bottom:8px">아래 SQL을 복사해 ${link('/project/_/sql/new', 'SQL Editor')}에 붙여 넣고 Run을 눌러요.</div>
        <textarea id="supasql" readonly rows="3" style="font-size:12px" onfocus="this.select()">${esc(S.supa.sql)}</textarea>
        <button type="button" class="btn ghost sm" style="margin-top:8px" onclick="A.supaCopy()">SQL 복사</button></div>
      <form id="supaf" novalidate><div class="f"><label>3. 프로젝트 주소</label><input name="url" autocapitalize="off" autocomplete="off" placeholder="https://….supabase.co"></div>
      <div class="f"><label>4. 비밀 키 (Secret key)</label><input name="key" type="password" autocomplete="off" placeholder="sb_secret_…">
        <div class="hint">${link('/project/_/settings/api-keys', 'API Keys')} 화면에 있어요. 이 키는 앱 서버에만 저장돼요. 채팅이나 다른 사람에게 보내지 마세요.</div></div>
      <button class="btn block" type="submit">연결하고 기록 옮기기</button></form>`, el => {
      const f = el.querySelector('form'), btn = f.querySelector('[type=submit]');
      const send = async use => {
        btn.disabled = true; btn.textContent = '연결하는 중…';
        try {
          const r = await api('POST', 'supabase', { url: f.elements.url.value, key: f.elements.key.value, use_existing: use });
          if (r.has_data) {
            if (confirm(`이 Supabase에는 이미 회원 ${r.has_data}명의 기록이 있어요. 그 기록을 불러와 쓸까요?\n지금 앱에 있는 기록은 합쳐지지 않고, 다시 로그인해야 해요.`)) return await send(true);
          } else {
            closeSheet();
            if (r.relogin) { saveToken(null); S.me = null; S.tab = 'home'; renderAuth(); } else refresh();
            return toast(r.relogin ? '연결했어요. 다시 로그인해 주세요' : 'Supabase로 모두 옮겼어요 🎉');
          }
        } catch (e) { toast(e.message); }
        btn.disabled = false; btn.textContent = '연결하고 기록 옮기기';
      };
      f.onsubmit = e => { e.preventDefault(); send(false); };
    });
  },
  async supaCopy() {
    const t = $('#supasql');
    try { await navigator.clipboard.writeText(t.value); toast('SQL을 복사했어요'); }
    catch (e) { t.focus(); t.select(); toast(document.execCommand('copy') ? 'SQL을 복사했어요' : '글을 길게 눌러 복사해 주세요'); }
  },

  /* 가족 */
  familyName() {
    openForm({
      title: '가족 이름 바꾸기', init: { name: S.me.family?.name }, fields: [{ k: 'name', label: '가족 이름', req: true }],
      async onSubmit(v) { await api('PUT', 'family', v); toast('바꿨어요'); refresh(); }
    });
  },
  async copyCode() {
    const c = S.me.family?.code || '';
    try { await navigator.clipboard.writeText(c); toast('코드를 복사했어요: ' + c); } catch (e) { toast('코드: ' + c); }
  },
  async joinFamily() {
    const code = $('#joincode').value.trim(); if (!code) return toast('코드를 입력해 주세요');
    if (!confirm('이 가족으로 옮길까요? 지금 가족의 반려동물은 더 이상 보이지 않아요.')) return;
    try { await api('POST', 'family/join', { code }); await loadPets(); S.tab = 'home'; render(); toast('가족에 참여했어요 👨‍👩‍👧'); } catch (e) { toast(e.message); }
  }
};
window.A = A;

/* 원터치 단추: 짧게 누르면 바로 기록, 길게 누르면 직접 입력 */
(() => {
  let timer, long = false, x0 = 0, y0 = 0;
  const stop = () => clearTimeout(timer), at = e => e.target.closest && e.target.closest('[data-quick]');
  document.addEventListener('pointerdown', e => {
    stop(); long = false;
    const b = at(e); if (!b || e.button) return;
    x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => { long = true; hideSnack(); A.dailyForm(b.dataset.quick); }, 500);
  });
  document.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
  document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop);
  document.addEventListener('contextmenu', e => { if (at(e)) e.preventDefault(); });
  document.addEventListener('click', e => { const b = at(e); if (b && !long) A.quick(b.dataset.quick); if (b) long = false; });
})();

boot();
