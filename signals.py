"""건강 신호 — 보호자 기록에서 평소와 달라진 점을 찾는다. 병명을 맞히는 진단이 아니다.

기준값은 일반적인 참고치라서 실제 서비스 전에 수의사 검토가 필요하다.
기록이 없는 날은 '정상'으로 치지 않고 '기록 없음'으로 둔다.
"""
import json
from datetime import date, timedelta
from statistics import median

URGENT = {"breath": "숨쉬기 힘들어함", "seizure": "발작·쓰러짐", "no_urine": "소변을 못 봄"}
SIGNS = {"energy": "기운 없음", "vomit": "구토", "cough": "기침", "limp": "절뚝거림", "itch": "가려움",
         "urine_more": "소변이 많음", "urine_less": "소변이 적음", **URGENT}
LEVELS = {"food": ("less", "none", "more"), "walk": ("less", "none", "more"), "water": ("less", "none", "more")}
BAD_POOP = ("묽음", "설사", "변비", "혈변", "구토")
WATER_LIMIT = {"dog": 100, "cat": 50}  # 하루 ml/kg
RANK = {"urgent": 0, "vet": 1, "watch": 2}


def routine_of(pet):
    """평소 루틴: {"food": {"n": 하루 횟수, "v": 한 번 양 또는 None}, ...}. 이상한 값은 버린다."""
    try:
        raw = json.loads(pet["routine"] or "{}")
    except (TypeError, ValueError):
        return {}
    out = {}
    for k in ("food", "walk", "poop", "water"):
        r = raw.get(k) if isinstance(raw, dict) else None
        if not isinstance(r, dict):
            continue
        n, v = number(r.get("n")), number(r.get("v"))
        if n and 1 <= n <= 10:
            out[k] = {"n": int(n), "v": v if v and v > 0 else None}
    return out


def number(v):
    try:
        f = float(v)
        return f if f == f and abs(f) != float("inf") else None
    except (TypeError, ValueError):
        return None


def is_bad(row):
    return row["value"] in BAD_POOP if row["kind"] == "poop" else row["level"] in LEVELS.get(row["kind"], ())


