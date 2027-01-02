use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use reqwest::header::{ORIGIN, REFERER};
use reqwest::Client;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::domain::ports::StoreSearcher;
use crate::domain::product::{CrossStoreOffer, StoreOfferStatus};
use crate::infrastructure::http_client::build_http_client;
use crate::infrastructure::parsers::common::{
    extract_next_data, json_price_to_paise, parse_rupees_to_paise,
};
use crate::infrastructure::searchers::query_matcher::{
    build_search_query, pick_best_candidate, SearchCandidate,
};

pub fn default_store_searchers() -> Vec<Arc<dyn StoreSearcher>> {
    let client = build_http_client().expect("HTTP client init failed");
    vec![
        Arc::new(AmazonSearcher {
            client: client.clone(),
        }),
        Arc::new(FlipkartSearcher {
            client: client.clone(),
        }),
        Arc::new(HealthKartSearcher {
            client: client.clone(),
        }),
        Arc::new(NutrabaySearcher {
            client: client.clone(),
        }),
        Arc::new(CromaSearcher { client }),
    ]
}

fn encode_query(q: &str) -> String {
    url::form_urlencoded::byte_serialize(q.as_bytes()).collect()
}

async fn get_search_html(client: &Client, url: &str) -> Result<(u16, String), String> {
    let resp = client
        .get(url)
        .timeout(Duration::from_secs(7))
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;
    let status = resp.status().as_u16();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("Read body failed: {e}"))?;
    Ok((status, body))
}

fn wrap_candidates(
    site_id: &str,
    site_name: &str,
    target_title: &str,
    search_url: String,
    candidates: Vec<SearchCandidate>,
) -> CrossStoreOffer {
    let offer = match pick_best_candidate(target_title, candidates) {
        Some(c) => StoreOfferStatus::Found {
            title: c.title,
            price_paise: c.price_paise,
            url: c.url,
            image_url: c.image_url,
            in_stock: c.in_stock,
        },
        None => StoreOfferStatus::NoMatch { search_url },
    };
    CrossStoreOffer {
        site_id: site_id.to_string(),
        site_name: site_name.to_string(),
        offer,
    }
}

pub struct NutrabaySearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for NutrabaySearcher {
    fn site_id(&self) -> &str {
        "nutrabay"
    }
    fn site_name(&self) -> &str {
        "Nutrabay"
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let search_url = format!("https://nutrabay.com/search/?q={}", encode_query(&q));
        let Ok((status, html)) = get_search_html(&self.client, &search_url).await else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };
        if status == 403 || status == 429 || status == 503 {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::Blocked {
                    reason: format!("HTTP {status}"),
                    search_url,
                },
            };
        }

        let doc = Html::parse_document(&html);
        let Some(next) = extract_next_data(&doc) else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let results = next
            .pointer("/props/pageProps/initialState/searchPage/ProductSearchListing/data/results")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let candidates = results
            .into_iter()
            .filter_map(|item| {
                let title = item.get("name")?.as_str()?.trim().to_string();
                let price_paise = item
                    .get("discounted_price")
                    .and_then(json_price_to_paise)
                    .or_else(|| item.get("price").and_then(json_price_to_paise))?;
                let slug = item.get("slug")?.as_str()?;
                let pid = item.get("pid")?.as_i64()?;
                let vid = item.get("vid")?.as_i64()?;
                let variant_slug = item
                    .get("variant_slug")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let in_stock = item
                    .get("stock_status")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let image_url = item
                    .get("thumbnail_image")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                Some(SearchCandidate {
                    title,
                    price_paise,
                    url: format!("https://nutrabay.com/product/{slug}/?pId={pid}&vId={vid}"),
                    image_url,
                    in_stock,
                    extra_match_text: variant_slug,
                })
            })
            .collect();

        wrap_candidates(
            self.site_id(),
            self.site_name(),
            product_title,
            search_url,
            candidates,
        )
    }
}

