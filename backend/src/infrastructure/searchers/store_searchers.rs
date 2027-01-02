use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use reqwest::header::{ORIGIN, REFERER};
use reqwest::Client;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::domain::ports::StoreSearcher;
use crate::domain::product::{CrossStoreOffer, ParseOutcome, Product, StoreOfferStatus};
use crate::infrastructure::http_client::build_http_client;
use crate::infrastructure::parsers::common::{
    extract_next_data, json_price_to_paise, parse_rupees_to_paise,
};
use crate::infrastructure::parsers::generic::GenericWebParser;
use crate::infrastructure::searchers::query_matcher::{
    build_search_query, compute_pack_rate, pick_best_candidate, SearchCandidate,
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
        Arc::new(CromaSearcher {
            client: client.clone(),
        }),
        Arc::new(CarWaleSearcher {
            client: client.clone(),
        }),
        Arc::new(CarDekhoSearcher { client }),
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
        Some(c) => {
            let combined = format!("{} {}", c.title, c.extra_match_text);
            let pack = compute_pack_rate(&combined, c.price_paise);
            StoreOfferStatus::Found {
                title: c.title,
                price_paise: c.price_paise,
                url: c.url,
                image_url: c.image_url,
                in_stock: c.in_stock,
                quantity_label: pack.as_ref().map(|p| p.quantity_label.clone()),
                unit_value: pack.as_ref().map(|p| p.unit_value),
                unit_kind: pack.as_ref().map(|p| p.unit_kind.clone()),
                rate_per_unit_paise: pack.as_ref().map(|p| p.rate_per_unit_paise),
                rate_unit_label: pack.as_ref().map(|p| p.rate_unit_label.clone()),
            }
        }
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
    fn is_relevant_for(&self, product: &Product) -> bool {
        is_nutrition_product(product)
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
    fn is_relevant_for(&self, product: &Product) -> bool {
        is_nutrition_product(product)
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
    fn is_relevant_for(&self, product: &Product) -> bool {
        is_electronics_product(product)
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
    fn is_relevant_for(&self, product: &Product) -> bool {
        !is_automotive_product(product)
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let q = build_search_query(product_title);
        let scrape_url = format!("https://www.amazon.in/s?k={}", encode_query(&q));
        let search_url = crate::infrastructure::amazon_affiliate_url(&scrape_url);
        let Ok((status, html)) = get_search_html(&self.client, &scrape_url).await else {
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
                url: crate::infrastructure::amazon_affiliate_url(&format!(
                    "https://www.amazon.in/dp/{asin}"
                )),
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
    fn is_relevant_for(&self, product: &Product) -> bool {
        !is_automotive_product(product)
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
                let clean_href_raw = href.replace("&amp;", "&");
                let clean_path = clean_href_raw.split('?').next().unwrap_or(&clean_href_raw);
                let pid_param = clean_href_raw
                    .split('?')
                    .nth(1)
                    .and_then(|qs| qs.split('&').find(|kv| kv.starts_with("pid=")));
                let full_path = match pid_param {
                    Some(pid) => format!("{clean_path}?{pid}"),
                    None => clean_path.to_string(),
                };
                let url = if full_path.starts_with("http") {
                    full_path
                } else {
                    format!("https://www.flipkart.com{full_path}")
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
                    extra_match_text: card_text,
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

pub struct CarWaleSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for CarWaleSearcher {
    fn site_id(&self) -> &str {
        "carwale"
    }
    fn site_name(&self) -> &str {
        "CarWale"
    }
    fn is_relevant_for(&self, product: &Product) -> bool {
        is_car_product(product) && extract_car_brand_model(&product.title).is_some()
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let Some((brand_slug, model_slug)) = extract_car_brand_model(product_title) else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch {
                    search_url: "https://www.carwale.com/".into(),
                },
            };
        };
        let model_url = format!("https://www.carwale.com/{brand_slug}-cars/{model_slug}/");
        let fallback_url = format!("https://www.carwale.com/{brand_slug}-cars/");
        probe_car_model_page(
            &self.client,
            self.site_id(),
            self.site_name(),
            &model_url,
            fallback_url,
        )
        .await
    }
}

pub struct CarDekhoSearcher {
    client: Client,
}

#[async_trait]
impl StoreSearcher for CarDekhoSearcher {
    fn site_id(&self) -> &str {
        "cardekho"
    }
    fn site_name(&self) -> &str {
        "CarDekho"
    }
    fn is_relevant_for(&self, product: &Product) -> bool {
        is_car_product(product) && extract_car_brand_model(&product.title).is_some()
    }

    async fn search_best_match(&self, product_title: &str) -> CrossStoreOffer {
        let Some((brand_slug, model_slug)) = extract_car_brand_model(product_title) else {
            return CrossStoreOffer {
                site_id: self.site_id().into(),
                site_name: self.site_name().into(),
                offer: StoreOfferStatus::NoMatch {
                    search_url: "https://www.cardekho.com/".into(),
                },
            };
        };
        let model_url = format!("https://www.cardekho.com/{brand_slug}/{model_slug}");
        let fallback_url = format!("https://www.cardekho.com/cars/{brand_slug}");
        probe_car_model_page(
            &self.client,
            self.site_id(),
            self.site_name(),
            &model_url,
            fallback_url,
        )
        .await
    }
}

async fn probe_car_model_page(
    client: &Client,
    site_id: &str,
    site_name: &str,
    model_url: &str,
    fallback_url: String,
) -> CrossStoreOffer {
    let Ok((status, html)) = get_search_html(client, model_url).await else {
        return CrossStoreOffer {
            site_id: site_id.into(),
            site_name: site_name.into(),
            offer: StoreOfferStatus::NoMatch {
                search_url: fallback_url,
            },
        };
    };
    if status == 403 || status == 429 || status == 503 {
        return CrossStoreOffer {
            site_id: site_id.into(),
            site_name: site_name.into(),
            offer: StoreOfferStatus::Blocked {
                reason: format!("HTTP {status}"),
                search_url: model_url.to_string(),
            },
        };
    }
    let offer = match GenericWebParser::parse_html(status, &html) {
        ParseOutcome::Found(snap) => StoreOfferStatus::Found {
            title: snap.title,
            price_paise: snap.price_paise,
            url: model_url.to_string(),
            image_url: snap.image_url,
            in_stock: true,
            quantity_label: None,
            unit_value: None,
            unit_kind: None,
            rate_per_unit_paise: None,
            rate_unit_label: None,
        },
        _ => StoreOfferStatus::NoMatch {
            search_url: fallback_url,
        },
    };
    CrossStoreOffer {
        site_id: site_id.into(),
        site_name: site_name.into(),
        offer,
    }
}

fn tokenize_lower(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase())
        .collect()
}

fn has_any_token(tokens: &[String], needles: &[&str]) -> bool {
    tokens.iter().any(|t| needles.contains(&t.as_str()))
}

fn is_automotive_product(product: &Product) -> bool {
    let url_lower = product.url.to_ascii_lowercase();
    let site_lower = product.site_name.to_ascii_lowercase();
    let auto_domains = [
        "cardekho",
        "carwale",
        "bikewale",
        "bikedekho",
        "zigwheels",
        "autocar",
        "ktm.com",
        "royalenfield",
        "bajajauto",
        "tvsmotor",
        "heromotocorp",
        "marutisuzuki",
        "tatamotors",
        "hyundai.co",
        "mahindra",
        "honda2wheelers",
        "hondacars",
        "yamaha-motor",
        "olaelectric",
        "atherenergy",
        "cars24",
        "spinny",
    ];
    if auto_domains
        .iter()
        .any(|d| url_lower.contains(d) || site_lower.contains(d))
    {
        return true;
    }

    let tokens = tokenize_lower(&format!("{} {}", product.title, product.url));
    let accessory_words = [
        "charger", "holder", "mount", "cover", "mat", "polish", "wax", "dashcam", "vacuum",
        "inflator", "toy", "scale", "keychain", "freshener", "perfume", "case", "adapter",
        "cable", "headlight", "bulb",
    ];
    if has_any_token(&tokens, &accessory_words) {
        return false;
    }

    let strong_vehicle_words = [
        "motorcycle",
        "scooter",
        "moped",
        "sedan",
        "hatchback",
        "carmodels",
    ];
    if has_any_token(&tokens, &strong_vehicle_words)
        || url_lower.contains("ex-showroom")
        || product.title.to_ascii_lowercase().contains("ex-showroom")
    {
        return true;
    }

    let high_price = product.current_price_paise.unwrap_or(0) >= 2_500_000;
    let model_words = [
        "car", "cars", "suv", "bike", "duke", "nexon", "creta", "thar", "swift", "xuv", "bullet",
        "pulsar", "apache", "activa",
    ];
    high_price && has_any_token(&tokens, &model_words)
}

fn is_car_product(product: &Product) -> bool {
    if !is_automotive_product(product) {
        return false;
    }
    let combined = format!(
        "{} {} {}",
        product.site_name, product.url, product.title
    )
    .to_ascii_lowercase();
    let two_wheeler_markers = [
        "bikewale",
        "bikedekho",
        "ktm",
        "royalenfield",
        "bajajauto",
        "tvsmotor",
        "heromotocorp",
        "honda2wheelers",
        "yamaha-motor",
        "olaelectric",
        "atherenergy",
        "motorcycle",
        "scooter",
        "moped",
    ];
    if two_wheeler_markers.iter().any(|m| combined.contains(m)) {
        return false;
    }
    let tokens = tokenize_lower(&combined);
    !has_any_token(&tokens, &["bike", "duke", "bullet", "pulsar", "apache", "activa"])
}

fn is_nutrition_product(product: &Product) -> bool {
    if matches!(product.site.as_str(), "healthkart" | "nutrabay") {
        return true;
    }
    let lower = product.title.to_ascii_lowercase();
    let phrases = [
        "mass gainer",
        "fish oil",
        "peanut butter",
        "optimum nutrition",
        "protein bar",
        "pre workout",
        "pre-workout",
    ];
    if phrases.iter().any(|p| lower.contains(p)) {
        return true;
    }
    let tokens = tokenize_lower(&format!("{} {}", product.title, product.url));
    has_any_token(
        &tokens,
        &[
            "whey",
            "protein",
            "creatine",
            "bcaa",
            "eaa",
            "glutamine",
            "preworkout",
            "gainer",
            "multivitamin",
            "vitamin",
            "omega",
            "ashwagandha",
            "shilajit",
            "collagen",
            "electrolyte",
            "casein",
            "isolate",
            "nutrabay",
            "healthkart",
            "muscleblaze",
            "myprotein",
            "isopure",
            "dymatize",
            "proathlix",
            "avvatar",
            "asitis",
            "supplement",
            "biotin",
            "magnesium",
            "zinc",
            "melatonin",
            "carnitine",
            "arginine",
            "citrulline",
        ],
    )
}

fn is_electronics_product(product: &Product) -> bool {
    if is_automotive_product(product) || is_nutrition_product(product) {
        return false;
    }
    if product.site == "croma" {
        return true;
    }
    let tokens = tokenize_lower(&format!("{} {}", product.title, product.url));
    has_any_token(
        &tokens,
        &[
            "phone", "smartphone", "iphone", "galaxy", "pixel", "oneplus", "redmi", "xiaomi",
            "vivo", "oppo", "realme", "laptop", "macbook", "notebook", "headphone", "headphones",
            "earbud", "earbuds", "airpods", "speaker", "speakers", "soundbar", "tv", "television",
            "oled", "qled", "monitor", "tablet", "ipad", "watch", "smartwatch", "camera", "mixer",
            "grinder", "blender", "juicer", "fryer", "microwave", "oven", "fridge", "refrigerator",
            "washer", "ac", "cooler", "fan", "geyser", "vacuum", "trimmer", "shaver", "dryer",
            "iron", "kettle", "toaster", "printer", "router", "ssd", "mouse", "keyboard", "ps5",
            "playstation", "xbox", "nintendo", "sony", "lg", "samsung", "apple", "bosch",
            "philips", "prestige", "bajaj", "sujata", "whirlpool", "daikin", "dyson", "jbl",
            "bose", "sennheiser", "boat", "lenovo", "dell", "hp", "asus", "acer",
        ],
    )
}

fn extract_car_brand_model(title: &str) -> Option<(String, String)> {
    // Strip site suffixes such as "Price in India - Specs, Mileage" before slugging brand + model.
    let mut cleaned = title.trim();
    for sep in [" price", " on road", " ex-showroom", " reviews", "|", " - "] {
        if let Some(idx) = cleaned.to_ascii_lowercase().find(sep) {
            cleaned = &cleaned[..idx];
        }
    }
    let words: Vec<String> = cleaned
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| w.to_ascii_lowercase())
        .collect();
    if words.len() < 2 {
        return None;
    }

    let two_word_brands = [
        ("maruti", "suzuki", "maruti-suzuki"),
        ("mercedes", "benz", "mercedes-benz"),
        ("land", "rover", "land-rover"),
        ("aston", "martin", "aston-martin"),
    ];
    let single_brands = [
        "tata", "hyundai", "mahindra", "kia", "honda", "toyota", "mg", "skoda", "volkswagen",
        "renault", "nissan", "citroen", "jeep", "bmw", "audi", "byd", "volvo", "porsche", "force",
    ];

    let (brand_slug, rest) = if words.len() >= 3 {
        if let Some((_, _, slug)) = two_word_brands
            .iter()
            .find(|(a, b, _)| words[0] == *a && words[1] == *b)
        {
            ((*slug).to_string(), &words[2..])
        } else if single_brands.contains(&words[0].as_str()) {
            (words[0].clone(), &words[1..])
        } else {
            return None;
        }
    } else if single_brands.contains(&words[0].as_str()) {
        (words[0].clone(), &words[1..])
    } else {
        return None;
    };

    let model_slug = rest
        .iter()
        .take(3)
        .cloned()
        .collect::<Vec<_>>()
        .join("-");
    if model_slug.is_empty() {
        None
    } else {
        Some((brand_slug, model_slug))
    }
}
