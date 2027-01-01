use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::domain::error::DomainError;
use crate::domain::ports::{
    AuthRepository, ProductRepository, SalesRepository, TrackingRepository,
};
use crate::domain::product::{PricePoint, Product};
use crate::domain::sale::SaleEvent;
use crate::domain::tracking::{TargetMode, TrackedItem};
use crate::domain::user::{OtpChallenge, Session, User};

#[derive(Default)]
struct MemoryData {
    users_by_email: HashMap<String, User>,
    users_by_id: HashMap<Uuid, User>,
    otps: HashMap<String, OtpChallenge>,
    sessions: HashMap<String, Session>,
    products_by_id: HashMap<Uuid, Product>,
    products_by_key: HashMap<String, Uuid>,
    history_by_product: HashMap<Uuid, Vec<PricePoint>>,
    tracks_by_id: HashMap<Uuid, TrackedItem>,
    sales: Vec<SaleEvent>,
}

/// Thread-safe in-memory repository so the backend boots and runs tests without DATABASE_URL.
#[derive(Clone, Default)]
pub struct InMemoryStore {
    inner: Arc<RwLock<MemoryData>>,
}

impl InMemoryStore {
    pub fn with_sales(sales: Vec<SaleEvent>) -> Self {
        Self {
            inner: Arc::new(RwLock::new(MemoryData {
                sales,
                ..Default::default()
            })),
        }
    }
}

#[async_trait]
impl ProductRepository for InMemoryStore {
    async fn find_by_canonical_key(
        &self,
        canonical_key: &str,
    ) -> Result<Option<Product>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard
            .products_by_key
            .get(canonical_key)
            .and_then(|id| guard.products_by_id.get(id))
            .cloned())
    }

    async fn find_by_id(&self, id: Uuid) -> Result<Option<Product>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard.products_by_id.get(&id).cloned())
    }

    async fn upsert_product(&self, product: Product) -> Result<Product, DomainError> {
        let mut guard = self.inner.write().await;
        guard
            .products_by_key
            .insert(product.canonical_key.clone(), product.id);
        guard.products_by_id.insert(product.id, product.clone());
        Ok(product)
    }

    async fn add_price_point(&self, point: PricePoint) -> Result<(), DomainError> {
        let mut guard = self.inner.write().await;
        guard
            .history_by_product
            .entry(point.product_id)
            .or_default()
            .push(point);
        Ok(())
    }

    async fn get_price_history(
        &self,
        product_id: Uuid,
        since: Option<DateTime<Utc>>,
    ) -> Result<Vec<PricePoint>, DomainError> {
        let guard = self.inner.read().await;
        let mut pts = guard
            .history_by_product
            .get(&product_id)
            .cloned()
            .unwrap_or_default();
        if let Some(cutoff) = since {
            pts.retain(|p| p.recorded_at >= cutoff);
        }
        pts.sort_by_key(|p| p.recorded_at);
        Ok(pts)
    }

    async fn list_products_with_active_tracks(&self) -> Result<Vec<Product>, DomainError> {
        let guard = self.inner.read().await;
        let mut seen = std::collections::HashSet::new();
        let mut out = Vec::new();
        for t in guard.tracks_by_id.values().filter(|t| !t.paused) {
            if seen.insert(t.product_id) {
                if let Some(prod) = guard.products_by_id.get(&t.product_id) {
                    out.push(prod.clone());
                }
            }
        }
        Ok(out)
    }
}

#[async_trait]
impl TrackingRepository for InMemoryStore {
    async fn upsert_track(
        &self,
        user_id: Uuid,
        product_id: Uuid,
        target_mode: TargetMode,
        target_price_paise: Option<i64>,
    ) -> Result<TrackedItem, DomainError> {
        let mut guard = self.inner.write().await;
        if let Some(existing) = guard
            .tracks_by_id
            .values_mut()
            .find(|t| t.user_id == user_id && t.product_id == product_id)
        {
            existing.target_mode = target_mode;
            existing.target_price_paise = target_price_paise;
            existing.paused = false;
            existing.alert_armed = true;
            return Ok(existing.clone());
        }

        let item = TrackedItem {
            id: Uuid::new_v4(),
            user_id,
            product_id,
            target_mode,
            target_price_paise,
            paused: false,
            alert_armed: true,
            last_alerted_at: None,
            last_alerted_price_paise: None,
            created_at: Utc::now(),
        };
        guard.tracks_by_id.insert(item.id, item.clone());
        Ok(item)
    }

