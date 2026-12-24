"""포인트 — 모으는 규칙, 쓰는 곳(상점), 장부.

장부(points 표)는 줄을 더하기만 하고 고치거나 지우지 않는다. 한 줄에 바뀐 양과 그 뒤의 잔액을 함께 적는다.
- free: 앱을 쓰며 모은 포인트, paid: 돈으로 충전한 포인트(정식 앱에서 켤 예정). 환불할 때 필요해 따로 센다
- seq: 사람마다 1부터 하나씩. (user_id, seq) 가 겹치지 않으므로 동시에 눌러도 잔액이 어긋나지 않는다
- ref: 무엇으로 생긴 줄인지. (user_id, ref) 가 겹치지 않으므로 같은 이유로 두 번 받거나 두 번 내지 않는다

약 먹이기·병원 기록에는 포인트를 주지 않는다. 포인트를 받으려고 약을 더 주거나 없는 일을 적으면 위험하다.
"""
import json
import secrets
from datetime import datetime, timedelta

# 열쇠: (아이콘, 이름, 포인트, 주기, 설명)
EARN = {
    "check": ("🌙", "하루 확인", 10, "day", "「평소대로」도 「달랐어요」도 똑같이 드려요"),
    "daily": ("✏️", "오늘 기록 남기기", 5, "day", "밥·산책·배변·물 중 하나만 적어도 돼요"),
    "album": ("📷", "앨범에 남기기", 5, "day", "오늘의 사진이나 한 줄"),
    "post": ("🏆", "자랑하기 글쓰기", 5, "day", "다른 집사들에게 우리 아이 자랑"),
    "weight": ("⚖️", "몸무게 재기", 10, "week", "일주일에 한 번이면 충분해요"),
    "share": ("💌", "앱 소개하기", 10, "week", "친구에게 초대장을 보내거나 복사하면 드려요"),
    "streak": ("🔥", "7일 이어서 하루 확인", 30, "streak", "7일을 채울 때마다 한 번 더 드려요"),
    "welcome": ("👋", "가입 축하", 100, "once", "함께하게 되어 반가워요"),
    "pet": ("🐾", "우리 아이 등록하기", 50, "once", "가족이 등록해 둔 아이도 괜찮아요"),
    "routine": ("⏱️", "평소 루틴 정하기", 30, "once", "다음부터 한 번만 눌러 기록할 수 있어요"),
}

# 친구 초대. 새로 가입한 친구가 처음 들어올 때 둘 다 받는다. 한 달에 INVITE_MAX 명까지만 초대한 사람에게 준다(가짜 가입 대비)
INVITE_FRIEND, INVITE_ME, INVITE_MAX = 100, 100, 10
CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # 헷갈리는 0·O·1·I·L 은 뺀다

# 상점. 처음부터 무료였던 꾸미기는 여기 넣지 않는다. 건강 기능도 넣지 않는다.
SHOP = {
    "theme:night": ("🌌", "밤하늘 화면 색", 200),
    "theme:sea": ("🌊", "깊은 바다 화면 색", 200),
    "theme:forest": ("🌲", "숲속 화면 색", 200),
    "frame:gold": ("🥇", "금빛 테두리", 150),
    "frame:neon": ("💡", "네온 테두리", 150),
    "frame:snow": ("❄️", "눈꽃 테두리", 150),
    "wall:stars": ("✨", "별밤 바탕화면", 150),
    "wall:hearts": ("💕", "하트 바탕화면", 150),
    "wall:check": ("🧺", "체크 바탕화면", 150),
}


class Short(Exception):
    """포인트가 모자람."""

    def __init__(self, have, need):
        super().__init__("short")
        self.have, self.need = have, need


class Busy(Exception):
    pass


def day_of(d=None):
    return (d or datetime.now()).strftime("%Y-%m-%d")


def ref_of(key, when=None):
    when = when or datetime.now()
    cycle = EARN[key][3]
    if cycle == "once":
        return key
    if cycle == "week":
        y, w, _ = when.isocalendar()
        return f"{key}:{y}-W{w:02d}"
    return f"{key}:{day_of(when)}"


