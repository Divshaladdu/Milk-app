import os
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Header, HTTPException
from jose import JWTError, jwt

JWT_SECRET = os.getenv("JWT_SECRET_KEY", "change-me-in-production-use-env-var")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "24"))

# In-memory revocation list keyed by jti; cleared on server restart.
REVOKED_TOKENS: set[str] = set()


def create_access_token(user_id: int, role: str, name: str) -> str:
    payload = {
        "sub": str(user_id),
        "role": role,
        "name": name,
        "jti": str(uuid.uuid4()),
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def _decode_bearer(authorization: str | None) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    token = authorization[7:]
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    if payload.get("jti", "") in REVOKED_TOKENS:
        raise HTTPException(status_code=401, detail="Token has been revoked")
    return payload


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> tuple[int, str]:
    """Returns (user_id, role) from a valid Bearer JWT."""
    payload = _decode_bearer(authorization)
    try:
        user_id = int(payload["sub"])
        role = payload["role"].lower()
    except (KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid token payload")
    return user_id, role


def revoke_current_token(
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> None:
    """Validates and adds the token's jti to the revocation set."""
    payload = _decode_bearer(authorization)
    jti = payload.get("jti", "")
    if jti:
        REVOKED_TOKENS.add(jti)
