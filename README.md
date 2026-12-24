# 펫관리앱 (pet-pilot)

반려동물의 건강·일상 기록을 가족이 함께 관리하는 웹앱입니다.

- 앱 소개 첫 화면 (`static/intro.js`): 로그인 전에 나오고, 회원가입·로그인·가입 없이 체험하기를 고릅니다. 체험판 주소에서는 처음 한 번만 나옵니다
- 한 번 눌러 기록하기, 루틴, 하루 확인
- 평소와 달라진 점을 알려 주는 건강 신호 (진단 기능이 아닙니다)
- 성향 테스트로 나와 맞는 반려동물 찾기, 우리 아이와의 궁합
- 약 먹이기: 하루 여러 번, 누가 언제 줬는지, 두 번 주기 방지, 남은 약
- 적정 몸무게 (`static/weight.js`): 품종·성별·나이로 어림한 참고 범위와 비교 (근거 자료는 파일 머리말, 정식 공개 전 수의사 검토 필요)
- 집밥 만들기: 몸무게와 재료로 양을 계산하고 모자란 영양소 확인
- 꾸미기: 아이별 색·테두리·스티커, 실제 소품 사진 입혀 보기, 휴대폰 바탕화면 만들기
- AI로 입혀 보기: 아이 사진과 상품 사진으로 입은 모습 만들기 (정식 앱에서 제공 예정, 지금은 예시 화면만)
- 포인트: 앱을 쓰며 모아 꾸미기에 쓰기 (돈으로 충전하기는 정식 앱에서 제공 예정)
- QR로 병원에 기록 보여주기 (만들기 전에 병원 화면 미리보기)
- SQLite 기본, Supabase 선택 연결

## 실행

```
PORT=8000 python server.py
```

기록은 `PET_DATA_DIR`(기본 `./data`)에 저장됩니다. 구글 로그인을 쓰려면 `config.json`에
`{"google_client_id": "..."}`를 넣습니다. 데이터와 `config.json`은 저장소에 올리지 않습니다.

## Vercel에 배포

저장소를 가져와 설정을 바꾸지 않고 Deploy를 누르면 됩니다. (Application Preset: Other, Root Directory: `./`)

**체험판 (기본):** 환경변수를 넣지 않으면 샘플 데이터로 열립니다. 회원가입과 로그인도 되지만, 계정과 기록은 방문자 브라우저에만 최대 100일 저장되고 다른 기기와 이어지지 않습니다. 화면과 기능 의견을 받는 용도입니다.
방문자가 적은 내용은 그 브라우저에만 처음 연 때(가입했다면 가입한 때)부터 최대 100일 저장되고 서버에는 저장되지 않습니다.
구글 로그인과 Supabase 연결은 꺼져 있습니다.

**실제 서비스:** Vercel은 파일을 보관하지 않아 Supabase가 필요합니다.

1. Supabase SQL Editor에서 `supabase.sql`을 실행하고, Storage에 비공개 버킷 `pet-photos`를 만듭니다.
   (앱의 Supabase 연결 화면을 이미 썼다면 버킷은 만들어져 있습니다.)
