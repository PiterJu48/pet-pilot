"""Vercel 입구 — server.py 의 화면·API 를 그대로 쓴다.

- 환경변수 SUPABASE_URL, SUPABASE_SECRET_KEY 가 둘 다 있으면 실제 서비스 (기록은 Supabase 에 저장)
- 둘 다 없으면 체험판: 샘플로 시작하고 기록은 방문자 브라우저에만 둔다 (demo.py)
- 하나만 있거나 값이 틀리면 안내 화면 (실수로 체험판이 열리지 않게)
"""
import os
import sys
import time

os.environ["PET_DATA_DIR"] = "/tmp/pet"  # 쓸 수 있는 곳은 /tmp 뿐. 사진 캐시로만 쓴다
os.environ["TZ"] = "Asia/Seoul"
time.tzset()
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import demo  # noqa: E402
import server  # noqa: E402
import supa  # noqa: E402
import tryon  # noqa: E402

PROBLEM = ""
try:
    supa.load(server.DATA)
except supa.SupaError as e:
    PROBLEM = e.msg
try:
    tryon.load(server.DATA)
except tryon.TryonError as e:  # AI 키가 틀려도 앱은 열린다. AI 기능만 꺼진다
    print("AI 입혀 보기 설정 오류:", e.msg, flush=True)
KEYS = [bool(os.environ.get(k)) for k in ("SUPABASE_URL", "SUPABASE_SECRET_KEY")]
if any(KEYS) and not all(KEYS):
    PROBLEM = "Supabase 주소와 비밀 키 중 하나가 빠졌어요"
DEMO = not any(KEYS)

PAGE = """<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>펫관리앱 설정</title>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;line-height:1.7;color:#20232a">
<h1 style="font-size:22px">거의 다 됐어요</h1><p><b>%s</b></p>
<p>Vercel 프로젝트의 Settings → Environment Variables 에 <code>SUPABASE_URL</code> 과
<code>SUPABASE_SECRET_KEY</code> 를 넣고 다시 배포(Redeploy)해 주세요.</p></body></html>"""


class handler(server.Handler):
    def page_html(self, html):
        if not DEMO:
            return html
        return (html.replace("<title>", '<meta name="robots" content="noindex, nofollow">\n<title>', 1)
                .replace("<script ", '<script src="static/demo.js"></script>\n<script ', 1))

    def demo_api(self, method):
        if method != "POST" or self.path.split("?")[0] != "/api/demo":
            return self.send_json({"error": "없는 주소예요"}, 404)
        try:
            status, out = demo.run(self.body())
        except server.ApiError as e:
            status, out = e.status, {"data": {"error": e.msg}}
        self.send_json(out, status)

    def route(self, method):
        if DEMO and self.path.startswith("/api/"):
            return self.demo_api(method)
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
