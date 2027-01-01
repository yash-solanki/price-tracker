use std::sync::Arc;

use chrono::{Duration, Utc};
use rand::Rng;
use serde::Serialize;
use uuid::Uuid;

use crate::domain::error::DomainError;
use crate::domain::ports::{AuthRepository, EmailSender};
use crate::domain::user::{OtpChallenge, Session};

#[derive(Debug, Clone, Serialize)]
pub struct OtpRequestResult {
    pub sent: bool,
    /// Only populated when RESEND_API_KEY is unset so local development works at $0.
    pub dev_otp: Option<String>,
}

pub struct AuthService {
    repo: Arc<dyn AuthRepository>,
    email_sender: Arc<dyn EmailSender>,
}

impl AuthService {
    pub fn new(repo: Arc<dyn AuthRepository>, email_sender: Arc<dyn EmailSender>) -> Self {
        Self { repo, email_sender }
    }

    pub async fn request_otp(&self, raw_email: &str) -> Result<OtpRequestResult, DomainError> {
        let email = normalize_email(raw_email)?;
        let code = format!("{:06}", rand::thread_rng().gen_range(0..1_000_000));
        let challenge = OtpChallenge {
            email: email.clone(),
            code: code.clone(),
            expires_at: Utc::now() + Duration::minutes(10),
            attempts: 0,
        };

        self.repo.save_otp(challenge).await?;
        self.email_sender.send_otp(&email, &code).await?;

        let dev_otp = if self.email_sender.is_dev_fallback() {
            Some(code)
        } else {
            None
        };

        Ok(OtpRequestResult { sent: true, dev_otp })
    }

    pub async fn verify_otp(&self, raw_email: &str, code: &str) -> Result<Session, DomainError> {
        let email = normalize_email(raw_email)?;
        let clean_code = code.trim();
        if clean_code.len() != 6 || !clean_code.chars().all(|c| c.is_ascii_digit()) {
            return Err(DomainError::Validation(
                "OTP must be a 6-digit code".to_string(),
            ));
        }

        let valid = self
            .repo
            .verify_and_consume_otp(&email, clean_code, Utc::now())
            .await?;
        if !valid {
            return Err(DomainError::Unauthorized(
                "Invalid or expired OTP code".to_string(),
            ));
        }

        let user = self.repo.get_or_create_user(&email).await?;
        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let session = Session {
            token,
            user_id: user.id,
            email: user.email,
            expires_at: Utc::now() + Duration::days(30),
        };
        self.repo.create_session(session.clone()).await?;
        Ok(session)
    }

    pub async fn authenticate(&self, token: &str) -> Result<Session, DomainError> {
        let clean = token.trim();
        if clean.is_empty() {
            return Err(DomainError::Unauthorized("Missing session token".to_string()));
        }
        self.repo
            .get_session(clean, Utc::now())
            .await?
            .ok_or_else(|| DomainError::Unauthorized("Session expired or invalid".to_string()))
    }

    pub async fn logout(&self, token: &str) -> Result<(), DomainError> {
        self.repo.delete_session(token.trim()).await
    }
}

fn normalize_email(raw: &str) -> Result<String, DomainError> {
    let email = raw.trim().to_lowercase();
    let Some((local, domain)) = email.split_once('@') else {
        return Err(DomainError::Validation("Invalid email address".to_string()));
    };
    if local.is_empty() || !domain.contains('.') || domain.starts_with('.') || domain.ends_with('.')
    {
        return Err(DomainError::Validation("Invalid email address".to_string()));
    }
    Ok(email)
}
