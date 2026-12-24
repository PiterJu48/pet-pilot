'use strict';
/* 약 먹이기. 홈·일정에 놓는 「오늘 약」 카드와, 주소 끝 #meds 로 여닫는 관리 화면.
   두 번 주기는 서버(server.py give)가 막고, 여기서는 되묻기만 한다. $·esc·S·api·sheet·openForm 등은 app.js 의 것을 쓴다. */
(() => {
  const HASH = '#meds', UNITS = ['정', '캡슐', '포', 'ml', '방울', '번', '개'];
  const EVERY = [[1, '매일'], [2, '이틀에 한 번'], [3, '3일에 한 번'], [7, '일주일에 한 번'], [14, '2주에 한 번'], [30, '30일에 한 번'], [90, '90일에 한 번']];
  const TIMES = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '14:00', '20:00'], 4: ['07:00', '12:00', '17:00', '22:00'] };
  const REASONS = ['깜빡했어요', '안 먹으려 해요', '토했어요', '병원에서 쉬라고 했어요', '다른 이유'];
  const M = { pid: null, date: null, pushed: false, busy: false, seen: 0 };
  let DB = { meds: [], doses: [] };
  const root = () => document.getElementById('med-root');

  /* ---------- 계산 ---------- */
  const num = v => String(Math.round(v * 100) / 100);
  const amount = m => m.per === .5 && m.unit === '정' ? '반 알(0.5정)' : num(m.per) + m.unit;
  const timesOf = m => (m.times || '').split(',').filter(Boolean);
  const mins = t => t.slice(0, 2) * 60 + Number(t.slice(3));
  const between = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
  const active = m => !m.stopped && (!m.end_date || m.end_date >= today());
  const planned = (m, d) => !m.stopped && d >= m.start_date && (!m.end_date || d <= m.end_date) && between(m.start_date, d) % m.every_days === 0;
  const agoText = n => n < 60 ? `${n}분` : `${Math.floor(n / 60)}시간${n < 180 && n % 60 ? ` ${n % 60}분` : ''}`;
  const since = s => Math.floor((Date.now() - new Date(s.replace(' ', 'T'))) / 60000);

  /* 그날의 칸: 예정된 약 + 예정에 없지만 기록이 남은 약 */
  function slots(m, d) {
    const got = DB.doses.filter(x => x.med_id === m.id && x.date === d), ts = timesOf(m), out = [];
    if (ts.length && planned(m, d)) ts.forEach((due, i) => out.push({ m, d, slot: String(i), due, dose: got.find(x => x.slot === String(i)) }));
    got.filter(x => !out.some(o => o.dose === x)).forEach(x => out.push({ m, d, slot: x.slot, due: x.due || x.given.slice(11), dose: x }));
    return out;
  }
  const byDue = (a, b) => a.due.localeCompare(b.due);
  const daySlots = (pid, d) => DB.meds.filter(m => m.pet_id === pid).flatMap(m => slots(m, d)).sort(byDue);
  /* 기록을 시작한 날부터, 시간이 지난 칸만 센다 */
  const counted = (m, d) => slots(m, d).filter(x => x.dose || (d >= m.since && (d < today() || (d === today() && x.due <= nowTime()))));
  const missed = (pid, d) => DB.meds.filter(m => m.pet_id === pid).flatMap(m => counted(m, d)).filter(x => !x.dose);

  function supply(m) {
    if (m.stock === null || m.stock === undefined) return null;
    const left = Math.floor(m.stock / m.per + 1e-9), n = timesOf(m).length;
    let need = Infinity;
    if (n && m.end_date) { need = 0; for (let d = today(); d <= m.end_date; d = addDays(d, 1)) need += slots(m, d).filter(x => !x.dose).length; }
    const days = n ? Math.floor(left * m.every_days / n) : null;
    const low = left < need && (!n ? left <= 3 : m.every_days >= 14 ? left <= 1 : days <= 5);
    return { low, text: left < 1 ? '남은 약이 없어요' : `남은 약 ${num(m.stock)}${m.unit} · ${left >= need ? '끝까지 먹일 수 있어요' : n && m.every_days < 14 ? (days ? `${days}일치` : '하루치가 안 돼요') : `${left}번 줄 수 있어요`}` };
  }
  function plan(m) {
    const ts = timesOf(m);
    return [amount(m), ts.length ? `${(EVERY.find(e => e[0] === m.every_days) || [0, `${m.every_days}일에 한 번`])[1]} ${ts.join(', ')}` : `필요할 때만${m.gap_hours ? ` (${num(m.gap_hours)}시간 간격)` : ''}`].join(' · ');
  }

  /* ---------- 불러오기 ---------- */
  async function load() {
    const early = addDays(today(), -13), from = M.date && M.date < early ? M.date : early;
    DB = await api('GET', `meds?from=${from}&to=${addDays(today(), 1)}`);
    M.seen = Date.now();
  }
  async function after() { // 관리 화면과 그 아래 홈·일정을 함께 새로 그린다
    await load(); draw();
    if (S.tab === 'home' || S.tab === 'schedule') await refresh();
  }

  /* ---------- 조각 ---------- */
  function row(x, future) {
    const { m, d, slot, due, dose } = x, now = d === today(), late = !dose && now ? mins(nowTime()) - mins(due) : 0;
    const name = `<b>${esc(m.name)}</b> <span class="sub">${esc(amount(m))}</span>`;
    if (dose) {
      const ok = dose.status === 'given', other = ok && dose.given.slice(0, 10) !== d ? md(dose.given.slice(0, 10)) + ' ' : '';
      return `<button class="med-row done" onclick="Med.edit(${dose.id})"><span class="med-t">${esc(due)}</span><span class="grow">${name}
        <span class="med-s ${ok ? 'ok' : 'no'}">${ok ? `✓ ${other}${esc(dose.given.slice(11))}에 ${esc(dose.by_name || '가족')} 님이 줬어요` : `건너뜀 · ${esc(dose.by_name || '가족')} 님`}${dose.memo ? ' · ' + esc(dose.memo) : ''}</span></span><span class="sub">고치기</span></button>`;
    }
    const args = `${m.id},'${slot}','${d}'`;
    return `<div class="med-row"><span class="med-t">${esc(due)}</span><div class="grow">${name}${m.memo ? `<span class="med-s">${esc(m.memo)}</span>` : ''}
      ${late >= 30 ? `<span class="med-s no">${agoText(late)} 지났는데 기록이 없어요</span>` : !now && !future ? '<span class="med-s no">기록이 없어요</span>' : ''}</div>
      ${future ? '' : `<button class="btn gray sm" onclick="Med.skip(${args})">건너뜀</button><button class="btn sm" onclick="Med.give(${args})">줬어요</button>`}</div>`;
  }
  function asNeeded(m, d) {
    const ago = m.last ? since(m.last) : null, wait = m.gap_hours && ago !== null ? m.gap_hours * 60 - ago : 0;
    return `<div class="med-row"><span class="med-t">필요<br>할 때</span><div class="grow"><b>${esc(m.name)}</b> <span class="sub">${esc(amount(m))}</span>${m.memo ? `<span class="med-s">${esc(m.memo)}</span>` : ''}
      <span class="med-s ${wait > 0 ? 'no' : ''}">${m.last && ago >= 0 ? `마지막 ${ago < 1440 ? agoText(ago) + ' 전' : esc(md(m.last.slice(0, 10)) + ' ' + m.last.slice(11))}${wait > 0 ? ` · ${agoText(Math.ceil(wait))} 더 기다리세요` : ''}` : '아직 준 적이 없어요'}</span></div>
      <button class="btn sm ${wait > 0 ? 'gray' : ''}" onclick="${d === today() ? `Med.give(${m.id},'','${d}')` : `Med.addPast(${m.id},'${d}')`}">${d === today() ? '지금 줬어요' : '기록 추가'}</button></div>`;
  }
  function dayList(pid, d) {
    const list = daySlots(pid, d), prn = DB.meds.filter(m => m.pet_id === pid && active(m) && !timesOf(m).length && d >= m.start_date);
    const late = d === today() && list.some(x => !x.dose && mins(nowTime()) - mins(x.due) >= 30);
    return { n: list.length + prn.length, html: list.map(x => row(x, d > today())).join('') + (d > today() ? '' : prn.map(m => asNeeded(m, d)).join(''))
      + (late ? '<div class="hintbox med-warn">빠뜨린 약을 다음 약과 합쳐 두 배로 주지 마세요. 지금 줘도 되는지는 병원에 물어보세요.</div>' : '') };
  }

  /* 홈·일정의 카드. 먹는 약이 없으면 작은 입구만 보인다 */
  const has = p => DB.meds.some(m => m.pet_id === p.id && (active(m) || slots(m, today()).length));
  function card(p) {
    if (!has(p)) return '';
    const t = today(), all = daySlots(p.id, t), list = dayList(p.id, t), y = missed(p.id, addDays(t, -1)).length;
    const low = DB.meds.filter(m => m.pet_id === p.id && active(m) && (supply(m) || {}).low);
    return `<div class="card"><h3>💊 오늘 약 ${all.length ? `<span class="tag ${all.every(x => x.dose) ? 'mint' : ''}">${all.filter(x => x.dose).length}/${all.length}</span>` : ''}<button class="more" onclick="Med.open()">약 관리 ›</button></h3>
      ${list.n ? list.html : '<div class="sub">오늘은 먹일 약이 없어요.</div>'}
      ${y ? `<button class="med-link" onclick="Med.open('${addDays(t, -1)}')">어제 기록이 없는 약이 ${y}번 있어요 ›</button>` : ''}
      ${low.map(m => `<button class="med-link" onclick="Med.refill(${m.id})">📦 ${esc(m.name)}: ${esc(supply(m).text)} ›</button>`).join('')}${others(p)}</div>`;
  }
  function others(p) {
    return S.pets.filter(x => x.id !== p.id).map(x => { const n = missed(x.id, today()).length; return n ? `<button class="med-link" onclick="A.selPet(${x.id})">${esc(x.name)}도 시간이 지난 약이 ${n}번 있어요 ›</button>` : ''; }).join('');
  }
  function entry(p) {
    if (has(p)) return '';
    const o = others(p);
    return `<button class="card row m-entry" onclick="Med.open()"><div style="font-size:30px">💊</div><div class="grow"><b>약 먹이기</b><div class="sub">누가 언제 줬는지 남기고, 두 번 주는 일을 막아요</div></div><span class="muted">›</span></button>${o ? `<div class="card">${o}</div>` : ''}`;
  }

  /* ---------- 관리 화면 ---------- */
  function show() {
    if (root() || !pet()) return;
    M.pid = S.petId; M.date = M.date || today();
    const el = document.createElement('div');
    el.id = 'med-root'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '약 먹이기');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    draw();
    load().then(draw).catch(e => toast(e.message));
  }
  function hide() { M.date = null; if (root()) { root().remove(); document.body.style.overflow = ''; hideSnack(); } }
  const sync = () => location.hash === HASH ? show() : hide();
  function open(d) { M.date = d || today(); if (location.hash === HASH) return show(); M.pushed = true; location.hash = HASH; }
  const clearHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } };
  function close() { if (M.pushed) { M.pushed = false; history.back(); return; } clearHash(); hide(); }
  window.addEventListener('hashchange', sync);
  document.addEventListener('DOMContentLoaded', () => { if (location.hash === HASH) clearHash(); });

  function strip(m) {
    const days = [...Array(14)].map((_, i) => addDays(today(), i - 13)); let all = 0, ok = 0;
    const html = days.map(d => {
      const x = counted(m, d), g = x.filter(s => s.dose && s.dose.status === 'given').length, rec = x.filter(s => s.dose).length;
      all += x.length; ok += g;
      const st = !x.length ? 'off' : g === x.length ? 'same' : !rec ? 'none' : rec === x.length ? 'diff' : 'some';
      return `<i class="${st}" title="${d}">${Number(d.slice(8))}</i>`;
    }).join('');
    return all ? `<div class="days">${html}</div><div class="sub" style="margin-top:5px">최근 14일 동안 ${all}번 중 <b>${ok}번</b> 먹였어요</div>` : '';
  }
  function medCard(m) {
    const s = supply(m), prn = !timesOf(m).length;
    const left = m.end_date ? between(today(), m.end_date) : null;
    return `<div class="med-item"><div class="row"><div class="grow"><b class="n">${esc(m.name)}</b><div class="sub">${esc(plan(m))}</div>
      <div class="sub">${m.start_date > today() ? md(m.start_date) + '부터' : m.end_date ? `${md(m.end_date)}까지${left ? ` (${left + 1}일 남음)` : ' (오늘 끝나요)'}` : '계속 먹임'}</div></div>
      <button class="btn gray sm" onclick="Med.form(${m.id})">수정</button></div>
      ${m.memo ? `<div class="sub" style="margin-top:4px">📝 ${esc(m.memo)}</div>` : ''}
      ${s ? `<div class="med-stock ${s.low ? 'low' : ''}">📦 ${esc(s.text)}</div>` : ''}
      ${prn ? '' : strip(m)}
      <div class="med-btns"><button class="btn ghost sm" onclick="Med.refill(${m.id})">약 채우기</button><button class="btn ghost sm" onclick="Med.log(${m.id})">먹인 기록</button><button class="btn ghost sm" onclick="Med.stop(${m.id})">그만 먹이기</button></div></div>`;
  }
  function draw() {
    const el = root(); if (!el) return;
    const p = petById(M.pid); if (!p) return hide();
    const top = el.scrollTop, mine = DB.meds.filter(m => m.pet_id === p.id), on = mine.filter(active), off = mine.filter(m => !active(m)), day = dayList(p.id, M.date), t = today();
    el.innerHTML = `<div class="m-in"><div class="m-head"><button class="m-x" onclick="Med.close()" aria-label="닫기">‹</button><b class="grow">💊 약 먹이기</b><button class="btn sm" onclick="Med.form()">＋ 약 추가</button></div>
      ${S.pets.length > 1 ? `<div class="chips" style="margin-top:6px">${S.pets.map(x => `<button class="${x.id === p.id ? 'on' : ''}" onclick="Med.pick(${x.id})">${esc(x.name)}</button>`).join('')}</div>` : ''}
      ${!mine.length ? `<div class="card empty"><span class="big">💊</span>${esc(p.name)}가 먹는 약을 등록해 보세요.<br>가족 중 누가 언제 줬는지 남고, 이미 준 약은 또 누를 수 없어요.<br><br><button class="btn" onclick="Med.form()">약 등록하기</button></div>` : `
      <div class="card"><div class="row" style="margin-bottom:8px"><button class="btn gray sm" onclick="Med.day(-1)" aria-label="전날">‹</button><b class="grow" style="text-align:center">${M.date === t ? '오늘' : M.date === addDays(t, -1) ? '어제' : ''} ${md(M.date)}</b><button class="btn gray sm" onclick="Med.day(1)" aria-label="다음 날" ${M.date >= t ? 'disabled style="opacity:.35"' : ''}>›</button></div>
        ${day.n ? day.html : '<div class="empty">이날은 먹일 약이 없어요.</div>'}</div>
      <div class="card"><h3>먹는 약</h3>${on.length ? on.map(medCard).join('') + `<div class="sub legend"><span><i class="same"></i>다 먹임</span><span><i class="some"></i>일부만</span><span><i class="diff"></i>건너뜀</span><span><i class="none"></i>기록 없음</span></div>` : '<div class="sub">지금 먹는 약이 없어요.</div>'}</div>
      ${off.length ? `<details class="card"><summary>끝난 약 (${off.length})</summary>${off.map(m => `<div class="med-item"><b>${esc(m.name)}</b><div class="sub">${esc(plan(m))}</div>
        <div class="med-btns"><button class="btn ghost sm" onclick="Med.log(${m.id})">먹인 기록</button><button class="btn ghost sm" onclick="Med.resume(${m.id})">다시 먹이기</button><button class="btn gray sm" onclick="Med.form(${m.id})">수정·삭제</button></div></div>`).join('')}</details>` : ''}`}
      <div class="sub m-note">약의 양과 시간은 수의사가 정해 준 대로 적어 주세요.<br>두 번 먹였거나 먹은 뒤 이상하면 바로 병원에 전화하세요.</div>
      ${p.vet_phone ? `<a class="btn ghost block" style="text-decoration:none" href="tel:${esc(p.vet_phone)}">📞 ${esc(p.vet_name || '동물병원')} 전화하기</a>` : ''}</div>`;
    el.scrollTop = top;
  }

  /* ---------- 주기·건너뜀 ---------- */
  function ask(title, text, yes, fn) {
    sheet(`<h2>${esc(title)}<button type="button" data-x>✕</button></h2><p style="line-height:1.6;margin-top:0">${esc(text)}</p>
      <button class="btn gray block" data-x2>아니요, 취소</button><button class="btn red block" style="margin-top:8px" data-y>${esc(yes)}</button>`, el => {
      el.querySelector('[data-x2]').onclick = closeSheet;
      el.querySelector('[data-y]').onclick = () => { closeSheet(); fn(); };
    });
  }
  async function send(m, body, name) {
    if (M.busy) return;
    M.busy = true;
    try {
      const r = await api('POST', `meds/${m.id}/doses`, body);
      await after();
      const who = petById(m.pet_id)?.name || '';
      snack(body.status === 'given' ? `💊 ${who} ${m.name}, ${body.given.slice(11)}에 준 것으로 적었어요` : `${who} ${m.name}, 건너뜀으로 적었어요`, [
        ...(body.status === 'given' ? [['시간 고치기', () => edit(r.id)]] : []),
        ['되돌리기', async () => { await api('DELETE', `meds/doses/${r.id}`); await after(); toast('되돌렸어요'); }]]);
    } catch (e) {
      const code = (e.data || {}).code;
      if (code === 'near') ask('이미 준 약이에요', `${e.message} 또 주면 너무 많이 먹을 수 있어요. 정말 한 번 더 줬나요?`, '네, 한 번 더 줬어요', () => send(m, { ...body, force: true }));
      else { toast(e.message); if (code) after().catch(() => { }); }
    } finally { M.busy = false; }
  }
  const find = id => DB.meds.find(m => m.id === id);
  function give(id, slot, d) {
    const m = find(id); if (!m) return;
    const now = d === today(), due = timesOf(m)[slot] || nowTime();
    const body = { date: d, slot, status: 'given', given: `${d} ${now ? nowTime() : due}` };
    const early = now ? mins(due) - mins(nowTime()) : 0;
    if (early > 120 && !(m.last || '').startsWith(d)) return ask('예정보다 일러요', `${due}에 줄 약인데 아직 ${agoText(early)} 남았어요. 지금 줬나요?`, '네, 지금 줬어요', () => send(m, body));
    send(m, body);
  }
  function skip(id, slot, d) {
    const m = find(id); if (!m) return;
    sheet(`<h2>왜 건너뛰었나요?<button type="button" data-x>✕</button></h2><p class="sub" style="margin-top:0">병원에서 볼 때 도움이 돼요. 먹인 뒤 토했다면 다시 주기 전에 병원에 물어보세요.</p>
      <div style="display:grid;gap:8px">${REASONS.map(r => `<button class="btn gray block" data-r="${r}">${r}</button>`).join('')}</div>`, el => el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      closeSheet(); send(m, { date: d, slot, status: 'skip', memo: b.dataset.r === '다른 이유' ? '' : b.dataset.r });
    }));
  }
  function addPast(id, d) {
    const m = find(id); if (!m) return;
    openForm({
      title: `${m.name} 먹인 기록`, init: { date: d, time: nowTime() }, fields: [{ k: 'date', type: 'date', label: '날짜', req: true, half: true }, { k: 'time', type: 'time', label: '시간', req: true, half: true }],
      async onSubmit(v) { setTimeout(() => send(m, { date: v.date, status: 'given', given: `${v.date} ${v.time}` })); }
    });
  }
  function edit(id) {
    const x = DB.doses.find(d => d.id === id), m = x && find(x.med_id); if (!m) return;
    const ok = x.status === 'given';
    openForm({
      title: `${m.name} ${ok ? '먹인 기록' : '건너뛴 기록'}`, init: { date: x.given.slice(0, 10), time: x.given.slice(11), memo: x.memo },
      fields: [...(ok ? [{ k: 'date', type: 'date', label: '실제로 준 날', req: true, half: true }, { k: 'time', type: 'time', label: '시간', req: true, half: true }] : []),
        { k: 'memo', label: '메모', ph: '예) 간식에 섞어 줬어요', hint: ok ? '잘못 눌렀다면 삭제하세요. 남은 약 개수도 되돌아가요.' : '실제로는 줬다면 삭제한 뒤 「줬어요」를 눌러 주세요.' }],
      async onSubmit(v) { await api('PUT', `meds/doses/${id}`, { given: ok ? `${v.date} ${v.time}` : '', memo: v.memo }); await after(); toast('고쳤어요'); },
      async onDelete() { await api('DELETE', `meds/doses/${id}`); await after(); toast('지웠어요'); }
    });
  }

  /* ---------- 약 등록·관리 ---------- */
  function risks(v, m) { // 저장하기 전에 한 번 더 볼 것
    const p = petById(m ? m.pet_id : M.pid), name = v.name.replace(/\s/g, ''), out = [];
    const al = (p.allergies || '').split(/[,\n·/]/).map(x => x.replace(/알레르기|\s/g, '')).filter(x => x.length > 1).find(x => name.includes(x) || x.includes(name));
    if (al) out.push(`${p.name}의 알레르기 정보에 「${al}」이 있어요.`);
    if (/타이레놀|아세트아미노펜|이부프로펜|부루펜|애드빌|나프록센|낙센|탁센|이지엔|아스피린|게보린|펜잘/.test(name)) out.push('사람이 먹는 진통제는 강아지와 고양이에게 매우 위험할 수 있어요. 수의사가 처방한 약이 맞나요?');
    if (p.species === 'cat' && /퍼메트린|퍼메스린|페르메트린/.test(name)) out.push('퍼메트린은 고양이에게 매우 위험해요. 고양이에게 쓰지 마세요.');
    if (DB.meds.some(x => x.pet_id === p.id && active(x) && x !== m && x.name.replace(/\s/g, '') === name)) out.push('같은 이름의 약이 이미 등록돼 있어요. 가족이 먼저 등록했는지 확인하세요.');
    return out;
  }
  function form(id) {
    const m = id ? find(id) : null, p = petById(m ? m.pet_id : M.pid), ts = m ? timesOf(m) : TIMES[2];
    const init = m ? { ...m, n: ts.length || 'prn', days: m.end_date ? between(m.start_date, m.end_date) + 1 : '' } : { n: 2, per: 1, unit: '정', every_days: 1, start_date: today() };
    ts.forEach((x, i) => init['t' + i] = x);
    const every = EVERY.some(e => e[0] === init.every_days) ? EVERY : [...EVERY, [init.every_days, `${init.every_days}일에 한 번`]];
    let sure = '';
    openForm({
      title: m ? '약 수정' : `${p.name}가 먹는 약`, init, submit: m ? '저장' : '등록하기',
      fields: [
        { k: 'name', label: '약 이름', req: true, ph: '예) 심장약', list: ['심장약', '피부약', '항생제', '소염제', '위장약', '관절 영양제', '안약', '귀약', '연고'] },
        { k: 'per', type: 'number', label: '한 번에', req: true, half: true, hint: '반 알은 0.5' }, { k: 'unit', type: 'select', label: '단위', options: UNITS.map(u => [u, u === '번' ? '번 (바르는 약)' : u]), half: true },
        { k: 'n', type: 'select', label: '하루 몇 번', options: [[1, '1번'], [2, '2번'], [3, '3번'], [4, '4번'], ['prn', '필요할 때만']], half: true }, { k: 'every_days', type: 'select', label: '며칠마다', options: every, half: true },
        ...[0, 1, 2, 3].map(i => ({ k: 't' + i, type: 'time', label: `${i + 1}번째 시간`, half: true })),
        { k: 'gap_hours', type: 'number', label: '다시 주려면 최소 몇 시간 뒤?', ph: '예) 8', hint: '병원에서 들은 간격을 적으면, 그 전에 또 주려고 할 때 되물어요.' },
        { k: 'start_date', type: 'date', label: '시작하는 날', req: true, half: true }, { k: 'days', type: 'number', label: '며칠 동안', ph: '비우면 계속', half: true },
        { k: 'stock', type: 'number', label: '지금 남은 약 개수', ph: '몰라도 돼요', hint: '적어 두면 줄 때마다 빼고, 떨어지기 전에 알려 드려요.' },
        { k: 'memo', label: '메모', ph: '예) 밥 먹은 뒤에 주기' }
      ],
      mount(f) {
        const part = k => f.querySelector(`[data-f=${k}]`), sync = e => {
          const n = f.elements.n.value, k = Number(n) || 0;
          for (let i = 0; i < 4; i++) { part('t' + i).hidden = i >= k; if (i < k && (e || !f.elements['t' + i].value)) f.elements['t' + i].value = TIMES[k][i]; }
          part('gap_hours').hidden = k > 0; part('every_days').hidden = !k;
        };
        f.elements.n.onchange = sync; sync();
      },
      async onSubmit(v) {
        const k = Number(v.n) || 0, times = [0, 1, 2, 3].slice(0, k).map(i => v['t' + i]);
        if (times.some(x => !x)) throw new Error('먹이는 시간을 모두 적어 주세요');
        if (v.days !== null && !(Number.isInteger(v.days) && v.days > 0 && v.days <= 3650)) throw new Error('며칠 동안인지 다시 확인해 주세요');
        const warn = risks(v, m), box = $('#sheet-root form');
        if (warn.length && sure !== warn.join()) {
          sure = warn.join(); box.querySelector('.med-risk')?.remove();
          const el = document.createElement('div'); el.className = 'urgentbox med-risk'; el.setAttribute('role', 'alert'); el.innerHTML = `<b>⚠️ 확인해 주세요</b>${warn.map(x => `<p>${esc(x)}</p>`).join('')}`;
          const btn = box.querySelector('[type=submit]'); btn.before(el); btn.textContent = '확인했어요, 저장할게요'; el.scrollIntoView({ block: 'nearest' });
          throw new Error('저장하기 전에 확인할 내용이 있어요');
        }
        const body = { name: v.name, per: v.per, unit: v.unit, times, every_days: k ? Number(v.every_days) : 1, gap_hours: v.gap_hours, start_date: v.start_date,
          end_date: v.days ? addDays(v.start_date, v.days - 1) : '', memo: v.memo };
        // 고치는 사이 가족이 약을 줬을 수 있어, 남은 개수는 바꿨을 때만 보낸다
        if (!m || v.stock !== (m.stock === null ? null : Number(num(m.stock)))) body.stock = v.stock;
        if (m) await api('PUT', `meds/${m.id}`, body); else await api('POST', 'meds', { ...body, pet_id: p.id, since: today() });
        if (!m) M.date = today();
        await after(); toast(m ? '저장했어요' : '약을 등록했어요 💊');
      },
      onDelete: m ? async () => { await api('DELETE', `meds/${m.id}`); await after(); toast('약과 먹인 기록을 지웠어요'); } : null
    });
    if (m) { // 삭제하면 기록까지 사라진다는 것을 누르기 전에 알린다
      const del = $('#sheet-root [data-del]'); del.textContent = '약과 먹인 기록 모두 삭제';
    }
  }
  function refill(id) {
    const m = find(id); if (!m) return;
    openForm({
      title: `📦 ${m.name} 채우기`, submit: '더하기', init: {}, fields: [{ k: 'n', type: 'number', label: `새로 받은 약 (${m.unit})`, req: true, ph: '예) 14', hint: `지금 ${m.stock === null ? '남은 개수를 적지 않았어요' : `남은 약은 ${num(m.stock)}${m.unit}이에요`}. 적은 만큼 더해요.` }],
      async onSubmit(v) { await api('POST', `meds/${m.id}/refill`, { n: v.n }); await after(); toast('약을 채웠어요'); }
    });
  }
  async function log(id) {
    const m = find(id); if (!m) return;
    try {
      const list = await api('GET', `meds/${id}/doses`);
      sheet(`<h2>${esc(m.name)} 먹인 기록<button type="button" data-x>✕</button></h2>${list.length ? `<div class="list">${list.map(x => `<div class="item"><div class="ic">${x.status === 'given' ? '✅' : '⏭️'}</div><div class="grow"><div class="t">${x.status === 'given' ? `${md(x.given.slice(0, 10))} ${esc(x.given.slice(11))}` : `${md(x.date)} ${esc(x.due)} 건너뜀`}</div>
        <div class="sub">${esc([x.by_name || '가족', x.status === 'given' && x.due ? `예정 ${x.due}` : '', x.memo].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div>${list.length === 100 ? '<div class="sub">최근 100번까지 보여요.</div>' : ''}` : '<div class="empty">아직 먹인 기록이 없어요.</div>'}`);
    } catch (e) { toast(e.message); }
  }
  function stop(id) {
    const m = find(id); if (!m) return;
    ask(`${m.name}, 그만 먹일까요?`, '먹인 기록은 그대로 남고 「끝난 약」으로 옮겨요. 어떤 약은 갑자기 끊으면 위험하니, 병원과 상의한 뒤 멈춰 주세요.', '그만 먹이기', async () => {
      try { await api('POST', `meds/${id}/stop`, {}); await after(); toast('끝난 약으로 옮겼어요'); } catch (e) { toast(e.message); }
    });
  }
  async function resume(id) { try { await api('POST', `meds/${id}/resume`, { date: today() }); M.date = today(); await after(); toast('오늘부터 계속 먹이는 약으로 바꿨어요'); } catch (e) { toast(e.message); } }

  /* ---------- 알림: 시간이 된 지 10분 안이고, 가족이 아직 주지 않은 약만 ---------- */
  async function notify() {
    const due = () => S.pets.flatMap(p => daySlots(p.id, today())).filter(x => { const n = mins(nowTime()) - mins(x.due); return !x.dose && n >= 0 && n < 10 && !S.notified['m' + x.m.id + x.d + x.slot]; });
    if (!M.seen || Date.now() - M.seen > 600000 || due().length) await load();
    for (const x of due()) {
      S.notified['m' + x.m.id + x.d + x.slot] = 1;
      new Notification(`💊 ${petById(x.m.pet_id)?.name || ''} ${x.m.name}`, { body: `${x.due} · ${amount(x.m)} 먹일 시간이에요` });
    }
  }
  /* 다시 돌아왔을 때 그사이 가족이 준 약을 보여 준다 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !S.me || !M.seen || Date.now() - M.seen < 15000 || $('#sheet-root').innerHTML) return;
    if (root() || S.tab === 'home' || S.tab === 'schedule') after().catch(() => { });
  });

  window.Med = {
    load, card, entry, open, close, give, skip, addPast, edit, form, refill, log, stop, resume, notify,
    pick(id) { M.pid = id; draw(); },
    async day(n) { M.date = addDays(M.date, n); try { await load(); } catch (e) { toast(e.message); } draw(); },
    forget() { DB = { meds: [], doses: [] }; M.seen = 0; M.pid = null; hide(); }
  };
})();
