use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::application::auth_service::OtpRequestResult;
use crate::presentation::error::ApiError;
use crate::presentation::middleware::AuthSession;
use crate::presentation::state::AppState;

#[derive(Deserialize)]
pub struct RequestOtpBody {
    pub email: String,
}

#[derive(Deserialize)]
pub struct VerifyOtpBody {
    pub email: String,
    pub code: String,
}

#[derive(Serialize)]
pub struct AuthUserDto {
    pub id: Uuid,
    pub email: String,
}

#[derive(Serialize)]
pub struct VerifyOtpResponse {
    pub token: String,
    pub user: AuthUserDto,
    pub expires_at: chrono::DateTime<chrono::Utc>,
}

pub async fn request_otp(
    State(state): State<AppState>,
    Json(body): Json<RequestOtpBody>,
) -> Result<Json<OtpRequestResult>, ApiError> {
    let res = state
        .auth_service
        .request_otp(&body.email)
        .await
        .map_err(ApiError)?;
    Ok(Json(res))
}

pub async fn verify_otp(
    State(state): State<AppState>,
    Json(body): Json<VerifyOtpBody>,
) -> Result<Json<VerifyOtpResponse>, ApiError> {
    let session = state
        .auth_service
        .verify_otp(&body.email, &body.code)
        .await
        .map_err(ApiError)?;

    Ok(Json(VerifyOtpResponse {
        token: session.token,
        user: AuthUserDto {
            id: session.user_id,
            email: session.email,
        },
        expires_at: session.expires_at,
    }))
}

pub async fn me(AuthSession(session): AuthSession) -> Json<AuthUserDto> {
    Json(AuthUserDto {
        id: session.user_id,
        email: session.email,
    })
}

pub async fn logout(
    State(state): State<AppState>,
    AuthSession(session): AuthSession,
) -> Result<StatusCode, ApiError> {
    state
        .auth_service
        .logout(&session.token)
        .await
        .map_err(ApiError)?;
    Ok(StatusCode::NO_CONTENT)
}
