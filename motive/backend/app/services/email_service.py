import logging
import httpx

from app.core.config import settings

logger = logging.getLogger("motive.email")


async def send_otp_email(recipient_email: str, code: str, purpose: str) -> tuple[bool, str]:
    """Send 6-digit OTP via Resend API when configured; gracefully report dev/static mode otherwise."""
    if not settings.RESEND_API_KEY:
        logger.info("[STATIC/DEV MODE] OTP (%s) for %s: %s (Resend API key not configured yet)", purpose, recipient_email, code)
        return False, "Resend API key is not configured yet. Using static admin login mode."

    subject = (
        "MOTIVE — Verify your operator account"
        if purpose == "register"
        else "MOTIVE — Password reset verification code"
    )
    html_body = f"""
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:28px;background:#111113;color:#eeeef0;border-radius:16px;">
      <h2 style="margin:0 0 8px;font-size:20px;color:#ffffff;">MOTIVE Predictive Maintenance</h2>
      <p style="margin:0 0 20px;font-size:14px;color:#b2b3bd;">Use this 6-digit one-time verification code (valid for 10 minutes):</p>
      <div style="font-size:32px;letter-spacing:8px;font-weight:700;padding:16px;text-align:center;background:#19191b;border:1px solid #303136;border-radius:12px;color:#93b4ff;">
        {code}
      </div>
      <p style="margin:20px 0 0;font-size:12px;color:#797b86;">If you did not request this code, ignore this email.</p>
    </div>
    """

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": f"MOTIVE Telemetry <{settings.RESEND_FROM_EMAIL}>",
                    "to": [recipient_email],
                    "subject": subject,
                    "html": html_body,
                },
            )
            if resp.status_code in (200, 201):
                return True, "Verification code sent."
            logger.error("Resend error (%s): %s", resp.status_code, resp.text)
            return False, "Failed to dispatch verification email."
    except Exception as exc:
        logger.exception("Resend request exception: %s", exc)
        return False, "Email delivery service temporarily unavailable."
