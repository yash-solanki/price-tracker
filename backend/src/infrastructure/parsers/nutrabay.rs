use async_trait::async_trait;
use reqwest::Client;
use scraper::Html;
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, ProductVariant, SiteInfo};
use crate::infrastructure::http_client::{fetch_text, host_matches};
use crate::infrastructure::parsers::common::{
    extract_json_ld_blocks, extract_json_ld_image, extract_next_data, find_json_ld_product,
    json_price_to_paise,
};

pub struct NutrabayParser {
    client: Client,
}

impl NutrabayParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        if status == 403 || status == 429 || status == 503 || lower.contains("cf-challenge") {
            return ParseOutcome::Blocked {
                reason: format!("Nutrabay blocked request (HTTP {status})"),
            };
        }
        if status >= 400 {
            return ParseOutcome::ParseError {
                reason: format!("Unexpected HTTP {status}"),
            };
        }

        let doc = Html::parse_document(html);
        let blocks = extract_json_ld_blocks(&doc);
        let ld_product = find_json_ld_product(&blocks);
        let ld_title = ld_product
            .and_then(|p| p.get("name"))
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string());
        let ld_image = ld_product.and_then(extract_json_ld_image);

        // Read selected variant details instead of getParentDetails.min_sale_price (which picks trial sachets).
        let Some(next_data) = extract_next_data(&doc) else {
            return ParseOutcome::ParseError {
                reason: "Missing Nutrabay __NEXT_DATA__ variant payload".to_string(),
            };
        };

        let Some(variant) = next_data.pointer(
            "/props/pageProps/initialState/parentProduct/getVariantDetails/data/data",
        ) else {
            return ParseOutcome::ParseError {
                reason: "Nutrabay page missing selected variant pricing".to_string(),
            };
        };

        let title = variant
            .get("parent_name")
            .or_else(|| variant.get("name"))
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .or(ld_title);

        let image_url = variant
            .get("featured_image")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .or(ld_image);

        if let Some(qty) = variant.get("stock_quantity").and_then(|v| v.as_i64()) {
            if qty <= 0 {
                return ParseOutcome::OutOfStock { title, image_url };
            }
        }

        let price_paise = variant
            .get("sale_price")
            .and_then(json_price_to_paise)
            .or_else(|| variant.get("regular_price").and_then(json_price_to_paise));

        match (title, price_paise) {
            (Some(t), Some(p)) => match ProductSnapshot::validated(t, image_url, p, "INR".into()) {
                Ok(snap) => {
                    let variants = extract_nutrabay_variants(&next_data, variant);
                    ParseOutcome::Found(snap.with_variants(variants))
                }
                Err(reason) => ParseOutcome::ParseError { reason },
            },
            _ => ParseOutcome::ParseError {
                reason: "Could not extract verified Nutrabay variant sale_price".to_string(),
            },
        }
    }
}

#[async_trait]
impl SiteParser for NutrabayParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "nutrabay".to_string(),
            display_name: "Nutrabay".to_string(),
            domains: vec!["nutrabay.com".to_string()],
        }
    }

    fn matches(&self, url: &Url) -> bool {
        url.host_str()
            .is_some_and(|h| host_matches(h, "nutrabay.com"))
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        let mut p_id = None;
        let mut v_id = None;
        for (k, v) in url.query_pairs() {
            if k == "pId" {
                p_id = Some(v.into_owned());
            } else if k == "vId" {
                v_id = Some(v.into_owned());
            }
        }
        if let Some(pid) = p_id {
            return match v_id {
                Some(vid) => Ok(format!("nutrabay:{pid}:{vid}")),
                None => Ok(format!("nutrabay:{pid}")),
            };
        }
        Ok(format!(
            "nutrabay:{}",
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

fn extract_nutrabay_variants(
    next_data: &serde_json::Value,
    selected_variant: &serde_json::Value,
) -> Vec<ProductVariant> {
    let selected_vid = selected_variant
        .get("id")
        .or_else(|| selected_variant.get("variant_id"))
        .and_then(|v| v.as_i64());
    let Some(arr) = next_data
        .pointer("/props/pageProps/initialState/parentProduct/getProductRange/data/data")
        .and_then(|v| v.as_array())
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for item in arr.iter().take(20) {
        let label = item
            .get("display_value")
            .or_else(|| item.get("name"))
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string());
        let Some(lbl) = label.filter(|s| !s.is_empty()) else {
            continue;
        };
        let price_paise = item
            .get("discounted_price")
            .and_then(json_price_to_paise)
            .or_else(|| item.get("price").and_then(json_price_to_paise));
        let pid = item.get("pid").and_then(|v| v.as_i64());
        let vid = item.get("vid").and_then(|v| v.as_i64());
        let slug = item.get("slug").and_then(|v| v.as_str());
        let url = match (slug, pid, vid) {
            (Some(s), Some(p), Some(v)) => Some(format!("https://nutrabay.com/product/{s}/?pId={p}&vId={v}")),
            _ => None,
        };
        let in_stock = item.get("stock_status").and_then(|v| v.as_bool());
        out.push(ProductVariant {
            label: lbl,
            price_paise,
            url,
            in_stock,
            is_selected: selected_vid.is_some() && vid == selected_vid,
        });
    }
    out
}
