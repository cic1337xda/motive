from datetime import timedelta
from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import now_my
from app.core.security import (
    create_access_token,
    generate_otp_code,
    hash_password,
    validate_password_strength,
    verify_password,
)
from app.models.otp import OTPCode
from app.models.user import User
from app.services.email_service import send_otp_email

MAX_LOGIN_FAILURES = 5
LOCKOUT_MINUTES = 15
OTP_EXPIRY_MINUTES = 10
OTP_MAX_ATTEMPTS = 5


async def authenticate_user(db: AsyncSession, identifier: str, password: str) -> tuple[User, str]:
    clean_id = identifier.strip().lower()
    stmt = select(User).where(or_(User.email == clean_id, User.username == clean_id))
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    now = now_my()
    if user.locked_until and user.locked_until > now:
        remaining = int((user.locked_until - now).total_seconds() // 60) + 1
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Account temporarily locked due to repeated failed logins. Try again in {remaining} minute(s).",
        )

    if not verify_password(password, user.hashed_password):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= MAX_LOGIN_FAILURES:
            user.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
            user.failed_login_attempts = 0
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is pending 6-digit email OTP verification.",
        )

    user.failed_login_attempts = 0
    user.locked_until = None
    await db.commit()

    token = create_access_token(user.id, user.role)
    return user, token


async def register_user(db: AsyncSession, username: str, email: str, password: str) -> dict:
    valid, reason = validate_password_strength(password)
    if not valid:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)

    clean_user = username.strip().lower()
    clean_email = email.strip().lower()

    existing = await db.execute(
        select(User).where(or_(User.email == clean_email, User.username == clean_user))
    )
    existing_user = existing.scalar_one_or_none()
    if existing_user:
        if existing_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username or email is already registered.",
            )
        # Allow resending OTP for an unverified pending registration
        existing_user.hashed_password = hash_password(password)
        user = existing_user
    else:
        user = User(
            username=clean_user,
            email=clean_email,
            hashed_password=hash_password(password),
            role="operator",
            is_active=False,
        )
        db.add(user)
        await db.flush()

    code = generate_otp_code()
    otp = OTPCode(
        user_id=user.id,
        code=code,
        purpose="register",
        expires_at=now_my() + timedelta(minutes=OTP_EXPIRY_MINUTES),
    )
    db.add(otp)
    await db.commit()

    sent, info = await send_otp_email(clean_email, code, "register")
    if not sent:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=info,
        )
    return {"email": clean_email, "email_sent": True, "notice": "A 6-digit verification code has been sent to your email."}


async def verify_registration_otp(db: AsyncSession, email: str, code: str) -> tuple[User, str]:
    clean_email = email.strip().lower()
    user_res = await db.execute(select(User).where(User.email == clean_email))
    user = user_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    otp_res = await db.execute(
        select(OTPCode)
        .where(
            OTPCode.user_id == user.id,
            OTPCode.purpose == "register",
            OTPCode.is_used.is_(False),
        )
        .order_by(OTPCode.created_at.desc())
        .limit(1)
    )
    otp = otp_res.scalar_one_or_none()
    if not otp or otp.expires_at < now_my():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP expired or invalid.")

    if otp.attempts >= OTP_MAX_ATTEMPTS:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many invalid OTP attempts.")

    if otp.code != code.strip():
        otp.attempts += 1
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Incorrect verification code.")

    otp.is_used = True
    user.is_active = True
    await db.commit()

    token = create_access_token(user.id, user.role)
    return user, token


async def request_password_reset(db: AsyncSession, email: str) -> dict:
    clean_email = email.strip().lower()
    user_res = await db.execute(select(User).where(User.email == clean_email))
    user = user_res.scalar_one_or_none()
    if not user:
        return {"email_sent": True, "notice": "If an account exists for that email, a 6-digit reset code has been sent."}

    code = generate_otp_code()
    otp = OTPCode(
        user_id=user.id,
        code=code,
        purpose="reset_password",
        expires_at=now_my() + timedelta(minutes=OTP_EXPIRY_MINUTES),
    )
    db.add(otp)
    await db.commit()

    sent, info = await send_otp_email(clean_email, code, "reset_password")
    if not sent:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=info)
    return {"email_sent": True, "notice": "A 6-digit password reset code has been sent to your email."}


async def confirm_password_reset(db: AsyncSession, email: str, code: str, new_password: str) -> None:
    valid, reason = validate_password_strength(new_password)
    if not valid:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)

    clean_email = email.strip().lower()
    user_res = await db.execute(select(User).where(User.email == clean_email))
    user = user_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset request.")

    otp_res = await db.execute(
        select(OTPCode)
        .where(
            OTPCode.user_id == user.id,
            OTPCode.purpose == "reset_password",
            OTPCode.is_used.is_(False),
        )
        .order_by(OTPCode.created_at.desc())
        .limit(1)
    )
    otp = otp_res.scalar_one_or_none()
    if not otp or otp.expires_at < now_my() or otp.attempts >= OTP_MAX_ATTEMPTS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset code expired or exceeded attempts.")

    if otp.code != code.strip():
        otp.attempts += 1
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Incorrect reset code.")

    otp.is_used = True
    user.hashed_password = hash_password(new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    await db.commit()