    async fn list_by_user(&self, user_id: Uuid) -> Result<Vec<(TrackedItem, Product)>, DomainError> {
        let guard = self.inner.read().await;
        let mut out: Vec<(TrackedItem, Product)> = guard
            .tracks_by_id
            .values()
            .filter(|t| t.user_id == user_id)
            .filter_map(|t| {
                guard
                    .products_by_id
                    .get(&t.product_id)
                    .map(|p| (t.clone(), p.clone()))
            })
            .collect();
        out.sort_by(|a, b| b.0.created_at.cmp(&a.0.created_at));
        Ok(out)
    }

    async fn find_by_id(&self, track_id: Uuid) -> Result<Option<TrackedItem>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard.tracks_by_id.get(&track_id).cloned())
    }

    async fn save_track(&self, track: TrackedItem) -> Result<TrackedItem, DomainError> {
        let mut guard = self.inner.write().await;
        guard.tracks_by_id.insert(track.id, track.clone());
        Ok(track)
    }

    async fn delete_track(&self, track_id: Uuid, user_id: Uuid) -> Result<bool, DomainError> {
        let mut guard = self.inner.write().await;
        let owns = guard
            .tracks_by_id
            .get(&track_id)
            .is_some_and(|t| t.user_id == user_id);
        if owns {
            guard.tracks_by_id.remove(&track_id);
            Ok(true)
        } else {
            Ok(false)
        }
    }

    async fn list_active_for_product(&self, product_id: Uuid) -> Result<Vec<TrackedItem>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard
            .tracks_by_id
            .values()
            .filter(|t| t.product_id == product_id && !t.paused)
            .cloned()
            .collect())
    }
}

#[async_trait]
impl AuthRepository for InMemoryStore {
    async fn save_otp(&self, challenge: OtpChallenge) -> Result<(), DomainError> {
        let mut guard = self.inner.write().await;
        guard.otps.insert(challenge.email.clone(), challenge);
        Ok(())
    }

    async fn verify_and_consume_otp(
        &self,
        email: &str,
        code: &str,
        now: DateTime<Utc>,
    ) -> Result<bool, DomainError> {
        let mut guard = self.inner.write().await;
        let Some(challenge) = guard.otps.get_mut(email) else {
            return Ok(false);
        };
        if challenge.expires_at < now || challenge.attempts >= 5 {
            guard.otps.remove(email);
            return Ok(false);
        }
        if challenge.code == code {
            guard.otps.remove(email);
            return Ok(true);
        }
        challenge.attempts += 1;
        Ok(false)
    }

    async fn get_or_create_user(&self, email: &str) -> Result<User, DomainError> {
        let mut guard = self.inner.write().await;
        if let Some(u) = guard.users_by_email.get(email) {
            return Ok(u.clone());
        }
        let user = User {
            id: Uuid::new_v4(),
            email: email.to_string(),
            created_at: Utc::now(),
        };
        guard.users_by_email.insert(email.to_string(), user.clone());
        guard.users_by_id.insert(user.id, user.clone());
        Ok(user)
    }

    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard.users_by_id.get(&user_id).cloned())
    }

    async fn create_session(&self, session: Session) -> Result<(), DomainError> {
        let mut guard = self.inner.write().await;
        guard.sessions.insert(session.token.clone(), session);
        Ok(())
    }

    async fn get_session(&self, token: &str, now: DateTime<Utc>) -> Result<Option<Session>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard
            .sessions
            .get(token)
            .filter(|s| s.expires_at >= now)
            .cloned())
    }

    async fn delete_session(&self, token: &str) -> Result<(), DomainError> {
        let mut guard = self.inner.write().await;
        guard.sessions.remove(token);
        Ok(())
    }
}

#[async_trait]
impl SalesRepository for InMemoryStore {
    async fn list_sales(&self) -> Result<Vec<SaleEvent>, DomainError> {
        let guard = self.inner.read().await;
        Ok(guard.sales.clone())
    }
}
