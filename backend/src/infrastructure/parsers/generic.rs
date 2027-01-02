use async_trait::async_trait;
use reqwest::Client;
use scraper::{Html, Selector};
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, ProductVariant, SiteInfo};
use crate::infrastructure::http_client::fetch_text;
use crate::infrastructure::parsers::common::{
    extract_itemprop_value, extract_json_ld_blocks, extract_json_ld_image,
    extract_json_ld_offer, extract_meta_content, extract_offer_price_paise, find_json_ld_product,
    parse_rupees_to_paise,
};

/// Fallback parser for any public store/brand URL using schema.org JSON-LD, OpenGraph, and Microdata.
pub struct GenericWebParser {
    client: Client,
}

impl GenericWebParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        if status == 403
            || status == 429
            || status == 503
            || lower.contains("cf-challenge")
            || lower.contains("attention required! | cloudflare")
            || lower.contains("access denied")
            || lower.contains("validatecaptcha")
        {
            return ParseOutcome::Blocked {
                reason: format!("Site blocked automated request (HTTP {status})"),
            };
        }
        if status >= 400 {
            return ParseOutcome::ParseError {
                reason: format!("Unexpected HTTP {status}"),
            };
        }

        let doc = Html::parse_document(html);

        // 1. Prefer schema.org JSON-LD Product / Vehicle / Motorcycle offers.
        let blocks = extract_json_ld_blocks(&doc);
        if let Some(product) = find_json_ld_product(&blocks) {
            let title = product
                .get("name")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string());
            let image_url = extract_json_ld_image(product);
            if let Some(offer) = extract_json_ld_offer(product) {
                let is_oos = offer
                    .get("availability")
                    .and_then(|a| a.as_str())
                    .is_some_and(|a| a.to_ascii_lowercase().contains("outofstock"));
                if is_oos {
                    return ParseOutcome::OutOfStock { title, image_url };
                }

                let currency = offer
                    .get("priceCurrency")
                    .or_else(|| offer.pointer("/priceSpecification/priceCurrency"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("INR")
                    .trim()
                    .to_ascii_uppercase();

                if currency == "INR" {
                    if let (Some(t), Some(p)) = (title.clone(), extract_offer_price_paise(offer)) {
                        let variants = extract_json_ld_variants(product);
                        if let Ok(snap) = ProductSnapshot::validated(t, image_url.clone(), p, "INR".into()) {
                            return ParseOutcome::Found(snap.with_variants(variants));
                        }
                    }
                }
            }
        }

        // 2. Fallback to OpenGraph / product meta tags (e.g. Shopify, WooCommerce, D2C storefronts).
        let meta_title = extract_meta_content(&doc, "og:title")
            .or_else(|| extract_itemprop_value(&doc, "name"))
            .or_else(|| select_title_tag(&doc));
        let meta_image = extract_meta_content(&doc, "og:image");
        let meta_currency = extract_meta_content(&doc, "product:price:currency")
            .or_else(|| extract_meta_content(&doc, "og:price:currency"))
            .unwrap_or_else(|| "INR".to_string())
            .to_ascii_uppercase();

        let meta_price = extract_meta_content(&doc, "product:price:amount")
            .or_else(|| extract_meta_content(&doc, "og:price:amount"))
            .or_else(|| extract_itemprop_value(&doc, "price"))
            .and_then(|raw| parse_rupees_to_paise(&raw));

        if meta_currency == "INR" {
            if let (Some(t), Some(p)) = (meta_title, meta_price) {
                if let Ok(snap) = ProductSnapshot::validated(t, meta_image, p, "INR".into()) {
                    return ParseOutcome::Found(snap);
                }
            }
        }

        ParseOutcome::ParseError {
            reason: "No structured INR product price (JSON-LD, OpenGraph, or Microdata) found on this page".to_string(),
        }
    }
}

#[async_trait]
impl SiteParser for GenericWebParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "generic_web".to_string(),
            display_name: "Any Store".to_string(),
            domains: vec![],
        }
    }

    fn display_name_for(&self, url: &Url) -> String {
        url.host_str()
            .unwrap_or("Web Store")
            .trim_start_matches("www.")
            .to_string()
    }

    fn matches(&self, _url: &Url) -> bool {
        true
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        let host = url
            .host_str()
            .unwrap_or("unknown")
            .trim_start_matches("www.")
            .to_ascii_lowercase();
        let path = url.path().trim_end_matches('/').to_ascii_lowercase();
        Ok(format!("web:{host}{path}"))
    }

    async fn fetch_and_parse(&self, url: &Url) -> ParseOutcome {
        match fetch_text(&self.client, url.as_str()).await {
            Ok(res) => Self::parse_html(res.status, &res.body),
            Err(reason) => ParseOutcome::ParseError { reason },
        }
    }
}

fn select_title_tag(doc: &Html) -> Option<String> {
    let sel = Selector::parse("title").ok()?;
    let raw = doc.select(&sel).next()?.text().collect::<String>();
    let clean = raw.trim().to_string();
    (!clean.is_empty()).then_some(clean)
}

fn extract_json_ld_variants(product: &serde_json::Value) -> Vec<ProductVariant> {
    let mut out = Vec::new();
    if let Some(arr) = product.get("hasVariant").and_then(|v| v.as_array()) {
        for item in arr.iter().take(40) {
            let url = item
                .get("url")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string());
            let label = item
                .get("name")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .or_else(|| {
                    url.as_deref().and_then(|u| {
                        u.trim_end_matches('/')
                            .rsplit('/')
                            .next()
                            .filter(|s| !s.is_empty())
                            .map(|s| s.replace('-', " "))
                    })
                });
            let Some(lbl) = label.filter(|s| !s.is_empty()) else {
                continue;
            };
            let offer = extract_json_ld_offer(item);
            let price_paise = offer.and_then(extract_offer_price_paise);
            let in_stock = offer
                .and_then(|o| o.get("availability"))
                .and_then(|a| a.as_str())
                .map(|a| !a.to_ascii_lowercase().contains("outofstock"));

            out.push(ProductVariant {
                label: lbl,
                price_paise,
                url,
                in_stock,
                is_selected: false,
            });
        }
    }

    if out.is_empty() {
        if let Some(colors) = product.get("color").and_then(|v| v.as_array()) {
            for c in colors.iter().take(12) {
                if let Some(s) = c.as_str().map(|s| s.trim()).filter(|s| !s.is_empty()) {
                    out.push(ProductVariant {
                        label: s.to_string(),
                        price_paise: None,
                        url: None,
                        in_stock: None,
                        is_selected: false,
                    });
                }
            }
        }
    }
    out
}
