pub mod amazon_in;
pub mod common;
pub mod croma;
pub mod flipkart;
pub mod healthkart;
pub mod nutrabay;

use std::sync::Arc;

use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::{ParserRegistry, SiteParser};
use crate::domain::product::SiteInfo;
use crate::infrastructure::http_client::build_http_client;

use self::amazon_in::AmazonInParser;
use self::croma::CromaParser;
use self::flipkart::FlipkartParser;
use self::healthkart::HealthKartParser;
use self::nutrabay::NutrabayParser;

/// Registry of pluggable site parsers; register new sites here without touching core code.
pub struct SiteParserRegistry {
    parsers: Vec<Arc<dyn SiteParser>>,
}

impl SiteParserRegistry {
    pub fn with_default_sites() -> Result<Self, DomainError> {
        let client = build_http_client()
            .map_err(|e| DomainError::Internal(format!("HTTP client init failed: {e}")))?;
        Ok(Self::from_parsers(vec![
            Arc::new(AmazonInParser::new(client.clone())),
            Arc::new(FlipkartParser::new(client.clone())),
            Arc::new(HealthKartParser::new(client.clone())),
            Arc::new(NutrabayParser::new(client.clone())),
            Arc::new(CromaParser::new(client)),
        ]))
    }

    pub fn from_parsers(parsers: Vec<Arc<dyn SiteParser>>) -> Self {
        Self { parsers }
    }
}

impl ParserRegistry for SiteParserRegistry {
    fn resolve(&self, raw_url: &str) -> Result<(&dyn SiteParser, Url, String), DomainError> {
        let trimmed = raw_url.trim();
        let parsed = Url::parse(trimmed)
            .map_err(|_| DomainError::InvalidUrl("Please enter a valid http(s) product link".into()))?;
        if parsed.scheme() != "http" && parsed.scheme() != "https" {
            return Err(DomainError::InvalidUrl(
                "Only http and https links are supported".into(),
            ));
        }

        let Some(parser) = self.parsers.iter().find(|p| p.matches(&parsed)) else {
            let host = parsed.host_str().unwrap_or("unknown");
            return Err(DomainError::UnsupportedSite(format!(
                "Site '{host}' is not supported yet"
            )));
        };

        let key = parser.canonical_key(&parsed)?;
        Ok((parser.as_ref(), parsed, key))
    }

    fn supported_sites(&self) -> Vec<SiteInfo> {
        self.parsers.iter().map(|p| p.info()).collect()
    }
}
