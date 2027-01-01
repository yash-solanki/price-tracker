use std::sync::Arc;

use chrono::{Duration, Utc};
use serde::Serialize;
use uuid::Uuid;

use crate::application::sales_service::{SalesService, DEFAULT_SALE_HINT_WINDOW_DAYS};
use crate::domain::error::DomainError;
use crate::domain::ports::{ProductRepository, TrackingRepository};
use crate::domain::product::{compute_price_stats, PriceStats, Product};
use crate::domain::sale::SaleHint;
use crate::domain::tracking::{TargetMode, TrackedItem};

#[derive(Debug, Clone, Serialize)]
pub struct TrackedItemView {
    pub track: TrackedItem,
    pub product: Product,
    pub stats: PriceStats,
    pub sale_hints: Vec<SaleHint>,
}

pub struct TrackingService {
    tracks: Arc<dyn TrackingRepository>,
    products: Arc<dyn ProductRepository>,
    sales: Arc<SalesService>,
}

impl TrackingService {
    pub fn new(
        tracks: Arc<dyn TrackingRepository>,
        products: Arc<dyn ProductRepository>,
        sales: Arc<SalesService>,
    ) -> Self {
        Self {
            tracks,
            products,
            sales,
        }
    }

    pub async fn track_product(
        &self,
        user_id: Uuid,
        product_id: Uuid,
        target_mode: TargetMode,
        target_price_paise: Option<i64>,
    ) -> Result<TrackedItem, DomainError> {
        validate_target(target_mode, target_price_paise)?;
        let _product = self
            .products
            .find_by_id(product_id)
            .await?
            .ok_or_else(|| DomainError::NotFound("Product not found".to_string()))?;

        self.tracks
            .upsert_track(user_id, product_id, target_mode, target_price_paise)
            .await
    }

    pub async fn list_user_tracks(&self, user_id: Uuid) -> Result<Vec<TrackedItemView>, DomainError> {
        let rows = self.tracks.list_by_user(user_id).await?;
        let now = Utc::now();
        let since = Some(now - Duration::days(180));
        let mut views = Vec::with_capacity(rows.len());

        for (track, product) in rows {
            let history = self.products.get_price_history(product.id, since).await?;
            let stats = compute_price_stats(product.current_price_paise, &history, now);
            let sale_hints = self
                .sales
                .upcoming_sales(Some(&product.site), DEFAULT_SALE_HINT_WINDOW_DAYS)
                .await?;
            views.push(TrackedItemView {
                track,
                product,
                stats,
                sale_hints,
            });
        }
        Ok(views)
    }

    pub async fn update_track(
        &self,
        user_id: Uuid,
        track_id: Uuid,
        target_mode: Option<TargetMode>,
        target_price_paise: Option<Option<i64>>,
        paused: Option<bool>,
    ) -> Result<TrackedItem, DomainError> {
        let mut track = self
            .tracks
            .find_by_id(track_id)
            .await?
            .ok_or_else(|| DomainError::NotFound("Tracked item not found".to_string()))?;

        if track.user_id != user_id {
            return Err(DomainError::Unauthorized(
                "Cannot modify another user's tracked item".to_string(),
            ));
        }

        let mut target_changed = false;
        if let Some(mode) = target_mode {
            track.target_mode = mode;
            target_changed = true;
        }
        if let Some(price_opt) = target_price_paise {
            track.target_price_paise = price_opt;
            target_changed = true;
        }
        validate_target(track.target_mode, track.target_price_paise)?;

        if let Some(p) = paused {
            track.paused = p;
            if !p {
                // Re-arm alerts when user resumes a paused tracker.
                track.alert_armed = true;
            }
        }
        if target_changed {
            track.alert_armed = true;
        }

        self.tracks.save_track(track).await
    }

    pub async fn delete_track(&self, user_id: Uuid, track_id: Uuid) -> Result<(), DomainError> {
        let deleted = self.tracks.delete_track(track_id, user_id).await?;
        if !deleted {
            return Err(DomainError::NotFound(
                "Tracked item not found".to_string(),
            ));
        }
        Ok(())
    }
}

fn validate_target(mode: TargetMode, target_price_paise: Option<i64>) -> Result<(), DomainError> {
    match mode {
        TargetMode::ExactPrice => match target_price_paise {
            Some(p) if p > 0 => Ok(()),
            _ => Err(DomainError::Validation(
                "Exact target price must be greater than zero".to_string(),
            )),
        },
        TargetMode::BelowThreeMonthLowest | TargetMode::BelowSixMonthLowest => Ok(()),
    }
}
