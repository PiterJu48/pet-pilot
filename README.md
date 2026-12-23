# 펫관리앱 (pet-pilot)

반려동물의 건강·일상 기록을 가족이 함께 관리하는 웹앱입니다.

- 한 번 눌러 기록하기, 루틴, 하루 확인
- 평소와 달라진 점을 알려 주는 건강 신호 (진단 기능이 아닙니다)
- QR로 병원에 기록 보여주기
- SQLite 기본, Supabase 선택 연결

## 실행

```
PORT=8000 python server.py
```

기록은 `PET_DATA_DIR`(기본 `./data`)에 저장됩니다. 구글 로그인을 쓰려면 `config.json`에
`{"google_client_id": "..."}`를 넣습니다. 데이터와 `config.json`은 저장소에 올리지 않습니다.

## Vercel에 배포

Vercel은 파일을 보관하지 않아 Supabase가 꼭 필요합니다.

1. Supabase SQL Editor에서 `supabase.sql`을 실행하고, Storage에 비공개 버킷 `pet-photos`를 만듭니다.
   (앱의 Supabase 연결 화면을 이미 썼다면 버킷은 만들어져 있습니다.)
2. Vercel에서 이 저장소를 가져오고 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`를 넣습니다.
   구글 로그인을 쓰려면 `GOOGLE_CLIENT_ID`도 넣습니다.

## 외부 코드

`static/qrcode.js`: qrcode-generator, Kazuhiko Arase, MIT License
