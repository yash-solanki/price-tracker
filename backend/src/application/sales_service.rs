use std::sync::Arc;

use chrono::Utc;

use crate::domain::error::DomainError;
use crate::domain::ports::SalesRepository;
use crate::domain::sale::{find_relevant_sales, SaleEvent, SaleHint};

pub const DEFAULT_SALE_HINT_WINDOW_DAYS: i64 = 21;

pub struct SalesService {
    repo: Arc<dyn SalesRepository>,
}

impl SalesService {
    pub fn new(repo: Arc<dyn SalesRepository>) -> Self {
        Self { repo }
    }

    pub async fn list_all_sales(&self) -> Result<Vec<SaleEvent>, DomainError> {
        self.repo.list_sales().await
    }

    pub async fn upcoming_sales(
        &self,
        site_filter: Option<&str>,
        window_days: i64,
    ) -> Result<Vec<SaleHint>, DomainError> {
        let events = self.repo.list_sales().await?;
        let today = Utc::now().date_naive();
        Ok(find_relevant_sales(&events, site_filter, today, window_days))
    }
}
