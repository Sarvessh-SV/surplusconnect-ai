"""Security primitives: sliding-window rate limiting, input sanitization, and ownership helpers."""

from __future__ import annotations

import asyncio
import re
import time
from collections import defaultdict, deque
from typing import Any, Callable, Deque, Dict, Optional

from fastapi import HTTPException, Request, status

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_text(value: Optional[str], max_length: int = 1000) -> Optional[str]:
    """Strips control characters and normalizes outer whitespace without mutating valid text."""
    if value is None:
        return None
    cleaned = _CONTROL_CHAR_RE.sub("", str(value)).strip()
    return cleaned[:max_length]


class SlidingWindowRateLimiter:
    """In-memory per-key sliding-window rate limiter (dependency-free, async-safe)."""

    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    async def check(self, bucket_key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        async with self._lock:
            q = self._buckets[bucket_key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(q[0] + window_seconds - now))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait a moment before trying again.",
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)
            if len(self._buckets) > 5000:
                stale_keys = [k for k, v in self._buckets.items() if not v or v[-1] <= cutoff]
                for k in stale_keys:
                    del self._buckets[k]

    def reset(self) -> None:
        self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def rate_limit(scope: str, max_requests: int = 30, window_seconds: int = 60) -> Callable[..., Any]:
    """FastAPI dependency enforcing rate limits per client IP and endpoint scope."""

    async def _dependency(request: Request) -> None:
        client_host = request.client.host if request.client else "unknown"
        forwarded = request.headers.get("x-forwarded-for")
        client_ip = forwarded.split(",")[0].strip() if forwarded else client_host
        await rate_limiter.check(f"{scope}:{client_ip}", max_requests=max_requests, window_seconds=window_seconds)

    return _dependency

