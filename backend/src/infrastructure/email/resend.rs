use async_trait::async_trait;
use reqwest::Client;
use serde_json::json;

use crate::domain::error::DomainError;
use crate::domain::ports::{EmailSender, PriceAlertEmail};
use crate::infrastructure::email::build_alert_text;

/// Resend free-tier REST email sender.
pub struct ResendEmailSender {
    client: Client,
    api_key: String,
    from_email: String,
}

impl ResendEmailSender {
    pub fn new(api_key: String, from_email: String) -> Self {
        Self {
            client: Client::new(),
            api_key,
            from_email,
        }
    }

    async fn send_raw(&self, to: &str, subject: &str, text: &str) -> Result<(), DomainError> {
        let resp = self
            .client
            .post("https://api.resend.com/emails")
            .bearer_auth(&self.api_key)
            .json(&json!({
                "from": self.from_email,
                "to": [to],
                "subject": subject,
                "text": text,
            }))
            .send()
            .await
            .map_err(|e| DomainError::Internal(format!("Resend request failed: {e}")))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let err_body = resp.text().await.unwrap_or_default();
            return Err(DomainError::Internal(format!(
                "Resend API returned {status}: {err_body}"
            )));
        }
        Ok(())
    }
}

#[async_trait]
impl EmailSender for ResendEmailSender {
    async fn send_otp(&self, to_email: &str, code: &str) -> Result<(), DomainError> {
        let subject = format!("Your SahiDaam login code: {code}");
        let body = format!(
            "Your one-time login code is {code}.\nIt expires in 10 minutes.\n\nIf you did not request this, ignore this email."
        );
        self.send_raw(to_email, &subject, &body).await
    }

    async fn send_price_alert(&self, alert: PriceAlertEmail) -> Result<(), DomainError> {
        let (subject, body) = build_alert_text(&alert);
        self.send_raw(&alert.to_email, &subject, &body).await
    }

    fn is_dev_fallback(&self) -> bool {
        false
    }
}
