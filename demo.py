"""체험 — 저장소(Supabase) 없이 공개하는 체험판과, 실제 서비스의 「가입 없이 체험하기」가 함께 쓴다.

기록 전체를 방문자의 브라우저가 들고 있다가 요청마다 함께 보낸다. 서버는 메모리 DB 에 잠깐 풀어
server.py 의 기능을 그대로 돌리고 결과만 돌려준 뒤 버린다. 그래서 서버에 남는 것이 없고 방문자끼리 섞이지 않는다.
"""
import json
import sqlite3
import threading
import time
import traceback
from datetime import datetime, timedelta

import points
import server

SAMPLE_TOKEN = "demo"          # 처음 열면 이 계정으로 들어가 있다
SAMPLE_SHARE = "d" * 32        # 다른 휴대폰으로 QR 을 찍었을 때 보여 줄 샘플 공유
MAX_ROWS = 5000

_schema = None
_lock = threading.Lock()


def fresh():
    """빈 메모리 DB. 표 모양은 server.init_db() 가 만든 것을 그대로 따른다."""
    global _schema
    with _lock:  # 서버가 막 깨어났을 때 요청이 겹쳐도 준비는 한 번만 한다
        if _schema is None:
            server.init_db()
            src = server.connect_local()
            sql = [r["sql"] for r in src.execute("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type DESC")]
            cols = {t: [r["name"] for r in src.execute(f"PRAGMA table_info({t})")] for t in server.ALL_TABLES}
            src.close()
            _schema = (sql, cols)
    c = sqlite3.connect(":memory:")
    c.row_factory = sqlite3.Row
    for s in _schema[0]:
        c.execute(s)
    return c


def load(c, state):
    count = 0
    for t, cols in _schema[1].items():
        for row in state.get(t) or []:
            count += 1
            if count > MAX_ROWS:
                raise server.ApiError(413, "체험판에 담을 수 있는 기록이 가득 찼어요. 「처음부터」를 눌러 주세요")
            keys = [k for k in cols if k in row]
            c.execute(f"INSERT INTO {t}({','.join(keys)}) VALUES({','.join('?' * len(keys))})", [row[k] for k in keys])


def dump(c):
    return {t: server.rows(c.execute(f"SELECT * FROM {t}")) for t in _schema[1]}


class Call(server.Handler):
    """소켓 없이 server.Handler.api() 만 부르기 위한 껍데기."""

    DEMO = True

    def __init__(self, token, body):  # noqa: super().__init__ 는 소켓을 읽으므로 부르지 않는다
        self._token, self._body = token, body

    def token(self):
        return self._token

    def body(self):
        return self._body

    def cookie_header(self, token, clear=False):
        return None


def run(req):
    """{state, token, method, path, body} → (상태 코드, {data, state?})"""
    if not isinstance(req, dict):
        return 400, {"data": {"error": "잘못된 요청이에요"}}
    c = fresh()
    try:
        made = not isinstance(req.get("state"), dict)
        if made:
            sample(c)
        else:
            try:
                load(c, req["state"])
                # 로그아웃해도 샘플 계정으로는 언제든 다시 들어올 수 있게 한다
                c.execute("INSERT OR IGNORE INTO sessions(token, user_id, created) SELECT ?, id, created FROM users WHERE username='demo'",
                          (SAMPLE_TOKEN,))
            except (sqlite3.Error, TypeError, AttributeError):
                raise server.ApiError(400, "체험판 기록을 읽을 수 없어요. 「처음부터」를 눌러 주세요")
        if req.get("path") is None:  # 샘플만 받기
            return 200, {"data": {}, "state": dump(c)}
        url = server.urlparse(str(req["path"]))
        q = {k: v[0] for k, v in server.parse_qs(url.query).items()}
        parts = [p for p in url.path.split("/") if p]
        method, body = str(req.get("method") or "GET"), req.get("body")
        head = parts[0] if parts else ""
        if head == "config":  # 체험에서는 구글 로그인을 쓰지 않는다
            return 200, {"data": {"google_client_id": ""}}
        if head == "supabase":
            return 200, {"data": {"connected": False, "owner": False}}
        if head == "tryon":  # 로그인이 없어 횟수를 셀 수 없으므로 체험판에서는 AI를 부르지 않는다
            if method != "GET":
                raise server.ApiError(400, "체험판에서는 쓸 수 없는 기능이에요")
            return 200, {"data": {"ready": False, "owner": False, "demo": True, "consent": False}}
        if head in ("google", "upload"):
            raise server.ApiError(400, "체험판에서는 쓸 수 없는 기능이에요")
        try:
            res = Call(req.get("token"), body if isinstance(body, dict) else {}).api(c, method, parts, q)
        except (ValueError, TypeError, AttributeError, sqlite3.Error):
            traceback.print_exc()
            raise server.ApiError(400, "잘못된 요청이에요")
        out = {"data": res[0] if isinstance(res, tuple) else res}
        if made or method != "GET":
            out["state"] = dump(c)
        return 200, out
    except server.ApiError as e:
        return e.status, {"data": e.data}
    finally:
        c.close()


