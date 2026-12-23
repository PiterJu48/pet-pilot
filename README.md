# 펫관리앱 (pet-pilot)

반려동물의 건강·일상 기록을 가족이 함께 관리하는 웹앱입니다.

- 한 번 눌러 기록하기, 루틴, 하루 확인
- 평소와 달라진 점을 알려 주는 건강 신호 (진단 기능이 아닙니다)
- 성향 테스트로 나와 맞는 반려동물 찾기, 우리 아이와의 궁합
- 집밥 만들기: 몸무게와 재료로 양을 계산하고 모자란 영양소 확인
- QR로 병원에 기록 보여주기
- SQLite 기본, Supabase 선택 연결

## 실행

```
PORT=8000 python server.py
```

기록은 `PET_DATA_DIR`(기본 `./data`)에 저장됩니다. 구글 로그인을 쓰려면 `config.json`에
`{"google_client_id": "..."}`를 넣습니다. 데이터와 `config.json`은 저장소에 올리지 않습니다.

## Vercel에 배포

저장소를 가져와 설정을 바꾸지 않고 Deploy를 누르면 됩니다. (Application Preset: Other, Root Directory: `./`)

**체험판 (기본):** 환경변수를 넣지 않으면 샘플 데이터로 열립니다. 화면과 기능 의견을 받는 용도입니다.
방문자가 적은 내용은 그 브라우저에만 처음 연 때부터 최대 100일 저장되고 서버에는 저장되지 않습니다.
구글 로그인과 Supabase 연결은 꺼져 있습니다.

**실제 서비스:** Vercel은 파일을 보관하지 않아 Supabase가 필요합니다.

1. Supabase SQL Editor에서 `supabase.sql`을 실행하고, Storage에 비공개 버킷 `pet-photos`를 만듭니다.
   (앱의 Supabase 연결 화면을 이미 썼다면 버킷은 만들어져 있습니다.)
2. Vercel 환경변수에 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`를 넣고 다시 배포합니다.
   구글 로그인을 쓰려면 `GOOGLE_CLIENT_ID`도 넣습니다.

## 집밥 계산기의 자료

- 재료 성분: USDA FoodData Central, SR Legacy (2018-04). 번호는 `static/meal-data.js`에 있습니다.
- 열량과 최소 영양 기준: FEDIAF Nutritional Guidelines 2025
- 농사로 「반려동물 집밥 만들기」는 상업적 이용 금지(공공누리 제2유형)라 자료를 가져오지 않고 링크만 겁니다.

## 외부 코드

`static/qrcode.js`: qrcode-generator, Kazuhiko Arase, MIT License
