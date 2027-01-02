use async_trait::async_trait;
use reqwest::Client;
use scraper::{Html, Selector};
use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, ProductSnapshot, ProductVariant, SiteInfo};
use crate::infrastructure::http_client::{fetch_text, host_matches};
use crate::infrastructure::parsers::common::parse_rupees_to_paise;

pub struct AmazonInParser {
    client: Client,
}

impl AmazonInParser {
    pub fn new(client: Client) -> Self {
        Self { client }
    }

    pub fn parse_html(status: u16, html: &str) -> ParseOutcome {
        let lower = html.to_ascii_lowercase();
        if status == 503
            || status == 403
            || status == 429
            || lower.contains("validatecaptcha")
            || lower.contains("opfcaptcha")
            || lower.contains("robot check")
        {
            return ParseOutcome::Blocked {
                reason: format!("Amazon.in returned anti-bot challenge or HTTP {status}"),
            };
        }
        if status >= 400 {
            return ParseOutcome::ParseError {
                reason: format!("Unexpected HTTP {status}"),
            };
        }

        let doc = Html::parse_document(html);
        let title = select_text(&doc, "#productTitle");
        let image_url = extract_amazon_image(&doc, html);

        // Extract only from authoritative price blocks so bank/EMI offers are never mistaken for item price.
        let price_paise = select_text(&doc, ".priceToPay .a-price-whole")
            .and_then(|whole| {
                let frac = select_text(&doc, ".priceToPay .a-price-fraction").unwrap_or_default();
                let combined = if frac.is_empty() {
                    whole
                } else {
                    format!("{whole}.{frac}")
                };
                parse_rupees_to_paise(&combined)
            })
            .or_else(|| {
                select_text(&doc, "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen")
                    .and_then(|s| parse_rupees_to_paise(&s))
            })
            .or_else(|| {
                select_text(&doc, "#corePrice_feature_div .a-price .a-offscreen")
                    .and_then(|s| parse_rupees_to_paise(&s))
            });

        if price_paise.is_none()
            && (lower.contains("currently unavailable") || lower.contains("see all buying options"))
        {
            return ParseOutcome::OutOfStock { title, image_url };
        }

        match (title, price_paise) {
            (Some(t), Some(p)) => match ProductSnapshot::validated(t, image_url, p, "INR".into()) {
                Ok(snap) => {
                    let variants = extract_amazon_variants(html, p);
                    ParseOutcome::Found(snap.with_variants(variants))
                }
                Err(reason) => ParseOutcome::ParseError { reason },
            },
            _ => ParseOutcome::ParseError {
                reason: "Could not locate verified Amazon.in title or price block".to_string(),
            },
        }
    }
}

#[async_trait]
impl SiteParser for AmazonInParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "amazon_in".to_string(),
            display_name: "Amazon.in".to_string(),
            domains: vec!["amazon.in".to_string()],
        }
    }

    fn matches(&self, url: &Url) -> bool {
        url.host_str()
            .is_some_and(|h| host_matches(h, "amazon.in"))
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        let segs: Vec<&str> = url
            .path_segments()
            .map(|s| s.collect())
            .unwrap_or_default();
        for window in segs.windows(2) {
            if window[0].eq_ignore_ascii_case("dp")
                || (window[0].eq_ignore_ascii_case("product") && window[1].len() == 10)
            {
                let asin = window[1].trim().to_ascii_uppercase();
                if asin.len() == 10 && asin.chars().all(|c| c.is_ascii_alphanumeric()) {
                    return Ok(format!("amazon_in:{asin}"));
                }
            }
        }
        Ok(format!(
            "amazon_in:{}",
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

fn select_text(doc: &Html, selector: &str) -> Option<String> {
    let sel = Selector::parse(selector).ok()?;
    let txt = doc
        .select(&sel)
        .next()?
        .text()
        .collect::<String>()
        .trim()
        .to_string();
    (!txt.is_empty()).then_some(txt)
}

fn extract_amazon_image(doc: &Html, html: &str) -> Option<String> {
    if let Ok(sel) = Selector::parse("#landingImage") {
        if let Some(el) = doc.select(&sel).next() {
            if let Some(url) = el
                .value()
                .attr("data-old-hires")
                .filter(|s| !s.trim().is_empty())
                .or_else(|| el.value().attr("src").filter(|s| s.starts_with("http")))
            {
                return Some(url.trim().to_string());
            }
        }
    }
    // Fallback to hiRes URL inside Amazon's embedded image gallery JSON.
    let marker = "\"hiRes\":\"";
    if let Some(idx) = html.find(marker) {
        let rest = &html[idx + marker.len()..];
        if let Some(end) = rest.find('"') {
            let candidate = &rest[..end];
            if candidate.starts_with("http") {
                return Some(candidate.to_string());
            }
        }
    }
    None
}

fn extract_amazon_variants(html: &str, current_price_paise: i64) -> Vec<ProductVariant> {
    let current_asin = html
        .split("\"currentAsin\":\"")
        .nth(1)
        .and_then(|s| s.split('"').next())
        .map(|s| s.to_string());

    let Some(after) = html.split("\"dimensionValuesDisplayData\"").nth(1) else {
        return Vec::new();
    };
    let Some(start) = after.find('{') else {
        return Vec::new();
    };
    let slice = &after[start..];
    let Some(end) = slice.find('}') else {
        return Vec::new();
    };
    let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(&slice[..=end]) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for (asin, vals) in map.into_iter().take(20) {
        let Some(arr) = vals.as_array() else {
            continue;
        };
        let label: Vec<String> = arr
            .iter()
            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect();
        if label.is_empty() {
            continue;
        }
        let is_selected = current_asin.as_deref() == Some(asin.as_str());
        out.push(ProductVariant {
            label: label.join(" • "),
            price_paise: if is_selected {
                Some(current_price_paise)
            } else {
                None
            },
            url: Some(format!("https://www.amazon.in/dp/{asin}")),
            in_stock: None,
            is_selected,
        });
    }
    out
}
