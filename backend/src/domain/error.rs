use thiserror::Error;

/// Domain-level errors independent of HTTP or database drivers.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum DomainError {
    #[error("Invalid product URL: {0}")]
    InvalidUrl(String),

    #[error("Unsupported site: {0}")]
    UnsupportedSite(String),

    #[error("Site {site} blocked the request: {reason}")]
    SiteBlocked { site: String, reason: String },

    #[error("Product is currently out of stock on {site}")]
    OutOfStock { site: String, title: Option<String> },

    #[error("Could not extract verified price from {site}: {reason}")]
    ParseError { site: String, reason: String },

    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Unauthorized: {0}")]
    Unauthorized(String),

    #[error("Validation error: {0}")]
    Validation(String),

    #[error("Internal error: {0}")]
    Internal(String),
}
