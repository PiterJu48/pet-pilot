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
import threading
import time
from datetime import datetime, timedelta
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import google_auth
import signals
import supa

BASE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("PET_DATA_DIR") or os.environ.get("DATA") or os.path.join(BASE, "data")
UPLOADS = os.path.join(DATA, "uploads")
STATIC = os.path.join(BASE, "static")
DB_PATH = os.path.join(DATA, "pet.db")
os.makedirs(UPLOADS, exist_ok=True)

MAX_BODY = 15 * 1024 * 1024

PET_FIELDS = ["name", "species", "breed", "birthday", "gender", "neutered", "photo",
              "reg_no", "allergies", "diseases", "vet_name", "vet_phone", "memo", "routine"]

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


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# SQLite 에서 글자로 들어와도 숫자로 맞춰 두는 칸 (Postgres 는 종류를 엄격히 본다)
NUM_FIELDS = {"kg": float, "cost": float, "amount": float, "repeat_days": int, "done": int}
ALL_TABLES = ["families", "users", "sessions", "pets", *TABLES, "posts", "likes", "comments",
              "shares", "share_views"]

# 병원에 보여주기: 고를 수 있는 항목과 기간(시간). 이름·품종·나이 같은 기본 정보는 늘 들어간다
SHARE_ITEMS = ("reg_no", "caution", "signals", "health", "weights", "daily")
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
        """
    )
    c.execute("CREATE TABLE IF NOT EXISTS pets(id INTEGER PRIMARY KEY, family_id INTEGER, created TEXT, "
              + ", ".join(PET_FIELDS) + ")")
    for t, (_, fields) in TABLES.items():
        cols = [f for f in fields if f != "pet_id"]
        c.execute(f"CREATE TABLE IF NOT EXISTS {t}(id INTEGER PRIMARY KEY, family_id INTEGER, pet_id INTEGER, "
                  f"user_id INTEGER, created TEXT, " + ", ".join(cols) + ")")
        c.execute(f"CREATE INDEX IF NOT EXISTS idx_{t}_fam ON {t}(family_id)")
    for t, cols in (("users", ("google_sub", "google_email")), ("pets", ("routine",)), ("daily", ("level", "src"))):
        have = {r["name"] for r in c.execute(f"PRAGMA table_info({t})")}
        for col in cols:
            if col not in have:
                c.execute(f"ALTER TABLE {t} ADD COLUMN {col} TEXT")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google ON users(google_sub)")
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
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status
        self.msg = msg


class Handler(BaseHTTPRequestHandler):
    server_version = "PetApp/1.0"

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

    def page_html(self, html):  # 체험판(api/index.py)이 화면에 덧붙일 때 바꿔 쓴다
        return html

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
            self.send_json({"error": e.msg}, e.status)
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
        fam_id = self.pick_family(c, b, nickname)
        salt = secrets.token_hex(8)
        cur = c.execute("INSERT INTO users(username, nickname, pw, salt, family_id, created) VALUES(?,?,?,?,?,?)",
                        (username, nickname, hash_pw(pw, salt), salt, fam_id, now()))
        return self.make_session(c, cur.lastrowid)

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
        fam_id = self.pick_family(c, b, nickname)
        # 비밀번호가 빈 값이라 아이디·비밀번호 로그인은 되지 않는다
        cur = c.execute("INSERT INTO users(username, nickname, pw, salt, family_id, created, google_sub, google_email) "
                        "VALUES(?,?,'','',?,?,?,?)",
                        ("g_" + secrets.token_hex(8), nickname, fam_id, now(), g["sub"], g["email"]))
        return self.make_session(c, cur.lastrowid)

    def make_session(self, c, uid):
        t = secrets.token_urlsafe(32)
        c.execute("INSERT INTO sessions(token, user_id, created) VALUES(?,?,?)", (t, uid, now()))
        return {"ok": True, "token": t}, [self.cookie_header(t)]

    def me(self, c, u):
        f = c.execute("SELECT * FROM families WHERE id=?", (u["family_id"],)).fetchone()
        members = rows(c.execute("SELECT id, nickname, username FROM users WHERE family_id=? ORDER BY id",
                                 (u["family_id"],)))
        return {"user": {"id": u["id"], "username": u["username"], "nickname": u["nickname"],
                         "google": bool(u["google_sub"]), "google_email": u["google_email"], "has_pw": bool(u["pw"])},
                "family": dict(f) if f else None, "members": members}

    # ---------- Supabase 연결 ----------
    def supabase(self, c, m, u):
        """이 서버에 처음 가입한 사람(앱 주인)만 연결할 수 있다. 키는 저장만 하고 돌려주지 않는다."""
        owner = c.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()["id"] == u["id"]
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
            supa.Conn(cfg).execute("SELECT count(*) AS n FROM checks")  # 예전 SQL 로 만든 표면 여기서 멈춘다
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
            vals = [b.get(f) for f in PET_FIELDS]
            cur = c.execute(f"INSERT INTO pets(family_id, created, {', '.join(PET_FIELDS)}) VALUES(?,?,"
                            + ",".join("?" * len(PET_FIELDS)) + ")", [fid, now()] + vals)
            return dict(c.execute("SELECT * FROM pets WHERE id=?", (cur.lastrowid,)).fetchone())
        if len(p) == 2:
            pid = self.own_pet(c, p[1], fid)
            if m == "PUT":
                b = self.body()
                keys = [f for f in PET_FIELDS if f in b]
                if keys:
                    c.execute(f"UPDATE pets SET {', '.join(k + '=?' for k in keys)} WHERE id=?",
                              [b[k] for k in keys] + [pid])
                return dict(c.execute("SELECT * FROM pets WHERE id=?", (pid,)).fetchone())
            if m == "DELETE":
                c.execute("DELETE FROM share_views WHERE share_id IN (SELECT id FROM shares WHERE pet_id=?)", (pid,))
                c.execute("DELETE FROM shares WHERE pet_id=?", (pid,))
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
        if m == "POST" and len(p) == 1:
            b = self.body()
            pid = self.own_pet(c, b.get("pet_id"), fid)
            if pid is None:
                raise ApiError(400, "반려동물을 골라 주세요")
            if b.get("hours") not in SHARE_HOURS:
                raise ApiError(400, "공유할 기간을 골라 주세요")
            want = b.get("items")
            items = [k for k in SHARE_ITEMS if isinstance(want, list) and k in want]
            if not items:
                raise ApiError(400, "보여줄 항목을 하나 이상 골라 주세요")
            cur = c.execute("INSERT INTO shares(token, family_id, pet_id, user_id, items, created, expires, revoked) "
                            "VALUES(?,?,?,?,?,?,?,0)",
                            (secrets.token_hex(16), fid, pid, u["id"], ",".join(items), t, t + b["hours"] * 3600))
            return {"id": cur.lastrowid}
        if m == "DELETE" and len(p) == 2:
            c.execute("UPDATE shares SET revoked=1 WHERE id=? AND family_id=?", (int(p[1]), fid))
            return {"ok": True}
        raise ApiError(404, "없는 주소예요")

    def share_view(self, c):
        """병원용: 보호자가 고른 항목만, 읽기 전용으로 준다. 비용·연락처·가족 정보는 어떤 경우에도 넣지 않는다."""
        token, t = str(self.body().get("token") or ""), int(time.time())
        s = c.execute("SELECT * FROM shares WHERE token=?", (token,)).fetchone() if re.fullmatch(r"[0-9a-f]{32}", token) else None
        if not s:
            raise ApiError(404, "공유 링크를 찾을 수 없어요. QR을 다시 찍어 주세요")
        if s["revoked"]:
            raise ApiError(410, "보호자가 공유를 끝냈어요")
        if s["expires"] <= t:
            raise ApiError(410, "공유 기간이 끝났어요. 보호자에게 새 QR을 요청해 주세요")
        pet = c.execute("SELECT * FROM pets WHERE id=?", (s["pet_id"],)).fetchone()
        if not pet:
            raise ApiError(404, "공유 링크를 찾을 수 없어요")
        items = s["items"].split(",")
        keys = ["name", "species", "breed", "birthday", "gender", "neutered", "photo"]
        if "reg_no" in items:
            keys.append("reg_no")
        if "caution" in items:
            keys += ["allergies", "diseases"]
        me = self.user(c, required=False)
        out = {"items": items, "expires": s["expires"], "pet": {k: pet[k] for k in keys},
               "preview": bool(me and me["family_id"] == s["family_id"])}
        if "signals" in items:
            day = datetime.fromtimestamp(t).strftime("%Y-%m-%d")
            out["signals"] = self.signals(c, s["pet_id"], day)
            since = (datetime.fromisoformat(day) - timedelta(days=13)).strftime("%Y-%m-%d")
            out["checks"] = rows(c.execute("SELECT date, signs, memo FROM checks WHERE pet_id=? AND date>=? AND date<=? "
                                           "ORDER BY date DESC, id DESC", (s["pet_id"], since, day)))
        if "health" in items:
            out["health"] = rows(c.execute("SELECT type, title, date, next_date, hospital, memo FROM health "
                                           "WHERE pet_id=? ORDER BY date DESC, id DESC", (s["pet_id"],)))
        if "weights" in items:
            out["weights"] = rows(c.execute("SELECT date, kg, memo FROM weights WHERE pet_id=? "
                                            "ORDER BY date DESC, id DESC LIMIT 20", (s["pet_id"],)))
        if "daily" in items:
            since = datetime.fromtimestamp(t - 14 * 86400).strftime("%Y-%m-%d")
            out["daily"] = rows(c.execute("SELECT date, time, kind, value, memo, level, src FROM daily WHERE pet_id=? AND date>=? "
                                          "ORDER BY date DESC, time DESC", (s["pet_id"], since)))
        if not out["preview"]:  # 가족이 미리 본 것은 세지 않고, 1분 안의 새로고침은 한 번으로 친다
            last = c.execute("SELECT MAX(viewed) AS v FROM share_views WHERE share_id=?", (s["id"],)).fetchone()["v"]
            if not last or t - last >= 60:
                c.execute("INSERT INTO share_views(share_id, viewed) VALUES(?,?)", (s["id"], t))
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
        return {"ok": True, "done": done}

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
    init_db()
    supa.load(DATA)
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    srv = ThreadingHTTPServer((host, port), Handler)
    print(f"펫관리앱 서버 시작: http://{host}:{port}  (데이터: {DATA})", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
