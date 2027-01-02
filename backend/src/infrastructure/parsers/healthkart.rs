use async_trait::async_trait;
use reqwest::Client;
use scraper::Html;
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, ProductVariant, SiteInfo};
use crate::infrastructure::http_client::{fetch_text, host_matches};
use crate::infrastructure::parsers::common::{
    extract_json_ld_blocks, extract_json_ld_image, extract_json_ld_offer, extract_next_data,
    find_json_ld_product, json_price_to_paise,
};

pub struct HealthKartParser {
    client: Client,
}

impl HealthKartParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        if status == 403 || status == 429 || status == 503 || lower.contains("cf-challenge") {
            return ParseOutcome::Blocked {
                reason: format!("HealthKart blocked request (HTTP {status})"),
            };
        }
        if status >= 400 {
            return ParseOutcome::ParseError {
                reason: format!("Unexpected HTTP {status}"),
            };
        }

        let doc = Html::parse_document(html);

        // Prefer __NEXT_DATA__ offer_pr over raw HTML because HTML also renders member-only HK Premium prices.
        if let Some(next_data) = extract_next_data(&doc) {
            if let Some(results) = next_data.pointer("/props/pageProps/data/results") {
                let title = results
                    .get("nm")
                    .or_else(|| results.get("spName"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string());
                let image_url = results
                    .pointer("/pr_img/o_link")
                    .or_else(|| results.pointer("/pr_img/l_link"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string());
                let oos = results
                    .get("oos")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                if oos {
                    return ParseOutcome::OutOfStock { title, image_url };
                }

                if let (Some(t), Some(price_paise)) = (
                    title,
                    results.get("offer_pr").and_then(json_price_to_paise),
                ) {
                    let variants = extract_hk_variants(results);
                    if let Ok(snap) = ProductSnapshot::validated(t, image_url, price_paise, "INR".into()) {
                        return ParseOutcome::Found(snap.with_variants(variants));
                    }
                }
            }
        }

        // Fallback to schema.org JSON-LD Product data.
        let blocks = extract_json_ld_blocks(&doc);
        let Some(product) = find_json_ld_product(&blocks) else {
            return ParseOutcome::ParseError {
                reason: "Missing HealthKart product data in Next.js state and JSON-LD".to_string(),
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
                reason: "Could not extract verified HealthKart price".to_string(),
            },
        }
    }
}

#[async_trait]
impl SiteParser for HealthKartParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "healthkart".to_string(),
            display_name: "HealthKart".to_string(),
            domains: vec!["healthkart.com".to_string()],
        }
    }

    fn matches(&self, url: &Url) -> bool {
        url.host_str()
            .is_some_and(|h| host_matches(h, "healthkart.com"))
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        if let Some(sp) = url
            .path_segments()
            .and_then(|segs| segs.filter(|s| s.starts_with("SP-")).last())
        {
            return Ok(format!("healthkart:{}", sp.to_ascii_uppercase()));
        }
        Ok(format!(
            "healthkart:{}",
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

fn extract_hk_variants(results: &serde_json::Value) -> Vec<ProductVariant> {
    let selected_id = results.get("id").and_then(|v| v.as_i64());
    let base_frag = results
        .get("urlFragment")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let Some(map) = results.get("availVar").and_then(|v| v.as_object()) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (raw_key, val) in map.iter().take(20) {
        let label = raw_key
            .split(';')
            .filter_map(|part| part.split(':').nth(1))
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" • ");
        if label.is_empty() {
            continue;
        }
        let sv_id = val.get("sv_id").and_then(|v| v.as_i64());
        let price_paise = val.get("offer_pr").and_then(json_price_to_paise);
        let oos = val.get("oos").and_then(|v| v.as_bool()).unwrap_or(false);
        let url = match (sv_id, base_frag.is_empty()) {
            (Some(id), false) => Some(format!("https://www.healthkart.com/sv{base_frag}?navKey=VRNT-{id}")),
            _ => None,
        };
        out.push(ProductVariant {
            label,
            price_paise,
            url,
            in_stock: Some(!oos),
            is_selected: selected_id.is_some() && sv_id == selected_id,
        });
    }
    out
}
