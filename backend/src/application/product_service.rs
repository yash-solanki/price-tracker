use std::sync::Arc;

use chrono::{Duration, Utc};
use serde::Serialize;
use tokio::task::JoinSet;
use uuid::Uuid;

use crate::application::sales_service::{SalesService, DEFAULT_SALE_HINT_WINDOW_DAYS};
use crate::domain::error::DomainError;
use crate::domain::ports::{ParserRegistry, ProductRepository, StoreSearcher};
use crate::domain::product::{
    compute_price_stats, CrossStoreOffer, ParseOutcome, PricePoint, PriceStats, Product, SiteInfo,
    StoreOfferStatus,
};
use crate::domain::sale::SaleHint;

#[derive(Debug, Clone, Serialize)]
pub struct ProductDetailView {
    pub product: Product,
    pub stats: PriceStats,
    pub history: Vec<PricePoint>,
    pub sale_hints: Vec<SaleHint>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NameSearchResult {
    pub query: String,
    pub offers: Vec<CrossStoreOffer>,
}

pub struct ProductService {
    parsers: Arc<dyn ParserRegistry>,
    products: Arc<dyn ProductRepository>,
    sales: Arc<SalesService>,
    searchers: Vec<Arc<dyn StoreSearcher>>,
}

impl ProductService {
    pub fn new(
        parsers: Arc<dyn ParserRegistry>,
        products: Arc<dyn ProductRepository>,
        sales: Arc<SalesService>,
        searchers: Vec<Arc<dyn StoreSearcher>>,
    ) -> Self {
        Self {
            parsers,
            products,
            sales,
            searchers,
        }
    }

    pub fn supported_sites(&self) -> Vec<SiteInfo> {
        self.parsers.supported_sites()
    }

    /// Parses a live product link, records verified pricing, and never saves guessed/blocked prices.
    pub async fn inspect_url(&self, raw_url: &str) -> Result<ProductDetailView, DomainError> {
        let (parser, parsed_url, canonical_key) = self.parsers.resolve(raw_url)?;
        let site_info = parser.info();
        let display_name = parser.display_name_for(&parsed_url);
        let existing = self.products.find_by_canonical_key(&canonical_key).await?;
        let now = Utc::now();

        match parser.fetch_and_parse(&parsed_url).await {
            ParseOutcome::Found(snapshot) => {
                let product_id = existing.as_ref().map(|p| p.id).unwrap_or_else(Uuid::new_v4);
                let created_at = existing.as_ref().map(|p| p.created_at).unwrap_or(now);

                let existing_qty = existing.as_ref().and_then(|p| p.quantity.clone());
                let existing_variants = existing.map(|p| p.variants).unwrap_or_default();
                let variants = if snapshot.variants.is_empty() {
                    existing_variants
                } else {
                    snapshot.variants
                };

                let product = Product {
                    id: product_id,
                    site: site_info.id.clone(),
                    site_name: display_name,
                    url: parsed_url.to_string(),
                    canonical_key,
                    title: snapshot.title,
                    quantity: snapshot.quantity.or(existing_qty),
                    image_url: snapshot.image_url,
                    current_price_paise: Some(snapshot.price_paise),
                    currency: snapshot.currency,
                    in_stock: true,
                    variants,
                    last_checked_at: Some(now),
                    last_error: None,
                    created_at,
                };
                let saved = self.products.upsert_product(product).await?;

                let point = PricePoint {
                    id: Uuid::new_v4(),
                    product_id: saved.id,
                    price_paise: snapshot.price_paise,
                    recorded_at: now,
                };
                self.products.add_price_point(point).await?;

                self.build_detail_view(saved).await
            }
            ParseOutcome::OutOfStock { title, image_url } => {
                if let Some(mut prod) = existing {
                    if let Some(t) = title.clone() {
                        prod.title = t;
                    }
                    if image_url.is_some() {
                        prod.image_url = image_url;
                    }
                    prod.in_stock = false;
                    prod.last_checked_at = Some(now);
                    prod.last_error = Some("out_of_stock".to_string());
                    self.products.upsert_product(prod).await?;
                }
                Err(DomainError::OutOfStock {
                    site: display_name,
                    title,
                })
            }
            ParseOutcome::Blocked { reason } => {
                if let Some(mut prod) = existing {
                    prod.last_checked_at = Some(now);
                    prod.last_error = Some(format!("blocked: {reason}"));
                    self.products.upsert_product(prod).await?;
                }
                Err(DomainError::SiteBlocked {
                    site: display_name,
                    reason,
                })
            }
            ParseOutcome::ParseError { reason } => {
                if let Some(mut prod) = existing {
                    prod.last_checked_at = Some(now);
                    prod.last_error = Some(format!("parse_error: {reason}"));
                    self.products.upsert_product(prod).await?;
                }
                Err(DomainError::ParseError {
                    site: display_name,
                    reason,
                })
            }
        }
    }

