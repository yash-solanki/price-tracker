pub mod error;
pub mod middleware;
pub mod routes;
pub mod state;

use axum::http::{HeaderValue, Method};
use axum::Router;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use self::state::AppState;

/// Builds the Axum HTTP router with CORS configured for comma-separated origins, custom domain, or local dev.
pub fn build_router(state: AppState, frontend_origin: Option<&str>) -> Router {
    let mut allowed: Vec<HeaderValue> = frontend_origin
        .unwrap_or("")
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<HeaderValue>().ok())
        .collect();

    // Always allow the custom production domain alongside the legacy .pages.dev origin.
    if !allowed.is_empty() {
        if let Ok(custom) = "https://sahidaam.yashss.com".parse::<HeaderValue>() {
            if !allowed.contains(&custom) {
                allowed.push(custom);
            }
        }
    }

    let cors = if allowed.is_empty() {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers(Any)
    } else {
        CorsLayer::new()
            .allow_origin(allowed)
            .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers(Any)
    };

    routes::router()
        .with_state(state)
        .layer(cors)
        .layer(TraceLayer::new_for_http())
}
