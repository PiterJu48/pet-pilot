"""Supabase 연결 — 표준 라이브러리만 사용, HTTPS(REST·Storage)로만 통신한다.

connect() 가 주는 Conn 은 server.py 가 쓰는 sqlite3 연결과 같은 모양(execute/commit/close)이다.
비밀 키는 데이터 폴더의 supabase.json(본인만 읽기) 또는 환경변수에만 두고, 화면으로 돌려주지 않는다.
"""
import base64
import http.client
import json
import os
import re
import threading
import time
import urllib.request
from urllib.parse import unquote, urlsplit

BUCKET = "pet-photos"
NO_ID = ("sessions", "likes")  # id 칸이 없는 표

_cfg = None
_file = None
_pool = []
_lock = threading.Lock()


class SupaError(Exception):
    def __init__(self, msg, status=0, detail=""):
        super().__init__(msg)
        self.msg, self.status, self.detail = msg, status, detail


# ---------- 설정 ----------
def load(data_dir):
    global _cfg, _file
    _file = os.path.join(data_dir, "supabase.json")
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
    if url and key:
        _cfg = {"url": clean_url(url), "key": clean_key(key)}
    elif os.path.isfile(_file):
        # 파일이 깨졌으면 조용히 옛 DB 로 돌아가지 않고 여기서 멈춘다
        with open(_file, encoding="utf-8") as f:
            _cfg = json.load(f)


def save(cfg):
    global _cfg
    tmp = _file + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(cfg, f)
    os.replace(tmp, _file)
    _cfg = cfg


def active():
    return _cfg


def clean_url(s):
    s = (s or "").strip()
    m = (re.fullmatch(r"(?:https://)?([a-z0-9]{15,30})\.supabase\.co(?:/.*)?", s)
         or re.match(r"https://supabase\.com/dashboard/project/([a-z0-9]{15,30})(?:[/?#]|$)", s)
         or re.fullmatch(r"([a-z0-9]{20})", s))
    if not m:
        raise SupaError("프로젝트 주소를 확인해 주세요. https://….supabase.co 모양이에요")
    return f"https://{m.group(1)}.supabase.co"


def clean_key(s):
    s = (s or "").strip()
    if s.startswith("sb_publishable_"):
        raise SupaError("공개 키(publishable)예요. sb_secret_ 로 시작하는 비밀 키를 넣어 주세요")
    if re.fullmatch(r"sb_secret_[A-Za-z0-9_-]+", s):
        return s
    if re.fullmatch(r"eyJ[\w-]+\.[\w-]+\.[\w-]+", s):  # 예전 방식 키
        try:
            part = s.split(".")[1]
            role = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))).get("role")
        except Exception:
            role = None
        if role == "service_role":
            return s
        raise SupaError("공개 키(anon)예요. sb_secret_ 로 시작하는 비밀 키를 넣어 주세요")
    raise SupaError("비밀 키를 확인해 주세요. sb_secret_ 로 시작해요")


# ---------- 통신 ----------
def _open(url):
    u = urlsplit(url)
    if u.scheme == "http":  # 시험용
        return http.client.HTTPConnection(u.hostname, u.port, timeout=20)
    proxy = urllib.request.getproxies().get("https")
    if proxy and not urllib.request.proxy_bypass(u.hostname):
        p = urlsplit(proxy)
        conn = http.client.HTTPSConnection(p.hostname, p.port or 80, timeout=20)
        h = {}
        if p.username:
            cred = f"{unquote(p.username)}:{unquote(p.password or '')}".encode()
            h["Proxy-Authorization"] = "Basic " + base64.b64encode(cred).decode()
        conn.set_tunnel(u.hostname, u.port or 443, h)
        return conn
    return http.client.HTTPSConnection(u.hostname, u.port, timeout=20)


def _take(url, max_idle):
    with _lock:
        while _pool:
            u, conn, t = _pool.pop()
            if u == url and time.time() - t < max_idle:
                return conn
            conn.close()
    return None