    pub async fn get_product_detail(&self, id: Uuid) -> Result<ProductDetailView, DomainError> {
        let product = self
            .products
            .find_by_id(id)
            .await?
            .ok_or_else(|| DomainError::NotFound("Product not found".to_string()))?;
        self.build_detail_view(product).await
    }

    /// Searches across all matching stores directly by product name.
    pub async fn search_by_name(&self, raw_query: &str) -> Result<NameSearchResult, DomainError> {
        let query = raw_query.trim().to_string();
        if query.len() < 2 || query.len() > 140 {
            return Err(DomainError::InvalidUrl(
                "Enter a product name (2-140 characters) or a valid product URL.".to_string(),
            ));
        }

        let synthetic = Product {
            id: Uuid::new_v4(),
            site: "search".to_string(),
            site_name: "Search".to_string(),
            url: format!("https://sahidaam.local/search?q={query}"),
            canonical_key: String::new(),
            title: query.clone(),
            quantity: None,
            image_url: None,
            current_price_paise: None,
            currency: "INR".to_string(),
            in_stock: true,
            variants: Vec::new(),
            last_checked_at: None,
            last_error: None,
            created_at: Utc::now(),
        };

        let retail_allowed = self
            .searchers
            .iter()
            .any(|s| s.site_id() == "amazon_in" && s.is_relevant_for(&synthetic));

        let mut set = JoinSet::new();
        for searcher in &self.searchers {
            // For general retail queries, search all 5 marketplaces; vehicles stay on auto stores.
            let is_retail = matches!(
                searcher.site_id(),
                "amazon_in" | "flipkart" | "healthkart" | "nutrabay" | "croma"
            );
            let relevant = searcher.is_relevant_for(&synthetic) || (is_retail && retail_allowed);
            if !relevant {
                continue;
            }
            let s = searcher.clone();
            let q = query.clone();
            set.spawn(async move { s.search_best_match(&q).await });
        }

        let mut offers = Vec::new();
        while let Some(res) = set.join_next().await {
            if let Ok(offer) = res {
                offers.push(offer);
            }
        }

        offers.sort_by_key(|o| match &o.offer {
            StoreOfferStatus::Found { price_paise, .. } => (0, *price_paise),
            StoreOfferStatus::Blocked { .. } => (1, i64::MAX),
            StoreOfferStatus::NoMatch { .. } => (2, i64::MAX),
        });

        Ok(NameSearchResult { query, offers })
    }

    /// Searches other stores concurrently for matching listings of the same product.
    pub async fn compare_product(&self, id: Uuid) -> Result<Vec<CrossStoreOffer>, DomainError> {
        let product = self
            .products
            .find_by_id(id)
            .await?
            .ok_or_else(|| DomainError::NotFound("Product not found".to_string()))?;

        let mut set = JoinSet::new();
        for searcher in &self.searchers {
            if searcher.site_id() == product.site
                || product
                    .site_name
                    .to_ascii_lowercase()
                    .contains(searcher.site_id())
                || !searcher.is_relevant_for(&product)
            {
                continue;
            }
            let s = searcher.clone();
            let title = product.title.clone();
            set.spawn(async move { s.search_best_match(&title).await });
        }

        let mut offers = Vec::new();
        while let Some(res) = set.join_next().await {
            if let Ok(offer) = res {
                offers.push(offer);
            }
        }

        offers.sort_by_key(|o| match &o.offer {
            StoreOfferStatus::Found { price_paise, .. } => (0, *price_paise),
            StoreOfferStatus::Blocked { .. } => (1, i64::MAX),
            StoreOfferStatus::NoMatch { .. } => (2, i64::MAX),
        });
        Ok(offers)
    }

    async fn build_detail_view(&self, product: Product) -> Result<ProductDetailView, DomainError> {
        let now = Utc::now();
        let since = Some(now - Duration::days(365));
        let history = self.products.get_price_history(product.id, since).await?;
        let stats = compute_price_stats(product.current_price_paise, &history, now);
        let sale_hints = self
            .sales
            .upcoming_sales(Some(&product.site), DEFAULT_SALE_HINT_WINDOW_DAYS)
            .await?;

        Ok(ProductDetailView {
            product,
            stats,
            history,
            sale_hints,
        })
    }
}
