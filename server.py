"""펫관리앱 서버 — 파이썬 표준 라이브러리만 사용 (설치 필요 없음).

- 데이터: $DATA/pet.db (SQLite), 사진: $DATA/uploads/
- Supabase 를 연결하면($DATA/supabase.json) DB·사진 모두 Supabase 에 두고 uploads/ 는 캐시로만 쓴다
- 화면: static/ 폴더
"""
import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import string
import sys
import threading
import time
from datetime import datetime, timedelta
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import google_auth
import points
import signals
import supa
import tryon

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("PET_DATA_DIR") or os.environ.get("DATA") or os.path.join(BASE, "data")
UPLOADS = os.path.join(DATA, "uploads")
STATIC = os.path.join(BASE, "static")
DB_PATH = os.path.join(DATA, "pet.db")
os.makedirs(UPLOADS, exist_ok=True)
mimetypes.add_type("image/webp", ".webp")

MAX_BODY = 15 * 1024 * 1024

PET_FIELDS = ["name", "species", "breed", "birthday", "gender", "neutered", "photo",
              "reg_no", "allergies", "diseases", "vet_name", "vet_phone", "memo", "routine",
              "deco"]  # deco: 꾸미기(JSON). 병원 화면과 자랑 피드에는 내보내지 않는다

# 반려동물/가족 단위 기록 테이블: (범위, 필드)
TABLES = {
    "weights": ("pet", ["date", "kg", "memo"]),
    "health": ("pet", ["type", "title", "date", "next_date", "hospital", "cost", "memo"]),
    "daily": ("pet", ["date", "time", "kind", "value", "memo", "level", "src"]),  # src: tap 원터치, check 하루 확인으로 채움, 없음 직접 입력
    "checks": ("pet", ["date", "time", "signs", "memo"]),  # 하루 상태 확인. 쓰기는 /api/checkin 으로만
    "schedules": ("pet", ["title", "kind", "date", "time", "repeat_days", "done", "memo"]),
    "album": ("pet", ["date", "photo", "text"]),
    "expenses": ("family", ["pet_id", "date", "category", "amount", "memo"]),
}


# 약 먹이기. 쓰기는 /api/meds 로만. 이름이 SQL 예약어와 겹치지 않게 start_date·end_date 로 둔다
MED_TABLES = {
    # times: "08:00,20:00", 비어 있으면 필요할 때만. since: 이날부터 빠뜨림을 센다. stock: 남은 개수(모르면 비움)
    "meds": {"name": "TEXT", "per": "REAL", "unit": "TEXT", "times": "TEXT", "every_days": "INTEGER", "start_date": "TEXT",
             "end_date": "TEXT", "since": "TEXT", "stock": "REAL", "gap_hours": "REAL", "memo": "TEXT", "stopped": "INTEGER"},
    # date·slot: 며칠 몇 번째 약인지(같은 칸은 하나만). given: 실제로 준 때. used: 남은 약에서 뺀 개수
    "doses": {"med_id": "INTEGER", "date": "TEXT", "slot": "TEXT", "due": "TEXT", "given": "TEXT", "status": "TEXT",
              "used": "REAL", "memo": "TEXT"},
}
MED_UNITS = ("정", "캡슐", "포", "ml", "방울", "번", "개")


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# SQLite 에서 글자로 들어와도 숫자로 맞춰 두는 칸 (Postgres 는 종류를 엄격히 본다)
NUM_FIELDS = {"kg": float, "cost": float, "amount": float, "repeat_days": int, "done": int}
ALL_TABLES = ["families", "users", "sessions", "pets", *TABLES, *MED_TABLES, "posts", "likes", "comments",
              "shares", "share_views", "tryons", "points"]

# 병원에 보여주기: 고를 수 있는 항목과 기간(시간). 이름·품종·나이 같은 기본 정보는 늘 들어간다
SHARE_ITEMS = ("reg_no", "caution", "meds", "signals", "health", "weights", "daily")
SHARE_HOURS = (1, 24, 72, 168)


def num(k, v):
    if k not in NUM_FIELDS or v is None or isinstance(v, (int, float)):
        return v
    try:
        return NUM_FIELDS[k](float(v))
    except (TypeError, ValueError):
        return None


class Gate:
    """DB 를 옮기는 동안 다른 요청을 막는다."""

    def __init__(self):
        self.cv = threading.Condition()
        self.active = 0
        self.closed = False

    def enter(self):
        with self.cv:
            if self.closed:
                raise ApiError(503, "기록을 Supabase로 옮기는 중이에요. 잠시 뒤 다시 해 주세요")
            self.active += 1

    def leave(self):
        with self.cv:
            self.active -= 1
            self.cv.notify_all()

    def close(self):  # 부른 요청 자신(1)만 남을 때까지 기다린다
        with self.cv:
            if self.closed:
                raise ApiError(503, "이미 옮기는 중이에요")
            self.closed = True
            if not self.cv.wait_for(lambda: self.active <= 1, timeout=30):
                self.closed = False
                raise ApiError(503, "다른 작업이 끝나지 않았어요. 잠시 뒤 다시 해 주세요")

    def open(self):
        with self.cv:
            self.closed = False


GATE = Gate()


def connect():
    return supa.Conn(supa.active()) if supa.active() else connect_local()


def connect_local():
    c = sqlite3.connect(DB_PATH, timeout=15)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    c = connect_local()
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript(
        """
        CREATE TABLE IF NOT EXISTS families(id INTEGER PRIMARY KEY, name TEXT, code TEXT UNIQUE, created TEXT);
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, nickname TEXT,
            pw TEXT, salt TEXT, family_id INTEGER, created TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, created TEXT);
        CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, user_id INTEGER, pet_id INTEGER,
            photo TEXT, text TEXT, created TEXT);
        CREATE TABLE IF NOT EXISTS likes(post_id INTEGER, user_id INTEGER, PRIMARY KEY(post_id, user_id));
        CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, post_id INTEGER, user_id INTEGER,
            text TEXT, created TEXT);
        CREATE TABLE IF NOT EXISTS shares(id INTEGER PRIMARY KEY, token TEXT UNIQUE, family_id INTEGER,
            pet_id INTEGER, user_id INTEGER, items TEXT, created INTEGER, expires INTEGER, revoked INTEGER);
        CREATE TABLE IF NOT EXISTS share_views(id INTEGER PRIMARY KEY, share_id INTEGER, viewed INTEGER);
        CREATE INDEX IF NOT EXISTS idx_share_views ON share_views(share_id);
        CREATE TABLE IF NOT EXISTS tryons(id INTEGER PRIMARY KEY, user_id INTEGER, created TEXT, date TEXT, status TEXT);
        CREATE INDEX IF NOT EXISTS idx_tryons_date ON tryons(date);
        CREATE TABLE IF NOT EXISTS points(id INTEGER PRIMARY KEY, user_id INTEGER, seq INTEGER, ref TEXT, title TEXT,
            free INTEGER, paid INTEGER, free_after INTEGER, paid_after INTEGER, created TEXT);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_points_seq ON points(user_id, seq);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_points_ref ON points(user_id, ref);
        """
    )
    c.execute("CREATE TABLE IF NOT EXISTS pets(id INTEGER PRIMARY KEY, family_id INTEGER, created TEXT, "
              + ", ".join(PET_FIELDS) + ")")
    for t, (_, fields) in TABLES.items():
        cols = [f for f in fields if f != "pet_id"]
        c.execute(f"CREATE TABLE IF NOT EXISTS {t}(id INTEGER PRIMARY KEY, family_id INTEGER, pet_id INTEGER, "
                  f"user_id INTEGER, created TEXT, " + ", ".join(cols) + ")")
        c.execute(f"CREATE INDEX IF NOT EXISTS idx_{t}_fam ON {t}(family_id)")
    for t, cols in MED_TABLES.items():
        c.execute(f"CREATE TABLE IF NOT EXISTS {t}(id INTEGER PRIMARY KEY, family_id INTEGER, pet_id INTEGER, "
                  f"user_id INTEGER, created TEXT, " + ", ".join(f"{k} {v}" for k, v in cols.items()) + ")")
        c.execute(f"CREATE INDEX IF NOT EXISTS idx_{t}_fam ON {t}(family_id)")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_doses_slot ON doses(med_id, date, slot)")
    for t, cols in (("users", ("google_sub", "google_email", "ai_consent", "invite_code")), ("pets", ("routine", "deco")), ("daily", ("level", "src"))):
        have = {r["name"] for r in c.execute(f"PRAGMA table_info({t})")}
        for col in cols:
            if col not in have:
                c.execute(f"ALTER TABLE {t} ADD COLUMN {col} TEXT")
    if "invited_by" not in {r["name"] for r in c.execute("PRAGMA table_info(users)")}:
        c.execute("ALTER TABLE users ADD COLUMN invited_by INTEGER")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google ON users(google_sub)")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_invite ON users(invite_code)")
    c.commit()
    c.close()


