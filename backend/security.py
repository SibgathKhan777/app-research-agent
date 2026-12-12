"""Request-side safety: API key check, research-domain validation, rate limiting, settings status."""
from __future__ import annotations

import hmac
import ipaddress
import os
import re
import socket
import threading
import time
from collections import deque
from typing import Annotated, Optional

from fastapi import Header, HTTPException, Request

_HOST_RE = re.compile(r"^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$")
_BLOCKED_SUFFIXES = (".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".intranet", ".arpa")


def require_key(x_api_key: Annotated[Optional[str], Header()] = None) -> None:
    """Writes need the X-API-Key header when API_KEY is set (always set it on a public deployment)."""
    expected = os.getenv("API_KEY")
    if expected and not hmac.compare_digest((x_api_key or "").encode(), expected.encode()):
        raise HTTPException(401, "missing or wrong X-API-Key")


def normalize_domain(raw: str) -> str:
    """'https://www.Linear.app/docs' -> 'linear.app/docs'. Raises ValueError for anything not a public hostname.

    The research worker fetches https://<domain> and probes paths under it, so a domain is a URL the
    server will request: IP literals, localhost and private-network names are refused (SSRF).
    """
    d = raw.strip().lower()
    d = re.sub(r"^[a-z][a-z0-9+.-]*://", "", d)
    d = d.split("?")[0].split("#")[0].rstrip("/")
    host, _, path = d.partition("/")
    if "@" in host or ":" in host:
        raise ValueError("domain must be a bare hostname (no credentials or port)")
    host = host.removeprefix("www.")
    try:
        ipaddress.ip_address(host)
        raise ValueError("domain must be a hostname, not an IP address")
    except ValueError as e:
        if "not an IP" in str(e):
            raise
    if host == "localhost" or host.endswith(_BLOCKED_SUFFIXES) or not _HOST_RE.match(host):
        raise ValueError("domain must be a public hostname such as linear.app")
    if path and not re.fullmatch(r"[a-z0-9._~/-]{1,200}", path):
        raise ValueError("domain path has characters that are not allowed")
    return f"{host}/{path}" if path else host


def ensure_public(host: str) -> None:
    """Resolve the host and refuse private, loopback, link-local or reserved addresses."""
    if os.getenv("RESEARCH_SKIP_DNS_CHECK") == "1":  # tests and offline development only
        return
    try:
        infos = socket.getaddrinfo(host.split("/")[0], 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise HTTPException(422, f"domain does not resolve: {host}") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise HTTPException(422, "domain resolves to a private or reserved address")


class RateLimiter:
    """Sliding window per client. In-process: with several workers, put a shared limiter in front."""

    def __init__(self, limit: int, window_s: float) -> None:
        self.limit, self.window = limit, window_s
        self.hits: dict[str, deque] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            q = self.hits.setdefault(key, deque())
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.limit:
                retry = int(self.window - (now - q[0])) + 1
                raise HTTPException(429, f"too many research runs; try again in {retry}s",
                                    headers={"Retry-After": str(retry)})
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self.hits.clear()


research_limiter = RateLimiter(int(os.getenv("RESEARCH_RATE_LIMIT", "10")),
                               float(os.getenv("RESEARCH_RATE_WINDOW_S", "3600")))


def limit_research(request: Request) -> None:
    research_limiter.check(request.client.host if request.client else "unknown")


def settings_status() -> dict:
    """Which integrations are configured, as booleans. Never returns a secret value."""
    def has(k: str) -> bool:
        return bool(os.getenv(k, "").strip())

    problems = []
    try:
        t = float(os.getenv("REVIEW_THRESHOLD", "0.75"))
        if not 0 <= t <= 1:
            problems.append("REVIEW_THRESHOLD must be between 0 and 1")
    except ValueError:
        problems.append("REVIEW_THRESHOLD is not a number")
    model = os.getenv("MODEL_ROTATION", "openai/gpt-oss-120b")
    uses_cli = model.startswith("cli:")
    if uses_cli and not has("LLM_CLI"):
        problems.append("MODEL_ROTATION uses cli:<name> but LLM_CLI is not set")
    return {
        "search": {"composio": has("COMPOSIO_API_KEY"), "tavily": has("TAVILY_API_KEY"),
                   "note": "without both, discovery probes well-known official pages instead of searching"},
        "llm": {"groq": has("GROQ_API_KEY"), "cli": has("LLM_CLI"), "extraction_backend": "cli" if uses_cli else "groq",
                "ready": has("LLM_CLI") if uses_cli else has("GROQ_API_KEY")},
        "second_model": os.getenv("VERIFY_SECOND_MODEL", "1") != "0",
        "write_protection": has("API_KEY"),
        "review_threshold": os.getenv("REVIEW_THRESHOLD", "0.75"),
        "rate_limit": {"research_runs": research_limiter.limit, "window_s": research_limiter.window},
        "database": "postgresql" if os.getenv("DATABASE_URL", "").startswith("postgres") else "sqlite",
        "problems": problems,
    }
