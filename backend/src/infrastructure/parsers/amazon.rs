use async_trait::async_trait;
use url::Url;

use super::host_matches;
use crate::domain::error::DomainError;
use crate::domain::ports::SiteParser;
use crate::domain::product::{ParseOutcome, SiteInfo};

const DOMAINS: &[&str] = &["amazon.in", "amzn.in", "amzn.to"];

/// Parser module for Amazon India and its short links (implementation arrives in Parsers PR).
pub struct AmazonParser;

#[async_trait]
impl SiteParser for AmazonParser {
    fn info(&self) -> SiteInfo {
        SiteInfo {
            id: "amazon_in".into(),
            display_name: "Amazon India".into(),
            domains: DOMAINS.iter().map(|s| (*s).into()).collect(),
        }
    }

    fn matches(&self, url: &Url) -> bool {
        host_matches(url, DOMAINS)
    }

    fn canonical_key(&self, url: &Url) -> Result<String, DomainError> {
        Ok(format!("amazon_in:{}", url.path().trim_end_matches('/')))
    }

    async fn fetch_and_parse(&self, _url: &Url) -> ParseOutcome {
        ParseOutcome::UnsupportedOrParseError {
            reason: "Amazon parser live fetching is wired in the Parsers PR".into(),
        }
    }
}
