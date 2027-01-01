use async_trait::async_trait;

use crate::domain::error::DomainError;

/// Structure ready for Telegram bot price alerts; WhatsApp stays deferred to Phase 2.
#[async_trait]
pub trait TelegramNotifier: Send + Sync {
    async fn send_price_drop(&self, chat_id: &str, message: &str) -> Result<(), DomainError>;
}

pub struct NoopTelegramNotifier;

#[async_trait]
impl TelegramNotifier for NoopTelegramNotifier {
    async fn send_price_drop(&self, _chat_id: &str, _message: &str) -> Result<(), DomainError> {
        Ok(())
    }
}
