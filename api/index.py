"""Vercel 입구 — server.py 의 화면·API 를 그대로 쓴다.

Vercel 은 파일을 보관하지 않으므로 기록은 반드시 Supabase 에 둔다.
환경변수 SUPABASE_URL, SUPABASE_SECRET_KEY 가 없으면 안내 화면만 보여 준다(임시 저장으로 기록을 잃지 않게).
"""
import os
import sys
import time

os.environ["PET_DATA_DIR"] = "/tmp/pet"  # 쓸 수 있는 곳은 /tmp 뿐. 사진 캐시로만 쓴다
os.environ["TZ"] = "Asia/Seoul"
time.tzset()
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import server  # noqa: E402
import supa  # noqa: E402

PROBLEM = ""
try:
    supa.load(server.DATA)
except supa.SupaError as e:
    PROBLEM = e.msg
if not supa.active() and not PROBLEM:
    PROBLEM = "Supabase 주소와 비밀 키가 아직 없어요"

PAGE = """<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>펫관리앱 설정</title>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;line-height:1.7;color:#20232a">
<h1 style="font-size:22px">거의 다 됐어요</h1><p><b>%s</b></p>
<p>Vercel 프로젝트의 Settings → Environment Variables 에 <code>SUPABASE_URL</code> 과
<code>SUPABASE_SECRET_KEY</code> 를 넣고 다시 배포(Redeploy)해 주세요.</p></body></html>"""


class handler(server.Handler):
    def route(self, method):
        if not PROBLEM:
            return super().route(method)
        if self.path.startswith("/api/"):
            return self.send_json({"error": PROBLEM}, 503)
        body = (PAGE % PROBLEM).encode()
        self.send_response(503)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
