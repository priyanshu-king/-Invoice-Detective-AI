"""In-memory sliding-window rate limiter for auth and public contact endpoints."""

from collections import defaultdict, deque
import threading
import time

from fastapi import HTTPException, Request


_LOCK = threading.Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear stored rate-limit buckets (for isolated automated tests)."""
    with _LOCK:
        _BUCKETS.clear()


def client_ip_from_request(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_rate_limit(request: Request, scope: str, limit_per_minute: int) -> None:
    """Raise HTTP 429 if client IP exceeds requests/minute in the given scope."""
    now = time.monotonic()
    window_start = now - 60.0
    key = f"{scope}:{client_ip_from_request(request)}"
    with _LOCK:
        bucket = _BUCKETS[key]
        while bucket and bucket[0] < window_start:
            bucket.popleft()
        if len(bucket) >= limit_per_minute:
            retry_after = max(1, int(60 - (now - bucket[0])))
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a moment before trying again.",
                headers={"Retry-After": str(retry_after)},
            )
        bucket.append(now)