# ---------- 장부 ----------
def last(c, uid):
    r = c.execute("SELECT seq, free_after, paid_after FROM points WHERE user_id=? ORDER BY seq DESC LIMIT 1", (uid,)).fetchone()
    return (r["seq"], r["free_after"], r["paid_after"]) if r else (0, 0, 0)


def has(c, uid, ref):
    return bool(c.execute("SELECT id FROM points WHERE user_id=? AND ref=?", (uid, ref)).fetchone())


def write(c, uid, ref, title, amount, paid=False, ok=None):
    """한 줄 적는다. 이미 같은 ref 가 있으면 False. 쓸 때(음수)는 모은 포인트부터 뺀다.
    ok 는 한도 확인. seq 를 읽은 뒤에 부르므로 그 사이 다른 줄이 적히면 seq 가 겹쳐 처음부터 다시 센다."""
    for _ in range(20):
        if has(c, uid, ref):
            return False
        seq, free, bought = last(c, uid)
        if ok and not ok():
            return False
        if amount < 0:
            if free + bought < -amount:
                raise Short(free + bought, -amount)
            df = -min(free, -amount)
            dp = amount - df
        else:
            df, dp = (0, amount) if paid else (amount, 0)
        cur = c.execute("INSERT INTO points(user_id, seq, ref, title, free, paid, free_after, paid_after, created) "
                        "VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                        (uid, seq + 1, ref, title, df, dp, free + df, bought + dp, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
        # sqlite 는 rowcount 0, Supabase 는 돌아온 id 가 없으면 그 사이 다른 줄이 먼저 적힌 것 → 잔액을 다시 읽는다
        if getattr(cur, "rowcount", 1) and cur.lastrowid:
            return True
    raise Busy()


# ---------- 모으기 ----------
def streak(c, uid):
    """오늘(아직이면 어제)까지 이어진 하루 확인 날수."""
    days = {r["ref"][6:] for r in c.execute(
        "SELECT ref FROM points WHERE user_id=? AND ref LIKE 'check:%' ORDER BY ref DESC LIMIT 400", (uid,)).fetchall()}
    d, n = datetime.now(), 0
    if day_of(d) not in days:
        d -= timedelta(days=1)
    while day_of(d) in days:
        n, d = n + 1, d - timedelta(days=1)
    return n


def earn(c, uid, key):
    """받은 것의 목록. 이번 주기에 이미 받았으면 빈 목록."""
    icon, title, amount = EARN[key][:3]
    if not write(c, uid, ref_of(key), title, amount):
        return []
    out = [{"key": key, "icon": icon, "title": title, "amount": amount}]
    if key == "check" and streak(c, uid) % 7 == 0:
        out += earn(c, uid, "streak")
    return out


def catch_up(c, u):
    """처음 한 번 받는 것. 포인트가 생기기 전에 가입한 사람도 열어 보면 받는다."""
    have = {r["ref"] for r in c.execute("SELECT ref FROM points WHERE user_id=? AND ref IN ('welcome','pet','routine')", (u["id"],)).fetchall()}
    out = settle_invite(c, u)
    if len(have) == 3:
        return out
    pets = c.execute("SELECT routine FROM pets WHERE family_id=?", (u["family_id"],)).fetchall()
    ok = {"welcome": True, "pet": bool(pets), "routine": any((p["routine"] or "{}") not in ("{}", "null") for p in pets)}
    return [x for k in ok if ok[k] and k not in have for x in earn(c, u["id"], k)] + out


# ---------- 친구 초대 ----------
def invite_code(c, u):
    """내 초대 코드(8자리). 없으면 만든다."""
    code = u["invite_code"]
    while not code:
        new = "".join(secrets.choice(CODE_CHARS) for _ in range(8))
        if inviter(c, new):
            continue
        c.execute("UPDATE users SET invite_code=? WHERE id=? AND invite_code IS NULL", (new, u["id"]))
        code = c.execute("SELECT invite_code FROM users WHERE id=?", (u["id"],)).fetchone()["invite_code"]
    return code


def inviter(c, code):
    return c.execute("SELECT id, family_id FROM users WHERE invite_code=?", (code,)).fetchone()


def invited_this_month(c, uid):
    return c.execute("SELECT count(*) AS n FROM points WHERE user_id=? AND ref LIKE 'invite:%' AND created LIKE ?",
                     (uid, datetime.now().strftime("%Y-%m") + "%")).fetchone()["n"]


def settle_invite(c, u):
    """초대받은 사람이 들어왔을 때 두 사람 몫을 적는다. 초대한 쪽을 먼저 적어, 중간에 끊겨도 다음에 이어진다."""
    by = u["invited_by"]
    if not by or has(c, u["id"], "invited"):
        return []
    write(c, by, f"invite:{u['id']}", "친구가 초대로 가입", INVITE_ME, ok=lambda: invited_this_month(c, by) < INVITE_MAX)
    title = "친구 초대로 가입"
    return [{"icon": "💌", "title": title, "amount": INVITE_FRIEND}] if write(c, u["id"], "invited", title, INVITE_FRIEND) else []


def invite_state(c, u, demo):
    """체험판은 방문자끼리 이어지지 않아 코드를 주지 않는다."""
    r = c.execute("SELECT count(*) AS n FROM users WHERE invited_by=?", (u["id"],)).fetchone()
    return {"demo": demo, "code": None if demo else invite_code(c, u), "friends": r["n"], "month": invited_this_month(c, u["id"]),
            "max": INVITE_MAX, "me": INVITE_ME, "friend": INVITE_FRIEND, "welcome": EARN["welcome"][2]}


# ---------- 쓰기 ----------
def owned(c, fid):
    """지금 가족 중 누구라도 연 것은 가족 모두가 쓴다."""
    return sorted({r["ref"][4:] for r in c.execute(
        "SELECT p.ref FROM points p JOIN users u ON u.id=p.user_id WHERE u.family_id=? AND p.ref LIKE 'buy:%'", (fid,)).fetchall()})


def buy(c, u, item):
    """새로 열었으면 True, 이미 쓸 수 있는 것이면 False(포인트를 쓰지 않는다)."""
    if item in owned(c, u["family_id"]):
        return False
    _, name, price = SHOP[item]
    return write(c, u["id"], "buy:" + item, f"「{name}」 열기", -price)


def paid_deco(text):
    """꾸미기(JSON 글자)에 들어 있는 상점 물건."""
    try:
        d = json.loads(text or "{}")
    except (TypeError, ValueError):
        return set()
    return {f"{k}:{d.get(k)}" for k in ("theme", "frame")} & set(SHOP) if isinstance(d, dict) else set()


# ---------- 화면에 줄 내용 ----------
def state(c, u, demo=False):
    _, free, paid = last(c, u["id"])
    n, refs = streak(c, u["id"]), {k: ref_of(k) for k in EARN}
    have = {r["ref"] for r in c.execute(f"SELECT ref FROM points WHERE user_id=? AND ref IN ({','.join('?' * len(refs))})",
                                       (u["id"], *refs.values())).fetchall()}
    history = c.execute("SELECT id, title, free, paid, created FROM points WHERE user_id=? ORDER BY seq DESC LIMIT 60", (u["id"],)).fetchall()
    return {
        "invite": invite_state(c, u, demo),
        "balance": free + paid, "free": free, "paid": paid, "streak": n, "owned": owned(c, u["family_id"]),
        "earn": [{"key": k, "icon": i, "title": t, "amount": a, "cycle": cy, "desc": d, "done": refs[k] in have}
                 for k, (i, t, a, cy, d) in EARN.items()],
        "shop": [{"id": k, "icon": i, "name": nm, "price": pr} for k, (i, nm, pr) in SHOP.items()],
        "history": [{"id": r["id"], "title": r["title"], "amount": r["free"] + r["paid"], "created": r["created"]} for r in history],
    }
