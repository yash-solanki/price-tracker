use std::sync::Arc;
use std::time::Duration as StdDuration;

use chrono::{Duration, Utc};
use serde::Serialize;
use tracing::{info, warn};
use uuid::Uuid;

use crate::application::sales_service::{SalesService, DEFAULT_SALE_HINT_WINDOW_DAYS};
use crate::domain::error::DomainError;
use crate::domain::ports::{
    AuthRepository, EmailSender, ParserRegistry, PriceAlertEmail, ProductRepository,
    TrackingRepository,
};
use crate::domain::product::{ParseOutcome, PricePoint};
use crate::domain::tracking::evaluate_target;

#[derive(Debug, Clone, Default, Serialize)]
pub struct CheckCycleSummary {
    pub checked: usize,
    pub updated: usize,
    pub out_of_stock: usize,
    pub blocked: usize,
    pub failed: usize,
    pub alerts_sent: usize,
}

pub struct CheckerService {
    parsers: Arc<dyn ParserRegistry>,
    products: Arc<dyn ProductRepository>,
    tracks: Arc<dyn TrackingRepository>,
    auth: Arc<dyn AuthRepository>,
    email_sender: Arc<dyn EmailSender>,
    sales: Arc<SalesService>,
    inter_request_delay: StdDuration,
}

impl CheckerService {
    pub fn new(
        parsers: Arc<dyn ParserRegistry>,
        products: Arc<dyn ProductRepository>,
        tracks: Arc<dyn TrackingRepository>,
        auth: Arc<dyn AuthRepository>,
        email_sender: Arc<dyn EmailSender>,
        sales: Arc<SalesService>,
        inter_request_delay: StdDuration,
    ) -> Self {
        Self {
            parsers,
            products,
            tracks,
            auth,
            email_sender,
            sales,
            inter_request_delay,
        }
    }

    /// Checks all actively tracked products once, saves valid prices, and fires one-time alerts.
    pub async fn run_check_cycle(&self) -> Result<CheckCycleSummary, DomainError> {
        let products = self.products.list_products_with_active_tracks().await?;
        let mut summary = CheckCycleSummary::default();

        for (idx, mut product) in products.into_iter().enumerate() {
            if idx > 0 && !self.inter_request_delay.is_zero() {
                tokio::time::sleep(self.inter_request_delay).await;
            }
            summary.checked += 1;

            let Ok((parser, parsed_url, _)) = self.parsers.resolve(&product.url) else {
                summary.failed += 1;
                continue;
            };

            let now = Utc::now();
            match parser.fetch_and_parse(&parsed_url).await {
                ParseOutcome::Found(snapshot) => {
                    // Load history before inserting the new point so 3m/6m lowest compares strictly against prior data.
                    let prior_history = self
                        .products
                        .get_price_history(product.id, Some(now - Duration::days(180)))
                        .await?;

                    product.title = snapshot.title.clone();
                    if snapshot.quantity.is_some() {
                        product.quantity = snapshot.quantity.clone();
                    }
                    if !snapshot.variants.is_empty() {
                        product.variants = snapshot.variants.clone();
                    }
                    if snapshot.image_url.is_some() {
                        product.image_url = snapshot.image_url.clone();
                    }
                    product.current_price_paise = Some(snapshot.price_paise);
                    product.in_stock = true;
                    product.last_checked_at = Some(now);
                    product.last_error = None;
                    self.products.upsert_product(product.clone()).await?;

                    self.products
                        .add_price_point(PricePoint {
                            id: Uuid::new_v4(),
                            product_id: product.id,
                            price_paise: snapshot.price_paise,
                            recorded_at: now,
                        })
                        .await?;
                    summary.updated += 1;

                    let active_tracks = self.tracks.list_active_for_product(product.id).await?;
                    let upcoming_sales = self
                        .sales
                        .upcoming_sales(Some(&product.site), DEFAULT_SALE_HINT_WINDOW_DAYS)
                        .await
                        .unwrap_or_default();

                    for mut track in active_tracks {
                        let eval = evaluate_target(
                            &track,
                            snapshot.price_paise,
                            &prior_history,
                            now,
                        );

                        if eval.should_notify {
                            if let Some(user) = self.auth.find_user_by_id(track.user_id).await? {
                                let email = PriceAlertEmail {
                                    to_email: user.email,
                                    product_title: product.title.clone(),
                                    product_url: product.url.clone(),
                                    site_name: product.site_name.clone(),
                                    current_price_paise: snapshot.price_paise,
                                    reference_price_paise: eval.reference_price_paise,
                                    target_mode: track.target_mode,
                                    upcoming_sales: upcoming_sales.clone(),
                                };
                                match self.email_sender.send_price_alert(email).await {
                                    Ok(()) => {
                                        track.alert_armed = false;
                                        track.last_alerted_at = Some(now);
                                        track.last_alerted_price_paise = Some(snapshot.price_paise);
                                        self.tracks.save_track(track).await?;
                                        summary.alerts_sent += 1;
                                    }
                                    Err(err) => {
                                        warn!(product_id = %product.id, error = %err, "Failed to send price alert email");
                                    }
                                }
                            }
                        } else if eval.next_alert_armed != track.alert_armed {
                            track.alert_armed = eval.next_alert_armed;
                            self.tracks.save_track(track).await?;
                        }
                    }
                }
                ParseOutcome::OutOfStock { title, image_url } => {
                    if let Some(t) = title {
                        product.title = t;
                    }
                    if image_url.is_some() {
                        product.image_url = image_url;
                    }
                    product.in_stock = false;
                    product.last_checked_at = Some(now);
                    product.last_error = Some("out_of_stock".to_string());
                    self.products.upsert_product(product).await?;
                    summary.out_of_stock += 1;
                }
                ParseOutcome::Blocked { reason } => {
                    product.last_checked_at = Some(now);
                    product.last_error = Some(format!("blocked: {reason}"));
                    self.products.upsert_product(product).await?;
                    summary.blocked += 1;
                }
                ParseOutcome::ParseError { reason } => {
                    product.last_checked_at = Some(now);
                    product.last_error = Some(format!("parse_error: {reason}"));
                    self.products.upsert_product(product).await?;
                    summary.failed += 1;
                }
            }
        }

        info!(?summary, "Completed background price check cycle");
        Ok(summary)
    }
}
