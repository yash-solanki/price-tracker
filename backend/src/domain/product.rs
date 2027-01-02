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

/// Variant option (e.g., car trim, storage size, flavor/pack weight, color).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProductVariant {
    pub label: String,
    pub price_paise: Option<i64>,
    pub url: Option<String>,
    pub in_stock: Option<bool>,
    pub is_selected: bool,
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
    #[serde(default)]
    pub variants: Vec<ProductVariant>,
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
    #[serde(default)]
    pub variants: Vec<ProductVariant>,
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
            variants: Vec::new(),
        })
    }

    /// Attaches normalized pack quantity/unit metadata (e.g. "500g", "1L").
    pub fn with_quantity(mut self, quantity: Option<String>) -> Self {
        self.quantity = quantity
            .map(|q| q.trim().to_string())
            .filter(|q| !q.is_empty());
        self
    }

    /// Attaches verified product variants (trims, weights, storage sizes, colors).
    pub fn with_variants(mut self, variants: Vec<ProductVariant>) -> Self {
        self.variants = variants;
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

/// Explains whether a listed price is genuinely discounted or inflated before a sale.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum DiscountVerdict {
    RealDiscount { percent_below_avg: i64 },
    FakeSaleWarning { percent_above_avg: i64 },
    FairPrice,
    BuildingBaseline,
}

/// Aggregate price statistics shown on the product detail view.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PriceStats {
    pub current_paise: Option<i64>,
    pub lowest_all_time_paise: Option<i64>,
    pub highest_all_time_paise: Option<i64>,
    pub lowest_3m_paise: Option<i64>,
    pub lowest_6m_paise: Option<i64>,
    pub avg_90d_paise: Option<i64>,
    pub verdict: DiscountVerdict,
}

/// Outcome of searching another store for the same product.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum StoreOfferStatus {
    Found {
        title: String,
        price_paise: i64,
        url: String,
        image_url: Option<String>,
        in_stock: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        quantity_label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        unit_value: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        unit_kind: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rate_per_unit_paise: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rate_unit_label: Option<String>,
    },
    Blocked {
        reason: String,
        search_url: String,
    },
    NoMatch {
        search_url: String,
    },
}

/// Cross-store price comparison entry for a single marketplace.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CrossStoreOffer {
    pub site_id: String,
    pub site_name: String,
    #[serde(flatten)]
    pub offer: StoreOfferStatus,
}

/// Computes all-time, 3-month, 6-month extrema and a Real/Fake discount verdict.
pub fn compute_price_stats(
    current_paise: Option<i64>,
    history: &[PricePoint],
    now: DateTime<Utc>,
) -> PriceStats {
    let cutoff_14d = now - Duration::days(14);
    let cutoff_3m = now - Duration::days(90);
    let cutoff_6m = now - Duration::days(180);

    let lowest_all = history.iter().map(|p| p.price_paise).min();
    let highest_all = history.iter().map(|p| p.price_paise).max();
    let points_3m: Vec<&PricePoint> = history
        .iter()
        .filter(|p| p.recorded_at >= cutoff_3m)
        .collect();
    let lowest_3m = points_3m.iter().map(|p| p.price_paise).min();
    let lowest_6m = history
        .iter()
        .filter(|p| p.recorded_at >= cutoff_6m)
        .map(|p| p.price_paise)
        .min();

    let avg_90d_paise = if !points_3m.is_empty() {
        let sum: i128 = points_3m.iter().map(|p| p.price_paise as i128).sum();
        Some((sum / points_3m.len() as i128) as i64)
    } else {
        None
    };

    let verdict = evaluate_discount_verdict(current_paise, &points_3m, avg_90d_paise, cutoff_14d);

    PriceStats {
        current_paise,
        lowest_all_time_paise: lowest_all,
        highest_all_time_paise: highest_all,
        lowest_3m_paise: lowest_3m,
        lowest_6m_paise: lowest_6m,
        avg_90d_paise,
        verdict,
    }
}

fn evaluate_discount_verdict(
    current_paise: Option<i64>,
    points_3m: &[&PricePoint],
    avg_90d_paise: Option<i64>,
    cutoff_14d: DateTime<Utc>,
) -> DiscountVerdict {
    let (Some(current), Some(avg)) = (current_paise, avg_90d_paise) else {
        return DiscountVerdict::BuildingBaseline;
    };
    if points_3m.len() < 2 || avg <= 0 {
        return DiscountVerdict::BuildingBaseline;
    }

    let pct_below = ((avg - current) * 100) / avg;
    let max_14d = points_3m
        .iter()
        .filter(|p| p.recorded_at >= cutoff_14d)
        .map(|p| p.price_paise)
        .max()
        .unwrap_or(current);

    // Flag pre-sale price inflation when price spiked >=10% recently and still sits near/above 90d avg.
    let spiked_recently = max_14d >= (avg * 110) / 100;
    if (spiked_recently && current >= (avg * 98) / 100) || pct_below <= -5 {
        let pct_above = (((current - avg) * 100) / avg).max(0);
        return DiscountVerdict::FakeSaleWarning {
            percent_above_avg: pct_above,
        };
    }

    if pct_below >= 5 {
        return DiscountVerdict::RealDiscount {
            percent_below_avg: pct_below,
        };
    }

    DiscountVerdict::FairPrice
}
