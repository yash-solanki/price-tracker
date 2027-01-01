use axum::extract::State;
use axum::Json;
use serde::Serialize;

use crate::domain::product::SiteInfo;
use crate::presentation::state::{AppState, StorageMode};

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub storage_mode: StorageMode,
    pub email_mode: &'static str,
    pub supported_sites: Vec<SiteInfo>,
}

pub async fn health_handler(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        storage_mode: state.storage_mode,
        email_mode: state.email_mode,
        supported_sites: state.product_service.supported_sites(),
    })
}

pub async fn sites_handler(State(state): State<AppState>) -> Json<Vec<SiteInfo>> {
    Json(state.product_service.supported_sites())
}
