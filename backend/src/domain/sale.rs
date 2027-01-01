use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

/// Configurable major shopping sale entry stored in config or database.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SaleEvent {
    pub id: String,
    pub name_en: String,
    pub name_hi: String,
    /// Site IDs like ["amazon_in", "flipkart"], or ["*"] for all sites.
    pub sites: Vec<String>,
    pub start_month: u32,
    pub start_day: u32,
    pub end_month: u32,
    pub end_day: u32,
    /// Optional fixed year when a festival sale date is updated for a specific year.
    pub year_override: Option<i32>,
    pub notes_en: String,
    pub notes_hi: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SaleTimingStatus {
    ActiveNow,
    Upcoming { days_until_start: i64 },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SaleHint {
    pub event: SaleEvent,
    pub status: SaleTimingStatus,
    pub expected_start: NaiveDate,
    pub expected_end: NaiveDate,
}

/// Finds active or upcoming sales within `window_days`, handling year-end wraparound.
pub fn find_relevant_sales(
    events: &[SaleEvent],
    site_filter: Option<&str>,
    today: NaiveDate,
    window_days: i64,
) -> Vec<SaleHint> {
    let mut hints = Vec::new();
    let current_year = chrono::Datelike::year(&today);

    for ev in events {
        if let Some(site) = site_filter {
            let applies = ev.sites.iter().any(|s| s == "*" || s == site);
            if !applies {
                continue;
            }
        }

        let years_to_check: Vec<i32> = match ev.year_override {
            Some(y) => vec![y],
            None => vec![current_year, current_year + 1],
        };

        for year in years_to_check {
            let Some(start) = NaiveDate::from_ymd_opt(year, ev.start_month, ev.start_day) else {
                continue;
            };
            let end_year = if ev.end_month < ev.start_month {
                year + 1
            } else {
                year
            };
            let Some(end) = NaiveDate::from_ymd_opt(end_year, ev.end_month, ev.end_day) else {
                continue;
            };

            if today >= start && today <= end {
                hints.push(SaleHint {
                    event: ev.clone(),
                    status: SaleTimingStatus::ActiveNow,
                    expected_start: start,
                    expected_end: end,
                });
                break;
            }

            let days_until = (start - today).num_days();
            if days_until > 0 && days_until <= window_days {
                hints.push(SaleHint {
                    event: ev.clone(),
                    status: SaleTimingStatus::Upcoming {
                        days_until_start: days_until,
                    },
                    expected_start: start,
                    expected_end: end,
                });
                break;
            }
        }
    }

    hints.sort_by_key(|h| h.expected_start);
    hints
}