# ---------- 샘플 ----------
def sample(c):
    """오늘을 기준으로 만든 가짜 기록. 실제 회원 정보는 쓰지 않는다."""
    t = datetime.now()

    def day(n):
        return (t + timedelta(days=n)).strftime("%Y-%m-%d")

    def ago(hours):
        return (t - timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")

    def put(table, **v):
        return c.execute(f"INSERT INTO {table}({','.join(v)}) VALUES({','.join('?' * len(v))})", list(v.values())).lastrowid

    fam = put("families", name="초코네 가족", code="CHOCO1", created=ago(2400))
    fam2 = put("families", name="보리네 가족", code="BORI01", created=ago(2000))
    fam3 = put("families", name="모카네 가족", code="MOCHA1", created=ago(1500))
    me = put("users", username="demo", nickname="체험이", pw="-", salt="", family_id=fam, created=ago(2400))
    dad = put("users", username="demo_dad", nickname="아빠", pw="", salt="", family_id=fam, created=ago(2300))
    u2 = put("users", username="demo_bori", nickname="보리누나", pw="", salt="", family_id=fam2, created=ago(2000))
    u3 = put("users", username="demo_mocha", nickname="모카집사", pw="", salt="", family_id=fam3, created=ago(1500))
    put("sessions", token=SAMPLE_TOKEN, user_id=me, created=ago(0))

    choco = put("pets", family_id=fam, created=ago(2400), name="초코", species="dog", breed="말티즈",
                birthday=day(-365 * 8 - 40), gender="남아", neutered="했음", photo="static/demo-choco.svg",
                reg_no="410000000000000", allergies="닭고기", diseases="슬개골 탈구 1기", vet_name="튼튼동물병원",
                vet_phone="02-000-0000", memo="천둥소리를 무서워해요",
                routine=json.dumps({"food": {"n": 2, "v": 45}, "walk": {"n": 1, "v": 30}, "poop": {"n": 2}, "water": {"n": 1}}))
    nabi = put("pets", family_id=fam, created=ago(1200), name="나비", species="cat", breed="코리안숏헤어",
               birthday=day(-365 * 3 - 100), gender="여아", neutered="했음", photo="static/demo-nabi.svg",
               vet_name="튼튼동물병원", vet_phone="02-000-0000",
               routine=json.dumps({"food": {"n": 2, "v": 30}, "poop": {"n": 1}, "water": {"n": 1}}))
    bori = put("pets", family_id=fam2, created=ago(2000), name="보리", species="dog", breed="골든 리트리버",
               photo="static/demo-bori.svg")
    mocha = put("pets", family_id=fam3, created=ago(1500), name="모카", species="cat", breed="러시안블루",
                photo="static/demo-mocha.svg")

    def rec(table, pid, user=me, **v):
        put(table, family_id=fam, pet_id=pid, user_id=user, created=ago(1), **v)

    for n, kg in ((-150, 4.2), (-120, 4.25), (-90, 4.2), (-60, 4.2), (-30, 4.15), (-2, 3.9)):
        rec("weights", choco, date=day(n), kg=kg)
    for n, kg in ((-90, 4.4), (-60, 4.5), (-30, 4.5), (-3, 4.55)):
        rec("weights", nabi, date=day(n), kg=kg)

    for pid in (choco, nabi):
        for n in range(-13, 0):
            if n == -8:
                continue  # 하루쯤 빠뜨린 날
            loose = pid == choco and n in (-2, -1)
            rec("checks", pid, dad if n < -6 and n % 3 == 0 else me, date=day(n), time="21:10", signs="", memo="간식을 바꿨어요" if loose and n == -2 else "")
            meal = "45" if pid == choco else "30"
            for clock in ("08:10", "18:40"):
                rec("daily", pid, date=day(n), time=clock, kind="food", value=meal, level="normal", src="tap")
            rec("daily", pid, date=day(n), time="20:00", kind="poop", value="묽음" if loose else "정상", src="tap")
            rec("daily", pid, date=day(n), time="20:30", kind="water", level="normal", src="tap")
            if pid == choco:
                rec("daily", pid, dad, date=day(n), time="19:20", kind="walk", value="30", level="normal", src="tap")
    rec("daily", choco, date=day(0), time="08:05", kind="food", value="45", level="normal", src="tap")

    rec("health", choco, type="vaccine", title="종합백신(DHPPL)", date=day(-355), next_date=day(10), hospital="튼튼동물병원", cost=30000)
    rec("health", choco, type="heartworm", title="", date=day(-27), next_date=day(3), hospital="튼튼동물병원", cost=15000)
    rec("health", choco, type="visit", title="슬개골 검진", date=day(-75), hospital="튼튼동물병원", cost=55000, memo="1기 유지, 미끄럼 방지 매트 권장")
    rec("health", nabi, type="vaccine", title="종합백신(FVRCP)", date=day(-120), next_date=day(245), hospital="튼튼동물병원", cost=35000)
    rec("health", nabi, type="checkup", title="기본 혈액검사", date=day(-118), hospital="튼튼동물병원", cost=90000, memo="모두 정상")

    def med(pid, since, **v):
        rec("meds", pid, unit="정", every_days=1, start_date=day(since), since=day(since), stopped=0, **v)
        return c.execute("SELECT MAX(id) FROM meds").fetchone()[0]

    skin = med(choco, -5, name="피부약", per=.5, times="08:00,20:00", end_date=day(8), stock=4, memo="밥 먹은 뒤에 주기")
    joint = med(choco, -30, name="관절 영양제", per=1, times="20:00", end_date="", stock=26)
    med(nabi, -10, name="인공눈물", per=1, times="", end_date="", gap_hours=4, memo="눈곱이 많을 때만")
    c.execute("UPDATE meds SET unit='방울' WHERE name='인공눈물'")

    def dose(m, n, slot, due, clock, user, status="given", memo=""):
        rec("doses", choco, user, med_id=m, date=day(n), slot=slot, due=due, status=status, memo=memo, used=0,
            given=f"{day(n)} {clock}" if status == "given" else "")

    for n in range(-13, 0):
        dose(joint, n, "0", "20:00", "20:05", me)
        if n >= -5:
            dose(skin, n, "0", "08:00", "08:12", dad if n % 2 else me)
            if n == -3:
                dose(skin, n, "1", "20:00", "", me, "skip", "토했어요")
            else:
                dose(skin, n, "1", "20:00", "20:05", me)
    if t.strftime("%H:%M") >= "08:10":
        dose(skin, 0, "0", "08:00", "08:03", dad)
    rec("schedules", choco, dad, title="미용 예약", kind="grooming", date=day(5), time="14:00", repeat_days=0, done=0)
    rec("schedules", nabi, title="화장실 모래 전체 갈기", kind="etc", date=day(2), time="", repeat_days=14, done=0)

    for pid, n, cat, amount, memo in ((choco, 0, "food", 38000, "사료 2kg"), (None, 0, "goods", 12900, "배변 패드"),
                                      (choco, -27, "hospital", 15000, "심장사상충 약"), (nabi, -20, "food", 27500, "습식 캔 12개"),
                                      (choco, -32, "grooming", 45000, "전체 미용"), (choco, -75, "hospital", 55000, "슬개골 검진")):
        rec("expenses", pid, date=day(n), category=cat, amount=amount, memo=memo)

    rec("album", choco, date=day(-4), photo="static/demo-choco.svg", text="공원에서 신나게 뛴 날")
    rec("album", choco, date=day(-12), text="오늘 처음으로 「기다려」를 10초나 했다!")
    rec("album", nabi, date=day(-6), photo="static/demo-nabi.svg", text="창가에서 낮잠")

    p1 = put("posts", user_id=u3, pet_id=mocha, photo="static/demo-mocha.svg", text="새 캣타워 정복 완료 😼", created=ago(50))
    p2 = put("posts", user_id=u2, pet_id=bori, photo="static/demo-bori.svg", text="보리 네 번째 생일이에요 🎂", created=ago(20))
    p3 = put("posts", user_id=me, pet_id=choco, photo="static/demo-choco.svg", text="산책 다녀와서 기분 최고!", created=ago(3))
    for post, user in ((p1, me), (p1, u2), (p2, dad), (p2, u3), (p3, u2), (p3, u3)):
        put("likes", post_id=post, user_id=user)
    put("comments", post_id=p2, user_id=u3, text="보리야 생일 축하해!", created=ago(18))
    put("comments", post_id=p3, user_id=u2, text="표정이 너무 행복해 보여요 ㅎㅎ", created=ago(2))

    total = 0  # 포인트: 어제까지 6일 이어서 확인했다 → 오늘 확인하면 7일 선물까지 받는다
    log = [("welcome", ago(2400)), ("pet", ago(2399)), ("routine", ago(2300))] + [("check", f"{day(n)} 21:10:00") for n in range(-6, 0)]
    for i, (key, at) in enumerate(log):
        amount = points.EARN[key][2]
        total += amount
        put("points", user_id=me, seq=i + 1, ref=points.ref_of(key, datetime.fromisoformat(at)), title=points.EARN[key][1],
            free=amount, paid=0, free_after=total, paid_after=0, created=at)

    s = int(time.time())
    put("shares", token=SAMPLE_SHARE, family_id=fam, pet_id=choco, user_id=me, items=",".join(server.SHARE_ITEMS),
        created=s, expires=s + 168 * 3600, revoked=0)
