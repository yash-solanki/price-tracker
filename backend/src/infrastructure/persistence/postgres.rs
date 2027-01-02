use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::{postgres::PgPoolOptions, PgPool, Row};
use uuid::Uuid;

use crate::domain::error::DomainError;
use crate::domain::ports::{
    AuthRepository, ProductRepository, SalesRepository, TrackingRepository,
};
use crate::domain::product::{PricePoint, Product, ProductVariant};
use crate::domain::sale::SaleEvent;
use crate::domain::tracking::{TargetMode, TrackedItem};
use crate::domain::user::{OtpChallenge, Session, User};

const INIT_SQL: &str = include_str!("../../../migrations/0001_init.sql");

#[derive(Clone)]
pub struct PostgresStore {
    pool: PgPool,
}

impl PostgresStore {
    pub async fn connect_and_migrate(
        database_url: &str,
        seed_sales: &[SaleEvent],
    ) -> Result<Self, DomainError> {
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .connect(database_url)
            .await
            .map_err(|e| DomainError::Internal(format!("Postgres connection failed: {e}")))?;

        // Run embedded idempotent schema SQL so builds succeed without compile-time DB or proc-macro fs access.
        sqlx::raw_sql(INIT_SQL)
            .execute(&pool)
            .await
            .map_err(|e| DomainError::Internal(format!("Postgres migration failed: {e}")))?;

        let store = Self { pool };
        store.seed_sales_if_empty(seed_sales).await?;
        Ok(store)
    }

    async fn seed_sales_if_empty(&self, seed_sales: &[SaleEvent]) -> Result<(), DomainError> {
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sales_events")
            .fetch_one(&self.pool)
            .await
            .map_err(db_err)?;
        if count > 0 {
            return Ok(());
        }

        for ev in seed_sales {
            let sites_json = serde_json::to_value(&ev.sites)
                .map_err(|e| DomainError::Internal(format!("Failed serializing sale sites: {e}")))?;
            sqlx::query(
                r#"INSERT INTO sales_events
                   (id, name_en, name_hi, sites, start_month, start_day, end_month, end_day, year_override, notes_en, notes_hi)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                   ON CONFLICT (id) DO NOTHING"#,
            )
            .bind(&ev.id)
            .bind(&ev.name_en)
            .bind(&ev.name_hi)
            .bind(sites_json)
            .bind(ev.start_month as i32)
            .bind(ev.start_day as i32)
            .bind(ev.end_month as i32)
            .bind(ev.end_day as i32)
            .bind(ev.year_override)
            .bind(&ev.notes_en)
            .bind(&ev.notes_hi)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        }
        Ok(())
    }
}

fn db_err(e: sqlx::Error) -> DomainError {
    DomainError::Internal(format!("Database error: {e}"))
}

fn row_to_product(row: &sqlx::postgres::PgRow) -> Product {
    let variants: Vec<ProductVariant> = row
        .try_get::<serde_json::Value, _>("variants")
        .ok()
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    Product {
        id: row.get("id"),
        site: row.get("site"),
        site_name: row.get("site_name"),
        url: row.get("url"),
        canonical_key: row.get("canonical_key"),
        title: row.get("title"),
        quantity: row.get("quantity"),
        image_url: row.get("image_url"),
        current_price_paise: row.get("current_price_paise"),
        currency: row.get("currency"),
        in_stock: row.get("in_stock"),
        variants,
        last_checked_at: row.get("last_checked_at"),
        last_error: row.get("last_error"),
        created_at: row.get("created_at"),
    }
}

fn row_to_track(row: &sqlx::postgres::PgRow) -> Result<TrackedItem, DomainError> {
    let mode_str: String = row.get("target_mode");
    let target_mode = TargetMode::from_str(&mode_str)
        .ok_or_else(|| DomainError::Internal(format!("Unknown target_mode: {mode_str}")))?;

    Ok(TrackedItem {
        id: row.get("id"),
        user_id: row.get("user_id"),
        product_id: row.get("product_id"),
        target_mode,
        target_price_paise: row.get("target_price_paise"),
        paused: row.get("paused"),
        alert_armed: row.get("alert_armed"),
        last_alerted_at: row.get("last_alerted_at"),
        last_alerted_price_paise: row.get("last_alerted_price_paise"),
        created_at: row.get("created_at"),
    })
}

