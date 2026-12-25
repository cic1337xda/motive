from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db
from app.core.config import settings
from app.core.rate_limit import client_ip, rate_limiter
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyOtpRequest,
)
from app.schemas.common import ApiResponse
from app.schemas.user import UserOut
from app.services.auth_service import (
    authenticate_user,
    confirm_password_reset,
    register_user,
    request_password_reset,
    verify_registration_otp,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=settings.ACCESS_TOKEN_EXPIRE_HOURS * 3600,
        path="/",
    )


@router.post("/login", response_model=ApiResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"login:{client_ip(request)}", max_requests=12, window_seconds=60)
    user, token = await authenticate_user(db, body.identifier, body.password)
    _set_session_cookie(response, token)
    return ApiResponse(
        success=True,
        message="Signed in successfully.",
        data={"user": UserOut.model_validate(user).model_dump()},
    )


@router.post("/logout", response_model=ApiResponse)
async def logout(response: Response):
    response.delete_cookie(key=settings.COOKIE_NAME, path="/")
    return ApiResponse(success=True, message="Signed out successfully.")


@router.post("/register", response_model=ApiResponse)
async def register(
    body: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"register:{client_ip(request)}", max_requests=6, window_seconds=60)
    result = await register_user(db, body.username, body.email, body.password)
    return ApiResponse(
        success=True,
        message=result["notice"],
        data=result,
    )


@router.post("/verify-otp", response_model=ApiResponse)
async def verify_otp(
    body: VerifyOtpRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"verify:{client_ip(request)}", max_requests=10, window_seconds=60)
    user, token = await verify_registration_otp(db, body.email, body.code)
    _set_session_cookie(response, token)
    return ApiResponse(
        success=True,
        message="Account verified and signed in.",
        data={"user": UserOut.model_validate(user).model_dump()},
    )


@router.post("/forgot-password", response_model=ApiResponse)
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"forgot:{client_ip(request)}", max_requests=6, window_seconds=60)
    result = await request_password_reset(db, body.email)
    return ApiResponse(success=True, message=result["notice"], data=result)


@router.post("/reset-password", response_model=ApiResponse)
async def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rate_limiter.check(f"reset:{client_ip(request)}", max_requests=8, window_seconds=60)
    await confirm_password_reset(db, body.email, body.code, body.new_password)
    return ApiResponse(success=True, message="Password updated. You can now sign in.")
