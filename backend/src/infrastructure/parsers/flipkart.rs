use async_trait::async_trait;
use reqwest::Client;
use scraper::Html;
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, SiteInfo};
use crate::infrastructure::http_client::{fetch_text, host_matches};
use crate::infrastructure::parsers::common::{
    extract_json_ld_blocks, extract_json_ld_image, extract_json_ld_offer, find_json_ld_product,
    json_price_to_paise,
};

pub struct FlipkartParser {
    client: Client,
}

impl FlipkartParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        // Flipkart returns Akamai E002 error pages with HTTP 200, so inspect body too.
        if status == 403
            || status == 429
            || status == 503
            || (html.contains("E002") && lower.contains("something went wrong"))
            || lower.contains("are you a human")
            || lower.contains("recaptcha")
        {
            return ParseOutcome::Blocked {
                reason: format!("Flipkart blocked or returned E002 edge error (HTTP {status})"),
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
                reason: "Missing Flipkart JSON-LD product data".to_string(),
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
                reason: "Flipkart JSON-LD missing product name or verified offer price".to_string(),
            },
        }
    }
}

#[async_trait]
impl SiteParser for FlipkartParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "flipkart".to_string(),
            display_name: "Flipkart".to_string(),
            domains: vec!["flipkart.com".to_string()],
        }
    }

    fn matches(&self, url: &Url) -> bool {
        url.host_str()
            .is_some_and(|h| host_matches(h, "flipkart.com"))
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        let segs: Vec<&str> = url
            .path_segments()
            .map(|s| s.collect())
            .unwrap_or_default();
        for window in segs.windows(2) {
            if window[0] == "p" && !window[1].is_empty() {
                return Ok(format!("flipkart:{}", window[1].to_ascii_lowercase()));
            }
        }
        Ok(format!(
            "flipkart:{}",
            url.path().trim_end_matches('/').to_ascii_lowercase()
        ))
    }

    async fn fetch_and_parse(&self, url: &Url) -> ParseOutcome {
        match fetch_text(&self.client, url.as_str()).await {
            Ok(res) => Self::parse_html(res.status, &res.body),
            Err(reason) => ParseOutcome::ParseError { reason },
        }
    }
}
