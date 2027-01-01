use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Metadata advertised by each pluggable site parser module.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SiteInfo {
    pub id: String,
    pub display_name: String,
    pub domains: Vec<String>,
}

/// Generic online product tracked across any category (electronics, supplements, apparel, vehicles, groceries).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: Uuid,
    pub site: String,
    pub site_name: String,
    pub url: String,
    pub canonical_key: String,
    pub title: String,
    /// Optional pack size/unit (e.g., "500g", "1L") reserved for grocery & variant comparisons.
    pub quantity: Option<String>,
    pub image_url: Option<String>,
    pub current_price_paise: Option<i64>,
    pub currency: String,
    pub in_stock: bool,
    pub last_checked_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// Validated snapshot extracted from a live product page.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProductSnapshot {
    pub title: String,
    pub quantity: Option<String>,
    pub image_url: Option<String>,
    pub price_paise: i64,
    pub currency: String,
}

impl ProductSnapshot {
    /// Rejects empty titles or non-positive prices so bad data never reaches storage.
    pub fn validated(
        title: String,
        image_url: Option<String>,
        price_paise: i64,
        currency: String,
    ) -> Result<Self, String> {
        let clean_title = title.trim().to_string();
        if clean_title.is_empty() {
            return Err("Extracted product title was empty".to_string());
        }
        if price_paise <= 0 {
            return Err("Extracted price must be strictly positive".to_string());
        }
        Ok(Self {
            title: clean_title,
            quantity: None,
            image_url: image_url.filter(|s| !s.trim().is_empty()),
            price_paise,
            currency,
        })
    }

    /// Attaches normalized pack quantity/unit metadata (e.g. "500g", "1L").
    pub fn with_quantity(mut self, quantity: Option<String>) -> Self {
        self.quantity = quantity
            .map(|q| q.trim().to_string())
            .filter(|q| !q.is_empty());
        self
    }
}

/// Strict parser outcome so blocks and stockouts are never disguised as prices.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParseOutcome {
    Found(ProductSnapshot),
    OutOfStock {
        title: Option<String>,
        image_url: Option<String>,
    },
    Blocked {
        reason: String,
    },
    ParseError {
        reason: String,
    },
}

/// Historical price point recorded at a background or manual check.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PricePoint {
    pub id: Uuid,
    pub product_id: Uuid,
    pub price_paise: i64,
    pub recorded_at: DateTime<Utc>,
}

/// Aggregate price statistics shown on the product detail view.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PriceStats {
    pub current_paise: Option<i64>,
    pub lowest_all_time_paise: Option<i64>,
    pub highest_all_time_paise: Option<i64>,
    pub lowest_3m_paise: Option<i64>,
    pub lowest_6m_paise: Option<i64>,
}

/// Computes all-time, 3-month, and 6-month price extrema from history points.
pub fn compute_price_stats(
    current_paise: Option<i64>,
    history: &[PricePoint],
    now: DateTime<Utc>,
) -> PriceStats {
    let cutoff_3m = now - Duration::days(90);
    let cutoff_6m = now - Duration::days(180);

    let lowest_all = history.iter().map(|p| p.price_paise).min();
    let highest_all = history.iter().map(|p| p.price_paise).max();
    let lowest_3m = history
        .iter()
        .filter(|p| p.recorded_at >= cutoff_3m)
        .map(|p| p.price_paise)
        .min();
    let lowest_6m = history
        .iter()
        .filter(|p| p.recorded_at >= cutoff_6m)
        .map(|p| p.price_paise)
        .min();

    PriceStats {
        current_paise,
        lowest_all_time_paise: lowest_all,
        highest_all_time_paise: highest_all,
        lowest_3m_paise: lowest_3m,
        lowest_6m_paise: lowest_6m,
    }
}
