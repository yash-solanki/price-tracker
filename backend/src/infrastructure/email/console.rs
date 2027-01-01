use async_trait::async_trait;
use tracing::info;

use crate::domain::error::DomainError;
use crate::domain::ports::{EmailSender, PriceAlertEmail};
use crate::infrastructure::email::build_alert_text;

/// Local/test fallback email sender when RESEND_API_KEY is not configured.
pub struct ConsoleEmailSender;

#[async_trait]
impl EmailSender for ConsoleEmailSender {
    async fn send_otp(&self, to_email: &str, code: &str) -> Result<(), DomainError> {
        info!(to = %to_email, otp = %code, "DEV OTP email (RESEND_API_KEY unset)");
        Ok(())
    }

    async fn send_price_alert(&self, alert: PriceAlertEmail) -> Result<(), DomainError> {
        let (subject, body) = build_alert_text(&alert);
        info!(to = %alert.to_email, subject = %subject, body = %body, "DEV price alert email");
        Ok(())
    }

    fn is_dev_fallback(&self) -> bool {
        true
    }
}
