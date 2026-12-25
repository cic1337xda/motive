import logging
import uuid
from urllib.parse import urlparse
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings

logger = logging.getLogger("motive.middleware")

MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
# Hardware ESP32 telemetry endpoints do not carry browser Origin/Referer headers
CSRF_EXEMPT_PATHS = {"/api/v1/telemetry", "/api/telemetry"}


class SecurityAndTracingMiddleware(BaseHTTPMiddleware):
    """Injects X-Request-ID, HTTP Security Headers, and Origin/Referer CSRF validation."""

    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id

        # CSRF protection for browser state-changing requests using HttpOnly cookies
        if request.method in MUTATING_METHODS and request.url.path not in CSRF_EXEMPT_PATHS:
            origin = request.headers.get("origin")
            referer = request.headers.get("referer")
            host = request.headers.get("host", "")

            if origin or referer:
                source = origin or referer
                parsed = urlparse(source)
                source_origin = f"{parsed.scheme}://{parsed.netloc}"
                allowed = set(settings.allowed_origins_list)
                # Allow same-host requests (reverse proxy / LAN IP access)
                same_host = parsed.netloc == host or (
                    parsed.hostname in {"localhost", "127.0.0.1"} and host.startswith(parsed.hostname)
                )
                if not same_host and source_origin not in allowed:
                    logger.warning("[%s] Blocked CSRF origin=%s host=%s", request_id, source_origin, host)
                    return JSONResponse(
                        status_code=403,
                        content={
                            "success": False,
                            "message": "CSRF origin validation failed",
                            "data": None,
                            "error": "INVALID_ORIGIN",
                        },
                        headers={"X-Request-ID": request_id},
                    )

        response = await call_next(request)

        # Standard security headers per DEVELOPMENT.md
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response
