use scraper::{Html, Selector};
use serde_json::Value;

/// Converts rupee strings like "₹22,490.50" or "23499" into exact paise without float drift.
pub fn parse_rupees_to_paise(raw: &str) -> Option<i64> {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    if cleaned.is_empty() {
        return None;
    }

    let mut parts = cleaned.split('.');
    let whole_str = parts.next()?;
    let frac_str = parts.next();
    if parts.next().is_some() || whole_str.is_empty() {
        return None;
    }

    let whole: i64 = whole_str.parse().ok()?;
    let paise: i64 = match frac_str {
        None | Some("") => 0,
        Some(f) => {
            let two_digits = if f.len() == 1 {
                format!("{f}0")
            } else {
                f[..2].to_string()
            };
            two_digits.parse().ok()?
        }
    };

    let total = whole.checked_mul(100)?.checked_add(paise)?;
    (total > 0).then_some(total)
}

/// Parses a JSON value (string or number) representing rupees into paise.
pub fn json_price_to_paise(val: &Value) -> Option<i64> {
    match val {
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                (i > 0).then(|| i.saturating_mul(100))
            } else if let Some(f) = n.as_f64() {
                parse_rupees_to_paise(&format!("{f:.2}"))
            } else {
                None
            }
        }
        Value::String(s) => parse_rupees_to_paise(s),
        _ => None,
    }
}

/// Extracts all JSON-LD blocks, tolerating Croma's occasional trailing extra closing brace.
pub fn extract_json_ld_blocks(doc: &Html) -> Vec<Value> {
    let Ok(sel) = Selector::parse(r#"script[type="application/ld+json"]"#) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for el in doc.select(&sel) {
        let raw = el.text().collect::<String>();
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
            out.push(val);
        } else if let Some(stripped) = trimmed.strip_suffix('}') {
            if let Ok(val) = serde_json::from_str::<Value>(stripped.trim()) {
                out.push(val);
            }
        }
    }
    out
}

/// Finds the first schema.org Product object inside JSON-LD blocks (arrays, graphs, or objects).
pub fn find_json_ld_product(blocks: &[Value]) -> Option<&Value> {
    for block in blocks {
        if let Some(found) = find_product_recursive(block) {
            return Some(found);
        }
    }
    None
}

fn find_product_recursive(val: &Value) -> Option<&Value> {
    match val {
        Value::Object(map) => {
            if is_product_type(map.get("@type")) {
                return Some(val);
            }
            if let Some(graph) = map.get("@graph") {
                return find_product_recursive(graph);
            }
            None
        }
        Value::Array(arr) => arr.iter().find_map(find_product_recursive),
        _ => None,
    }
}

fn is_product_type(t: Option<&Value>) -> bool {
    const TYPES: &[&str] = &[
        "Product",
        "ProductGroup",
        "IndividualProduct",
        "Motorcycle",
        "Vehicle",
        "Car",
    ];
    match t {
        Some(Value::String(s)) => TYPES.contains(&s.as_str()),
        Some(Value::Array(arr)) => arr
            .iter()
            .any(|v| v.as_str().is_some_and(|s| TYPES.contains(&s))),
        _ => false,
    }
}

pub fn extract_meta_content(doc: &Html, key: &str) -> Option<String> {
    let selectors = [
        format!(r#"meta[property="{key}"]"#),
        format!(r#"meta[name="{key}"]"#),
    ];
    for s in selectors {
        if let Ok(sel) = Selector::parse(&s) {
            if let Some(el) = doc.select(&sel).next() {
                if let Some(c) = el.value().attr("content") {
                    let trimmed = c.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn extract_itemprop_value(doc: &Html, prop: &str) -> Option<String> {
    let sel = Selector::parse(&format!(r#"[itemprop="{prop}"]"#)).ok()?;
    let el = doc.select(&sel).next()?;
    if let Some(c) = el.value().attr("content").filter(|s| !s.trim().is_empty()) {
        return Some(c.trim().to_string());
    }
    let txt = el.text().collect::<String>().trim().to_string();
    (!txt.is_empty()).then_some(txt)
}

pub fn extract_next_data(doc: &Html) -> Option<Value> {
    let sel = Selector::parse(r#"script#__NEXT_DATA__"#).ok()?;
    let el = doc.select(&sel).next()?;
    let raw = el.text().collect::<String>();
    serde_json::from_str(raw.trim()).ok()
}

pub fn extract_json_ld_image(product: &Value) -> Option<String> {
    match product.get("image") {
        Some(Value::String(s)) => Some(s.trim().to_string()),
        Some(Value::Array(arr)) => arr
            .iter()
            .find_map(|v| v.as_str().map(|s| s.trim().to_string())),
        Some(Value::Object(obj)) => obj
            .get("url")
            .and_then(|u| u.as_str())
            .map(|s| s.trim().to_string()),
        _ => None,
    }
}

pub fn extract_json_ld_offer(product: &Value) -> Option<&Value> {
    match product.get("offers") {
        Some(Value::Array(arr)) => arr.first(),
        Some(obj @ Value::Object(_)) => Some(obj),
        _ => None,
    }
}

pub fn extract_offer_price_paise(offer: &Value) -> Option<i64> {
    offer
        .get("price")
        .or_else(|| offer.get("lowPrice"))
        .or_else(|| offer.pointer("/priceSpecification/price"))
        .and_then(json_price_to_paise)
}
