pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use tracing::warn;

use application::auth_service::AuthService;
use application::checker_service::CheckerService;
use application::product_service::ProductService;
use application::sales_service::SalesService;
use application::tracking_service::TrackingService;
use domain::ports::{
    AuthRepository, EmailSender, ParserRegistry, ProductRepository, SalesRepository, StoreSearcher,
    TrackingRepository,
};
use infrastructure::email::console::ConsoleEmailSender;
use infrastructure::email::resend::ResendEmailSender;
use infrastructure::parsers::SiteParserRegistry;
use infrastructure::persistence::memory::InMemoryStore;
use infrastructure::persistence::postgres::PostgresStore;
use infrastructure::sales_config::load_sales_events;
use infrastructure::searchers::default_store_searchers;
use presentation::state::{AppState, StorageMode};

/// Builds the full application router and background checker service from environment variables.
/// Falls back cleanly to in-memory storage when DATABASE_URL is unset.
pub async fn build_app_from_env() -> (Router, Arc<CheckerService>) {
    let sales_path = std::env::var("SALES_CONFIG_PATH").ok();
    let seed_sales = load_sales_events(sales_path.as_deref().map(Path::new))
        .expect("Failed loading sales calendar");

    let (products, tracks, auth, sales_repo, storage_mode): (
        Arc<dyn ProductRepository>,
        Arc<dyn TrackingRepository>,
        Arc<dyn AuthRepository>,
        Arc<dyn SalesRepository>,
        StorageMode,
    ) = match std::env::var("DATABASE_URL") {
        Ok(url) if !url.trim().is_empty() => {
            match PostgresStore::connect_and_migrate(url.trim(), &seed_sales).await {
                Ok(pg) => {
                    let pg = Arc::new(pg);
                    (
                        pg.clone(),
                        pg.clone(),
                        pg.clone(),
                        pg,
                        StorageMode::Postgres,
                    )
                }
                Err(err) => {
                    warn!(error = %err, "Failed connecting to DATABASE_URL; using in-memory fallback");
                    let mem = Arc::new(InMemoryStore::with_sales(seed_sales));
                    (
                        mem.clone(),
                        mem.clone(),
                        mem.clone(),
                        mem,
                        StorageMode::InMemory,
                    )
                }
            }
        }
        _ => {
            let mem = Arc::new(InMemoryStore::with_sales(seed_sales));
            if std::env::var("DEV_SAMPLE_PRODUCT").as_deref() == Ok("1") {
                seed_dev_sample(&mem).await;
            }
            (
                mem.clone(),
                mem.clone(),
                mem.clone(),
                mem,
                StorageMode::InMemory,
            )
        }
    };

    let email_sender: Arc<dyn EmailSender> = match std::env::var("RESEND_API_KEY") {
        Ok(key) if !key.trim().is_empty() => {
            let from = std::env::var("EMAIL_FROM")
                .unwrap_or_else(|_| "SahiDaam <onboarding@resend.dev>".to_string());
            Arc::new(ResendEmailSender::new(key, from))
        }
        _ => Arc::new(ConsoleEmailSender),
    };

    let parsers: Arc<dyn ParserRegistry> =
        Arc::new(SiteParserRegistry::with_default_sites().expect("Failed initializing parsers"));

    let delay_ms: u64 = std::env::var("CHECKER_DELAY_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1200);

    build_app_with_deps(
        parsers,
        products,
        tracks,
        auth,
        sales_repo,
        email_sender,
        default_store_searchers(),
        storage_mode,
        Duration::from_millis(delay_ms),
    )
}

#[allow(clippy::too_many_arguments)]
pub fn build_app_with_deps(
    parsers: Arc<dyn ParserRegistry>,
    products: Arc<dyn ProductRepository>,
    tracks: Arc<dyn TrackingRepository>,
    auth: Arc<dyn AuthRepository>,
    sales_repo: Arc<dyn SalesRepository>,
    email_sender: Arc<dyn EmailSender>,
    searchers: Vec<Arc<dyn StoreSearcher>>,
    storage_mode: StorageMode,
    inter_request_delay: Duration,
) -> (Router, Arc<CheckerService>) {
    let email_mode = if email_sender.is_dev_fallback() {
        "console_fallback"
    } else {
        "resend"
    };

    let sales_service = Arc::new(SalesService::new(sales_repo));
    let auth_service = Arc::new(AuthService::new(auth.clone(), email_sender.clone()));
    let product_service = Arc::new(ProductService::new(
        parsers.clone(),
        products.clone(),
        sales_service.clone(),
        searchers,
    ));
    let tracking_service = Arc::new(TrackingService::new(
        tracks.clone(),
        products.clone(),
        sales_service.clone(),
    ));
    let checker_service = Arc::new(CheckerService::new(
        parsers,
        products,
        tracks,
        auth,
        email_sender,
        sales_service.clone(),
        inter_request_delay,
    ));

    let state = AppState {
        auth_service,
        product_service,
        tracking_service,
        sales_service,
        checker_service: checker_service.clone(),
        storage_mode,
        email_mode,
        cron_secret: std::env::var("CRON_SECRET")
            .ok()
            .filter(|s| !s.trim().is_empty()),
    };

    let frontend_origin = std::env::var("FRONTEND_ORIGIN").ok();
    let router = presentation::build_router(state, frontend_origin.as_deref());
    (router, checker_service)
}

async fn seed_dev_sample(store: &InMemoryStore) {
    let now = chrono::Utc::now();
    let pid = uuid::Uuid::parse_str("11111111-1111-4111-8111-111111111111").unwrap();
    let prod = domain::product::Product {
        id: pid,
        site: "amazon_in".into(),
        site_name: "Amazon.in".into(),
        url: "https://www.amazon.in/dp/B09XS7JWHH".into(),
        canonical_key: "amazon_in:B09XS7JWHH".into(),
        title: "Sony WH-1000XM5 Wireless Noise Cancelling Headphones (Black)".into(),
        quantity: None,
        image_url: Some("https://m.media-amazon.com/images/I/61O3iMlnJIL._SL1500_.jpg".into()),
        current_price_paise: Some(2_249_000),
        currency: "INR".into(),
        in_stock: true,
        variants: Vec::new(),
        last_checked_at: Some(now),
        last_error: None,
        created_at: now - chrono::Duration::days(90),
    };
    let _ = store.upsert_product(prod).await;
    let points = [
        (85, 3_099_000),
        (72, 2_999_000),
        (60, 3_199_000),
        (45, 2_949_000),
        (30, 2_899_000),
        (18, 2_999_000),
        (7, 2_849_000),
        (0, 2_249_000),
    ];
    for (days_ago, paise) in points {
        let _ = store
            .add_price_point(domain::product::PricePoint {
                id: uuid::Uuid::new_v4(),
                product_id: pid,
                price_paise: paise,
                recorded_at: now - chrono::Duration::days(days_ago),
            })
            .await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use async_trait::async_trait;
    use axum::body::Body;
    use axum::http::{header, Request, StatusCode};
    use chrono::{Duration as ChronoDuration, NaiveDate, Utc};
    use http_body_util::BodyExt;
    use tokio::sync::Mutex;
    use tower::ServiceExt;
    use url::Url;
    use uuid::Uuid;

    use crate::domain::error::DomainError;
    use crate::domain::ports::{PriceAlertEmail, SiteParser};
    use crate::domain::product::{
        compute_price_stats, DiscountVerdict, ParseOutcome, PricePoint, ProductSnapshot, SiteInfo,
    };
    use crate::domain::sale::find_relevant_sales;
    use crate::domain::tracking::{evaluate_target, TargetMode, TrackedItem};
    use crate::infrastructure::parsers::{
        amazon_in::AmazonInParser, croma::CromaParser, flipkart::FlipkartParser,
        healthkart::HealthKartParser, nutrabay::NutrabayParser,
    };

    #[test]
    fn product_snapshot_supports_optional_quantity_unit() {
        let snap = ProductSnapshot::validated("Amul Gold Milk".into(), None, 6600, "INR".into())
            .unwrap()
            .with_quantity(Some(" 1L ".into()));
        assert_eq!(snap.quantity.as_deref(), Some("1L"));
    }

    #[test]
    fn discount_verdict_distinguishes_real_drop_from_presale_inflation() {
        let now = Utc::now();
        let pid = Uuid::new_v4();
        let real_hist = vec![
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 200_000,
                recorded_at: now - ChronoDuration::days(40),
            },
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 200_000,
                recorded_at: now - ChronoDuration::days(20),
            },
        ];
        let stats_real = compute_price_stats(Some(150_000), &real_hist, now);
        assert_eq!(
            stats_real.verdict,
            DiscountVerdict::RealDiscount {
                percent_below_avg: 25
            }
        );

        let fake_hist = vec![
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 200_000,
                recorded_at: now - ChronoDuration::days(30),
            },
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 260_000,
                recorded_at: now - ChronoDuration::days(3),
            },
        ];
        let stats_fake = compute_price_stats(Some(235_000), &fake_hist, now);
        assert!(matches!(
            stats_fake.verdict,
            DiscountVerdict::FakeSaleWarning { .. }
        ));
    }

    #[test]
    fn amazon_parser_extracts_price_to_pay_and_ignores_emi() {
        let html = r#"
          <html><body>
            <span>EMI starts at ₹500</span>
            <span id="productTitle">  Sony WH-1000XM5 Headphones  </span>
            <img id="landingImage" data-old-hires="https://m.media-amazon.com/images/I/sony.jpg" />
            <div class="priceToPay"><span class="a-price-whole">22,490</span></div>
          </body></html>
        "#;
        let out = AmazonInParser::parse_html(200, html);
        match out {
            ParseOutcome::Found(s) => {
                assert_eq!(s.title, "Sony WH-1000XM5 Headphones");
                assert_eq!(s.price_paise, 2_249_000);
                assert_eq!(
                    s.image_url.as_deref(),
                    Some("https://m.media-amazon.com/images/I/sony.jpg")
                );
            }
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn amazon_parser_detects_block_and_out_of_stock() {
        assert!(matches!(
            AmazonInParser::parse_html(503, "503 Service Unavailable"),
            ParseOutcome::Blocked { .. }
        ));
        assert!(matches!(
            AmazonInParser::parse_html(200, "<form action='/errors/validateCaptcha'>"),
            ParseOutcome::Blocked { .. }
        ));
        let oos_html = r#"<span id="productTitle">iPhone 15</span><div>Currently unavailable.</div>"#;
        assert!(matches!(
            AmazonInParser::parse_html(200, oos_html),
            ParseOutcome::OutOfStock { .. }
        ));
    }

    #[test]
    fn flipkart_parser_handles_json_ld_and_e002_block() {
        let ok_html = r#"
          <html><head>
            <script type="application/ld+json">
              [{"@type":"Product","name":"Apple iPhone 15 (Black, 128 GB)","image":["https://rukmini1.flixcart.com/iphone.jpg"],"offers":{"@type":"Offer","price":59900,"priceCurrency":"INR","availability":"https://schema.org/InStock"}}]
            </script>
          </head><body></body></html>
        "#;
        match FlipkartParser::parse_html(200, ok_html) {
            ParseOutcome::Found(s) => {
                assert_eq!(s.price_paise, 5_990_000);
                assert_eq!(s.title, "Apple iPhone 15 (Black, 128 GB)");
            }
            other => panic!("Expected Found, got {other:?}"),
        }

        let e002 = "<div>Something went wrong! Please try again later. E002</div>";
        assert!(matches!(
            FlipkartParser::parse_html(200, e002),
            ParseOutcome::Blocked { .. }
        ));
    }

    #[test]
    fn healthkart_parser_prefers_offer_pr_over_loyalty_price() {
        let html = r#"
          <html><body>
            <div>₹377 for HK Premium</div>
            <script id="__NEXT_DATA__" type="application/json">
              {"props":{"pageProps":{"data":{"results":{"nm":"HK Vitals Ashwagandha","offer_pr":389,"oos":false,"pr_img":{"o_link":"https://img.hkrtcdn.com/ashwa.jpg"}}}}}}
            </script>
          </body></html>
        "#;
        match HealthKartParser::parse_html(200, html) {
            ParseOutcome::Found(s) => {
                assert_eq!(s.price_paise, 38_900);
                assert_eq!(
                    s.image_url.as_deref(),
                    Some("https://img.hkrtcdn.com/ashwa.jpg")
                );
            }
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn nutrabay_parser_reads_variant_sale_price_not_sachet_min_price() {
        let html = r#"
          <html><body>
            <script type="application/ld+json">
              [{"@type":"ProductGroup","name":"Nutrabay Gold Pea Protein","image":"https://cdn2.nutrabay.com/pea.webp"}]
            </script>
            <script id="__NEXT_DATA__" type="application/json">
              {"props":{"pageProps":{"initialState":{"parentProduct":{"getParentDetails":{"data":{"data":{"min_sale_price":"69"}}},"getVariantDetails":{"data":{"data":{"parent_name":"Nutrabay Gold Pea Protein","sale_price":"1499","stock_quantity":100}}}}}}}}
            </script>
          </body></html>
        "#;
        match NutrabayParser::parse_html(200, html) {
            ParseOutcome::Found(s) => assert_eq!(s.price_paise, 149_900),
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn croma_parser_tolerates_trailing_brace_and_detects_akamai_403() {
        let malformed_ld = r#"
          <html><head>
            <script type="application/ld+json">
              {"@type":"Product","name":"Sony WH-1000XM5","image":["https://media.tatacroma.com/sony.png"],"offers":{"@type":"Offer","price":"23499.00"}} }
            </script>
          </head><body></body></html>
        "#;
        match CromaParser::parse_html(200, malformed_ld) {
            ParseOutcome::Found(s) => assert_eq!(s.price_paise, 2_349_900),
            other => panic!("Expected Found, got {other:?}"),
        }

        assert!(matches!(
            CromaParser::parse_html(403, "<TITLE>Access Denied</TITLE>"),
            ParseOutcome::Blocked { .. }
        ));
    }

    #[test]
    fn target_evaluation_handles_3m_6m_lowest_and_anti_spam() {
        let now = Utc::now();
        let pid = Uuid::new_v4();
        let history = vec![
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 100_000,
                recorded_at: now - ChronoDuration::days(120),
            },
            PricePoint {
                id: Uuid::new_v4(),
                product_id: pid,
                price_paise: 150_000,
                recorded_at: now - ChronoDuration::days(30),
            },
        ];

        let track_3m = TrackedItem {
            id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            product_id: pid,
            target_mode: TargetMode::BelowThreeMonthLowest,
            target_price_paise: None,
            paused: false,
            alert_armed: true,
            last_alerted_at: None,
            last_alerted_price_paise: None,
            created_at: now,
        };

        // 1400 < 1500 (3m lowest), so triggers once and disarms.
        let eval_hit = evaluate_target(&track_3m, 140_000, &history, now);
        assert!(eval_hit.should_notify);
        assert!(!eval_hit.next_alert_armed);

        // Same price under 6m lowest (1000) does NOT trigger because 1400 > 1000.
        let mut track_6m = track_3m.clone();
        track_6m.target_mode = TargetMode::BelowSixMonthLowest;
        let eval_6m = evaluate_target(&track_6m, 140_000, &history, now);
        assert!(!eval_6m.should_notify);
    }

    #[test]
    fn sales_calendar_rolls_over_year_boundary() {
        let events = load_sales_events(None).unwrap();
        let dec_28 = NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        let hints = find_relevant_sales(&events, Some("amazon_in"), dec_28, 21);
        assert!(hints.iter().any(|h| h.event.id == "republic-day-sale"));
    }

    struct MockParser {
        price_paise: Arc<Mutex<i64>>,
    }

    #[async_trait]
    impl SiteParser for MockParser {
        fn info(&self) -> SiteInfo {
            SiteInfo {
                id: "mockshop".into(),
                display_name: "MockShop".into(),
                domains: vec!["mockshop.in".into()],
            }
        }
        fn matches(&self, url: &Url) -> bool {
            url.host_str() == Some("mockshop.in")
        }
        fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
            Ok(format!("mockshop:{}", url.path()))
        }
        async fn fetch_and_parse(&self, _url: &Url) -> ParseOutcome {
            let p = *self.price_paise.lock().await;
            ParseOutcome::Found(
                ProductSnapshot::validated(
                    "Generic Mixer Grinder".into(),
                    Some("https://mockshop.in/mixer.png".into()),
                    p,
                    "INR".into(),
                )
                .unwrap(),
            )
        }
    }

    struct SpyEmailSender {
        sent_alerts: Arc<Mutex<Vec<PriceAlertEmail>>>,
    }

    #[async_trait]
    impl EmailSender for SpyEmailSender {
        async fn send_otp(&self, _to: &str, _code: &str) -> Result<(), DomainError> {
            Ok(())
        }
        async fn send_price_alert(&self, alert: PriceAlertEmail) -> Result<(), DomainError> {
            self.sent_alerts.lock().await.push(alert);
            Ok(())
        }
        fn is_dev_fallback(&self) -> bool {
            true
        }
    }

    #[tokio::test]
    async fn end_to_end_api_boots_without_db_and_alerts_once_without_spam() {
        std::env::remove_var("DATABASE_URL");
        let (boot_app, _) = build_app_from_env().await;
        let health_res = boot_app
            .oneshot(
                Request::builder()
                    .uri("/api/health")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(health_res.status(), StatusCode::OK);
        let h_bytes = health_res.into_body().collect().await.unwrap().to_bytes();
        let h_json: serde_json::Value = serde_json::from_slice(&h_bytes).unwrap();
        assert_eq!(h_json["storage_mode"], "in_memory");
        assert_eq!(h_json["supported_sites"].as_array().unwrap().len(), 5);

        // Full auth -> inspect -> track -> twice-daily checker anti-spam flow.
        let mock_price = Arc::new(Mutex::new(300_000)); // ₹3,000
        let sent_alerts = Arc::new(Mutex::new(Vec::new()));
        let parsers: Arc<dyn ParserRegistry> = Arc::new(SiteParserRegistry::from_parsers(vec![
            Arc::new(MockParser {
                price_paise: mock_price.clone(),
            }),
        ]));
        let mem = Arc::new(InMemoryStore::with_sales(load_sales_events(None).unwrap()));
        let spy_email = Arc::new(SpyEmailSender {
            sent_alerts: sent_alerts.clone(),
        });

        let (app, checker) = build_app_with_deps(
            parsers,
            mem.clone(),
            mem.clone(),
            mem.clone(),
            mem,
            spy_email,
            vec![],
            StorageMode::InMemory,
            Duration::from_millis(0),
        );

        // 1. Request OTP & login
        let otp_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/auth/request-otp")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(r#"{"email":"buyer@example.com"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(otp_res.status(), StatusCode::OK);
        let otp_json: serde_json::Value =
            serde_json::from_slice(&otp_res.into_body().collect().await.unwrap().to_bytes())
                .unwrap();
        let dev_otp = otp_json["dev_otp"].as_str().unwrap();

        let verify_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/auth/verify-otp")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(format!(
                        r#"{{"email":"buyer@example.com","code":"{dev_otp}"}}"#
                    )))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(verify_res.status(), StatusCode::OK);
        let auth_json: serde_json::Value =
            serde_json::from_slice(&verify_res.into_body().collect().await.unwrap().to_bytes())
                .unwrap();
        let token = auth_json["token"].as_str().unwrap();

        // 2. Inspect product
        let inspect_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/products/inspect")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(r#"{"url":"https://mockshop.in/p/mixer-1"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(inspect_res.status(), StatusCode::OK);
        let prod_json: serde_json::Value =
            serde_json::from_slice(&inspect_res.into_body().collect().await.unwrap().to_bytes())
                .unwrap();
        let product_id = prod_json["product"]["id"].as_str().unwrap();

        // 3. Track with target ₹2,500
        let track_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/tracks")
                    .header(header::CONTENT_TYPE, "application/json")
                    .header(header::AUTHORIZATION, format!("Bearer {token}"))
                    .body(Body::from(format!(
                        r#"{{"product_id":"{product_id}","target_mode":"exact_price","target_price_paise":250000}}"#
                    )))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(track_res.status(), StatusCode::CREATED);

        // 4. Price still ₹3,000 -> 0 alerts
        let sum1 = checker.run_check_cycle().await.unwrap();
        assert_eq!(sum1.alerts_sent, 0);

        // 5. Price drops to ₹2,400 -> 1 alert sent
        *mock_price.lock().await = 240_000;
        let sum2 = checker.run_check_cycle().await.unwrap();
        assert_eq!(sum2.alerts_sent, 1);

        // 6. Next check still ₹2,400 -> 0 duplicate alerts (anti-spam!)
        let sum3 = checker.run_check_cycle().await.unwrap();
        assert_eq!(sum3.alerts_sent, 0);
        assert_eq!(sent_alerts.lock().await.len(), 1);
    }

    #[test]
    fn generic_parser_extracts_ktm_motorcycle_json_ld_and_opengraph() {
        let ktm_html = r#"
          <html><head>
            <script type="application/ld+json">
              {"@type":["Product","Motorcycle"],"name":"KTM 390 DUKE R","image":"https://ktm.com/390.png","offers":{"@type":"Offer","priceCurrency":"INR","price":"348674","availability":"https://schema.org/InStock"}}
            </script>
          </head><body></body></html>
        "#;
        match crate::infrastructure::parsers::generic::GenericWebParser::parse_html(200, ktm_html) {
            ParseOutcome::Found(s) => {
                assert_eq!(s.title, "KTM 390 DUKE R");
                assert_eq!(s.price_paise, 34_867_400);
            }
            other => panic!("Expected Found, got {other:?}"),
        }

        let og_html = r#"
          <html><head>
            <meta property="og:title" content="Bajaj Mixer Grinder 750W" />
            <meta property="product:price:amount" content="3,299" />
            <meta property="product:price:currency" content="INR" />
          </head><body></body></html>
        "#;
        match crate::infrastructure::parsers::generic::GenericWebParser::parse_html(200, og_html) {
            ParseOutcome::Found(s) => assert_eq!(s.price_paise, 329_900),
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn parser_registry_accepts_any_public_site_and_blocks_ssrf() {
        let reg = SiteParserRegistry::with_default_sites().unwrap();
        let (parser, url, key) = reg
            .resolve("https://www.ktm.com/en-in/models/naked/ktm-390-duke-r")
            .unwrap();
        assert_eq!(parser.info().id, "generic_web");
        assert_eq!(parser.display_name_for(&url), "ktm.com");
        assert_eq!(key, "web:ktm.com/en-in/models/naked/ktm-390-duke-r");

        assert!(reg.resolve("http://127.0.0.1:8080/secret").is_err());
        assert!(reg.resolve("http://localhost:3000/test").is_err());
        assert!(reg.resolve("http://169.254.169.254/latest").is_err());
    }

    #[test]
    fn query_matcher_matches_equivalent_units_and_rejects_mismatched_weights() {
        use crate::infrastructure::searchers::query_matcher::{pick_best_candidate, SearchCandidate};

        let target = "Optimum Nutrition Gold Standard 100% Whey Protein 4 Kg";
        let candidates = vec![
            SearchCandidate {
                title: "Optimum Nutrition Gold Standard Whey Protein".into(),
                price_paise: 631_900,
                url: "https://nutrabay.com/1".into(),
                image_url: None,
                in_stock: true,
                extra_match_text: "907g-double-rich-chocolate".into(),
            },
            SearchCandidate {
                title: "Optimum Nutrition Gold Standard Whey Protein 4 kg".into(),
                price_paise: 1_249_900,
                url: "https://nutrabay.com/2".into(),
                image_url: None,
                in_stock: true,
                extra_match_text: "4kg-double-rich-chocolate".into(),
            },
        ];

        let picked = pick_best_candidate(target, candidates).expect("should match 4 kg");
        assert_eq!(picked.price_paise, 1_249_900);
    }

    #[test]
    fn generic_parser_extracts_product_group_variants() {
        let html = r#"
          <html><head>
            <script type="application/ld+json">
              {
                "@type": ["Car", "ProductGroup"],
                "name": "Tata Nexon",
                "image": "https://cardekho.com/nexon.jpg",
                "offers": {"@type": "AggregateOffer", "priceCurrency": "INR", "lowPrice": "744990"},
                "hasVariant": [
                  {"@type": "Car", "name": "Tata Nexon Smart", "url": "https://www.cardekho.com/overview/Tata_Nexon/Tata_Nexon_Smart.htm", "offers": {"@type": "Offer", "price": "744990"}},
                  {"@type": "Car", "name": "Tata Nexon Fearless", "url": "https://www.cardekho.com/overview/Tata_Nexon/Tata_Nexon_Fearless.htm", "offers": {"@type": "Offer", "price": "1415000"}}
                ]
              }
            </script>
          </head><body></body></html>
        "#;
        match crate::infrastructure::parsers::generic::GenericWebParser::parse_html(200, html) {
            ParseOutcome::Found(s) => {
                assert_eq!(s.variants.len(), 2);
                assert_eq!(s.variants[0].label, "Tata Nexon Smart");
                assert_eq!(s.variants[0].price_paise, Some(74_499_000));
                assert_eq!(s.variants[1].label, "Tata Nexon Fearless");
            }
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn amazon_parser_extracts_dimension_variants() {
        let html = r#"
          <html><head><title>Optimum Nutrition Gold Standard</title></head><body>
            <span id="productTitle">Optimum Nutrition Gold Standard Whey Protein</span>
            <div id="corePriceDisplay_desktop_feature_div">
              <span class="a-price"><span class="a-offscreen">₹6,319</span></span>
            </div>
            <script>
              var state = {"currentAsin":"B0DL9T1PMQ","dimensionValuesDisplayData":{"B0DL9T1PMQ":["2.27 kg (5 lb)","Double Rich Chocolate"],"B000QSN7DG":["1.81 kg (4 lb)","Vanilla Ice Cream"]}};
            </script>
          </body></html>
        "#;
        match AmazonInParser::parse_html(200, html) {
            ParseOutcome::Found(s) => {
                assert_eq!(s.variants.len(), 2);
                assert!(s.variants.iter().any(|v| v.is_selected && v.label.contains("Double Rich Chocolate")));
                assert!(s.variants.iter().any(|v| !v.is_selected && v.label.contains("Vanilla Ice Cream")));
            }
            other => panic!("Expected Found, got {other:?}"),
        }
    }

    #[test]
    fn store_searcher_relevance_filters_vehicles_from_retail_stores() {
        use crate::domain::product::Product;
        use crate::infrastructure::searchers::store_searchers::default_store_searchers;

        let searchers = default_store_searchers();
        let make_product = |site: &str, site_name: &str, url: &str, title: &str, price: i64| Product {
            id: Uuid::new_v4(),
            site: site.into(),
            site_name: site_name.into(),
            url: url.into(),
            canonical_key: "test".into(),
            title: title.into(),
            quantity: None,
            image_url: None,
            current_price_paise: Some(price),
            currency: "INR".into(),
            in_stock: true,
            variants: Vec::new(),
            last_checked_at: None,
            last_error: None,
            created_at: Utc::now(),
        };

        let nexon = make_product(
            "generic_web",
            "cardekho.com",
            "https://www.cardekho.com/carmodels/Tata/Tata_Nexon",
            "Tata Nexon",
            74_499_000,
        );
        let nexon_sites: Vec<&str> = searchers
            .iter()
            .filter(|s| {
                s.site_id() != nexon.site
                    && !nexon.site_name.to_ascii_lowercase().contains(s.site_id())
                    && s.is_relevant_for(&nexon)
            })
            .map(|s| s.site_id())
            .collect();
        assert_eq!(nexon_sites, vec!["carwale"]);

        let ktm = make_product(
            "generic_web",
            "ktm.com",
            "https://www.ktm.com/en-in/models/naked/ktm-390-duke-r",
            "KTM 390 DUKE R",
            34_867_400,
        );
        let ktm_sites: Vec<&str> = searchers
            .iter()
            .filter(|s| s.is_relevant_for(&ktm))
            .map(|s| s.site_id())
            .collect();
        assert!(ktm_sites.is_empty(), "expected no retail stores for KTM bike, got {ktm_sites:?}");

        let whey = make_product(
            "amazon_in",
            "Amazon.in",
            "https://www.amazon.in/dp/B0DL9T1PMQ",
            "Optimum Nutrition Gold Standard 100% Whey Protein",
            631_900,
        );
        let whey_sites: Vec<&str> = searchers
            .iter()
            .filter(|s| s.site_id() != whey.site && s.is_relevant_for(&whey))
            .map(|s| s.site_id())
            .collect();
        assert!(whey_sites.contains(&"healthkart"));
        assert!(whey_sites.contains(&"nutrabay"));
        assert!(!whey_sites.contains(&"croma"));
        assert!(!whey_sites.contains(&"carwale"));
    }

    #[test]
    fn query_matcher_handles_short_name_queries_and_on_shorthand() {
        use crate::infrastructure::searchers::query_matcher::{pick_best_candidate, SearchCandidate};

        let picked = pick_best_candidate(
            "ON whey protein",
            vec![
                SearchCandidate {
                    title: "Protein Shaker Bottle 700ml".into(),
                    price_paise: 29_900,
                    url: "https://example.com/shaker".into(),
                    image_url: None,
                    in_stock: true,
                    extra_match_text: String::new(),
                },
                SearchCandidate {
                    title: "Optimum Nutrition Gold Standard 100% Whey Protein 907g".into(),
                    price_paise: 319_900,
                    url: "https://example.com/on-whey".into(),
                    image_url: None,
                    in_stock: true,
                    extra_match_text: String::new(),
                },
            ],
        )
        .expect("should match ON shorthand to Optimum Nutrition Whey");
        assert_eq!(picked.price_paise, 319_900);
    }

    #[test]
    fn query_matcher_rejects_sachets_and_parses_nutrabay_slug_weights() {
        use crate::infrastructure::searchers::query_matcher::{
            compute_pack_rate, extract_units, pick_best_candidate, SearchCandidate,
        };

        let units = extract_units("optimum-nutrition-whey-227kg-double-rich-chocolate");
        assert_eq!(units[0].value, 2270);

        let pack = compute_pack_rate("ON Gold Standard 907g", 444_900).unwrap();
        assert_eq!(pack.quantity_label, "907 g");
        assert_eq!(pack.rate_unit_label, "kg");
        assert!(pack.rate_per_unit_paise > 480_000 && pack.rate_per_unit_paise < 500_000);

        let picked = pick_best_candidate(
            "ON whey protein 2kg",
            vec![
                SearchCandidate {
                    title: "Optimum Nutrition Whey".into(),
                    price_paise: 99_900,
                    url: "https://nutrabay.com/sachet".into(),
                    image_url: None,
                    in_stock: true,
                    extra_match_text: "optimum-nutrition-5-sachets-double-rich".into(),
                },
                SearchCandidate {
                    title: "Optimum Nutrition Whey".into(),
                    price_paise: 1_059_900,
                    url: "https://nutrabay.com/2kg".into(),
                    image_url: None,
                    in_stock: true,
                    extra_match_text: "optimum-nutrition-227kg-double-rich".into(),
                },
            ],
        )
        .expect("should select 2.27kg over sachets");
        assert_eq!(picked.price_paise, 1_059_900);
    }

    #[test]
    fn amazon_affiliate_url_adds_tag_and_preserves_existing_params() {
        use crate::domain::ports::PriceAlertEmail;
        use crate::domain::tracking::TargetMode;
        use crate::infrastructure::amazon_affiliate_url;
        use crate::infrastructure::email::build_alert_text;

        assert_eq!(
            amazon_affiliate_url("https://www.amazon.in/dp/B0DL9T1PMQ"),
            "https://www.amazon.in/dp/B0DL9T1PMQ?tag=sahidaam21-21"
        );
        assert_eq!(
            amazon_affiliate_url("https://www.amazon.in/dp/B0DL9T1PMQ?psc=1&th=1"),
            "https://www.amazon.in/dp/B0DL9T1PMQ?psc=1&th=1&tag=sahidaam21-21"
        );
        assert_eq!(
            amazon_affiliate_url("https://www.amazon.in/dp/B0DL9T1PMQ?tag=other-21&psc=1"),
            "https://www.amazon.in/dp/B0DL9T1PMQ?psc=1&tag=sahidaam21-21"
        );
        assert_eq!(
            amazon_affiliate_url("https://www.flipkart.com/item/p/123?pid=XYZ"),
            "https://www.flipkart.com/item/p/123?pid=XYZ"
        );

        let (_sub, body) = build_alert_text(&PriceAlertEmail {
            to_email: "test@example.com".into(),
            product_title: "Whey Protein".into(),
            product_url: "https://www.amazon.in/dp/B0DL9T1PMQ".into(),
            site_name: "Amazon.in".into(),
            current_price_paise: 500_000,
            reference_price_paise: Some(550_000),
            target_mode: TargetMode::ExactPrice,
            upcoming_sales: Vec::new(),
        });
        assert!(body.contains("https://www.amazon.in/dp/B0DL9T1PMQ?tag=sahidaam21-21"));
    }
}
