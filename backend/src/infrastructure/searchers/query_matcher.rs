use std::collections::HashSet;

#[derive(Debug, Clone)]
pub struct SearchCandidate {
    pub title: String,
    pub price_paise: i64,
    pub url: String,
    pub image_url: Option<String>,
    pub in_stock: bool,
    /// Optional extra text (e.g. Nutrabay variant_slug) containing pack weight/flavor.
    pub extra_match_text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnitKind {
    Grams,
    Milliliters,
    Gigabytes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NormalizedUnit {
    pub value: u64,
    pub kind: UnitKind,
}

const STOPWORDS: &[&str] = &[
    "buy", "online", "india", "for", "with", "and", "the", "best", "active", "noise",
    "cancelling", "wireless", "bluetooth", "over", "ear", "clear", "calling", "battery",
    "life", "hours", "vegetarian", "pack", "new", "original", "price", "in", "of", "on",
    "to", "from", "at", "by", "or",
];

/// Expands well-known product shorthand (such as "ON" -> "Optimum Nutrition") before searching/matching.
pub fn expand_query_shorthand(text: &str) -> String {
    let lower_all = text.to_ascii_lowercase();
    let is_nutrition_context = [
        "whey", "protein", "creatine", "bcaa", "eaa", "casein", "isolate", "gold", "standard",
        "gainer", "amino", "glutamine",
    ]
    .iter()
    .any(|kw| lower_all.contains(kw));

    let mut out = Vec::new();
    for token in text.split_whitespace() {
        let bare = token.trim_matches(|c: char| !c.is_alphanumeric());
        if bare == "ON" || (bare.eq_ignore_ascii_case("on") && is_nutrition_context) {
            out.push("Optimum".to_string());
            out.push("Nutrition".to_string());
        } else {
            out.push(token.to_string());
        }
    }
    out.join(" ")
}

/// Condenses noisy marketplace titles into a clean brand + model + pack-size search query.
pub fn build_search_query(title: &str) -> String {
    let expanded = expand_query_shorthand(title);
    let cleaned: String = expanded
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '.' || c.is_whitespace() {
                c
            } else {
                ' '
            }
        })
        .collect();

    let mut words = Vec::new();
    for raw in cleaned.split_whitespace() {
        let lower = raw.to_ascii_lowercase();
        if STOPWORDS.contains(&lower.as_str()) {
            continue;
        }
        words.push(raw.to_string());
        if words.len() >= 7 {
            break;
        }
    }

    if words.is_empty() {
        title.split_whitespace().take(5).collect::<Vec<_>>().join(" ")
    } else {
        words.join(" ")
    }
}

/// Extracts normalized pack weights/capacities (kg/g/lb, l/ml, gb/tb) to avoid mismatching 1 lb vs 4 kg tubs.
pub fn extract_units(text: &str) -> Vec<NormalizedUnit> {
    let normalized = text
        .to_ascii_lowercase()
        .replace('-', " ")
        .replace('_', " ");
    let tokens: Vec<&str> = normalized.split_whitespace().collect();
    let mut out = Vec::new();

    for i in 0..tokens.len() {
        let tok = tokens[i].trim_matches(|c: char| !c.is_alphanumeric() && c != '.');
        // Split inline unit like "907g", "4kg", "128gb", "2lb"
        if let Some((num_part, unit_part)) = split_num_unit(tok) {
            if let Some(u) = to_unit(num_part, unit_part) {
                out.push(u);
                continue;
            }
        }
        // Or two-token "4 kg", "2 lb", "128 gb"
        if i + 1 < tokens.len() {
            if let Ok(num) = tok.parse::<f64>() {
                let next = tokens[i + 1].trim_matches(|c: char| !c.is_alphabetic());
                if let Some(u) = to_unit(num, next) {
                    out.push(u);
                }
            }
        }
    }
    out
}

