pub mod email;
pub mod http_client;
pub mod parsers;
pub mod persistence;
pub mod sales_config;
pub mod searchers;

use url::Url;

pub const AMAZON_AFFILIATE_TAG: &str = "sahidaam21-21";

/// Appends SahiDaam's Amazon Associates tag to outbound Amazon.in links cleanly.
pub fn amazon_affiliate_url(raw_url: &str) -> String {
    let Ok(mut parsed) = Url::parse(raw_url) else {
        return raw_url.to_string();
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return raw_url.to_string();
    }
    let Some(host) = parsed.host_str() else {
        return raw_url.to_string();
    };
    let lower = host.to_ascii_lowercase();
    if lower != "amazon.in" && !lower.ends_with(".amazon.in") {
        return raw_url.to_string();
    }

    let kept_pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .filter(|(k, _)| k != "tag")
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();

    {
        let mut pairs = parsed.query_pairs_mut();
        pairs.clear();
        for (k, v) in kept_pairs {
            pairs.append_pair(&k, &v);
        }
        pairs.append_pair("tag", AMAZON_AFFILIATE_TAG);
    }

    parsed.to_string()
}