def hash_pw(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 120_000).hex()


def new_code(c):
    alphabet = string.ascii_uppercase + string.digits
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        if not c.execute("SELECT 1 FROM families WHERE code=?", (code,)).fetchone():
            return code


def rows(cur):
    return [dict(r) for r in cur.fetchall()]


class ApiError(Exception):
    def __init__(self, status, msg, **extra):
        super().__init__(msg)
        self.status = status
        self.msg = msg
        self.data = {"error": msg, **extra}


class Handler(BaseHTTPRequestHandler):
    server_version = "PetApp/1.0"
    DEMO = False

    def log_message(self, fmt, *args):  # 조용히
        pass

    # ---------- 공통 ----------
    def send_json(self, data, status=200, extra_headers=None):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra_headers or []):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path, cache=False):
        if not os.path.isfile(path):
            self.send_error(404)
            return
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        with open(path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "public, max-age=86400" if cache else "no-store, max-age=0")
        self.end_headers()
        self.wfile.write(body)

    def send_photo(self, name):
        path = os.path.join(UPLOADS, name)
        if supa.active() and not os.path.isfile(path):
            try:
                raw = supa.get_photo(supa.active(), name)
            except supa.SupaError as e:
                print("사진 받기 실패:", e.status, e.detail, flush=True)
                return self.send_error(503)
            if raw is not None:
                tmp = f"{path}.{secrets.token_hex(4)}.tmp"
                with open(tmp, "wb") as f:
                    f.write(raw)
                os.replace(tmp, path)
        return self.send_file(path, cache=True)

    def page_html(self, html):
        """회원가입 옆에 「가입 없이 체험하기」를 함께 둔다. 체험판만 여는 곳(api/index.py)은 바꿔 쓴다."""
        return html.replace("<script ", '<script src="static/demo.js" data-optional></script>\n<script ', 1)

    def demo_api(self, method):
        """체험 기록은 방문자 브라우저가 들고 있다. 회원 DB(connect)는 열지 않는다."""
        import demo  # demo 가 이 파일을 쓰므로 여기서 부른다
        if method != "POST":
            return self.send_json({"error": "없는 주소예요"}, 404)
        try:
            status, out = demo.run(self.body())
        except ApiError as e:
            status, out = e.status, {"data": {"error": e.msg}}
        self.send_json(out, status)

    def send_index(self, page="index.html"):
        """static 파일 주소에 수정 시각을 붙여, 고친 뒤 옛 파일이 캐시에서 나오지 않게 한다."""
        with open(os.path.join(STATIC, page), encoding="utf-8") as f:
            html = self.page_html(f.read())

        def stamp(m):
            path = os.path.join(STATIC, m.group(1))
            v = os.stat(path).st_mtime_ns if os.path.isfile(path) else 0
            return f'"static/{m.group(1)}?v={v}"'

        body = re.sub(r'"static/([\w.-]+)"', stamp, html).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, max-age=0")
        if page == "share.html":
            self.send_header("X-Robots-Tag", "noindex, nofollow")
            self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ApiError(413, "파일이 너무 커요")
        if n == 0:
            return {}
        try:
            return json.loads(self.rfile.read(n).decode() or "{}")
        except Exception:
            raise ApiError(400, "잘못된 요청이에요")

    def token(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        ck = cookies.SimpleCookie(self.headers.get("Cookie", ""))
        return ck["sid"].value if "sid" in ck else None

    def cookie_header(self, token, clear=False):
        https = self.headers.get("X-Forwarded-Proto", "") == "https"
        attrs = "Path=/; HttpOnly; " + ("SameSite=None; Secure" if https else "SameSite=Lax")
        if clear:
            return ("Set-Cookie", f"sid=; Max-Age=0; {attrs}")
        return ("Set-Cookie", f"sid={token}; Max-Age={60*60*24*180}; {attrs}")

    def user(self, c, required=True):
        t = self.token()
        u = None
        if t:
            u = c.execute("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?",
                          (t,)).fetchone()
        if not u and required:
            raise ApiError(401, "로그인이 필요해요")
        return u

    # ---------- 라우팅 ----------
    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")

    def route(self, method):
        url = urlparse(self.path)
        path = url.path
        if not path.startswith("/api/"):
            if method != "GET":
                return self.send_error(405)
            if path in ("/", "/index.html"):
                return self.send_index()
            if path == "/share":  # 병원이 보는 화면. 열쇠는 주소의 # 뒤에 있어 서버 접속 기록에 남지 않는다
                return self.send_index("share.html")
            if path.startswith("/static/"):
                name = os.path.basename(path)
                return self.send_file(os.path.join(STATIC, name))
            if path.startswith("/uploads/"):
                name = os.path.basename(path)
                if not re.fullmatch(r"[0-9a-f]+\.(jpg|png|webp|gif)", name):
                    return self.send_error(404)
                return self.send_photo(name)
            return self.send_index()

        if path == "/api/demo":
            return self.demo_api(method)

        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        parts = [p for p in path[5:].split("/") if p]
        try:
            GATE.enter()
        except ApiError as e:
            return self.send_json({"error": e.msg}, e.status)
        c = connect()
        try:
            res = self.api(c, method, parts, q)
            c.commit()
            if isinstance(res, tuple):
                self.send_json(res[0], extra_headers=res[1])
            else:
                self.send_json(res)
        except ApiError as e:
            self.send_json(e.data, e.status)
        except supa.SupaError as e:
            print("Supabase 오류:", e.status, e.detail, flush=True)
            self.send_json({"error": e.msg}, 503)
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            self.send_json({"error": "서버 오류가 났어요: " + str(e)}, 500)
        finally:
            c.close()
            GATE.leave()

    def api(self, c, m, p, q):
        self.earned = []
        res = self.handle_api(c, m, p, q)
        if self.earned and isinstance(res, dict):  # 화면이 「+10P」를 띄운다
            res["earned"] = self.earned
        return res

    def handle_api(self, c, m, p, q):
        head = p[0] if p else ""

        # ----- 회원 -----
        if head == "config" and m == "GET":
            return {"google_client_id": google_auth.client_id()}
        if head == "google" and m == "POST":
            return self.google(c, link=len(p) == 2 and p[1] == "link")
        if head == "signup" and m == "POST":
            return self.signup(c)
        if head == "login" and m == "POST":
            b = self.body()
            u = c.execute("SELECT * FROM users WHERE username=?", ((b.get("username") or "").strip(),)).fetchone()
            if not u or not hmac.compare_digest(u["pw"], hash_pw(b.get("password") or "", u["salt"])):
                raise ApiError(400, "아이디 또는 비밀번호가 맞지 않아요")
            return self.make_session(c, u["id"])
        if head == "logout" and m == "POST":
            t = self.token()
            if t:
                c.execute("DELETE FROM sessions WHERE token=?", (t,))
            return {"ok": True}, [self.cookie_header("", clear=True)]

        if head == "share-view" and m == "POST":  # 로그인 없이 병원이 부른다
            return self.share_view(c)

        u = self.user(c)
        fid = u["family_id"]

        if head == "me":
            return self.me(c, u)
        if head == "supabase":
            return self.supabase(c, m, u)
        if head == "points":
            return self.points(c, m, p, u)
        if head == "tryon":
            return self.tryon(c, m, p, u)
        if head == "family":
            b = self.body()
            if m == "PUT" and len(p) == 1:
                c.execute("UPDATE families SET name=? WHERE id=?", ((b.get("name") or "").strip()[:30] or "우리 가족", fid))
                return {"ok": True}
            if m == "POST" and len(p) == 2 and p[1] == "join":
                f = c.execute("SELECT * FROM families WHERE code=?", ((b.get("code") or "").strip().upper(),)).fetchone()
                if not f:
                    raise ApiError(400, "가족 코드를 찾을 수 없어요")
                c.execute("UPDATE users SET family_id=? WHERE id=?", (f["id"], u["id"]))
                return {"ok": True}

        if head == "upload" and m == "POST":
            return self.upload()

        if head == "pets":
            return self.pets(c, m, p, u)

        if head == "shares":
            return self.shares(c, m, p, q, u)

        if head == "meds":
            return self.meds(c, m, p, q, u)
        if head == "checkin":
            return self.checkin(c, m, q, u)
        if head == "signals" and m == "GET":
            pid = self.own_pet(c, q.get("pet_id"), fid)
            if pid is None:
                raise ApiError(400, "반려동물을 골라 주세요")
            return self.signals(c, pid, self.day(q.get("date")))

        if head == "t" and len(p) >= 2 and p[1] in TABLES:
            if p[1] == "checks" and m != "GET":
                raise ApiError(404, "없는 주소예요")
            return self.table(c, m, p, q, u)

        if head == "feed":
            return self.feed(c, m, p, q, u)
        if head == "comments" and m == "DELETE" and len(p) == 2:
            c.execute("DELETE FROM comments WHERE id=? AND user_id=?", (int(p[1]), u["id"]))
            return {"ok": True}

        raise ApiError(404, "없는 주소예요")

    # ---------- 회원 ----------
    def signup(self, c):
        b = self.body()
        username = (b.get("username") or "").strip()
        pw = b.get("password") or ""
        nickname = (b.get("nickname") or "").strip()[:20]
        if not re.fullmatch(r"[A-Za-z0-9_]{3,20}", username):
            raise ApiError(400, "아이디는 영문·숫자 3~20자로 적어 주세요")
        if len(pw) < 4:
            raise ApiError(400, "비밀번호는 4자 이상으로 적어 주세요")
        if not nickname:
            raise ApiError(400, "닉네임을 적어 주세요")
        if c.execute("SELECT 1 FROM users WHERE username=?", (username,)).fetchone():
            raise ApiError(400, "이미 쓰고 있는 아이디예요")
        by = self.find_inviter(c, b)
        fam_id = self.pick_family(c, b, nickname)
        by_id = by["id"] if by and by["family_id"] != fam_id else None
        salt = secrets.token_hex(8)
        cur = c.execute("INSERT INTO users(username, nickname, pw, salt, family_id, created, invited_by) VALUES(?,?,?,?,?,?,?)",
                        (username, nickname, hash_pw(pw, salt), salt, fam_id, now(), by_id))
        return self.make_session(c, cur.lastrowid, same_family=bool(by and not by_id))

    def find_inviter(self, c, b):
        """초대 코드는 안 적어도 된다. 적었는데 틀리면 가입 전에 알려 준다."""
        code = re.sub(r"[\s-]", "", str(b.get("invite") or "")).upper()
        if not code:
            return None
        by = points.inviter(c, code)
        if not by:
            raise ApiError(400, "초대 코드를 찾을 수 없어요. 6자리 가족 코드라면 「가족 코드로 참여」에 넣어 주세요" if len(code) == 6
                           else "초대 코드를 찾을 수 없어요. 다시 확인하거나 칸을 비우고 가입해 주세요")
        return by

    def pick_family(self, c, b, nickname):
        if b.get("mode") == "join":
            f = c.execute("SELECT * FROM families WHERE code=?", ((b.get("code") or "").strip().upper(),)).fetchone()
            if not f:
                raise ApiError(400, "가족 코드를 찾을 수 없어요")
            return f["id"]
        name = (b.get("family_name") or "").strip()[:30] or f"{nickname}네 가족"
        return c.execute("INSERT INTO families(name, code, created) VALUES(?,?,?)",
                         (name, new_code(c), now())).lastrowid

    def google(self, c, link=False):
        """구글 로그인·가입. link=True 면 지금 로그인한 계정에 구글을 연결한다."""
        me = self.user(c) if link else None
        b = self.body()
        try:
            g = google_auth.verify(str(b.get("credential") or ""))
        except google_auth.GoogleAuthError as e:
            raise ApiError(400, str(e))
        owner = c.execute("SELECT id FROM users WHERE google_sub=?", (g["sub"],)).fetchone()
        if link:
            if owner and owner["id"] != me["id"]:
                raise ApiError(400, "이미 다른 계정에 연결된 구글 계정이에요")
            if me["google_sub"] and me["google_sub"] != g["sub"]:
                raise ApiError(400, "이미 다른 구글 계정이 연결돼 있어요")
            c.execute("UPDATE users SET google_sub=?, google_email=? WHERE id=?", (g["sub"], g["email"], me["id"]))
            return {"ok": True}
        if owner:
            return self.make_session(c, owner["id"])
        if not b.get("signup"):  # 처음 온 사람: 닉네임·가족을 먼저 고르게 한다
            return {"need_signup": True, "name": g["name"][:20], "email": g["email"]}
        nickname = (b.get("nickname") or "").strip()[:20]
        if not nickname:
            raise ApiError(400, "닉네임을 적어 주세요")
        by = self.find_inviter(c, b)
        fam_id = self.pick_family(c, b, nickname)
        by_id = by["id"] if by and by["family_id"] != fam_id else None
        # 비밀번호가 빈 값이라 아이디·비밀번호 로그인은 되지 않는다
        cur = c.execute("INSERT INTO users(username, nickname, pw, salt, family_id, created, google_sub, google_email, invited_by) "
                        "VALUES(?,?,'','',?,?,?,?,?)",
                        ("g_" + secrets.token_hex(8), nickname, fam_id, now(), g["sub"], g["email"], by_id))
        return self.make_session(c, cur.lastrowid, same_family=bool(by and not by_id))

    def make_session(self, c, uid, **extra):
        t = secrets.token_urlsafe(32)
        c.execute("INSERT INTO sessions(token, user_id, created) VALUES(?,?,?)", (t, uid, now()))
        return {"ok": True, "token": t, **extra}, [self.cookie_header(t)]

    def me(self, c, u):
        f = c.execute("SELECT * FROM families WHERE id=?", (u["family_id"],)).fetchone()
        members = rows(c.execute("SELECT id, nickname, username FROM users WHERE family_id=? ORDER BY id",
                                 (u["family_id"],)))
        return {"user": {"id": u["id"], "username": u["username"], "nickname": u["nickname"],
                         "google": bool(u["google_sub"]), "google_email": u["google_email"], "has_pw": bool(u["pw"])},
                "family": dict(f) if f else None, "members": members}

    def is_owner(self, c, u):  # 이 서버에 처음 가입한 사람 = 앱 주인
        return c.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()["id"] == u["id"]

    # ---------- 포인트 ----------
    def earn(self, c, u, key, day=None):
        """포인트를 못 적어도 기록은 그대로 저장한다. 지난 기록을 몰아 적은 것은 세지 않는다(시차를 생각해 하루 차이는 봐준다)."""
        if day is not None:
            near = {(datetime.now() + timedelta(days=n)).strftime("%Y-%m-%d") for n in (-1, 0, 1)}
            if day not in near:
                return
        try:
            self.earned += points.earn(c, u["id"], key)
        except (points.Busy, supa.SupaError, sqlite3.Error) as e:
            print("포인트 적기 실패:", key, repr(e), flush=True)

    def points(self, c, m, p, u):
        if m != "POST" or len(p) > 2:
            raise ApiError(404, "없는 주소예요")
        try:
            if len(p) == 1:
                self.earned += points.catch_up(c, u)
                return points.state(c, u, self.DEMO)
            if p[1] == "share":  # 정말 보냈는지는 알 수 없어 조금만, 주 1번
                self.earned += points.earn(c, u["id"], "share")
                return points.state(c, u, self.DEMO)
            if p[1] == "buy":
                b = self.body()
                item = b.get("item")
                if not isinstance(item, str) or item not in points.SHOP:
                    raise ApiError(400, "없는 물건이에요")
                if b.get("price") != points.SHOP[item][2]:
                    raise ApiError(409, "가격이 바뀌었어요. 다시 확인해 주세요", code="price")
                points.buy(c, u, item)
                return points.state(c, u, self.DEMO)
        except points.Short as e:
            raise ApiError(400, f"포인트가 {e.need - e.have}P 모자라요", code="short")
        except points.Busy:
            raise ApiError(503, "잠시 뒤 다시 해 주세요")
        raise ApiError(404, "없는 주소예요")

    def check_deco(self, c, deco, u, old=None):
        """상점 물건은 가족이 연 것이거나 이미 쓰던 것만 저장한다."""
        need = points.paid_deco(deco) - points.paid_deco(old)
        if need and not need <= set(points.owned(c, u["family_id"])):
            raise ApiError(403, "포인트로 먼저 열어야 쓸 수 있어요", code="locked")

    # ---------- AI로 입혀 보기 ----------
    def tryon(self, c, m, p, u):
        sub = p[1] if len(p) == 2 else "" if len(p) == 1 else None
        try:
            if sub == "setup":
                return self.tryon_setup(c, m, u)
            if sub == "consent" and m == "POST":
                b = self.body()
                if b.get("adult") is not True or b.get("send") is not True:
                    raise ApiError(400, "두 가지 모두 확인해 주세요")
                c.execute("UPDATE users SET ai_consent=? WHERE id=?", (f"{tryon.CONSENT}|{now()}", u["id"]))
                return {"ok": True}
            if sub == "consent" and m == "DELETE":
                c.execute("UPDATE users SET ai_consent=NULL WHERE id=?", (u["id"],))
                return {"ok": True}
            if sub == "" and m == "GET":
                return self.tryon_state(c, u)
            if sub == "" and m == "POST":
                return self.tryon_make(c, u)
        except tryon.TryonError as e:
            raise ApiError(400, e.msg)
        raise ApiError(404, "없는 주소예요")

    def tryon_state(self, c, u):
        cfg, pv = tryon.active(), tryon.provider()
        res = {"ready": bool(cfg), "owner": self.is_owner(c, u), "company": pv["company"], "country": pv["country"],
               "consent": (u["ai_consent"] or "").split("|")[0] == tryon.CONSENT}
        if cfg:
            mine, tried, total = self.tryon_count(c, u["id"])
            left = max(0, cfg["user_limit"] - mine) if tried < cfg["user_limit"] * 2 else 0
            res.update(limit=cfg["user_limit"], left=min(left, max(0, cfg["total_limit"] - total)), full=total >= cfg["total_limit"])
        return res

    def tryon_count(self, c, uid, upto=None):
        """오늘 쓴 횟수: (내가 받은 것, 실패까지 센 내 시도, 앱 전체). fail 은 AI에 닿지 않아 돈이 들지 않은 것."""
        r = c.execute("SELECT coalesce(sum(CASE WHEN user_id=? AND status<>'lost' THEN 1 ELSE 0 END),0) AS mine, "
                      "coalesce(sum(CASE WHEN user_id=? THEN 1 ELSE 0 END),0) AS tried, count(*) AS n "
                      "FROM tryons WHERE date=? AND status<>'fail' AND id<=?",
                      (uid, uid, now()[:10], 2 ** 53 if upto is None else upto)).fetchone()
        return int(r["mine"]), int(r["tried"]), int(r["n"])

    def tryon_make(self, c, u):
        cfg = tryon.active()
        if not cfg:
            raise ApiError(400, "아직 AI가 연결되지 않았어요", code="off")
        if not self.tryon_state(c, u)["consent"]:
            raise ApiError(403, "먼저 안내를 읽고 동의해 주세요", code="consent")
        b = self.body()
        pid = self.own_pet(c, b.get("pet_id"), u["family_id"])
        if pid is None:
            raise ApiError(400, "반려동물을 골라 주세요")
        if b.get("kind") not in tryon.KINDS or b.get("ratio") not in tryon.RATIOS:
            raise ApiError(400, "잘못된 요청이에요")
        images = tryon.image(b.get("pet")), tryon.image(b.get("item"))
        species = c.execute("SELECT species FROM pets WHERE id=?", (pid,)).fetchone()["species"]
        # 먼저 한 줄을 적고 내 줄까지 세므로, 여러 명이 동시에 눌러도 한도를 넘지 않는다.
        # AI를 기다리는 동안 다른 사람의 기록을 막지 않게 바로 저장(commit)한다
        rid = c.execute("INSERT INTO tryons(user_id, created, date, status) VALUES(?,?,?,'wait')",
                        (u["id"], now(), now()[:10])).lastrowid
        c.commit()

        def mark(status):
            c.execute("UPDATE tryons SET status=? WHERE id=?", (status, rid))
            c.commit()

        mine, tried, total = self.tryon_count(c, u["id"], rid)
        if total > cfg["total_limit"] or mine > cfg["user_limit"] or tried > cfg["user_limit"] * 2:
            mark("fail")
            raise ApiError(429, "오늘 앱 전체에서 쓸 수 있는 횟수가 끝났어요. 내일 다시 해 주세요" if total > cfg["total_limit"]
                           else "오늘 쓸 수 있는 횟수를 다 썼어요. 내일 다시 해 주세요", code="limit")
        try:
            out = tryon.make(species, b["kind"], *images, b["ratio"])
        except tryon.TryonError as e:
            mark("lost" if e.billed else "fail")
            print("AI 입혀 보기 실패:", e.detail, flush=True)
            raise ApiError(502, e.msg)
        except Exception:
            mark("lost")
            raise
        mark("done")
        return {"image": out, "left": self.tryon_state(c, u)["left"]}

    def tryon_setup(self, c, m, u):
        """앱 주인만. 키는 저장만 하고 돌려주지 않는다."""
        if not self.is_owner(c, u):
            raise ApiError(403, "앱을 처음 만든 사람만 연결할 수 있어요")
        cfg, pv = tryon.active(), tryon.provider()
        fixed = bool(cfg and cfg.get("env")) or bool(os.environ.get("VERCEL"))
        if m == "GET":
            return {"ready": bool(cfg), "env": fixed, "label": pv["label"], "won": pv["won"], "used": self.tryon_count(c, u["id"])[2],
                    **{k: (cfg or {}).get(k, v[0]) for k, v in tryon.LIMITS.items()}}
        if fixed:
            raise ApiError(400, "이 주소에서는 서버 환경변수로만 바꿀 수 있어요")
        if m == "DELETE":
            tryon.save(None)
            return {"ok": True}
        if m != "POST":
            raise ApiError(404, "없는 주소예요")
        b = self.body()
        if b.get("terms") is not True:
            raise ApiError(400, "약관을 확인했다는 칸을 눌러 주세요")
        key = str(b.get("key") or "").strip()
        if key or not cfg:
            key = tryon.clean_key(key)
            tryon.check(key)  # 모델 정보만 물어본다. 비용은 들지 않는다
        else:
            key = cfg["key"]
        tryon.save({"provider": "gemini", "key": key, **{k: tryon.limit(k, b.get(k)) for k in tryon.LIMITS}})
        return {"ok": True}

    # ---------- Supabase 연결 ----------
    def supabase(self, c, m, u):
        """이 서버에 처음 가입한 사람(앱 주인)만 연결할 수 있다. 키는 저장만 하고 돌려주지 않는다."""
        owner = self.is_owner(c, u)
        cur = supa.active()
        if m == "GET":
            res = {"connected": bool(cur), "owner": owner}
            if owner:
                res["url"] = cur["url"] if cur else ""
                with open(os.path.join(BASE, "supabase.sql"), encoding="utf-8") as f:
                    res["sql"] = f.read()
            return res
        if m != "POST":
            raise ApiError(404, "없는 주소예요")
        if not owner:
            raise ApiError(403, "앱을 처음 만든 사람만 연결할 수 있어요")
        b = self.body()
        try:
            cfg = {"url": supa.clean_url(str(b.get("url") or "")), "key": supa.clean_key(str(b.get("key") or ""))}
        except supa.SupaError as e:
            raise ApiError(400, e.msg)
        GATE.close()
        try:
            if supa.active():
                raise ApiError(400, "이미 연결돼 있어요")
            supa.Conn(cfg).execute("SELECT count(invite_code) AS n FROM users")  # 예전 SQL 로 만든 표면 여기서 멈춘다
            remote = supa.Conn(cfg).execute("SELECT count(*) AS n FROM users").fetchone()["n"]
            supa.ensure_bucket(cfg)
            if remote:
                if not b.get("use_existing"):
                    return {"has_data": remote}
                supa.save(cfg)
                return {"ok": True, "relogin": True}
            data = {}
            for t in ALL_TABLES:
                data[t] = [{k: num(k, v.replace("\x00", "") if isinstance(v, str) else v) for k, v in r.items()}
                           for r in rows(c.execute(f"SELECT * FROM {t}"))]
            photos = [n for n in os.listdir(UPLOADS) if re.fullmatch(r"[0-9a-f]+\.(jpg|png|webp|gif)", n)]
            for n in photos:
                with open(os.path.join(UPLOADS, n), "rb") as f:
                    supa.put_photo(cfg, n, f.read(), mimetypes.guess_type(n)[0] or "application/octet-stream")
            moved = supa.rpc(cfg, "petapp_import", {"data": data})
            if any(moved.get(t) != len(data[t]) for t in ALL_TABLES):
                raise ApiError(500, "옮긴 기록 수가 맞지 않아 연결하지 않았어요")
            supa.save(cfg)
            return {"ok": True, "moved": moved, "photos": len(photos)}
        finally:
            GATE.open()

    # ---------- 사진 ----------
    def upload(self):
        b = self.body()
        data = b.get("data") or ""
        mt = re.match(r"data:image/(jpeg|jpg|png|webp|gif);base64,", data)
        if not mt:
            raise ApiError(400, "사진 파일만 올릴 수 있어요")
        ext = {"jpeg": "jpg"}.get(mt.group(1), mt.group(1))
        raw = base64.b64decode(data[mt.end():])
        name = secrets.token_hex(12) + "." + ext
        with open(os.path.join(UPLOADS, name), "wb") as f:
            f.write(raw)
        if supa.active():
            try:
                supa.put_photo(supa.active(), name, raw, "image/" + ("jpeg" if ext == "jpg" else ext))
            except supa.SupaError:
                os.remove(os.path.join(UPLOADS, name))
                raise
        return {"url": "uploads/" + name}

    # ---------- 반려동물 ----------
    def own_pet(self, c, pet_id, fid):
        if pet_id in (None, ""):
            return None
        r = c.execute("SELECT id FROM pets WHERE id=? AND family_id=?", (int(pet_id), fid)).fetchone()
        if not r:
            raise ApiError(400, "반려동물을 찾을 수 없어요")
        return r["id"]

    def pets(self, c, m, p, u):
        fid = u["family_id"]
        if m == "GET":
            return rows(c.execute("SELECT * FROM pets WHERE family_id=? ORDER BY id", (fid,)))
        if m == "POST":
            b = self.body()
            if not (b.get("name") or "").strip():
                raise ApiError(400, "이름을 적어 주세요")
            self.check_deco(c, b.get("deco"), u)
            vals = [b.get(f) for f in PET_FIELDS]
            cur = c.execute(f"INSERT INTO pets(family_id, created, {', '.join(PET_FIELDS)}) VALUES(?,?,"
                            + ",".join("?" * len(PET_FIELDS)) + ")", [fid, now()] + vals)
            self.earn(c, u, "pet")
            return dict(c.execute("SELECT * FROM pets WHERE id=?", (cur.lastrowid,)).fetchone())
        if len(p) == 2:
            pid = self.own_pet(c, p[1], fid)
            if m == "PUT":
                b = self.body()
                keys = [f for f in PET_FIELDS if f in b]
                if "deco" in b:
                    self.check_deco(c, b["deco"], u, c.execute("SELECT deco FROM pets WHERE id=?", (pid,)).fetchone()["deco"])
                if keys:
                    c.execute(f"UPDATE pets SET {', '.join(k + '=?' for k in keys)} WHERE id=?",
                              [b[k] for k in keys] + [pid])
                if (b.get("routine") or "{}") != "{}":
                    self.earn(c, u, "routine")
                return dict(c.execute("SELECT * FROM pets WHERE id=?", (pid,)).fetchone())
            if m == "DELETE":
                c.execute("DELETE FROM share_views WHERE share_id IN (SELECT id FROM shares WHERE pet_id=?)", (pid,))
                c.execute("DELETE FROM shares WHERE pet_id=?", (pid,))
                c.execute("DELETE FROM doses WHERE pet_id=?", (pid,))
                c.execute("DELETE FROM meds WHERE pet_id=?", (pid,))
                c.execute("DELETE FROM pets WHERE id=?", (pid,))
                for t, (scope, _) in TABLES.items():
                    if scope == "pet":
                        c.execute(f"DELETE FROM {t} WHERE pet_id=?", (pid,))
                    else:
                        c.execute(f"UPDATE {t} SET pet_id=NULL WHERE pet_id=?", (pid,))
                return {"ok": True}
        raise ApiError(404, "없는 주소예요")

    # ---------- 병원에 보여주기 ----------
    def shares(self, c, m, p, q, u):
        """보호자용: 공유 만들기·목록·끊기. 끊은 공유도 열람 기록을 볼 수 있게 남겨 둔다."""
        fid, t = u["family_id"], int(time.time())
        if m == "GET" and len(p) == 1:
            pid = self.own_pet(c, q.get("pet_id"), fid)
            out = rows(c.execute(
                "SELECT s.*, us.nickname AS by_name, "
                "(SELECT COUNT(*) FROM share_views v WHERE v.share_id=s.id) AS views "
                "FROM shares s LEFT JOIN users us ON us.id=s.user_id WHERE s.pet_id=? ORDER BY s.id DESC LIMIT 30", (pid,)))
            for s in out:
                s["items"] = s["items"].split(",") if s["items"] else []
                s["active"] = not s["revoked"] and s["expires"] > t
                s["seen"] = [r["viewed"] for r in rows(c.execute(
                    "SELECT viewed FROM share_views WHERE share_id=? ORDER BY id DESC LIMIT 20", (s["id"],)))] if s["views"] else []
                if not s["active"]:
                    s["token"] = None
            return out
        if m == "POST" and (len(p) == 1 or p[1:] == ["preview"]):
            b = self.body()
            pid = self.own_pet(c, b.get("pet_id"), fid)
            if pid is None:
                raise ApiError(400, "반려동물을 골라 주세요")
            if len(p) == 1 and b.get("hours") not in SHARE_HOURS:
                raise ApiError(400, "공유할 기간을 골라 주세요")
            want = b.get("items")
            items = [k for k in SHARE_ITEMS if isinstance(want, list) and k in want]
            if not items:
                raise ApiError(400, "보여줄 항목을 하나 이상 골라 주세요")
            if len(p) == 2:  # 미리보기: 병원이 받을 내용만 돌려주고 공유 링크는 만들지 않는다
                return {**self.share_data(c, pid, items, t), "preview": True}
            cur = c.execute("INSERT INTO shares(token, family_id, pet_id, user_id, items, created, expires, revoked) "
                            "VALUES(?,?,?,?,?,?,?,0)",
                            (secrets.token_hex(16), fid, pid, u["id"], ",".join(items), t, t + b["hours"] * 3600))
            return {"id": cur.lastrowid}
        if m == "DELETE" and len(p) == 2:
            c.execute("UPDATE shares SET revoked=1 WHERE id=? AND family_id=?", (int(p[1]), fid))
            return {"ok": True}
        raise ApiError(404, "없는 주소예요")

    def share_view(self, c):
        """병원용: QR 의 열쇠를 확인하고 보호자가 고른 항목만 읽기 전용으로 준다."""
        token, t = str(self.body().get("token") or ""), int(time.time())
        s = c.execute("SELECT * FROM shares WHERE token=?", (token,)).fetchone() if re.fullmatch(r"[0-9a-f]{32}", token) else None
        if not s:
            raise ApiError(404, "공유 링크를 찾을 수 없어요. QR을 다시 찍어 주세요")
        if s["revoked"]:
            raise ApiError(410, "보호자가 공유를 끝냈어요")
        if s["expires"] <= t:
            raise ApiError(410, "공유 기간이 끝났어요. 보호자에게 새 QR을 요청해 주세요")
        me = self.user(c, required=False)
        out = {**self.share_data(c, s["pet_id"], s["items"].split(","), t), "expires": s["expires"],
               "preview": bool(me and me["family_id"] == s["family_id"])}
        if not out["preview"]:  # 가족이 미리 본 것은 세지 않고, 1분 안의 새로고침은 한 번으로 친다
            last = c.execute("SELECT MAX(viewed) AS v FROM share_views WHERE share_id=?", (s["id"],)).fetchone()["v"]
            if not last or t - last >= 60:
                c.execute("INSERT INTO share_views(share_id, viewed) VALUES(?,?)", (s["id"], t))
        return out

    def share_data(self, c, pid, items, t):
        """병원 화면과 미리보기가 함께 쓰는 내용. 비용·연락처·가족 정보는 어떤 경우에도 넣지 않는다."""
        pet = c.execute("SELECT * FROM pets WHERE id=?", (pid,)).fetchone()
        if not pet:
            raise ApiError(404, "공유 링크를 찾을 수 없어요")
        keys = ["name", "species", "breed", "birthday", "gender", "neutered", "photo"]
        if "reg_no" in items:
            keys.append("reg_no")
        if "caution" in items:
            keys += ["allergies", "diseases"]
        out = {"items": items, "pet": {k: pet[k] for k in keys}}
        if "signals" in items:
            day = datetime.fromtimestamp(t).strftime("%Y-%m-%d")
            out["signals"] = self.signals(c, pid, day)
            since = (datetime.fromisoformat(day) - timedelta(days=13)).strftime("%Y-%m-%d")
            out["checks"] = rows(c.execute("SELECT date, signs, memo FROM checks WHERE pet_id=? AND date>=? AND date<=? "
                                           "ORDER BY date DESC, id DESC", (pid, since, day)))
        if "meds" in items:  # 준 사람은 가족 정보라 넣지 않는다
            since = datetime.fromtimestamp(t - 13 * 86400).strftime("%Y-%m-%d")
            out["doses"] = rows(c.execute("SELECT med_id, date, slot, due, given, status, memo FROM doses WHERE pet_id=? AND date>=? "
                                          "ORDER BY date DESC, given DESC, id DESC", (pid, since)))
            recent = {x["med_id"] for x in out["doses"]}
            day = datetime.fromtimestamp(t).strftime("%Y-%m-%d")
            out["meds"] = [x for x in rows(c.execute("SELECT id, name, per, unit, times, every_days, start_date, end_date, since, memo, "
                                                     "stopped FROM meds WHERE pet_id=? ORDER BY id", (pid,)))
                           if x["id"] in recent or not (x["stopped"] or (x["end_date"] and x["end_date"] < day))]
        if "health" in items:
            out["health"] = rows(c.execute("SELECT type, title, date, next_date, hospital, memo FROM health "
                                           "WHERE pet_id=? ORDER BY date DESC, id DESC", (pid,)))
        if "weights" in items:
            out["weights"] = rows(c.execute("SELECT date, kg, memo FROM weights WHERE pet_id=? "
                                            "ORDER BY date DESC, id DESC LIMIT 20", (pid,)))
        if "daily" in items:
            since = datetime.fromtimestamp(t - 14 * 86400).strftime("%Y-%m-%d")
            out["daily"] = rows(c.execute("SELECT date, time, kind, value, memo, level, src FROM daily WHERE pet_id=? AND date>=? "
                                          "ORDER BY date DESC, time DESC", (pid, since)))
        return out

    # ---------- 하루 확인·건강 신호 ----------
    def day(self, s):
        try:
            return datetime.strptime(str(s or ""), "%Y-%m-%d").strftime("%Y-%m-%d")
        except ValueError:
            raise ApiError(400, "날짜가 맞지 않아요")

    def signals(self, c, pid, day):
        since = (datetime.fromisoformat(day) - timedelta(days=30)).strftime("%Y-%m-%d")
        pet = c.execute("SELECT * FROM pets WHERE id=?", (pid,)).fetchone()
        get = lambda sql, *a: rows(c.execute(sql, (pid, *a)))  # noqa: E731
        return signals.build(
            pet, get("SELECT date, kg FROM weights WHERE pet_id=? AND date<=? ORDER BY date DESC, id DESC", day),
            get("SELECT date, kind, value, level, src FROM daily WHERE pet_id=? AND date>=? AND date<=?", since, day),
            get("SELECT id, date, signs FROM checks WHERE pet_id=? AND date>=? AND date<=?", since, day), day)

    def checkin(self, c, m, q, u):
        """하루 한 번 확인. 루틴에서 아직 안 적은 만큼만 채우고, 채운 기록은 src='check' 로 구분한다."""
        fid = u["family_id"]
        if m == "DELETE":
            pid, day = self.own_pet(c, q.get("pet_id"), fid), self.day(q.get("date"))
            c.execute("DELETE FROM daily WHERE pet_id=? AND date=? AND src='check'", (pid, day))
            c.execute("DELETE FROM checks WHERE pet_id=? AND date=?", (pid, day))
            return {"ok": True}
        if m != "POST":
            raise ApiError(404, "없는 주소예요")
        b = self.body()
        day, same = self.day(b.get("date")), bool(b.get("same"))
        if day > (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d"):
            raise ApiError(400, "아직 오지 않은 날이에요")
        ids = b.get("pet_ids")
        if not isinstance(ids, list) or not ids:
            raise ApiError(400, "반려동물을 골라 주세요")
        ids = [self.own_pet(c, i, fid) for i in dict.fromkeys(ids)]
        want = b.get("signs") if isinstance(b.get("signs"), list) and not same else []
        signs = ",".join(k for k in signals.SIGNS if k in want)
        lv = b.get("levels") if isinstance(b.get("levels"), dict) and not same else {}
        memo, clock, done = str(b.get("memo") or "").strip()[:500], str(b.get("time") or "")[:5], []
        for pid in ids:
            if same and c.execute("SELECT 1 AS x FROM checks WHERE pet_id=? AND date=?", (pid, day)).fetchone():
                continue  # 가족이 이미 확인한 내용을 '평소대로'로 덮지 않는다
            c.execute("DELETE FROM daily WHERE pet_id=? AND date=? AND src='check'", (pid, day))
            c.execute("DELETE FROM checks WHERE pet_id=? AND date=?", (pid, day))
            c.execute("INSERT INTO checks(family_id, pet_id, user_id, created, date, time, signs, memo) VALUES(?,?,?,?,?,?,?,?)",
                      (fid, pid, u["id"], now(), day, clock, signs, memo))
            have = rows(c.execute("SELECT kind, value, level FROM daily WHERE pet_id=? AND date=?", (pid, day)))
            usual = signals.routine_of(c.execute("SELECT * FROM pets WHERE id=?", (pid,)).fetchone())
            for kind in ("food", "walk", "poop", "water"):
                mine, x = [r for r in have if r["kind"] == kind], lv.get(kind)
                if x == "skip":
                    continue
                if x in (signals.BAD_POOP if kind == "poop" else signals.LEVELS[kind]):
                    new = [] if any(x in (r["value"], r["level"]) for r in mine) else [(x, None) if kind == "poop" else (None, x)]
                elif kind in usual and not any(signals.is_bad(r) for r in mine):
                    new = [("정상", None) if kind == "poop" else (usual[kind]["v"], "normal")] * (usual[kind]["n"] - len(mine))
                else:
                    new = []
                for value, level in new:
                    c.execute("INSERT INTO daily(family_id, pet_id, user_id, created, date, time, kind, value, level, src) "
                              "VALUES(?,?,?,?,?,'',?,?,?,'check')", (fid, pid, u["id"], now(), day, kind, value, level))
            done.append(pid)
        if done:  # 「평소대로」와 「달랐어요」에 똑같이 준다. 차이를 두면 사실과 다르게 적게 된다
            self.earn(c, u, "check", day)
        return {"ok": True, "done": done}

    # ---------- 약 먹이기 ----------
    def med_fields(self, b):
        """화면에서 온 약 정보를 검사해 저장할 모양으로 바꾼다. stock 은 보냈을 때만 넣는다."""
        def n(k, lo, hi, what, need=False):
            v = signals.number(b.get(k))
            if v is None and not need and b.get(k) in (None, ""):
                return None
            if v is None or not lo <= v <= hi:
                raise ApiError(400, f"{what} 다시 확인해 주세요")
            return v

        name = str(b.get("name") or "").strip()[:50]
        if not name:
            raise ApiError(400, "약 이름을 적어 주세요")
        times = b.get("times")
        if not isinstance(times, list) or len(times) > 6 or not all(
                isinstance(x, str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", x) for x in times):
            raise ApiError(400, "먹이는 시간을 다시 확인해 주세요")
        if len(set(times)) != len(times):
            raise ApiError(400, "같은 시간이 두 번 들어 있어요")
        start = self.day(b.get("start_date"))
        end = self.day(b.get("end_date")) if b.get("end_date") else ""
        if end and end < start:
            raise ApiError(400, "끝나는 날이 시작하는 날보다 빨라요")
        out = {"name": name, "per": n("per", .01, 1000, "한 번에 먹이는 양을", True),
               "unit": b.get("unit") if b.get("unit") in MED_UNITS else "정", "times": ",".join(sorted(times)),
               "every_days": int(n("every_days", 1, 365, "먹이는 간격을") or 1), "start_date": start, "end_date": end,
               "gap_hours": n("gap_hours", .5, 720, "최소 간격을") if not times else None,
               "memo": str(b.get("memo") or "").strip()[:300]}
        if "stock" in b:
            out["stock"] = n("stock", 0, 100000, "남은 약 개수를")
        return out

    @staticmethod
    def med_gap(med):
        """이만큼(분) 안에 또 주면 되묻는다. 정한 시간이 있으면 가장 짧은 간격의 절반, 필요할 때만 먹이면 적어 둔 최소 간격."""
        ts = [int(x[:2]) * 60 + int(x[3:]) for x in (med["times"] or "").split(",") if x]
        if not ts:
            return (med["gap_hours"] or 0) * 60
        gaps = [b - a for a, b in zip(ts, ts[1:])] + [ts[0] + 1440 * (med["every_days"] or 1) - ts[-1]]
        return min(gaps) / 2

    @staticmethod
    def moment(s):
        try:
            return datetime.strptime(str(s or ""), "%Y-%m-%d %H:%M")
        except ValueError:
            raise ApiError(400, "먹인 시간을 다시 확인해 주세요")

    def meds(self, c, m, p, q, u):
        fid = u["family_id"]
        if m == "GET" and len(p) == 1:
            a, b = self.day(q.get("from")), self.day(q.get("to"))
            meds = rows(c.execute("SELECT * FROM meds WHERE family_id=? ORDER BY id", (fid,)))
            doses = rows(c.execute("SELECT d.*, us.nickname AS by_name FROM doses d LEFT JOIN users us ON us.id=d.user_id "
                                   "WHERE d.family_id=? AND d.date>=? AND d.date<=? ORDER BY d.id", (fid, a, b)))
            last = {r["med_id"]: r["v"] for r in rows(c.execute(
                "SELECT med_id, MAX(given) AS v FROM doses WHERE family_id=? AND status='given' GROUP BY med_id", (fid,)))}
            for x in meds:
                x["last"] = last.get(x["id"])
            return {"meds": meds, "doses": doses}
        if m == "POST" and len(p) == 1:
            b = self.body()
            pid = self.own_pet(c, b.get("pet_id"), fid)
            if pid is None:
                raise ApiError(400, "반려동물을 골라 주세요")
            v = {**self.med_fields(b), "since": self.day(b.get("since")), "stopped": 0}
            cur = c.execute(f"INSERT INTO meds(family_id, pet_id, user_id, created, {', '.join(v)}) VALUES(?,?,?,?,"
                            + ",".join("?" * len(v)) + ")", [fid, pid, u["id"], now(), *v.values()])
            return {"id": cur.lastrowid}
        if len(p) == 3 and p[1] == "doses":
            return self.dose(c, m, int(p[2]), fid)
        if len(p) < 2:
            raise ApiError(404, "없는 주소예요")
        med = c.execute("SELECT * FROM meds WHERE id=? AND family_id=?", (int(p[1]), fid)).fetchone()
        if not med:
            raise ApiError(404, "약을 찾을 수 없어요. 가족이 지웠을 수 있어요")
        if len(p) == 2 and m == "PUT":
            v = self.med_fields(self.body())
            c.execute(f"UPDATE meds SET {', '.join(k + '=?' for k in v)} WHERE id=?", [*v.values(), med["id"]])
            return {"ok": True}
        if len(p) == 2 and m == "DELETE":
            c.execute("DELETE FROM doses WHERE med_id=?", (med["id"],))
            c.execute("DELETE FROM meds WHERE id=?", (med["id"],))
            return {"ok": True}
        act = p[2] if len(p) == 3 else ""
        if act == "doses" and m == "GET":
            return rows(c.execute("SELECT d.*, us.nickname AS by_name FROM doses d LEFT JOIN users us ON us.id=d.user_id "
                                  "WHERE d.med_id=? ORDER BY d.date DESC, d.given DESC, d.id DESC LIMIT 100", (med["id"],)))
        if m != "POST":
            raise ApiError(404, "없는 주소예요")
        b = self.body()
        if act == "stop":
            c.execute("UPDATE meds SET stopped=1 WHERE id=?", (med["id"],))
            return {"ok": True}
        if act == "resume":  # 쉬는 동안은 빠뜨린 것으로 세지 않는다
            day = self.day(b.get("date"))
            c.execute("UPDATE meds SET stopped=0, end_date='', start_date=?, since=? WHERE id=?", (day, day, med["id"]))
            return {"ok": True}
        if act == "refill":
            n = signals.number(b.get("n"))
            if n is None or not 0 < n <= 100000:
                raise ApiError(400, "더할 개수를 적어 주세요")
            c.execute("UPDATE meds SET stock=COALESCE(stock,0)+? WHERE id=?", (n, med["id"]))
            return {"ok": True}
        if act == "doses":
            return self.give(c, med, b, u)
        raise ApiError(404, "없는 주소예요")

    def near(self, c, med, at):
        """at 앞뒤로 너무 가까운 때에 이미 준 기록."""
        gap = timedelta(minutes=self.med_gap(med))
        if not gap:
            return None
        lo, hi = ((at + d).strftime("%Y-%m-%d %H:%M") for d in (-gap, gap))
        return c.execute("SELECT d.*, us.nickname AS by_name FROM doses d LEFT JOIN users us ON us.id=d.user_id WHERE d.med_id=? "
                         "AND d.status='given' AND d.given>? AND d.given<? ORDER BY d.given DESC LIMIT 1",
                         (med["id"], lo, hi)).fetchone()

    def give(self, c, med, b, u):
        """줬어요·건너뜀. 같은 칸은 DB 가 하나만 받으므로 가족이 동시에 눌러도 한 번만 남는다."""
        day, times = self.day(b.get("date")), [x for x in (med["times"] or "").split(",") if x]
        status, given, limit = b.get("status"), "", datetime.now() + timedelta(days=1)
        if status not in ("given", "skip"):
            raise ApiError(400, "잘못된 요청이에요")
        if day > limit.strftime("%Y-%m-%d"):
            raise ApiError(400, "아직 오지 않은 날이에요")
        at = self.moment(b.get("given")) if status == "given" else None
        if at:
            if at > limit:
                raise ApiError(400, "아직 오지 않은 시간이에요")
            given = at.strftime("%Y-%m-%d %H:%M")
        if times:
            slot = str(b.get("slot"))
            if not re.fullmatch(r"\d", slot) or int(slot) >= len(times):
                raise ApiError(409, "약 시간이 바뀌었어요. 새로고침해 주세요")
            due = times[int(slot)]
        elif at:
            slot, due = "p" + given, ""
        else:
            raise ApiError(400, "잘못된 요청이에요")

        def taken():
            return c.execute("SELECT d.*, us.nickname AS by_name FROM doses d LEFT JOIN users us ON us.id=d.user_id "
                             "WHERE d.med_id=? AND d.date=? AND d.slot=?", (med["id"], day, slot)).fetchone()

        def already(r):
            who = (r["by_name"] or "가족") if r else "가족"
            if r and r["status"] == "skip":
                return ApiError(409, f"{who} 님이 「건너뜀」으로 적었어요. 바꾸려면 그 기록을 지워 주세요", code="taken")
            return ApiError(409, f"{who} 님이 {r['given'][11:] + '에 ' if r else ''}이미 줬어요. 또 주지 마세요", code="taken")

        old = taken()
        if old:
            raise already(old)
        if at and not b.get("force"):
            r = self.near(c, med, at)
            if r:
                raise ApiError(409, f"{r['by_name'] or '가족'} 님이 {r['given'][5:7].lstrip('0')}월 {r['given'][8:10].lstrip('0')}일 "
                                    f"{r['given'][11:]}에 이미 줬어요.", code="near")
        used = min(med["per"] or 0, med["stock"]) if at and med["stock"] is not None else 0
        cur = c.execute("INSERT INTO doses(family_id, pet_id, user_id, created, med_id, date, slot, due, given, status, used, memo) "
                        "VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                        (med["family_id"], med["pet_id"], u["id"], now(), med["id"], day, slot, due, given, status, used,
                         str(b.get("memo") or "").strip()[:300]))
        # sqlite 는 rowcount 0, Supabase 는 돌아온 id 가 없으면 다른 가족이 먼저 적은 것
        if not getattr(cur, "rowcount", 1) or not cur.lastrowid:
            raise already(taken())
        if used:
            c.execute("UPDATE meds SET stock=stock-? WHERE id=?", (used, med["id"]))
        return {"id": cur.lastrowid}

    def dose(self, c, m, did, fid):
        """먹인 기록의 시간·메모 고치기, 지우기(남은 약도 되돌린다)."""
        d = c.execute("SELECT * FROM doses WHERE id=? AND family_id=?", (did, fid)).fetchone()
        if not d:
            raise ApiError(404, "기록을 찾을 수 없어요")
        if m == "DELETE":
            c.execute("DELETE FROM doses WHERE id=?", (did,))
            if d["used"]:
                c.execute("UPDATE meds SET stock=stock+? WHERE id=? AND stock IS NOT NULL", (d["used"], d["med_id"]))
            return {"ok": True}
        if m == "PUT":
            b, given = self.body(), d["given"]
            if d["status"] == "given":
                at = self.moment(b.get("given"))
                if at > datetime.now() + timedelta(days=1):
                    raise ApiError(400, "아직 오지 않은 시간이에요")
                given = at.strftime("%Y-%m-%d %H:%M")
            c.execute("UPDATE doses SET given=?, memo=? WHERE id=?", (given, str(b.get("memo") or "").strip()[:300], did))
            return {"ok": True}
        raise ApiError(404, "없는 주소예요")

    # ---------- 기록 테이블 ----------
    def table(self, c, m, p, q, u):
        t = p[1]
        scope, fields = TABLES[t]
        cols = [f for f in fields if f != "pet_id"]
        fid = u["family_id"]
        if m == "GET":
            sql = f"SELECT x.*, us.nickname AS by_name FROM {t} x LEFT JOIN users us ON us.id=x.user_id WHERE x.family_id=?"
            args = [fid]
            if q.get("pet_id"):
                sql += " AND x.pet_id=?"
                args.append(int(q["pet_id"]))
            if q.get("month"):
                sql += " AND substr(x.date,1,7)=?"
                args.append(q["month"])
            if q.get("date"):
                sql += " AND x.date=?"
                args.append(q["date"])
            sql += " ORDER BY x.date DESC, x.id DESC"
            return rows(c.execute(sql, args))
        b = self.body() if m in ("POST", "PUT") else {}
        if m == "POST":
            pet_id = self.own_pet(c, b.get("pet_id"), fid)
            if scope == "pet" and pet_id is None:
                raise ApiError(400, "반려동물을 골라 주세요")
            cur = c.execute(f"INSERT INTO {t}(family_id, pet_id, user_id, created, {', '.join(cols)}) VALUES(?,?,?,?,"
                            + ",".join("?" * len(cols)) + ")", [fid, pet_id, u["id"], now()] + [num(k, b.get(k)) for k in cols])
            key = {"daily": "daily", "weights": "weight", "album": "album"}.get(t)
            if key:
                self.earn(c, u, key, str(b.get("date") or ""))
            return dict(c.execute(f"SELECT * FROM {t} WHERE id=?", (cur.lastrowid,)).fetchone())
        if len(p) == 3:
            rid = int(p[2])
            if not c.execute(f"SELECT 1 FROM {t} WHERE id=? AND family_id=?", (rid, fid)).fetchone():
                raise ApiError(404, "기록을 찾을 수 없어요")
            if m == "PUT":
                keys = [k for k in cols if k in b]
                sets = [k + "=?" for k in keys]
                vals = [num(k, b[k]) for k in keys]
                if "pet_id" in b:
                    pet_id = self.own_pet(c, b.get("pet_id"), fid)
                    if scope == "pet" and pet_id is None:
                        raise ApiError(400, "반려동물을 골라 주세요")
                    sets.append("pet_id=?")
                    vals.append(pet_id)
                if sets:
                    c.execute(f"UPDATE {t} SET {', '.join(sets)} WHERE id=?", vals + [rid])
                return dict(c.execute(f"SELECT * FROM {t} WHERE id=?", (rid,)).fetchone())
            if m == "DELETE":
                c.execute(f"DELETE FROM {t} WHERE id=?", (rid,))
                return {"ok": True}
        raise ApiError(404, "없는 주소예요")

    # ---------- 자랑하기 ----------
    def feed(self, c, m, p, q, u):
        if m == "GET" and len(p) == 1:
            offset = int(q.get("offset") or 0)
            posts = rows(c.execute(
                """SELECT po.*, us.nickname, fa.name AS family_name, pe.name AS pet_name, pe.species, pe.breed,
                          pe.photo AS pet_photo,
                          (SELECT COUNT(*) FROM likes l WHERE l.post_id=po.id) AS likes,
                          (SELECT COUNT(*) FROM likes l WHERE l.post_id=po.id AND l.user_id=?) AS liked
                   FROM posts po JOIN users us ON us.id=po.user_id
                   LEFT JOIN families fa ON fa.id=us.family_id
                   LEFT JOIN pets pe ON pe.id=po.pet_id
                   ORDER BY po.id DESC LIMIT 30 OFFSET ?""", (u["id"], offset)))
            ids = [x["id"] for x in posts]
            cm = {}
            if ids:
                for r in rows(c.execute(
                        f"SELECT co.*, us.nickname FROM comments co JOIN users us ON us.id=co.user_id "
                        f"WHERE co.post_id IN ({','.join('?' * len(ids))}) ORDER BY co.id", ids)):
                    cm.setdefault(r["post_id"], []).append(r)
            for x in posts:
                x["comments"] = cm.get(x["id"], [])
                x["mine"] = x["user_id"] == u["id"]
            return posts
        if m == "POST" and len(p) == 1:
            b = self.body()
            pet_id = self.own_pet(c, b.get("pet_id"), u["family_id"])
            text = (b.get("text") or "").strip()[:1000]
            if not text and not b.get("photo"):
                raise ApiError(400, "사진이나 글을 넣어 주세요")
            c.execute("INSERT INTO posts(user_id, pet_id, photo, text, created) VALUES(?,?,?,?,?)",
                      (u["id"], pet_id, b.get("photo"), text, now()))
            self.earn(c, u, "post")
            return {"ok": True}
        if len(p) >= 2:
            post_id = int(p[1])
            if not c.execute("SELECT 1 FROM posts WHERE id=?", (post_id,)).fetchone():
                raise ApiError(404, "글을 찾을 수 없어요")
            if m == "DELETE" and len(p) == 2:
                if not c.execute("SELECT 1 FROM posts WHERE id=? AND user_id=?", (post_id, u["id"])).fetchone():
                    raise ApiError(403, "내 글만 지울 수 있어요")
                c.execute("DELETE FROM posts WHERE id=?", (post_id,))
                c.execute("DELETE FROM likes WHERE post_id=?", (post_id,))
                c.execute("DELETE FROM comments WHERE post_id=?", (post_id,))
                return {"ok": True}
            if m == "POST" and len(p) == 3 and p[2] == "like":
                if c.execute("SELECT 1 FROM likes WHERE post_id=? AND user_id=?", (post_id, u["id"])).fetchone():
                    c.execute("DELETE FROM likes WHERE post_id=? AND user_id=?", (post_id, u["id"]))
                else:
                    c.execute("INSERT INTO likes(post_id, user_id) VALUES(?,?)", (post_id, u["id"]))
                return {"ok": True}
            if m == "POST" and len(p) == 3 and p[2] == "comments":
                text = (self.body().get("text") or "").strip()[:300]
                if not text:
                    raise ApiError(400, "댓글을 적어 주세요")
                c.execute("INSERT INTO comments(post_id, user_id, text, created) VALUES(?,?,?,?)",
                          (post_id, u["id"], text, now()))
                return {"ok": True}
        raise ApiError(404, "없는 주소예요")


def main():
    sys.modules["server"] = sys.modules[__name__]  # demo.py 가 이 파일을 한 번 더 읽지 않게
    init_db()
    supa.load(DATA)
    tryon.load(DATA)
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    srv = ThreadingHTTPServer((host, port), Handler)
    print(f"펫관리앱 서버 시작: http://{host}:{port}  (데이터: {DATA})", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
