pub mod amazon_in;
pub mod common;
pub mod croma;
pub mod flipkart;
pub mod generic;
pub mod healthkart;
pub mod nutrabay;

use std::net::IpAddr;
use std::sync::Arc;

use url::Url;

use crate::domain::error::DomainError;
use crate::domain::ports::{ParserRegistry, SiteParser};
use crate::domain::product::SiteInfo;
use crate::infrastructure::http_client::build_http_client;

use self::amazon_in::AmazonInParser;
use self::croma::CromaParser;
use self::flipkart::FlipkartParser;
use self::generic::GenericWebParser;
use self::healthkart::HealthKartParser;
use self::nutrabay::NutrabayParser;

/// Registry of pluggable site parsers; specialized parsers match first, then GenericWebParser handles any public URL.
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
            Arc::new(CromaParser::new(client.clone())),
            Arc::new(GenericWebParser::new(client)),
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
        validate_public_url(&parsed)?;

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
        self.parsers
            .iter()
            .map(|p| p.info())
            .filter(|info| info.id != "generic_web")
            .collect()
    }
}

/// Blocks loopback, private, and link-local addresses so arbitrary user URLs cannot probe internal networks.
fn validate_public_url(url: &Url) -> Result<(), DomainError> {
    let Some(host) = url.host_str() else {
        return Err(DomainError::InvalidUrl("URL must include a hostname".into()));
    };
    let lower = host.to_ascii_lowercase();
    if lower == "localhost" || lower.ends_with(".local") || lower.ends_with(".internal") {
        return Err(DomainError::InvalidUrl("Private hostnames are not allowed".into()));
    }
    if let Ok(ip) = lower.trim_matches(['[', ']']).parse::<IpAddr>() {
        let blocked = match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
            }
            IpAddr::V6(v6) => v6.is_loopback() || v6.is_unspecified() || v6.is_unique_local(),
        };
        if blocked {
            return Err(DomainError::InvalidUrl("Private IP addresses are not allowed".into()));
        }
    }
    Ok(())
}
