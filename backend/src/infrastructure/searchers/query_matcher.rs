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

/// Extracts normalized pack weights/capacities (kg/g/lb, l/ml, gb/tb) including dotless slug forms (227kg -> 2.27 kg).
pub fn extract_units(text: &str) -> Vec<NormalizedUnit> {
    let normalized = text
        .to_ascii_lowercase()
        .replace('-', " ")
        .replace('_', " ");
    let tokens: Vec<&str> = normalized.split_whitespace().collect();
    let mut out = Vec::new();

    for i in 0..tokens.len() {
        let tok = tokens[i].trim_matches(|c: char| !c.is_alphanumeric() && c != '.');
        // Split inline unit like "907g", "4kg", "128gb", "2lb", or Nutrabay slug "227kg"/"17kg".
        if let Some((num_part, unit_part)) = split_num_unit(tok) {
            let fixed = normalize_slug_decimal(tok, num_part, unit_part);
            if let Some(u) = to_unit(fixed, unit_part) {
                out.push(u);
                continue;
            }
        }
        // Or two-token "4 kg", "2 lb", "128 gb", or slug "09 kg".
        if i + 1 < tokens.len() {
            if let Ok(num) = tok.parse::<f64>() {
                let next = tokens[i + 1].trim_matches(|c: char| !c.is_alphabetic());
                let fixed = normalize_slug_decimal(tok, num, next);
                if let Some(u) = to_unit(fixed, next) {
                    out.push(u);
                }
            }
        }
    }
    out
}

fn normalize_slug_decimal(raw_tok: &str, num: f64, unit: &str) -> f64 {
    if !matches!(unit, "kg" | "kgs") || raw_tok.contains('.') {
        return num;
    }
    // Nutrabay slugs drop dots: "09 kg" -> 0.9 kg, "17kg" -> 1.7 kg, "227kg" -> 2.27 kg.
    if raw_tok.starts_with('0') && num > 0.0 && num < 10.0 {
        return num / 10.0;
    }
    if num >= 100.0 && num <= 999.0 {
        return num / 100.0;
    }
    if num >= 11.0 && num <= 49.0 && !matches!(num as u64, 15 | 20 | 25 | 30 | 40) {
        return num / 10.0;
    }
    num
}

#[derive(Debug, Clone)]
pub struct PackRateInfo {
    pub quantity_label: String,
    pub unit_value: i64,
    pub unit_kind: String,
    pub rate_per_unit_paise: i64,
    pub rate_unit_label: String,
}

/// Computes user-facing size label (e.g., "907 g", "2.27 kg") and per-kg / per-L rate in paise.
pub fn compute_pack_rate(text: &str, price_paise: i64) -> Option<PackRateInfo> {
    if price_paise <= 0 {
        return None;
    }
    let units = extract_units(text);
    let unit = units
        .into_iter()
        .find(|u| matches!(u.kind, UnitKind::Grams | UnitKind::Milliliters))?;
    if unit.value == 0 {
        return None;
    }
    let (unit_kind, rate_unit_label, quantity_label) = match unit.kind {
        UnitKind::Grams => {
            let lbl = if unit.value >= 1000 && unit.value % 1000 == 0 {
                format!("{} kg", unit.value / 1000)
            } else if unit.value >= 1000 {
                format!("{:.2} kg", unit.value as f64 / 1000.0)
            } else {
                format!("{} g", unit.value)
            };
            ("g".to_string(), "kg".to_string(), lbl)
        }
        UnitKind::Milliliters => {
            let lbl = if unit.value >= 1000 && unit.value % 1000 == 0 {
                format!("{} L", unit.value / 1000)
            } else if unit.value >= 1000 {
                format!("{:.2} L", unit.value as f64 / 1000.0)
            } else {
                format!("{} ml", unit.value)
            };
            ("ml".to_string(), "L".to_string(), lbl)
        }
        UnitKind::Gigabytes => return None,
    };
    let rate_per_unit_paise = ((price_paise as i128 * 1000) / unit.value as i128) as i64;
    Some(PackRateInfo {
        quantity_label,
        unit_value: unit.value as i64,
        unit_kind,
        rate_per_unit_paise,
        rate_unit_label,
    })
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

const BRAND_TOKENS: &[&str] = &[
    "optimum", "muscleblaze", "myprotein", "isopure", "dymatize", "asitis", "nakpro",
    "avvatar", "apple", "samsung", "sony", "oneplus", "philips", "bajaj", "prestige",
    "nike", "adidas", "puma", "jbl", "bose", "sennheiser", "dell", "hp", "lenovo", "asus",
];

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
    let required_brands: Vec<String> = BRAND_TOKENS
        .iter()
        .filter(|b| target_tokens.contains(**b))
        .map(|b| (*b).to_string())
        .collect();
    let raw_token_count = target_tokens.len();
    let target_units = extract_units(&normalized_target);
    let target_lower = normalized_target.to_ascii_lowercase();
    let wants_sachet = target_lower.contains("sachet") || target_lower.contains("sample");
    let wants_combo = target_lower.contains("combo")
        || target_lower.contains("creatine")
        || target_lower.contains("shaker");

    let mut best: Option<(i32, SearchCandidate)> = None;
    for cand in candidates {
        if cand.price_paise <= 0 {
            continue;
        }
        let cand_text = format!("{} {}", cand.title, cand.extra_match_text);
        let cand_lower = cand_text.to_ascii_lowercase();
        let cand_tokens_list: Vec<&str> = cand_lower
            .split(|c: char| !c.is_alphanumeric())
            .filter(|t| !t.is_empty())
            .collect();
        if !wants_sachet
            && cand_tokens_list
                .iter()
                .any(|t| matches!(*t, "sachet" | "sachets" | "sample" | "samples"))
        {
            continue;
        }

        let cand_tokens = meaningful_tokens(&cand_text);
        if !required_brands.iter().all(|b| cand_tokens.contains(b)) {
            continue;
        }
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
        if !wants_combo
            && (cand_lower.contains("combo")
                || cand_lower.contains("with micronised creatine")
                || cand_lower.contains("with creatine")
                || cand_lower.contains("shaker"))
        {
            score -= 35;
        }

        let cand_units = extract_units(&cand_text);
        if !target_units.is_empty() {
            let needs_explicit_unit = target_units.iter().any(|tu| tu.value >= 500);
            if cand_units.is_empty() {
                if needs_explicit_unit {
                    continue;
                }
            } else {
                let compatible = target_units.iter().any(|tu| {
                    cand_units.iter().any(|cu| {
                        if tu.kind != cu.kind {
                            return false;
                        }
                        let hi = tu.value.max(cu.value) as f64;
                        let lo = tu.value.min(cu.value) as f64;
                        (hi - lo) / hi <= 0.25
                    })
                });
                if compatible {
                    score += 45;
                } else {
                    // Reject clearly mismatched pack size (e.g. 907g vs 4kg tub).
                    continue;
                }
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