def g(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def build(pet, weights, daily, checks, today):
    end = date.fromisoformat(today)

    def back(n):
        return [(end - timedelta(days=i)).isoformat() for i in range(n)]

    d3, d7, d14 = back(3), back(7), back(14)
    cat = pet["species"] == "cat"
    try:
        months = (end - date.fromisoformat(pet["birthday"])).days / 30.4
    except (TypeError, ValueError):
        months = None
    young = months is not None and 0 <= months < 12

    signs, rows = {}, {}
    for c in sorted(checks, key=lambda x: x["id"]):
        signs[c["date"]] = set(filter(None, (c["signs"] or "").split(",")))
    for r in daily:
        rows.setdefault(r["date"], []).append(r)

    def day(d, kind):
        return [r for r in rows.get(d, []) if r["kind"] == kind]

    def with_sign(days, s):
        return [d for d in days if s in signs.get(d, ())]

    def with_level(days, kind, *levels):
        return [d for d in days if any(r["level"] in levels for r in day(d, kind))]

    out = []

    def add(level, icon, title, why, tip):
        out.append({"level": level, "icon": icon, "title": title, "why": why, "tip": tip})

    # ----- 바로 병원으로 -----
    now, before = signs.get(d3[0], set()), signs.get(d3[1], set())
    hot = [n for k, n in URGENT.items() if k in now]
    old = [n for k, n in URGENT.items() if k in before and k not in now]
    if hot:
        add("urgent", "🚨", " · ".join(hot), "오늘 상태 체크에 기록했어요",
            "지켜보지 말고 지금 바로 동물병원에 전화하세요.")
    if old:
        checked = d3[0] in signs
        add("vet" if checked else "urgent", "🚨", " · ".join(old), "어제 상태 체크에 기록했어요",
            "오늘 괜찮아 보여도 진료를 받아 보세요." if checked else "아직 진료를 받지 않았다면 지금 바로 동물병원에 전화하세요.")

    # ----- 배변·구토 -----
    def poop(d, v):
        return sum(r["value"] == v for r in day(d, "poop"))

    blood = [d for d in d3 if poop(d, "혈변")]
    if blood:
        add("vet", "🩸", "혈변", f"최근 3일 중 {len(blood)}일 기록했어요", "한 번이라도 진료를 권해요. 변 사진을 찍어 가면 도움이 돼요.")
    runny = {d: poop(d, "설사") for d in d3 if poop(d, "설사")}
    if runny:
        many = len(runny) >= 2 or sum(runny.values()) >= 3
        add("vet" if many else "watch", "💩", "설사가 되풀이돼요" if many else "설사",
            f"최근 3일 동안 {len(runny)}일, {sum(runny.values())}번 기록했어요",
            "장염·췌장염 등을 병원에서 확인해 보세요." if many else "물을 충분히 마시는지 보고, 되풀이되면 병원에 가세요.")
    for v, tip in (("묽음", "사료나 간식을 바꿨는지 살펴보세요. 설사로 이어지면 병원에 가세요."),
                   ("변비", "힘만 주고 변이 안 나오면 병원에 가세요. 소변을 못 보는 것과 헷갈리기 쉬워요.")):
        n = sum(1 for d in d3 if poop(d, v))
        if n >= 2:
            add("watch", "💩", v + " 변이 이어져요" if v == "묽음" else "변비가 이어져요", f"최근 3일 중 {n}일 기록했어요", tip)
    threw = {d: max(poop(d, "구토"), 1 if d in with_sign([d], "vomit") else 0) for d in d3}
    threw = {d: n for d, n in threw.items() if n}
    if threw:
        many = len(threw) >= 2 or sum(threw.values()) >= 3
        add("vet" if many else "watch", "🤮", "구토가 되풀이돼요" if many else "구토",
            f"최근 3일 중 {len(threw)}일 기록했어요",
            "소화기·신장·췌장 문제 등을 병원에서 확인해 보세요." if many else "되풀이되거나 기운이 없으면 바로 병원에 가세요.")

    # ----- 밥: 0 평소만큼 / 1 적게 / 2 거의 안 먹음. 한 끼 단위로 봐서 적기를 빠뜨린 끼니는 '적게'로 치지 않는다 -----
    usual = routine_of(pet).get("food", {}).get("v")
    if not usual:
        past = [x for r in daily if r["kind"] == "food" and not r["src"] and r["date"] not in d3
                for x in [number(r["value"])] if x]
        usual = median(past) if len(past) >= 5 else None

    def ate(r):
        if r["level"] in ("none", "less"):
            return 2 if r["level"] == "none" else 1
        v = number(r["value"]) if not r["src"] else None
        if v is None:
            return 0
        return 2 if v == 0 else 1 if usual and v < usual * .6 else 0

    food = {}
    for d in d3:
        got = [(ate(r), r["src"]) for r in day(d, "food")]
        if not got:
            continue
        skipped = [s for a, s in got if a == 2]
        whole = len(skipped) == len(got) and (len(got) >= 2 or "check" in skipped)
        food[d] = 2 if whole else 1 if any(a for a, _ in got) else 0
    low = [d for d in d3 if food.get(d)]
    starved = [d for d in d3 if food.get(d) == 2]
    skipped_meal = any(ate(r) == 2 for d in d3[:2] for r in day(d, "food"))
    if starved and food.get(d3[0]) != 0 and (len(starved) >= 2 or ((cat or young) and starved[0] in d3[:2])):
        add("vet", "🍚", "밥을 거의 안 먹어요", f"최근 3일 중 {len(starved)}일 기록했어요",
            "고양이는 하루만 굶어도 간에 무리가 갈 수 있어요. 병원에 전화해 보세요." if cat
            else "어린 강아지는 하루만 굶어도 위험할 수 있어요. 병원에 전화해 보세요." if young and len(starved) < 2
            else "통증·치아·소화기 문제 등을 병원에서 확인해 보세요.")
    elif len(low) >= 2 or (skipped_meal and food.get(d3[0]) != 0):
        add("vet" if len(low) == 3 else "watch", "🍚", "밥 먹는 양이 줄었어요", f"최근 3일 중 {len(low)}일 평소보다 적게 먹었어요",
            "통증·치아·소화기 문제 등을 병원에서 확인해 보세요." if len(low) == 3 else "좋아하는 간식도 안 먹으면 병원에 가세요.")

    # ----- 기운 -----
    tired = with_sign(d3, "energy")
    if tired:
        also = [n for n, ds in (("구토", threw), ("설사", runny), ("식욕 저하", low)) if any(d in ds for d in tired)]
        serious = len(tired) >= 2 or also
        add("vet" if serious else "watch", "🥱", "기운이 없어요" + (f" ({'·'.join(also)}도 함께)" if also else ""),
            f"최근 3일 중 {len(tired)}일 기록했어요",
            "여러 증상이 겹치거나 이어지면 진료를 권해요." if serious else "내일도 기운이 없으면 병원에 가세요.")

    # ----- 물·소변 -----
    limit = WATER_LIMIT["cat" if cat else "dog"]
    kg = next((k for w in weights for k in [number(w["kg"])] if k and k > 0), None)
    ml = {}
    for d in d7:
        total = sum(number(r["value"]) or 0 for r in day(d, "water") if not r["src"])  # 직접 잰 양만
        if kg and total / kg > limit:
            ml[d] = total
    more = with_level(d7[:5], "water", "more")
    pee = with_sign(d7, "urine_more")
    if ml:
        top = max(ml.values())
        add("vet" if len(ml) >= 2 or pee else "watch", "💧", "물을 많이 마셔요",
            f"최근 7일 중 {len(ml)}일, 많은 날 {g(top)}ml (몸무게 1kg에 {g(round(top / kg))}ml, 참고 기준 {limit}ml)",
            "준 양이 아니라 실제로 마신 양이 맞다면 신장·당뇨·호르몬 문제를 병원에서 확인해 보세요.")
    elif len(more) >= 3 or (len(more) >= 2 and len(pee) >= 2):
        both = len(pee) >= 2
        add("vet" if both else "watch", "💧", "물을 평소보다 많이 마셔요" + (" (소변도 늘었어요)" if both else ""),
            f"최근 5일 중 {len(more)}일 기록했어요",
            ("신장·당뇨·호르몬 문제를 병원에서 확인해 보세요. " if both else "")
            + "하루 동안 마신 양을 재서 「물」을 길게 눌러 적어 주세요.")
    elif len(pee) >= 3:
        add("watch", "🚽", "소변이 늘었어요", f"최근 7일 중 {len(pee)}일 기록했어요", "물도 많이 마시는지 하루 양을 재 보세요.")
    dry = with_level(d7[:5], "water", "less", "none")
    if len(dry) >= 3:
        add("watch", "💧", "물을 적게 마셔요", f"최근 5일 중 {len(dry)}일 기록했어요", "습식 사료나 물그릇 추가로 늘려 보고, 기운이 없으면 병원에 가세요.")
    little = with_sign(d3, "urine_less")
    if little and (cat or len(little) >= 2):
        add("vet" if cat else "watch", "🚽", "소변이 줄었어요", f"최근 3일 중 {len(little)}일 기록했어요",
            "고양이는 소변길이 막히면 몇 시간 만에 위험해질 수 있어요. 병원에 전화해 보세요." if cat
            else "소변을 전혀 못 보면 바로 병원에 가세요.")

    # ----- 기침·걸음·가려움·산책 -----
    for key, icon, title, tip in (("cough", "😮‍💨", "기침", "심장·호흡기 문제를 병원에서 확인해 보세요. 기침하는 모습을 찍어 가면 좋아요."),
                                  ("limp", "🦵", "절뚝거림", "관절·인대·발바닥 상처를 병원에서 확인해 보세요. 그때까지 무리한 운동은 쉬세요.")):
        n = len(with_sign(d7, key))
        if n >= 3 or with_sign(d3, key):
            add("vet" if n >= 3 else "watch", icon, title + ("이 이어져요" if n >= 3 else ""), f"최근 7일 중 {n}일 기록했어요",
                tip if n >= 3 else "며칠 이어지는지 지켜보고, 심해지면 병원에 가세요.")
    n = len(with_sign(d7, "itch"))
    if n >= 3:
        add("watch", "🐾", "계속 가려워해요", f"최근 7일 중 {n}일 기록했어요", "벼룩·진드기나 피부가 붉어진 곳이 있는지 살펴보고, 있으면 병원에 가세요.")
    n = len(with_level(d7, "walk", "less", "none"))
    if n >= 4:
        add("watch", "🦮", "산책이 줄었어요", f"최근 7일 중 {n}일 평소보다 짧았어요", "걷기 싫어하는 거라면 관절·심장·통증 때문일 수 있어요.")

    # ----- 몸무게 -----
    ws = sorted(((date.fromisoformat(w["date"]), number(w["kg"])) for w in weights
                 if w["date"] and w["date"] <= today and (number(w["kg"]) or 0) > 0), key=lambda x: x[0])
    if ws and (end - ws[-1][0]).days <= 30:
        last_day, last = ws[-1]
        month = [w for w in ws if 7 <= (last_day - w[0]).days <= 45]
        half = [w for w in ws if 7 <= (last_day - w[0]).days <= 180]
        ref = min(month, key=lambda w: abs((last_day - w[0]).days - 30)) if month else None
        peak = max(half, key=lambda w: w[1]) if half else None
        loss = (ref[1] - last) / ref[1] * 100 if ref else 0
        slow = (peak[1] - last) / peak[1] * 100 if peak else 0
        first, vet = (3, 5) if young else (5, 10)
        if loss >= first or slow >= 10:
            base, pct = (ref, loss) if loss >= first and loss >= slow else (peak, slow)
            add("vet" if loss >= vet or slow >= 10 else "watch", "⚖️", "몸무게가 줄었어요",
                f"{(last_day - base[0]).days}일 사이 {g(base[1])}kg → {g(last)}kg ({pct:.1f}% 감소)",
                "한창 클 때 몸무게가 줄면 진료를 권해요." if young
                else "일부러 감량 중이 아니라면 신장·갑상선·당뇨·소화기 문제를 병원에서 확인해 보세요.")
        elif ref and months is not None and months >= 18 and loss <= -10:
            add("watch", "⚖️", "몸무게가 빨리 늘었어요",
                f"{(last_day - ref[0]).days}일 사이 {g(ref[1])}kg → {g(last)}kg ({-loss:.1f}% 증가)",
                "밥과 간식 양을 확인해 보세요. 배만 불러 보이면 병원에 가세요.")

    def state(d):
        if signs.get(d) or any(is_bad(r) for r in rows.get(d, [])):
            return "diff"
        return "same" if d in signs else "some" if rows.get(d) else "none"

    days = [{"date": d, "state": state(d)} for d in reversed(d14)]
    out.sort(key=lambda s: RANK[s["level"]])
    return {"signals": out, "days": days, "known": sum(x["state"] != "none" for x in days)}
