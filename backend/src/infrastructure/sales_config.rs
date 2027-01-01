use std::path::Path;

use crate::domain::error::DomainError;
use crate::domain::sale::SaleEvent;

const EMBEDDED_SALES_JSON: &str = include_str!("../../config/sales_calendar.json");

/// Loads sale calendar from an external JSON file if present, falling back to embedded defaults.
pub fn load_sales_events(path: Option<&Path>) -> Result<Vec<SaleEvent>, DomainError> {
    if let Some(p) = path {
        if p.exists() {
            let raw = std::fs::read_to_string(p).map_err(|e| {
                DomainError::Internal(format!("Failed reading sales config {}: {e}", p.display()))
            })?;
            return serde_json::from_str(&raw).map_err(|e| {
                DomainError::Internal(format!("Invalid sales config JSON: {e}"))
            });
        }
    }

    serde_json::from_str(EMBEDDED_SALES_JSON)
        .map_err(|e| DomainError::Internal(format!("Invalid embedded sales calendar JSON: {e}")))
}