2. Vercel 환경변수에 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`를 넣고 다시 배포합니다.
   구글 로그인을 쓰려면 `GOOGLE_CLIENT_ID`도 넣습니다.

연결하면 소개 화면에 「회원가입」, 「로그인」, 「가입 없이 체험하기」가 함께 나옵니다. 체험 기록은 체험판과 똑같이
방문자 브라우저에만 두고 Supabase에 저장하지 않으며, 가입해도 새 계정으로 옮기지 않습니다. (`static/demo.js`, `/api/demo`)

## AI로 입혀 보기

정식 앱에서 켤 기능입니다. 지금은 「준비 중」 안내와 예시 화면만 나오고 연결 메뉴는 숨겨 두었습니다.
`static/tryon.js`의 `SETUP`을 `true`로 바꾸면 연결 메뉴가 보입니다.

앱 주인(처음 가입한 사람)이 「설정 › AI로 입혀 보기」에서 구글 Gemini API 키를 연결하면 켜집니다.
키는 데이터 폴더의 `tryon.json`에만 저장됩니다. Vercel에서는 환경변수 `GEMINI_API_KEY`, `TRYON_ON=1`,
`TRYON_USER_LIMIT`(기본 3), `TRYON_TOTAL_LIMIT`(기본 30)을 씁니다. 체험판에서는 늘 꺼져 있습니다.

- 켜기 전에 Gemini API 약관의 18세 미만 이용 제한을 확인하세요.
- 상품 사진은 AI 합성을 허락받은 것만 앱에 넣으세요.
- 사진과 결과는 앱 서버에 저장하지 않고, 하루 횟수만 셉니다.

## 포인트

모으는 규칙과 상점 물건·가격은 `points.py`의 `EARN`, `SHOP`에서 바꿉니다. 받을 자격과 잔액은 모두 서버가 정합니다.

- 장부(`points` 표)는 더하기만 하고, 모은 포인트(`free`)와 충전한 포인트(`paid`)를 나눠 적습니다. 쓸 때는 모은 것부터 뺍니다.
- 충전(결제)은 아직 없습니다. 스토어 앱에서는 인앱 결제를 붙이고, 영수증을 서버에서 확인한 뒤 `points.write(..., paid=True)`로 적습니다.
- 포인트를 받는 화면에는 `Point.tag(열쇠)` 로 「🪙 +5P」 표시를 붙입니다. 양과 받았는지는 `points.py` 의 값을 그대로 씁니다.
- 약 먹이기·병원 기록에는 포인트를 주지 않습니다. 건강 기능과 원래 무료였던 꾸미기는 상점에 넣지 않습니다.
- 초대장과 성향 테스트 공유 주소는 `static/app.js`의 `SITE`입니다. 앱이 이 주소에서 실제 서비스로 돌 때만 초대 코드를 붙이고, 체험판이면 코드 없이 보냅니다.
- 친구 초대: 링크(`?invite=코드`)로 새로 가입한 사람이 처음 들어오면 두 사람 모두 받습니다. 금액과 월 한도는 `points.py`의 `INVITE_FRIEND`, `INVITE_ME`, `INVITE_MAX`에서 바꿉니다. 같은 가족으로 가입하면 주지 않습니다.
- Supabase를 이미 연결했다면 `supabase.sql`을 한 번 더 실행해야 합니다.

## 집밥 계산기의 자료

- 재료 성분: USDA FoodData Central, SR Legacy (2018-04). 번호는 `static/meal-data.js`에 있습니다.
- 열량과 최소 영양 기준: FEDIAF Nutritional Guidelines 2025
- 농사로 「반려동물 집밥 만들기」는 상업적 이용 금지(공공누리 제2유형)라 자료를 가져오지 않고 링크만 겁니다.

## 꾸미기 소품 사진 (`static/deco-*.webp`)

모두 CC0 또는 퍼블릭 도메인 사진에서 배경을 지웠고, 일부는 색을 바꿨습니다.

- 리본핀 `bow-*`: https://www.rawpixel.com/image/11515774/red-bow-tie-accessory
- 똑딱핀 `clip`: https://commons.wikimedia.org/wiki/File:Hair_clip_-barette_-dark_brown_2.jpg
- 긴 리본 `rosette`: https://www.rawpixel.com/image/9064644/photo-image-vintage-public-domain-ribbon
- 털모자 `hat-*`: https://www.rawpixel.com/image/6042659/photo-image-public-domain-free
- 나비넥타이 `tie-black`: https://n2t.net/ark:/65665/ng4f16dc8e3-596c-4e9f-b17a-3d665facb9ca
- 리본 목걸이 `tie-red`: https://www.rawpixel.com/image/5906741/photo-image-public-domain-fashion-free
- 망토 `cape-gold`: https://commons.wikimedia.org/wiki/File:Cape_For_An_Ecclesiastical_Figurine_(CH_18104575).jpg
- 강아지 니트 `knit-blue`: https://commons.wikimedia.org/wiki/File:Dog_sweater_2.jpg
- 줄무늬 스웨터 `sweater-stripe`: https://commons.wikimedia.org/wiki/File:%22WIN%22_patterned_sweater.JPG
- 가디건 `cardigan-*`: https://commons.wikimedia.org/wiki/File:White_Military_Cardigan.jpg
- 초록 재킷 `jacket-green`: https://clevelandart.org/art/1931.62
- 샘플 강아지 `sample-dog`: https://commons.wikimedia.org/wiki/File:Ella_the_Cavapoo_puppy.jpeg

## 외부 코드

`static/qrcode.js`: qrcode-generator, Kazuhiko Arase, MIT License
