use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;

use crate::domain::error::DomainError;

pub struct ApiError(pub DomainError);

#[derive(Serialize)]
struct ErrorEnvelope {
    error: ErrorBody,
}

#[derive(Serialize)]
struct ErrorBody {
    code: &'static str,
    message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    site: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
}

impl From<DomainError> for ApiError {
    fn from(value: DomainError) -> Self {
        Self(value)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message, site, title) = match self.0 {
            DomainError::InvalidUrl(m) => (StatusCode::BAD_REQUEST, "invalid_url", m, None, None),
            DomainError::Validation(m) => (StatusCode::BAD_REQUEST, "validation_error", m, None, None),
            DomainError::UnsupportedSite(m) => {
                (StatusCode::UNPROCESSABLE_ENTITY, "unsupported_site", m, None, None)
            }
            DomainError::SiteBlocked { site, reason } => (
                StatusCode::BAD_GATEWAY,
                "site_blocked",
                reason,
                Some(site),
                None,
            ),
            DomainError::OutOfStock { site, title } => (
                StatusCode::CONFLICT,
                "out_of_stock",
                format!("Product is currently out of stock on {site}"),
                Some(site),
                title,
            ),
            DomainError::ParseError { site, reason } => (
                StatusCode::BAD_GATEWAY,
                "parse_error",
                reason,
                Some(site),
                None,
            ),
            DomainError::NotFound(m) => (StatusCode::NOT_FOUND, "not_found", m, None, None),
            DomainError::Unauthorized(m) => (StatusCode::UNAUTHORIZED, "unauthorized", m, None, None),
            DomainError::Internal(m) => {
                (StatusCode::INTERNAL_SERVER_ERROR, "internal_error", m, None, None)
            }
        };

        (
            status,
            Json(ErrorEnvelope {
                error: ErrorBody {
                    code,
                    message,
                    site,
                    title,
                },
            }),
        )
            .into_response()
    }
}
