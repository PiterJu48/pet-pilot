'use strict';
/* 병원이 보는 읽기 전용 화면. 주소의 # 뒤에 있는 열쇠로 기록을 받아 온다.
   보호자 앱의 미리보기도 같은 그림(shareHtml)을 써서 병원 화면과 어긋나지 않게 한다. */
(() => {
  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TYPES = { vaccine: ['💉', '예방접종'], deworm: ['💊', '구충제'], heartworm: ['❤️', '심장사상충'], visit: ['🏥', '병원 진료'], checkup: ['🩺', '건강검진'], etc: ['📋', '기타'] };
  const DAILY = { food: ['🍚', '밥', 'g'], walk: ['🦮', '산책', '분'], poop: ['💩', '배변', ''], water: ['💧', '물', 'ml'] };
  const LV = { food: { normal: '평소만큼', less: '적게', none: '거의 안 먹음', more: '많이' }, water: { normal: '평소만큼', less: '적게', none: '거의 안 마심', more: '많이' }, walk: { normal: '평소만큼', less: '짧게', none: '안 함', more: '길게' } };
  const SIGN = { energy: '기운 없음', vomit: '구토', cough: '기침', limp: '절뚝거림', itch: '가려움', urine_more: '소변이 많음', urine_less: '소변이 적음', breath: '숨쉬기 힘들어함', seizure: '발작·쓰러짐', no_urine: '소변을 못 봄' };
  const TAG = { urgent: ['red', '바로 병원으로'], vet: ['red', '병원 권장'], watch: ['yel', '주의'] };
  const age = b => {
    const d = new Date(b + 'T00:00:00'), n = new Date();
    const m = (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth() - (n.getDate() < d.getDate() ? 1 : 0);
    return !(m >= 0) ? '' : m < 12 ? `${m}개월` : `${Math.floor(m / 12)}살${m % 12 ? ` ${m % 12}개월` : ''}`;
  };
  const when = t => new Date(t * 1000).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const card = (title, list, row, none) => `<div class="card"><h3>${title}</h3>${list.length ? `<div class="list">${list.map(row).join('')}</div>` : `<div class="empty">${none}</div>`}</div>`;
  const item = (icon, t, subs, right = '') => `<div class="item"><div class="ic">${icon}</div><div class="grow"><div class="t">${t}</div>
    ${subs.filter(Boolean).map(x => `<div class="sub" style="white-space:pre-wrap">${esc(x)}</div>`).join('')}</div>${right}</div>`;
  const stop = msg => { app.innerHTML = `<div class="page" style="padding-top:40px"><div class="card empty"><span class="big">🔒</span>${esc(msg)}</div></div>`; };

  function html(d) {
    const p = d.pet, has = k => d.items.includes(k);
    const info = [['생일', p.birthday && `${p.birthday} (${age(p.birthday)})`], ['성별', [p.gender, p.neutered && `중성화 ${p.neutered}`].filter(Boolean).join(' · ')]];
    if (has('reg_no')) info.push(['동물등록번호', p.reg_no]);
    return `<div class="top"><div class="top-row"><div class="logo">🐾 건강 기록</div><span class="tag gray">읽기 전용</span></div></div>
      <div class="page">
      ${d.preview ? '<div class="card sub">👀 우리 가족이 보는 미리보기예요. 열람 기록에는 남지 않아요.</div>' : ''}
      <div class="card"><div class="hero"><div class="av lg">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : p.species === 'cat' ? '🐱' : '🐶'}</div>
        <div class="grow"><div class="name">${esc(p.name)}</div><div class="sub">${p.species === 'cat' ? '고양이' : '강아지'}${p.breed ? ' · ' + esc(p.breed) : ''}</div></div></div>
        <div class="list" style="margin-top:12px">${info.map(([l, v]) => `<div class="item"><div class="grow sub">${l}</div><div style="text-align:right">${esc(v || '-')}</div></div>`).join('')}</div></div>
      ${has('caution') ? `<div class="card" style="border-left:4px solid var(--red)"><h3>⚠️ 진료 전 확인</h3>
        <div class="sub">알레르기</div><div style="white-space:pre-wrap;margin-bottom:10px">${esc(p.allergies || '적어 둔 내용 없음')}</div>
        <div class="sub">앓는 병·주의할 점</div><div style="white-space:pre-wrap">${esc(p.diseases || '적어 둔 내용 없음')}</div></div>` : ''}
      ${has('meds') ? card('💊 먹는 약', d.meds, m => medRow(m, d.doses), '적어 둔 약이 없어요') : ''}
      ${has('signals') ? card('🩺 건강 신호 <span class="more">앱이 기록에서 찾은 변화</span>', d.signals.signals,
        x => item(x.icon, `${esc(x.title)} <span class="tag ${TAG[x.level][0]}">${TAG[x.level][1]}</span>`, [x.why]),
        `${d.signals.known < 3 ? '살펴볼 기록이 부족해요' : '눈에 띄는 변화가 없어요'} (최근 14일 중 ${d.signals.known}일 기록)`)
        + card('📝 보호자 상태 체크 <span class="more">최근 14일</span>', d.checks, x => {
          const s = (x.signs || '').split(',').filter(Boolean).map(k => SIGN[k] || k).join(', ');
          return item(s ? '⚠️' : '✅', esc(s || '적은 증상 없음'), [x.date, x.memo]);
        }, '최근 14일 체크가 없어요') : ''}
      ${has('health') ? card('💉 접종·진료 기록', d.health, h => {
        const t = TYPES[h.type] || TYPES.etc;
        return item(t[0], esc(t[1]) + (h.title ? ' · ' + esc(h.title) : ''), [[h.date, h.hospital].filter(Boolean).join(' · '), h.memo],
          h.next_date ? `<div style="text-align:right;white-space:nowrap"><div class="sub">다음 예정</div><div style="font-size:13px;font-weight:600">${esc(h.next_date)}</div></div>` : '');
      }, '적어 둔 기록이 없어요') : ''}
      ${has('weights') ? card('⚖️ 몸무게 <span class="more">최근 20번</span>', d.weights, w => item('⚖️', esc(w.kg) + ' kg', [w.date, w.memo]), '적어 둔 기록이 없어요') : ''}
      ${has('daily') ? card('📝 일상 <span class="more">최근 14일</span>', d.daily, x => {
        const k = DAILY[x.kind] || ['📝', x.kind, ''];
        const v = x.value !== null && x.value !== '', lv = (LV[x.kind] || {})[x.level];
        const text = [k[1], v ? x.value + k[2] : '', lv && (!v || x.level !== 'normal') ? lv : ''].filter(Boolean).join(' ');
        return item(k[0], esc(text), [[x.date, x.time, x.src === 'check' ? '하루 확인으로 채움' : x.src === 'tap' ? '평소 양으로 기록' : ''].filter(Boolean).join(' · '), x.memo]);
      }, '최근 14일 기록이 없어요') : ''}
      <div class="sub" style="text-align:center;line-height:1.6">보호자가 직접 적은 기록이며 병원의 공식 진료기록이 아니에요.<br>${when(d.expires)}까지 볼 수 있어요.</div></div>`;
  }

  /* 최근 14일 동안 줘야 했던 횟수. 기록을 시작하기 전과 아직 시간이 안 된 칸은 빼고 센다 */
  function medRow(m, doses) {
    const ts = (m.times || '').split(',').filter(Boolean), mine = doses.filter(x => x.med_id === m.id), pad = n => String(n).padStart(2, '0'), now = new Date();
    const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    let none = 0;
    for (let i = 0; i < 14 && !m.stopped; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), k = key(d);
      if (k < m.start_date || k < m.since || (m.end_date && k > m.end_date) || Math.round((d - new Date(m.start_date + 'T00:00:00')) / 86400000) % m.every_days) continue;
      ts.forEach((t, s) => { if ((i || t <= clock) && !mine.some(x => x.date === k && x.slot === String(s))) none++; });
    }
    const given = mine.filter(x => x.status === 'given'), skip = mine.filter(x => x.status === 'skip');
    const per = `한 번에 ${m.per}${m.unit}`, when = ts.length ? `${m.every_days > 1 ? m.every_days + '일마다' : '매일'} ${ts.join(', ')}` : '필요할 때만';
    return item('💊', esc(m.name) + (m.stopped ? ' <span class="tag gray">그만 먹임</span>' : ''), [`${per} · ${when}`, `${m.start_date}부터${m.end_date ? ` ${m.end_date}까지` : ''}`,
      `최근 14일: 먹임 ${given.length}번 · 건너뜀 ${skip.length}번${none ? ` · 기록 없음 ${none}번` : ''}`, given[0] && `마지막으로 먹인 때 ${given[0].given}`,
      ...skip.map(x => `건너뜀 ${x.date} ${x.due}${x.memo ? ` (${x.memo})` : ''}`), m.memo]);
  }

  async function load() {
    const token = location.hash.slice(1);
    if (!token) return stop('공유 링크를 찾을 수 없어요. QR을 다시 찍어 주세요');
    try {
      const r = await fetch('api/share-view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      const d = await r.json();
      if (!r.ok) return stop(d.error);
      app.innerHTML = html(d);
      // 열어 둔 화면도 기간이 끝나면 닫는다
      setTimeout(() => stop('공유 기간이 끝났어요. 보호자에게 새 QR을 요청해 주세요'), Math.max(0, d.expires * 1000 - Date.now()));
    } catch (e) { stop('불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요'); }
  }
  window.shareHtml = html;
  if (!document.body.hasAttribute('data-share')) return; // 보호자 앱에서는 그림만 빌려준다
  window.addEventListener('hashchange', () => location.reload());
  load();
})();
