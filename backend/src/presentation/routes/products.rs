use axum::extract::{Path, State};
use axum::Json;
use serde::Deserialize;
use uuid::Uuid;

use crate::application::product_service::ProductDetailView;
use crate::domain::product::CrossStoreOffer;
use crate::presentation::error::ApiError;
use crate::presentation::state::AppState;

#[derive(Deserialize)]
pub struct InspectBody {
    pub url: String,
}

pub async fn inspect_product(
    State(state): State<AppState>,
    Json(body): Json<InspectBody>,
) -> Result<Json<ProductDetailView>, ApiError> {
    let detail = state
        .product_service
        .inspect_url(&body.url)
        .await
        .map_err(ApiError)?;
    Ok(Json(detail))
}

pub async fn get_product(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<ProductDetailView>, ApiError> {
    let detail = state
        .product_service
        .get_product_detail(id)
        .await
        .map_err(ApiError)?;
    Ok(Json(detail))
}

pub async fn compare_product(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<CrossStoreOffer>>, ApiError> {
    let offers = state
        .product_service
        .compare_product(id)
        .await
        .map_err(ApiError)?;
    Ok(Json(offers))
}
