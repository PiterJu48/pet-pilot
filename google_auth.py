"""구글 로그인 토큰(ID token) 확인 — 표준 라이브러리만 사용.

웹(Google 버튼)과 나중의 Flutter 앱(google_sign_in)이 같은 방식으로 쓴다.
클라이언트 ID 는 비밀값이 아니며 config.json 의 google_client_id 에 적는다.
"""
import base64
import hashlib
import hmac
import json
import os
import threading
import time
import urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("accounts.google.com", "https://accounts.google.com")
SHA256_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")

_lock = threading.Lock()
_keys = {}
_fetched = 0.0


class GoogleAuthError(Exception):
    pass


def client_id():
    v = os.environ.get("GOOGLE_CLIENT_ID")
    if v:
        return v.strip()
    try:
        with open(os.path.join(BASE, "config.json"), encoding="utf-8") as f:
            return (json.load(f).get("google_client_id") or "").strip()
    except (OSError, ValueError):
        return ""


def _b64(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def fetch_keys():
    with urllib.request.urlopen(CERTS_URL, timeout=10) as r:
        data = json.load(r)
    return {k["kid"]: (int.from_bytes(_b64(k["n"]), "big"), int.from_bytes(_b64(k["e"]), "big"))
            for k in data["keys"] if k.get("kty") == "RSA"}


def _key(kid):
    global _keys, _fetched
    with _lock:
        age = time.time() - _fetched
        # 한 시간마다, 또는 모르는 키가 오면(1분에 한 번까지) 새로 받는다
        if age > 3600 or (kid not in _keys and age > 60):
            try:
                _keys = fetch_keys()
                _fetched = time.time()
            except Exception as e:
                raise GoogleAuthError("구글에 연결하지 못했어요. 잠시 뒤 다시 해 주세요") from e
        return _keys.get(kid)


def _signature_ok(message, sig, key):
    n, e = key
    size = (n.bit_length() + 7) // 8
    if len(sig) != size:
        return False
    tail = b"\x00" + SHA256_PREFIX + hashlib.sha256(message).digest()
    expected = b"\x00\x01" + b"\xff" * (size - 2 - len(tail)) + tail
    actual = pow(int.from_bytes(sig, "big"), e, n).to_bytes(size, "big")
    return hmac.compare_digest(actual, expected)


def verify(token):
    """맞으면 {sub, email, name}, 아니면 GoogleAuthError."""
    cid = client_id()
    if not cid:
        raise GoogleAuthError("구글 로그인이 아직 설정되지 않았어요")
    bad = GoogleAuthError("구글 로그인을 확인하지 못했어요. 다시 해 주세요")
    try:
        head, body, sig = token.split(".")
        header, claims, sig = json.loads(_b64(head)), json.loads(_b64(body)), _b64(sig)
        kid, alg, exp = header["kid"], header["alg"], float(claims["exp"])
        sub = claims["sub"]
    except Exception:
        raise bad from None
    if alg != "RS256" or not isinstance(kid, str) or not isinstance(sub, str) or not sub:
        raise bad
    key = _key(kid)
    if not key or not _signature_ok(f"{head}.{body}".encode(), sig, key):
        raise bad
    if claims.get("aud") != cid or claims.get("iss") not in ISSUERS:
        raise bad
    if exp < time.time() - 30:
        raise GoogleAuthError("구글 로그인 시간이 지났어요. 다시 로그인해 주세요")
    return {"sub": sub, "email": str(claims.get("email") or ""), "name": str(claims.get("name") or "")}