fn split_num_unit(tok: &str) -> Option<(f64, &str)> {
    let split_idx = tok.find(|c: char| !c.is_ascii_digit() && c != '.')?;
    if split_idx == 0 {
        return None;
    }
    let num: f64 = tok[..split_idx].parse().ok()?;
    let unit = &tok[split_idx..];
    (!unit.is_empty()).then_some((num, unit))
}

fn to_unit(num: f64, unit: &str) -> Option<NormalizedUnit> {
    if num <= 0.0 {
        return None;
    }
    match unit {
        "g" | "gm" | "gms" | "gram" | "grams" => Some(NormalizedUnit {
            value: num.round() as u64,
            kind: UnitKind::Grams,
        }),
        "kg" | "kgs" => Some(NormalizedUnit {
            value: (num * 1000.0).round() as u64,
            kind: UnitKind::Grams,
        }),
        "lb" | "lbs" => Some(NormalizedUnit {
            value: (num * 453.6).round() as u64,
            kind: UnitKind::Grams,
        }),
        "ml" => Some(NormalizedUnit {
            value: num.round() as u64,
            kind: UnitKind::Milliliters,
        }),
        "l" | "ltr" | "litre" | "litres" | "liter" | "liters" => Some(NormalizedUnit {
            value: (num * 1000.0).round() as u64,
            kind: UnitKind::Milliliters,
        }),
        "gb" => Some(NormalizedUnit {
            value: num.round() as u64,
            kind: UnitKind::Gigabytes,
        }),
        "tb" => Some(NormalizedUnit {
            value: (num * 1024.0).round() as u64,
            kind: UnitKind::Gigabytes,
        }),
        _ => None,
    }
}

fn meaningful_tokens(text: &str) -> HashSet<String> {
    text.to_ascii_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.len() >= 2 && !STOPWORDS.contains(t))
        .map(|s| s.to_string())
        .collect()
}

/// Picks the highest-scoring compatible product match and rejects wrong pack sizes or unrelated items.
pub fn pick_best_candidate(
    target_title: &str,
    candidates: Vec<SearchCandidate>,
) -> Option<SearchCandidate> {
    let normalized_target = expand_query_shorthand(target_title);
    let target_tokens = meaningful_tokens(&normalized_target);
    if target_tokens.is_empty() {
        return None;
    }
    let raw_token_count = target_tokens.len();
    let target_units = extract_units(&normalized_target);

    let mut best: Option<(i32, SearchCandidate)> = None;
    for cand in candidates {
        if cand.price_paise <= 0 {
            continue;
        }
        let cand_text = format!("{} {}", cand.title, cand.extra_match_text);
        let cand_tokens = meaningful_tokens(&cand_text);
        let overlap = target_tokens.intersection(&cand_tokens).count() as i32;

        let min_required = match raw_token_count {
            1 => 1,
            2 | 3 => 2,
            _ => 3,
        };
        if overlap < min_required {
            continue;
        }

        let mut score = overlap * 20;
        let cand_units = extract_units(&cand_text);
        if !target_units.is_empty() && !cand_units.is_empty() {
            let compatible = target_units.iter().any(|tu| {
                cand_units.iter().any(|cu| {
                    if tu.kind != cu.kind {
                        return false;
                    }
                    let hi = tu.value.max(cu.value) as f64;
                    let lo = tu.value.min(cu.value) as f64;
                    (hi - lo) / hi <= 0.20
                })
            });
            if compatible {
                score += 45;
            } else {
                // Reject clearly mismatched pack size (e.g. 907g vs 4kg tub).
                continue;
            }
        }

        if cand.in_stock {
            score += 5;
        }

        let replace = match &best {
            None => true,
            Some((best_score, best_cand)) => {
                score > *best_score || (score == *best_score && cand.price_paise < best_cand.price_paise)
            }
        };
        if replace {
            best = Some((score, cand));
        }
    }

    best.map(|(_, c)| c)
}
