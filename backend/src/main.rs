use std::time::Duration;

use tracing::{error, info};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("info".parse().unwrap()))
        .init();

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);

    let (app, checker) = price_tracker_backend::build_app_from_env().await;

    // Default 12 hours (twice daily) background price check loop.
    let interval_secs: u64 = std::env::var("CHECK_INTERVAL_SECONDS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(12 * 60 * 60);

    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(interval_secs));
        // Skip the immediate startup tick so server health checks respond instantly.
        ticker.tick().await;
        loop {
            ticker.tick().await;
            if let Err(err) = checker.run_check_cycle().await {
                error!(error = %err, "Background price checker cycle failed");
            }
        }
    });

    let addr = format!("0.0.0.0:{port}");
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("Failed to bind TCP listener");
    info!(address = %addr, interval_secs, "price-tracker backend listening");

    axum::serve(listener, app)
        .await
        .expect("Server exited unexpectedly");
}