#[async_trait]
impl ProductRepository for PostgresStore {
    async fn find_by_canonical_key(
        &self,
        canonical_key: &str,
    ) -> Result<Option<Product>, DomainError> {
        let row = sqlx::query("SELECT * FROM products WHERE canonical_key = $1")
            .bind(canonical_key)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(row.as_ref().map(row_to_product))
    }

    async fn find_by_id(&self, id: Uuid) -> Result<Option<Product>, DomainError> {
        let row = sqlx::query("SELECT * FROM products WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(row.as_ref().map(row_to_product))
    }

    async fn upsert_product(&self, product: Product) -> Result<Product, DomainError> {
        let variants_json = serde_json::to_value(&product.variants)
            .unwrap_or_else(|_| serde_json::json!([]));
        let row = sqlx::query(
            r#"INSERT INTO products
               (id, site, site_name, url, canonical_key, title, quantity, image_url, current_price_paise, currency, in_stock, variants, last_checked_at, last_error, created_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
               ON CONFLICT (canonical_key) DO UPDATE SET
                 url = EXCLUDED.url,
                 title = EXCLUDED.title,
                 quantity = COALESCE(EXCLUDED.quantity, products.quantity),
                 image_url = COALESCE(EXCLUDED.image_url, products.image_url),
                 current_price_paise = COALESCE(EXCLUDED.current_price_paise, products.current_price_paise),
                 in_stock = EXCLUDED.in_stock,
                 variants = CASE WHEN jsonb_array_length(EXCLUDED.variants) > 0 THEN EXCLUDED.variants ELSE products.variants END,
                 last_checked_at = EXCLUDED.last_checked_at,
                 last_error = EXCLUDED.last_error
               RETURNING *"#,
        )
        .bind(product.id)
        .bind(&product.site)
        .bind(&product.site_name)
        .bind(&product.url)
        .bind(&product.canonical_key)
        .bind(&product.title)
        .bind(&product.quantity)
        .bind(&product.image_url)
        .bind(product.current_price_paise)
        .bind(&product.currency)
        .bind(product.in_stock)
        .bind(variants_json)
        .bind(product.last_checked_at)
        .bind(&product.last_error)
        .bind(product.created_at)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;

        Ok(row_to_product(&row))
    }

    async fn add_price_point(&self, point: PricePoint) -> Result<(), DomainError> {
        sqlx::query(
            "INSERT INTO price_history (id, product_id, price_paise, recorded_at) VALUES ($1, $2, $3, $4)",
        )
        .bind(point.id)
        .bind(point.product_id)
        .bind(point.price_paise)
        .bind(point.recorded_at)
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    async fn get_price_history(
        &self,
        product_id: Uuid,
        since: Option<DateTime<Utc>>,
    ) -> Result<Vec<PricePoint>, DomainError> {
        let rows = match since {
            Some(cutoff) => {
                sqlx::query(
                    "SELECT id, product_id, price_paise, recorded_at FROM price_history WHERE product_id = $1 AND recorded_at >= $2 ORDER BY recorded_at ASC",
                )
                .bind(product_id)
                .bind(cutoff)
                .fetch_all(&self.pool)
                .await
                .map_err(db_err)?
            }
            None => {
                sqlx::query(
                    "SELECT id, product_id, price_paise, recorded_at FROM price_history WHERE product_id = $1 ORDER BY recorded_at ASC",
                )
                .bind(product_id)
                .fetch_all(&self.pool)
                .await
                .map_err(db_err)?
            }
        };

        Ok(rows
            .into_iter()
            .map(|r| PricePoint {
                id: r.get("id"),
                product_id: r.get("product_id"),
                price_paise: r.get("price_paise"),
                recorded_at: r.get("recorded_at"),
            })
            .collect())
    }

    async fn list_products_with_active_tracks(&self) -> Result<Vec<Product>, DomainError> {
        let rows = sqlx::query(
            r#"SELECT DISTINCT p.* FROM products p
               INNER JOIN tracked_items t ON t.product_id = p.id
               WHERE t.paused = FALSE"#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(rows.iter().map(row_to_product).collect())
    }
}

#[async_trait]
impl TrackingRepository for PostgresStore {
    async fn upsert_track(
        &self,
        user_id: Uuid,
        product_id: Uuid,
        target_mode: TargetMode,
        target_price_paise: Option<i64>,
    ) -> Result<TrackedItem, DomainError> {
        let id = Uuid::new_v4();
        let row = sqlx::query(
            r#"INSERT INTO tracked_items
               (id, user_id, product_id, target_mode, target_price_paise, paused, alert_armed)
               VALUES ($1, $2, $3, $4, $5, FALSE, TRUE)
               ON CONFLICT (user_id, product_id) DO UPDATE SET
                 target_mode = EXCLUDED.target_mode,
                 target_price_paise = EXCLUDED.target_price_paise,
                 paused = FALSE,
                 alert_armed = TRUE
               RETURNING *"#,
        )
        .bind(id)
        .bind(user_id)
        .bind(product_id)
        .bind(target_mode.as_str())
        .bind(target_price_paise)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        row_to_track(&row)
    }

    async fn list_by_user(&self, user_id: Uuid) -> Result<Vec<(TrackedItem, Product)>, DomainError> {
        let rows = sqlx::query(
            r#"SELECT
                 t.id AS t_id, t.user_id AS t_user_id, t.product_id AS t_product_id,
                 t.target_mode AS t_target_mode, t.target_price_paise AS t_target_price_paise,
                 t.paused AS t_paused, t.alert_armed AS t_alert_armed,
                 t.last_alerted_at AS t_last_alerted_at,
                 t.last_alerted_price_paise AS t_last_alerted_price_paise,
                 t.created_at AS t_created_at,
                 p.*
               FROM tracked_items t
               INNER JOIN products p ON p.id = t.product_id
               WHERE t.user_id = $1
               ORDER BY t.created_at DESC"#,
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;

        let mut out = Vec::with_capacity(rows.len());
        for r in rows {
            let mode_str: String = r.get("t_target_mode");
            let target_mode = TargetMode::from_str(&mode_str)
                .ok_or_else(|| DomainError::Internal(format!("Unknown target_mode: {mode_str}")))?;
            let track = TrackedItem {
                id: r.get("t_id"),
                user_id: r.get("t_user_id"),
                product_id: r.get("t_product_id"),
                target_mode,
                target_price_paise: r.get("t_target_price_paise"),
                paused: r.get("t_paused"),
                alert_armed: r.get("t_alert_armed"),
                last_alerted_at: r.get("t_last_alerted_at"),
                last_alerted_price_paise: r.get("t_last_alerted_price_paise"),
                created_at: r.get("t_created_at"),
            };
            let product = row_to_product(&r);
            out.push((track, product));
        }
        Ok(out)
    }

    async fn find_by_id(&self, track_id: Uuid) -> Result<Option<TrackedItem>, DomainError> {
        let row = sqlx::query("SELECT * FROM tracked_items WHERE id = $1")
            .bind(track_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        row.as_ref().map(row_to_track).transpose()
    }

    async fn save_track(&self, track: TrackedItem) -> Result<TrackedItem, DomainError> {
        let row = sqlx::query(
            r#"UPDATE tracked_items SET
                 target_mode = $2,
                 target_price_paise = $3,
                 paused = $4,
                 alert_armed = $5,
                 last_alerted_at = $6,
                 last_alerted_price_paise = $7
               WHERE id = $1
               RETURNING *"#,
        )
        .bind(track.id)
        .bind(track.target_mode.as_str())
        .bind(track.target_price_paise)
        .bind(track.paused)
        .bind(track.alert_armed)
        .bind(track.last_alerted_at)
        .bind(track.last_alerted_price_paise)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;
        row_to_track(&row)
    }

    async fn delete_track(&self, track_id: Uuid, user_id: Uuid) -> Result<bool, DomainError> {
        let res = sqlx::query("DELETE FROM tracked_items WHERE id = $1 AND user_id = $2")
            .bind(track_id)
            .bind(user_id)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(res.rows_affected() > 0)
    }

    async fn list_active_for_product(&self, product_id: Uuid) -> Result<Vec<TrackedItem>, DomainError> {
        let rows = sqlx::query(
            "SELECT * FROM tracked_items WHERE product_id = $1 AND paused = FALSE",
        )
        .bind(product_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        rows.iter().map(row_to_track).collect()
    }
}

#[async_trait]
impl AuthRepository for PostgresStore {
    async fn save_otp(&self, challenge: OtpChallenge) -> Result<(), DomainError> {
        sqlx::query(
            r#"INSERT INTO otp_codes (email, code, expires_at, attempts)
               VALUES ($1, $2, $3, 0)
               ON CONFLICT (email) DO UPDATE SET
                 code = EXCLUDED.code,
                 expires_at = EXCLUDED.expires_at,
                 attempts = 0"#,
        )
        .bind(&challenge.email)
        .bind(&challenge.code)
        .bind(challenge.expires_at)
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    async fn verify_and_consume_otp(
        &self,
        email: &str,
        code: &str,
        now: DateTime<Utc>,
    ) -> Result<bool, DomainError> {
        let row = sqlx::query("SELECT code, expires_at, attempts FROM otp_codes WHERE email = $1")
            .bind(email)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;

        let Some(r) = row else {
            return Ok(false);
        };
        let stored_code: String = r.get("code");
        let expires_at: DateTime<Utc> = r.get("expires_at");
        let attempts: i32 = r.get("attempts");

        if expires_at < now || attempts >= 5 {
            sqlx::query("DELETE FROM otp_codes WHERE email = $1")
                .bind(email)
                .execute(&self.pool)
                .await
                .map_err(db_err)?;
            return Ok(false);
        }

        if stored_code == code {
            sqlx::query("DELETE FROM otp_codes WHERE email = $1")
                .bind(email)
                .execute(&self.pool)
                .await
                .map_err(db_err)?;
            return Ok(true);
        }

        sqlx::query("UPDATE otp_codes SET attempts = attempts + 1 WHERE email = $1")
            .bind(email)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(false)
    }

    async fn get_or_create_user(&self, email: &str) -> Result<User, DomainError> {
        let id = Uuid::new_v4();
        let row = sqlx::query(
            r#"INSERT INTO users (id, email)
               VALUES ($1, $2)
               ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
               RETURNING id, email, created_at"#,
        )
        .bind(id)
        .bind(email)
        .fetch_one(&self.pool)
        .await
        .map_err(db_err)?;

        Ok(User {
            id: row.get("id"),
            email: row.get("email"),
            created_at: row.get("created_at"),
        })
    }

    async fn find_user_by_id(&self, user_id: Uuid) -> Result<Option<User>, DomainError> {
        let row = sqlx::query("SELECT id, email, created_at FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(row.map(|r| User {
            id: r.get("id"),
            email: r.get("email"),
            created_at: r.get("created_at"),
        }))
    }

    async fn create_session(&self, session: Session) -> Result<(), DomainError> {
        sqlx::query("INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)")
            .bind(&session.token)
            .bind(session.user_id)
            .bind(session.expires_at)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(())
    }

    async fn get_session(
        &self,
        token: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<Session>, DomainError> {
        let row = sqlx::query(
            r#"SELECT s.token, s.user_id, u.email, s.expires_at
               FROM sessions s
               INNER JOIN users u ON u.id = s.user_id
               WHERE s.token = $1 AND s.expires_at >= $2"#,
        )
        .bind(token)
        .bind(now)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        Ok(row.map(|r| Session {
            token: r.get("token"),
            user_id: r.get("user_id"),
            email: r.get("email"),
            expires_at: r.get("expires_at"),
        }))
    }

    async fn delete_session(&self, token: &str) -> Result<(), DomainError> {
        sqlx::query("DELETE FROM sessions WHERE token = $1")
            .bind(token)
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(())
    }
}

#[async_trait]
impl SalesRepository for PostgresStore {
    async fn list_sales(&self) -> Result<Vec<SaleEvent>, DomainError> {
        let rows = sqlx::query("SELECT * FROM sales_events")
            .fetch_all(&self.pool)
            .await
            .map_err(db_err)?;
        let mut events = Vec::with_capacity(rows.len());
        for r in rows {
            let sites_val: serde_json::Value = r.get("sites");
            let sites: Vec<String> = serde_json::from_value(sites_val).unwrap_or_default();
            events.push(SaleEvent {
                id: r.get("id"),
                name_en: r.get("name_en"),
                name_hi: r.get("name_hi"),
                sites,
                start_month: r.get::<i32, _>("start_month") as u32,
                start_day: r.get::<i32, _>("start_day") as u32,
                end_month: r.get::<i32, _>("end_month") as u32,
                end_day: r.get::<i32, _>("end_day") as u32,
                year_override: r.get("year_override"),
                notes_en: r.get("notes_en"),
                notes_hi: r.get("notes_hi"),
            });
        }
        Ok(events)
    }
}
