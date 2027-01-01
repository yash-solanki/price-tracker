use async_trait::async_trait;
use reqwest::header::{ORIGIN, REFERER};
use reqwest::Client;
use scraper::Html;
use serde_json::Value;
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, SiteInfo};
use crate::infrastructure::http_client::{fetch_text, host_matches};
use crate::infrastructure::parsers::common::{
    extract_json_ld_blocks, extract_json_ld_image, extract_json_ld_offer, find_json_ld_product,
    json_price_to_paise,
};

pub struct CromaParser {
    client: Client,
}

impl CromaParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        if status == 403
            || status == 429
            || status == 503
            || lower.contains("access denied")
            || lower.contains("edgesuite")
        {
            return ParseOutcome::Blocked {
                reason: format!("Croma Akamai WAF blocked request (HTTP {status})"),
            };
        }
        if status >= 400 {
            return ParseOutcome::ParseError {
                reason: format!("Unexpected HTTP {status}"),
            };
        }

        let doc = Html::parse_document(html);
        let blocks = extract_json_ld_blocks(&doc);
        let Some(product) = find_json_ld_product(&blocks) else {
            return ParseOutcome::ParseError {
                reason: "Missing Croma JSON-LD product block".to_string(),
            };
        };

        let title = product
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string());
        let image_url = extract_json_ld_image(product);
        let offer = extract_json_ld_offer(product);

        let is_oos = offer
            .and_then(|o| o.get("availability"))
            .and_then(|a| a.as_str())
            .is_some_and(|a| a.to_ascii_lowercase().contains("outofstock"));
        if is_oos {
            return ParseOutcome::OutOfStock { title, image_url };
        }

        let price_paise = offer
            .and_then(|o| o.get("price"))
            .and_then(json_price_to_paise);

        match (title, price_paise) {
            (Some(t), Some(p)) => match ProductSnapshot::validated(t, image_url, p, "INR".into()) {
                Ok(snap) => ParseOutcome::Found(snap),
                Err(reason) => ParseOutcome::ParseError { reason },
            },
            _ => ParseOutcome::ParseError {
                reason: "Croma JSON-LD missing verified price".to_string(),
            },
        }
    }

    async fn fetch_via_search_api(&self, code: &str) -> Option<ProductSnapshot> {
        let api_url = format!(
            "https://api.croma.com/searchservices/v1/search?currentPage=0&query={code}%3Arelevance&fields=FULL&channel=WEB&channelCode=400049"
        );
        let resp = self
            .client
            .get(&api_url)
            .header(ORIGIN, "https://www.croma.com")
            .header(REFERER, "https://www.croma.com/")
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let body: Value = resp.json().await.ok()?;
        let prod = body.get("products")?.as_array()?.first()?;
        let title = prod.get("name")?.as_str()?.trim().to_string();
        let price_paise = prod
            .pointer("/price/value")
            .and_then(json_price_to_paise)?;
        let image_url = prod
            .get("plpImage")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        ProductSnapshot::validated(title, image_url, price_paise, "INR".into()).ok()
    }
}

#[async_trait]
impl SiteParser for CromaParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "croma".to_string(),
            display_name: "Croma".to_string(),
            domains: vec!["croma.com".to_string()],
        }
    }

    fn matches(&self, url: &Url) -> bool {
        url.host_str()
            .is_some_and(|h| host_matches(h, "croma.com"))
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        if let Some(code) = extract_croma_code(url) {
            return Ok(format!("croma:{code}"));
        }
        Ok(format!(
            "croma:{}",
            url.path().trim_end_matches('/').to_ascii_lowercase()
        ))
    }

    async fn fetch_and_parse(&self, url: &Url) -> ParseOutcome {
        let html_outcome = match fetch_text(&self.client, url.as_str()).await {
            Ok(res) => Self::parse_html(res.status, &res.body),
            Err(reason) => ParseOutcome::ParseError { reason },
        };

        if matches!(html_outcome, ParseOutcome::ParseError { .. }) {
            if let Some(code) = extract_croma_code(url) {
                if let Some(snap) = self.fetch_via_search_api(&code).await {
                    return ParseOutcome::Found(snap);
                }
            }
        }
        html_outcome
    }
}

fn extract_croma_code(url: &Url) -> Option<String> {
    let segs: Vec<&str> = url.path_segments()?.collect();
    for window in segs.windows(2) {
        if window[0] == "p" && window[1].chars().all(|c| c.is_ascii_digit()) && !window[1].is_empty()
        {
            return Some(window[1].to_string());
        }
    }
    None
}