pub struct HealthKartSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for HealthKartSearcher {
    fn site_id(&self) -> &str {
        "healthkart"
    }
    fn site_name(&self) -> &str {
        "HealthKart"
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let search_url = format!("https://www.healthkart.com/search?txtQ={}", encode_query(&q));
        let Ok((status, html)) = get_search_html(&self.client, &search_url).await else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };
        if status == 403 || status == 429 || status == 503 || html.to_ascii_lowercase().contains("cf-challenge") {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::Blocked {
                    reason: format!("HTTP {status}"),
                    search_url,
                },
            };
        }

        let doc = Html::parse_document(&html);
        let Some(next) = extract_next_data(&doc) else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let outer = next
            .pointer("/props/pageProps/catL2ResultsSSRData/_loadVariant")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let candidates = outer
            .into_iter()
            .flat_map(|group| group.as_array().cloned().unwrap_or_default())
            .filter_map(|item| {
                let title = item.get("nm")?.as_str()?.trim().to_string();
                let price_paise = item.get("offerPrice").and_then(json_price_to_paise)?;
                let rel_url = item.get("url")?.as_str()?;
                let url = if rel_url.starts_with("http") {
                    rel_url.to_string()
                } else {
                    format!("https://www.healthkart.com{rel_url}")
                };
                let image_url = item
                    .get("img")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let in_stock = !item.get("oos").and_then(|v| v.as_bool()).unwrap_or(false);
                Some(SearchCandidate {
                    title,
                    price_paise,
                    url,
                    image_url,
                    in_stock,
                    extra_match_text: String::new(),
                })
            })
            .collect();

        wrap_candidates(
            self.site_id(),
            self.site_name(),
            product_title,
            search_url,
            candidates,
        )
    }
}

pub struct CromaSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for CromaSearcher {
    fn site_id(&self) -> &str {
        "croma"
    }
    fn site_name(&self) -> &str {
        "Croma"
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let search_url = format!("https://www.croma.com/searchB?q={}", encode_query(&q));
        let api_url = format!(
            "https://api.croma.com/searchservices/v1/search?currentPage=0&query={}%3Arelevance&fields=FULL&channel=WEB&channelCode=400049",
            encode_query(&q)
        );
        let Ok(resp) = self
            .client
            .get(&api_url)
            .header(ORIGIN, "https://www.croma.com")
            .header(REFERER, "https://www.croma.com/")
            .timeout(Duration::from_secs(7))
            .send()
            .await
        else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let status = resp.status().as_u16();
        if status == 403 || status == 429 || status == 503 {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::Blocked {
                    reason: format!("HTTP {status}"),
                    search_url,
                },
            };
        }

        let Ok(body) = resp.json::<Value>().await else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let products = body
            .get("products")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let candidates = products
            .into_iter()
            .filter_map(|p| {
                let title = p.get("name")?.as_str()?.trim().to_string();
                let price_paise = p.pointer("/price/value").and_then(json_price_to_paise)?;
                let rel_url = p.get("url")?.as_str()?;
                let url = if rel_url.starts_with("http") {
                    rel_url.to_string()
                } else {
                    format!("https://www.croma.com{rel_url}")
                };
                let image_url = p
                    .get("plpImage")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                Some(SearchCandidate {
                    title,
                    price_paise,
                    url,
                    image_url,
                    in_stock: true,
                    extra_match_text: String::new(),
                })
            })
            .collect();

        wrap_candidates(
            self.site_id(),
            self.site_name(),
            product_title,
            search_url,
            candidates,
        )
    }
}

pub struct AmazonSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for AmazonSearcher {
    fn site_id(&self) -> &str {
        "amazon_in"
    }
    fn site_name(&self) -> &str {
        "Amazon.in"
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let search_url = format!("https://www.amazon.in/s?k={}", encode_query(&q));
        let Ok((status, html)) = get_search_html(&self.client, &search_url).await else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let lower = html.to_ascii_lowercase();
        if status == 403
            || status == 429
            || status == 503
            || lower.contains("validatecaptcha")
            || lower.contains("robot check")
        {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::Blocked {
                    reason: format!("HTTP {status}"),
                    search_url,
                },
            };
        }

