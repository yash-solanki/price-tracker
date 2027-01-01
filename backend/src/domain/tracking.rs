use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::product::PricePoint;

/// Alert condition chosen by the user for a tracked product.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TargetMode {
    ExactPrice,
    BelowThreeMonthLowest,
    BelowSixMonthLowest,
}

impl TargetMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ExactPrice => "exact_price",
            Self::BelowThreeMonthLowest => "below_three_month_lowest",
            Self::BelowSixMonthLowest => "below_six_month_lowest",
        }
    }

    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "exact_price" => Some(Self::ExactPrice),
            "below_three_month_lowest" => Some(Self::BelowThreeMonthLowest),
            "below_six_month_lowest" => Some(Self::BelowSixMonthLowest),
            _ => None,
        }
    }
}

/// User subscription watching a product for a price drop.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackedItem {
    pub id: Uuid,
    pub user_id: Uuid,
    pub product_id: Uuid,
    pub target_mode: TargetMode,
    pub target_price_paise: Option<i64>,
    pub paused: bool,
    /// Prevents duplicate emails while price stays below the target threshold.
    pub alert_armed: bool,
    pub last_alerted_at: Option<DateTime<Utc>>,
    pub last_alerted_price_paise: Option<i64>,
    pub created_at: DateTime<Utc>,
}

/// Result of checking a newly observed price against a user's target rule.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TargetEvaluation {
    pub should_notify: bool,
    pub next_alert_armed: bool,
    pub reference_price_paise: Option<i64>,
}

/// Evaluates whether a newly fetched price triggers a one-time alert or re-arms the tracker.
pub fn evaluate_target(
    track: &TrackedItem,
    new_price_paise: i64,
    prior_history: &[PricePoint],
    now: DateTime<Utc>,
) -> TargetEvaluation {
    if track.paused {
        return TargetEvaluation {
            should_notify: false,
            next_alert_armed: track.alert_armed,
            reference_price_paise: track.target_price_paise,
        };
    }

    match track.target_mode {
        TargetMode::ExactPrice => {
            let Some(target) = track.target_price_paise else {
                return TargetEvaluation {
                    should_notify: false,
                    next_alert_armed: track.alert_armed,
                    reference_price_paise: None,
                };
            };
            if new_price_paise <= target {
                TargetEvaluation {
                    should_notify: track.alert_armed,
                    next_alert_armed: false,
                    reference_price_paise: Some(target),
                }
            } else {
                // Re-arm automatically once price climbs back above the user's target.
                TargetEvaluation {
                    should_notify: false,
                    next_alert_armed: true,
                    reference_price_paise: Some(target),
                }
            }
        }
        TargetMode::BelowThreeMonthLowest | TargetMode::BelowSixMonthLowest => {
            let days = match track.target_mode {
                TargetMode::BelowThreeMonthLowest => 90,
                TargetMode::BelowSixMonthLowest => 180,
                TargetMode::ExactPrice => unreachable!(),
            };
            let cutoff = now - Duration::days(days);
            let prior_lowest = prior_history
                .iter()
                .filter(|p| p.recorded_at >= cutoff)
                .map(|p| p.price_paise)
                .min();

            let Some(lowest) = prior_lowest else {
                // Wait for at least one prior baseline point before claiming a new low.
                return TargetEvaluation {
                    should_notify: false,
                    next_alert_armed: true,
                    reference_price_paise: None,
                };
            };

            if new_price_paise < lowest {
                TargetEvaluation {
                    should_notify: track.alert_armed,
                    next_alert_armed: false,
                    reference_price_paise: Some(lowest),
                }
            } else {
                let should_rearm = match track.last_alerted_price_paise {
                    Some(prev_alert_price) => new_price_paise > prev_alert_price,
                    None => true,
                };
                TargetEvaluation {
                    should_notify: false,
                    next_alert_armed: track.alert_armed || should_rearm,
                    reference_price_paise: Some(lowest),
                }
            }
        }
    }
}
