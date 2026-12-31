"""Authentication endpoints (OTP via email/phone, password login/reset, JWT sessions)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.models.user import User
from app.routers.deps import enforce_otp_rate_limit, get_current_user
from app.schemas.auth import (
    AuthSessionData,
    ForgotPasswordRequest,
    LoginRequest,
    OtpChallengeData,
    PasswordLoginRequest,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    SetPasswordRequest,
    VerifyOtpRequest,
)
from app.schemas.common import ApiResponse
from app.schemas.user import UserPublic
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    access_max_age: int,
    refresh_token: str,
    refresh_max_age: int,
) -> None:
    """Attach httpOnly access and refresh JWT cookies using configured security flags."""
    settings = get_settings()
    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        max_age=access_max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        max_age=refresh_max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/auth",
    )


def _clear_auth_cookies(response: Response) -> None:
    """Delete both authentication cookies from the client."""
    settings = get_settings()
    response.delete_cookie(key=settings.access_cookie_name, path="/")
    response.delete_cookie(key=settings.refresh_cookie_name, path="/auth")


@router.post(
    "/register",
    response_model=ApiResponse[OtpChallengeData],
    status_code=status.HTTP_201_CREATED,
    summary="Register a user and send verification OTP",
)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[OtpChallengeData]:
    """Validate registration details, store pending user, and email a 6-digit OTP."""
    enforce_otp_rate_limit(request, payload.email)
    service = AuthService()
    challenge = service.register_and_send_otp(db, payload)
    return ApiResponse(
        message="Verification code sent. Please check your email to complete registration.",
        data=OtpChallengeData(**challenge),
    )


@router.post(
    "/login",
    response_model=ApiResponse[OtpChallengeData],
    status_code=status.HTTP_200_OK,
    summary="Request a login OTP using email or phone number",
)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[OtpChallengeData]:
    """Send a 6-digit OTP via email (SMTP) or phone (SMS)."""
    identifier = payload.identifier or payload.email or payload.phone or ""
    enforce_otp_rate_limit(request, identifier)
    service = AuthService()
    challenge = service.request_login_otp(db, identifier)
    dest_label = "phone number" if challenge["channel"] == "sms" else "registered email"
    return ApiResponse(
        message=f"Verification code sent to your {dest_label}.",
        data=OtpChallengeData(**challenge),
    )


@router.post(
    "/login/password",
    response_model=ApiResponse[AuthSessionData],
    status_code=status.HTTP_200_OK,
    summary="Sign in with email or phone number and password",
)
def login_with_password(
    payload: PasswordLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[AuthSessionData]:
    """Authenticate an existing verified user with their configured password."""
    from app.core.exceptions import RateLimitError
    from app.core.rate_limit import otp_rate_limiter
    from app.routers.deps import get_client_ip

    ip = get_client_ip(request)
    allowed_ip, retry_ip = otp_rate_limiter.check(
        f"pw:ip:{ip}", max_requests=30, window_seconds=300
    )
    if not allowed_ip:
        raise RateLimitError(
            "Too many sign-in attempts from this network. Please try again shortly.",
            retry_after=retry_ip,
        )
    allowed_id, retry_id = otp_rate_limiter.check(
        f"pw:id:{payload.identifier}", max_requests=10, window_seconds=300
    )
    if not allowed_id:
        raise RateLimitError(
            "Too many sign-in attempts. Please wait a few minutes or use OTP login.",
            retry_after=retry_id,
        )

    service = AuthService()
    session = service.login_with_password(
        db,
        identifier=payload.identifier,
        password=payload.password,
    )
    _set_auth_cookies(
        response,
        access_token=session.access_token,
        access_max_age=session.access_expires_in_seconds,
        refresh_token=session.refresh_token,
        refresh_max_age=session.refresh_max_age_seconds,
    )
    return ApiResponse(
        message="Signed in successfully. Welcome back!",
        data=AuthSessionData(
            user=UserPublic.from_user(session.user),
            token_type="bearer",
            expires_in_seconds=session.access_expires_in_seconds,
            access_token=session.access_token,
        ),
    )


@router.post(
    "/set-password",
    response_model=ApiResponse[UserPublic],
    status_code=status.HTTP_200_OK,
    summary="Set or update password for the authenticated user",
)
def set_password(
    payload: SetPasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[UserPublic]:
    """Allow an authenticated user to set a password (or change their existing one)."""
    service = AuthService()
    updated = service.set_password(
        db,
        user=current_user,
        new_password=payload.new_password,
        current_password=payload.current_password,
    )
    return ApiResponse(
        message="Password saved successfully! You can now sign in with it anytime.",
        data=UserPublic.from_user(updated),
    )


@router.post(
    "/forgot-password",
    response_model=ApiResponse[OtpChallengeData],
    status_code=status.HTTP_200_OK,
    summary="Request a password reset OTP via email or phone",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[OtpChallengeData]:
    """Issue a 6-digit OTP to reset the account password."""
    enforce_otp_rate_limit(request, payload.identifier)
    service = AuthService()
    challenge = service.request_password_reset_otp(db, payload.identifier)
    dest_label = "phone number" if challenge["channel"] == "sms" else "email address"
    return ApiResponse(
        message=f"Password reset code sent to your {dest_label}.",
        data=OtpChallengeData(**challenge),
    )


@router.post(
    "/reset-password",
    response_model=ApiResponse[None],
    status_code=status.HTTP_200_OK,
    summary="Reset password using a verified 6-digit OTP",
)
def reset_password(
    payload: ResetPasswordRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """Verify OTP, update password hash, revoke existing sessions, and clear cookies."""
    service = AuthService()
    service.reset_password_with_otp(
        db,
        identifier=payload.identifier,
        otp_code=payload.otp,
        new_password=payload.new_password,
    )
    _clear_auth_cookies(response)
    return ApiResponse(
        message="Password reset successfully. Please sign in with your new password.",
        data=None,
    )


@router.post(
    "/resend-otp",
    response_model=ApiResponse[OtpChallengeData],
    status_code=status.HTTP_200_OK,
    summary="Resend a 6-digit OTP code",
)
def resend_otp(
    payload: ResendOtpRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[OtpChallengeData]:
    """Generate and deliver a fresh OTP after verifying cooldown and rate limits."""
    identifier = payload.identifier or payload.email or payload.phone or ""
    enforce_otp_rate_limit(request, identifier)
    service = AuthService()
    challenge = service.resend_otp(db, identifier, purpose=payload.purpose)
    return ApiResponse(
        message="A new verification code has been sent.",
        data=OtpChallengeData(**challenge),
    )


@router.post(
    "/verify-otp",
    response_model=ApiResponse[AuthSessionData],
    status_code=status.HTTP_200_OK,
    summary="Verify OTP and establish authenticated session",
)
def verify_otp(
    payload: VerifyOtpRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[AuthSessionData]:
    """Validate OTP, mark user verified, persist refresh token hash, and set httpOnly cookies."""
    identifier = payload.identifier or payload.email or payload.phone or ""
    service = AuthService()
    session = service.verify_otp_and_create_session(
        db,
        identifier=identifier,
        otp_code=payload.otp,
    )
    _set_auth_cookies(
        response,
        access_token=session.access_token,
        access_max_age=session.access_expires_in_seconds,
        refresh_token=session.refresh_token,
        refresh_max_age=session.refresh_max_age_seconds,
    )
    return ApiResponse(
        message="Verification successful. Welcome to CampusIV!",
        data=AuthSessionData(
            user=UserPublic.from_user(session.user),
            token_type="bearer",
            expires_in_seconds=session.access_expires_in_seconds,
            access_token=session.access_token,
        ),
    )


@router.post(
    "/refresh",
    response_model=ApiResponse[AuthSessionData],
    status_code=status.HTTP_200_OK,
    summary="Rotate refresh token cookie and issue a fresh JWT access token",
)
def refresh_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[AuthSessionData]:
    """Silently rotate the httpOnly refresh token cookie to keep active sessions alive."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    service = AuthService()
    session = service.rotate_refresh_token(db, raw_refresh)
    _set_auth_cookies(
        response,
        access_token=session.access_token,
        access_max_age=session.access_expires_in_seconds,
        refresh_token=session.refresh_token,
        refresh_max_age=session.refresh_max_age_seconds,
    )
    return ApiResponse(
        message="Session refreshed.",
        data=AuthSessionData(
            user=UserPublic.from_user(session.user),
            token_type="bearer",
            expires_in_seconds=session.access_expires_in_seconds,
            access_token=session.access_token,
        ),
    )


@router.get(
    "/me",
    response_model=ApiResponse[UserPublic],
    status_code=status.HTTP_200_OK,
    summary="Get the currently authenticated user",
)
def get_me(current_user: User = Depends(get_current_user)) -> ApiResponse[UserPublic]:
    """Return the profile of the authenticated student or coordinator."""
    return ApiResponse(
        message="Authenticated user retrieved.",
        data=UserPublic.from_user(current_user),
    )


@router.post(
    "/logout",
    response_model=ApiResponse[None],
    status_code=status.HTTP_200_OK,
    summary="Log out and revoke active refresh token",
)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """Revoke the refresh token in the database and clear httpOnly session cookies."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    service = AuthService()
    service.revoke_refresh_token(db, raw_refresh)
    _clear_auth_cookies(response)
    return ApiResponse(message="You have been signed out successfully.", data=None)