        let doc = Html::parse_document(&html);
        let Ok(card_sel) = Selector::parse("div.s-result-item[data-asin]") else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };
        let title_sel = Selector::parse("h2 span").ok();
        let price_sel = Selector::parse(".a-price .a-price-whole").ok();
        let img_sel = Selector::parse("img.s-image").ok();

        let mut candidates = Vec::new();
        for card in doc.select(&card_sel).take(8) {
            let Some(asin) = card.value().attr("data-asin").filter(|s| s.len() == 10) else {
                continue;
            };
            let Some(title) = title_sel
                .as_ref()
                .and_then(|s| card.select(s).next())
                .map(|el| el.text().collect::<String>().trim().to_string())
                .filter(|t| !t.is_empty())
            else {
                continue;
            };
            let Some(price_paise) = price_sel
                .as_ref()
                .and_then(|s| card.select(s).next())
                .and_then(|el| parse_rupees_to_paise(&el.text().collect::<String>()))
            else {
                continue;
            };
            let image_url = img_sel
                .as_ref()
                .and_then(|s| card.select(s).next())
                .and_then(|el| el.value().attr("src"))
                .map(|s| s.to_string());

            candidates.push(SearchCandidate {
                title,
                price_paise,
                url: format!("https://www.amazon.in/dp/{asin}"),
                image_url,
                in_stock: true,
                extra_match_text: String::new(),
            });
        }

        wrap_candidates(
            self.site_id(),
            self.site_name(),
            product_title,
            search_url,
            candidates,
        )
    }
}

pub struct FlipkartSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for FlipkartSearcher {
    fn site_id(&self) -> &str {
        "flipkart"
    }
    fn site_name(&self) -> &str {
        "Flipkart"
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let search_url = format!("https://www.flipkart.com/search?q={}", encode_query(&q));
        let Ok((status, html)) = get_search_html(&self.client, &search_url).await else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch { search_url },
            };
        };

        let lower = html.to_ascii_lowercase();
        if status == 403
            || status == 429
            || status == 503
            || (html.contains("E002") && lower.contains("something went wrong"))
            || lower.contains("recaptcha")
        {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::Blocked {
                    reason: format!("HTTP {status}"),
                    search_url,
                },
            };
        }

        // Parse Flipkart search cards by locating product anchors with /p/itm and nearest ₹ price.
        let doc = Html::parse_document(&html);
        let mut candidates = Vec::new();
        if let Ok(card_sel) = Selector::parse("div[data-id]") {
            let link_sel = Selector::parse(r#"a[href*="/p/itm"]"#).ok();
            let img_sel = Selector::parse("img").ok();
            for card in doc.select(&card_sel).take(10) {
                let Some(link_el) = link_sel.as_ref().and_then(|s| card.select(s).next()) else {
                    continue;
                };
                let Some(href) = link_el.value().attr("href") else {
                    continue;
                };
                let title = link_el
                    .value()
                    .attr("title")
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| link_el.text().collect::<String>().trim().to_string());
                if title.len() < 4 {
                    continue;
                }
                let card_text = card.text().collect::<String>();
                let Some(price_paise) = extract_first_rupee(&card_text) else {
                    continue;
                };
                let clean_href = href.split('?').next().unwrap_or(href);
                let url = if clean_href.starts_with("http") {
                    clean_href.to_string()
                } else {
                    format!("https://www.flipkart.com{clean_href}")
                };
                let image_url = img_sel
                    .as_ref()
                    .and_then(|s| card.select(s).next())
                    .and_then(|el| el.value().attr("src"))
                    .map(|s| s.to_string());

                candidates.push(SearchCandidate {
                    title,
                    price_paise,
                    url,
                    image_url,
                    in_stock: true,
                    extra_match_text: String::new(),
                });
            }
        }

        wrap_candidates(
            self.site_id(),
            self.site_name(),
            product_title,
            search_url,
            candidates,
        )
    }
}

fn extract_first_rupee(text: &str) -> Option<i64> {
    let idx = text.find('₹')?;
    let after = &text[idx + '₹'.len_utf8()..];
    let num_str: String = after
        .trim_start()
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == ',')
        .collect();
    parse_rupees_to_paise(&num_str)
}