def request(cfg, method, path, body=None, ctype="application/json", extra=None, safe=False):
    """safe=True 는 두 번 보내도 되는 요청. 끊긴 연결이면 한 번 다시 보낸다."""
    headers = {"apikey": cfg["key"], "User-Agent": "python-server/1.0", **(extra or {})}
    if cfg["key"].startswith("eyJ"):
        headers["Authorization"] = "Bearer " + cfg["key"]
    if body is not None:
        headers["Content-Type"] = ctype
    conn = _take(cfg["url"], 20 if safe else 4)
    reused = conn is not None
    while True:
        conn = conn or _open(cfg["url"])
        try:
            conn.request(method, path, body, headers)
            r = conn.getresponse()
            data = r.read()
            break
        except (OSError, http.client.HTTPException) as e:
            conn.close()
            conn = None
            if reused and safe:
                reused = False
                continue
            raise SupaError("Supabase에 연결하지 못했어요. 잠시 뒤 다시 해 주세요", 0, repr(e)) from None
    if r.will_close:
        conn.close()
    else:
        with _lock:
            if len(_pool) < 8:
                _pool.append((cfg["url"], conn, time.time()))
            else:
                conn.close()
    if r.status < 400:
        return data
    raise _error(r.status, data)


def _error(status, data):
    text = data.decode("utf-8", "replace")[:500]
    if status in (401, 403):
        msg = "Supabase 비밀 키가 맞지 않아요"
    elif "PGRST202" in text or "PGRST205" in text or "42P01" in text or "42703" in text:
        msg = "Supabase에 필요한 표가 없어요. 앱에서 SQL을 새로 복사해 실행해 주세요"
    elif status == 540 or "paused" in text.lower():
        msg = "Supabase 프로젝트가 멈춰 있어요. Supabase 대시보드에서 다시 켜 주세요"
    else:
        msg = "Supabase에서 오류가 났어요. 잠시 뒤 다시 해 주세요"
    return SupaError(msg, status, text)


def rpc(cfg, name, args, safe=False):
    return json.loads(request(cfg, "POST", "/rest/v1/rpc/" + name,
                              json.dumps(args, ensure_ascii=False).encode(), safe=safe))


# ---------- sqlite3 와 같은 모양의 연결 ----------
def bind(sql, args):
    """'?' 를 값의 종류에 맞는 자리표시로 바꾼다. 값 자체는 SQL 에 섞지 않는다."""
    out, vals = [], []
    parts = sql.split("?")
    if len(parts) - 1 != len(args):
        raise ValueError("SQL 값 개수가 맞지 않아요")
    for i, v in enumerate(args):
        out.append(parts[i])
        if v is None:
            out.append("NULL")
            continue
        if isinstance(v, (bool, int)):
            v, cast = int(v), "::bigint"
        elif isinstance(v, float):
            cast = "::double precision"
        elif isinstance(v, str):
            v, cast = v.replace("\x00", ""), ""
        else:
            raise ValueError("넣을 수 없는 값이에요")
        out.append(f"($1->>{len(vals)}){cast}")
        vals.append(v)
    return "".join(out) + parts[-1], vals


class Cursor:
    def __init__(self, data):
        self.data = data
        self.lastrowid = data[0].get("id") if data else None

    def fetchone(self):
        return self.data[0] if self.data else None

    def fetchall(self):
        return self.data


class Conn:
    def __init__(self, cfg):
        self.cfg = cfg

    def execute(self, sql, args=()):
        q, vals = bind(sql, list(args))
        m = re.match(r"\s*INSERT INTO (\w+)", q)
        if m and m.group(1) not in NO_ID:
            q += " RETURNING id"
        read = q.lstrip().upper().startswith("SELECT")
        return Cursor(rpc(self.cfg, "petapp_sql", {"q": q, "p": vals}, safe=read))

    def commit(self):  # 요청마다 바로 저장된다
        pass

    def close(self):
        pass


# ---------- 사진 ----------
def ensure_bucket(cfg):
    try:
        request(cfg, "GET", "/storage/v1/bucket/" + BUCKET, safe=True)
    except SupaError as e:
        if e.status not in (400, 404):
            raise
        request(cfg, "POST", "/storage/v1/bucket",
                json.dumps({"id": BUCKET, "name": BUCKET, "public": False}).encode())


def put_photo(cfg, name, raw, ctype):
    request(cfg, "POST", f"/storage/v1/object/{BUCKET}/{name}", raw, ctype, {"x-upsert": "true"}, safe=True)


def get_photo(cfg, name):
    try:
        return request(cfg, "GET", f"/storage/v1/object/authenticated/{BUCKET}/{name}", safe=True)
    except SupaError as e:
        if e.status in (400, 404):
            return None
        raise
