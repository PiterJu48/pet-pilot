'use strict';
/* 앱 소개 화면. 로그인하지 않은 사람이 처음 보는 화면이고, 체험판 주소에서는 처음 한 번만 나온다.
   실제 서비스에서는 회원가입·로그인과 「가입 없이 체험하기」를 함께 보여 준다.
   $·esc·S·boot·renderAuth·Deco·Match 등은 app.js 쪽의 것을 쓴다. */
(() => {
  const KEY = 'pet_intro';
  let seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { }

  const quick = [['🍚', '밥', '1번', '08:05 엄마'], ['🦮', '산책', '30분', '19:20 아빠'], ['💩', '배변', '2번', '20:00 엄마'], ['💧', '물', '1번', '20:30 민지']];
  const more = [
    ['🩺', '평소와 다르면 알려 줘요', '밥, 물, 배변이 평소와 달라지면 이유와 함께 보여 줘요. 진단은 아니에요.'],
    ['🏥', '병원에서는 QR만 보여 주세요', '접종, 몸무게, 먹는 약 중에서 고른 기록만 보여 줘요.'],
    ['🍲', '집밥, 영양까지 계산해요', '재료를 고르면 양과 모자란 영양소를 알려 줘요.'],
    ['🎨', '우리 아이답게 꾸며요', '사진에 소품을 입히고 휴대폰 바탕화면도 만들어요.']
  ];

  function render() {
    Deco.theme(null);
    const demo = tryOnly();
    $('#app').innerHTML = `<main class="in">
      <div class="in-hero"><img src="static/deco-sample-dog.webp" alt="바닥에 앉아 앞을 보는 갈색 강아지"><div class="in-logo">🐾 펫관리앱</div></div>
      <div class="in-lead"><h1>우리 아이의 하루,<br>가족이 함께 챙겨요</h1>
        <p>밥, 산책, 약, 병원 기록을 한곳에 모아 두세요.</p>
        ${S.invite && !demo ? '<p class="in-inv">💌 친구 초대로 오셨네요! 가입하면 초대 포인트를 드려요.</p>' : ''}</div>
      <section><h2>누르면 바로 기록돼요</h2><p>누가 언제 챙겼는지 가족 모두에게 보여요.</p>
        <div class="card in-ex" role="img" aria-label="예시: 밥, 산책, 배변, 물을 가족이 나눠 기록한 모습"><div class="quick">${quick.map(([e, l, v, s]) => `<div class="qbtn"><span class="e">${e}</span><span class="l">${l}</span><div class="v">${v}</div><div class="s"><span>${s}</span></div></div>`).join('')}</div></div></section>
      <section><h2>“약 줬어?” 묻지 않아도 돼요</h2><p>이미 준 약은 표시되어 두 번 주는 일을 막아 줘요.</p>
        <div class="card in-ex" role="img" aria-label="예시: 아침 약은 아빠가 줬고 저녁 약은 아직 남은 모습">
          <div class="in-med"><b>08:00</b><div class="grow">피부약 반 알<span class="ok">✓ 아빠가 08:03에 줬어요</span></div></div>
          <div class="in-med"><b>20:00</b><div class="grow">관절 영양제 1정<span>아직 안 줬어요</span></div></div></div></section>
      <section><h2>이런 것도 할 수 있어요</h2>
        <div class="list">${more.map(([e, t, d]) => `<div class="item"><div class="ic">${e}</div><div class="grow"><div class="t">${t}</div><div class="sub">${d}</div></div></div>`).join('')}</div></section>
      <section><h2>아직 키우기 전이라면</h2>${Match.card()}</section>
    </main>
    <div class="in-cta"><div>${demo
      ? '<button class="btn block" onclick="Intro.start()">바로 체험하기</button><p>가입 없이 샘플 기록으로 둘러봐요</p>'
      : '<button class="btn block" onclick="Intro.auth(\'signup\')">회원가입하고 시작하기</button><div class="in-two"><button class="in-login" onclick="Intro.auth(\'login\')"><b>로그인</b></button>' + (window.Try ? '<button class="in-login" onclick="Intro.start()"><b>가입 없이 체험하기</b></button>' : '') + '</div>'}</div></div>`;
    window.scrollTo(0, 0);
  }

  /* 체험판: 한 번 본 뒤에는 바로 홈으로 */
  function start() {
    seen = true; try { localStorage.setItem(KEY, '1'); } catch (e) { }
    if (window.Try && Try.optional) { TOKEN = Try.start(); S.gid = undefined; }
    else if (!TOKEN) saveToken('demo'); // 체험판에서 로그아웃한 뒤 다시 들어올 때
    boot(); window.scrollTo(0, 0);
  }
  /* 로그인·가입으로 이동. 휴대폰 뒤로 가기로 소개에 돌아올 수 있다 */
  const onAuth = () => !!(history.state && history.state.auth);
  function auth(mode) {
    S.authMode = mode;
    try { history.pushState({ auth: 1 }, ''); } catch (e) { }
    renderAuth(); window.scrollTo(0, 0);
  }
  function back() { if (onAuth()) history.back(); else render(); }
  window.addEventListener('popstate', () => {
    if (S.me || location.hash === '#match') return; // 성향 테스트는 위에 겹쳐 뜨므로 아래 화면을 그대로 둔다
    const shown = !!$('#authf');
    if (onAuth() && !shown) { if (S.authMode === 'google') S.authMode = 'login'; renderAuth(); }
    else if (!onAuth() && shown) render();
  });
  window.Intro = { render, start, auth, back, onAuth, needed: () => tryOnly() && !seen };
})();
