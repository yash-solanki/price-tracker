pub mod auth;
pub mod health;
pub mod products;
pub mod sales;
pub mod tracking;

use axum::routing::{get, patch, post};
use axum::Router;

use crate::presentation::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health::health_handler))
        .route("/api/health", get(health::health_handler))
        .route("/api/sites", get(health::sites_handler))
        .route("/api/auth/request-otp", post(auth::request_otp))
        .route("/api/auth/verify-otp", post(auth::verify_otp))
        .route("/api/auth/me", get(auth::me))
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/products/inspect", post(products::inspect_product))
        .route("/api/products/search", post(products::search_products))
        .route("/api/products/{id}", get(products::get_product))
        .route("/api/products/{id}/compare", get(products::compare_product))
        .route("/api/tracks", get(tracking::list_tracks).post(tracking::create_track))
        .route(
            "/api/tracks/{id}",
            patch(tracking::update_track).delete(tracking::delete_track),
        )
        .route("/api/checker/run", post(tracking::run_checker))
        .route("/api/sales/upcoming", get(sales::upcoming_sales))
}
