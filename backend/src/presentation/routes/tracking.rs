use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use serde::Deserialize;
use uuid::Uuid;

use crate::application::checker_service::CheckCycleSummary;
use crate::application::tracking_service::TrackedItemView;
use crate::domain::error::DomainError;
use crate::domain::tracking::{TargetMode, TrackedItem};
use crate::presentation::error::ApiError;
use crate::presentation::middleware::AuthSession;
use crate::presentation::state::AppState;

#[derive(Deserialize)]
pub struct CreateTrackBody {
    pub product_id: Uuid,
    pub target_mode: TargetMode,
    pub target_price_paise: Option<i64>,
}

#[derive(Deserialize)]
pub struct UpdateTrackBody {
    pub target_mode: Option<TargetMode>,
    pub target_price_paise: Option<Option<i64>>,
    pub paused: Option<bool>,
}

pub async fn list_tracks(
    State(state): State<AppState>,
    AuthSession(session): AuthSession,
) -> Result<Json<Vec<TrackedItemView>>, ApiError> {
    let list = state
        .tracking_service
        .list_user_tracks(session.user_id)
        .await
        .map_err(ApiError)?;
    Ok(Json(list))
}

pub async fn create_track(
    State(state): State<AppState>,
    AuthSession(session): AuthSession,
    Json(body): Json<CreateTrackBody>,
) -> Result<(StatusCode, Json<TrackedItem>), ApiError> {
    let item = state
        .tracking_service
        .track_product(
            session.user_id,
            body.product_id,
            body.target_mode,
            body.target_price_paise,
        )
        .await
        .map_err(ApiError)?;
    Ok((StatusCode::CREATED, Json(item)))
}

pub async fn update_track(
    State(state): State<AppState>,
    AuthSession(session): AuthSession,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateTrackBody>,
) -> Result<Json<TrackedItem>, ApiError> {
    let updated = state
        .tracking_service
        .update_track(
            session.user_id,
            id,
            body.target_mode,
            body.target_price_paise,
            body.paused,
        )
        .await
        .map_err(ApiError)?;
    Ok(Json(updated))
}

pub async fn delete_track(
    State(state): State<AppState>,
    AuthSession(session): AuthSession,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    state
        .tracking_service
        .delete_track(session.user_id, id)
        .await
        .map_err(ApiError)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Triggers a check cycle manually or from an external $0 cron ping (guarded by CRON_SECRET when set).
pub async fn run_checker(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<CheckCycleSummary>, ApiError> {
    if let Some(expected) = &state.cron_secret {
        let provided = headers
            .get("x-cron-secret")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if provided != expected {
            return Err(ApiError(DomainError::Unauthorized(
                "Invalid x-cron-secret header".into(),
            )));
        }
    }

    let summary = state
        .checker_service
        .run_check_cycle()
        .await
        .map_err(ApiError)?;
    Ok(Json(summary))
}
