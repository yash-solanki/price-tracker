use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;

use crate::domain::error::DomainError;
use crate::domain::user::Session;
use crate::presentation::error::ApiError;
use crate::presentation::state::AppState;

/// Extracts and validates the Bearer session token from Authorization header.
pub struct AuthSession(pub Session);

impl FromRequestParts<AppState> for AuthSession {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| ApiError(DomainError::Unauthorized("Missing Authorization header".into())))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .or_else(|| auth_header.strip_prefix("bearer "))
            .ok_or_else(|| {
                ApiError(DomainError::Unauthorized(
                    "Authorization header must use Bearer token".into(),
                ))
            })?;

        let session = state
            .auth_service
            .authenticate(token)
            .await
            .map_err(ApiError)?;
        Ok(Self(session))
    }
}
