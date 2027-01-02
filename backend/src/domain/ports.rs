use async_trait::async_trait;
use chrono::{DateTime, Utc};
use url::Url;
use uuid::Uuid;

use super::error::DomainError;
use super::product::{CrossStoreOffer, ParseOutcome, PricePoint, Product, SiteInfo};
use super::sale::{SaleEvent, SaleHint};
use super::tracking::{TargetMode, TrackedItem};
use super::user::{OtpChallenge, Session, User};

/// Pluggable parser contract — new sites only implement this trait and register.
#[async_trait]
pub trait SiteParser: Send + Sync {
    fn info(&self) -> SiteInfo;
    fn display_name_for(&self, _url: &Url) -> String {
        self.info().display_name
    }
    fn matches(&self, url: &Url) -> bool;
    fn canonical_key(&self, url: &Url) -> Result<String, DomainError>;
    async fn fetch_and_parse(&self, url: &Url) -> ParseOutcome;
}

/// Cross-store searcher finding equivalent products on other marketplaces.
#[async_trait]
pub trait StoreSearcher: Send + Sync {
    fn site_id(&self) -> &str;
    fn site_name(&self) -> &str;
    fn is_relevant_for(&self, _product: &Product) -> bool {
        true
    }
    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer;
}

/// Resolves an arbitrary product link to its matching parser module.
pub trait ParserRegistry: Send + Sync {
    fn resolve(&self, raw_url: &str) -> Result<(&dyn SiteParser, Url, String), DomainError>;
    fn supported_sites(&self) -> Vec<SiteInfo>;
}

/// Phase 2 hook: user pincode/coordinates for quick-commerce & grocery basket comparison.
#[derive(Debug, Clone, PartialEq)]
pub struct LocationContext {
    pub pincode: String,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
}

/// Phase 2 hook: single grocery item with target pack size (e.g., "500g", "1L").
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GroceryQueryItem {
    pub query: String,
    pub quantity: Option<String>,
    pub count: u32,
}

/// Phase 2 hook: per-store basket quote including delivery fee for Blinkit, Amazon Now, Flipkart Minutes, Instamart, BigBasket.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GroceryStoreQuote {
    pub store_id: String,
    pub store_name: String,
    pub item_prices_paise: Vec<Option<i64>>,
    pub delivery_fee_paise: Option<i64>,
    pub total_paise: Option<i64>,
}

/// Phase 2 contract for pincode-scoped search platforms (no implementations in MVP).
#[async_trait]
pub trait LocationSearchProvider: Send + Sync {
    fn info(&self) -> SiteInfo;
    async fn quote_basket(
        &self,
        location: &LocationContext,
        items: &[GroceryQueryItem],
    ) -> Result<GroceryStoreQuote, DomainError>;
}

#[async_trait]
pub trait ProductRepository: Send + Sync {
    async fn find_by_canonical_key(
        &self,
        canonical_key: &str,
    ) -> Result<Option<Product>, DomainError>;
    async fn find_by_id(&self, id: Uuid) -> Result<Option<Product>, DomainError>;
    async fn upsert_product(&self, product: Product) -> Result<Product, DomainError>;
    async fn add_price_point(&self, point: PricePoint) -> Result<(), DomainError>;
    async fn get_price_history(
        &self,
        product_id: Uuid,
        since: Option<DateTime<Utc>>,
    ) -> Result<Vec<PricePoint>, DomainError>;
    async fn list_products_with_active_tracks(&self) -> Result<Vec<Product>, DomainError>;
}

#[async_trait]
pub trait TrackingRepository: Send + Sync {
    async fn upsert_track(
        &self,
        user_id: Uuid,
        product_id: Uuid,
        target_mode: TargetMode,
        target_price_paise: Option<i64>,
    ) -> Result<TrackedItem, DomainError>;
    async fn list_by_user(&self, user_id: Uuid) -> Result<Vec<(TrackedItem, Product)>, DomainError>;
    async fn find_by_id(&self, track_id: Uuid) -> Result<Option<TrackedItem>, DomainError>;
    async fn save_track(&self, track: TrackedItem) -> Result<TrackedItem, DomainError>;
    async fn delete_track(&self, track_id: Uuid, user_id: Uuid) -> Result<bool, DomainError>;
    async fn list_active_for_product(&self, product_id: Uuid) -> Result<Vec<TrackedItem>, DomainError>;
}

#[async_trait]
pub trait AuthRepository: Send + Sync {
    async fn save_otp(&self, challenge: OtpChallenge) -> Result<(), DomainError>;
    async fn verify_and_consume_otp(
        &self,
        email: &str,
        code: &str,
        now: DateTime<Utc>,
    ) -> Result<bool, DomainError>;
    async fn get_or_create_user(&self, email: &str) -> Result<User, DomainError>;
    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError>;
    async fn create_session(&self, session: Session) -> Result<(), DomainError>;
    async fn get_session(&self, token: &str, now: DateTime<Utc>) -> Result<Option<Session>, DomainError>;
    async fn delete_session(&self, token: &str) -> Result<(), DomainError>;
}

#[async_trait]
pub trait SalesRepository: Send + Sync {
    async fn list_sales(&self) -> Result<Vec<SaleEvent>, DomainError>;
}

/// Payload delivered when a user's target price is hit.
#[derive(Debug, Clone)]
pub struct PriceAlertEmail {
    pub to_email: String,
    pub product_title: String,
    pub product_url: String,
    pub site_name: String,
    pub current_price_paise: i64,
    pub reference_price_paise: Option<i64>,
    pub target_mode: TargetMode,
    pub upcoming_sales: Vec<SaleHint>,
}

#[async_trait]
pub trait EmailSender: Send + Sync {
    async fn send_otp(&self, to_email: &str, code: &str) -> Result<(), DomainError>;
    async fn send_price_alert(&self, alert: PriceAlertEmail) -> Result<(), DomainError>;
    fn is_dev_fallback(&self) -> bool;
}
