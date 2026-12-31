"""Thread-safe in-memory sliding-window rate limiter.

For multi-instance horizontal scaling in later phases, replace the backend store
with Redis while keeping the same ``check`` / ``reset`` interface.
"""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque


class SlidingWindowRateLimiter:
    """Limits requests per key within a rolling time window."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, *, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        """Record an event if under the limit.

        Returns:
            Tuple of (allowed, retry_after_seconds).
        """
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            timestamps = self._buckets[key]
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= max_requests:
                retry_after = max(1, math.ceil(window_seconds - (now - timestamps[0])))
                return False, retry_after

            timestamps.append(now)
            return True, 0

    def reset(self, key: str | None = None) -> None:
        """Clear rate-limit history (useful for unit tests)."""
        with self._lock:
            if key is None:
                self._buckets.clear()
            else:
                self._buckets.pop(key, None)


otp_rate_limiter = SlidingWindowRateLimiter()
hr_rate_limiter = SlidingWindowRateLimiter()
gemini_rate_limiter = SlidingWindowRateLimiter()
