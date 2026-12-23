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

## 외부 코드

`static/qrcode.js`: qrcode-generator, Kazuhiko Arase, MIT License
