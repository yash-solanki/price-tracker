use axum::extract::{Query, State};
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::application::sales_service::DEFAULT_SALE_HINT_WINDOW_DAYS;
use crate::domain::sale::{SaleEvent, SaleHint};
use crate::presentation::error::ApiError;
use crate::presentation::state::AppState;

#[derive(Deserialize)]
pub struct SalesQuery {
    pub site: Option<String>,
    pub window_days: Option<i64>,
}

#[derive(Serialize)]
pub struct SalesCalendarResponse {
    pub upcoming: Vec<SaleHint>,
    pub all: Vec<SaleEvent>,
}

pub async fn upcoming_sales(
    State(state): State<AppState>,
    Query(query): Query<SalesQuery>,
) -> Result<Json<SalesCalendarResponse>, ApiError> {
    let window = query
        .window_days
        .unwrap_or(DEFAULT_SALE_HINT_WINDOW_DAYS)
        .clamp(1, 365);
    let upcoming = state
        .sales_service
        .upcoming_sales(query.site.as_deref(), window)
        .await
        .map_err(ApiError)?;
    let all = state
        .sales_service
        .list_all_sales()
        .await
        .map_err(ApiError)?;

    Ok(Json(SalesCalendarResponse { upcoming, all }))
}
