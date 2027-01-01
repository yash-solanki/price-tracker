use std::sync::Arc;

use serde::Serialize;

use crate::application::auth_service::AuthService;
use crate::application::checker_service::CheckerService;
use crate::application::product_service::ProductService;
use crate::application::sales_service::SalesService;
use crate::application::tracking_service::TrackingService;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum StorageMode {
    InMemory,
    Postgres,
}

#[derive(Clone)]
pub struct AppState {
    pub auth_service: Arc<AuthService>,
    pub product_service: Arc<ProductService>,
    pub tracking_service: Arc<TrackingService>,
    pub sales_service: Arc<SalesService>,
    pub checker_service: Arc<CheckerService>,
    pub storage_mode: StorageMode,
    pub email_mode: &'static str,
    pub cron_secret: Option<String>,
}
