pub mod console;
pub mod resend;

use crate::domain::ports::PriceAlertEmail;
use crate::infrastructure::amazon_affiliate_url;

pub fn format_inr(paise: i64) -> String {
    let rupees = (paise + 50) / 100;
    format!("₹{rupees}")
}

pub fn build_alert_text(alert: &PriceAlertEmail) -> (String, String) {
    let current = format_inr(alert.current_price_paise);
    let subject = format!("Price Drop Alert: {} is now {}", alert.product_title, current);

    let sale_note = if alert.upcoming_sales.is_empty() {
        String::new()
    } else {
        let names: Vec<String> = alert
            .upcoming_sales
            .iter()
            .map(|h| {
                format!(
                    "- {} ({} to {})",
                    h.event.name_en, h.expected_start, h.expected_end
                )
            })
            .collect();
        format!(
            "\n\nUpcoming Sale Tip (Sale aane wali hai):\n{}\nWaiting for the sale could drop the price even further.\n",
            names.join("\n")
        )
    };

    let ref_line = alert
        .reference_price_paise
        .map(|p| format!("Target/Reference: {}\n", format_inr(p)))
        .unwrap_or_default();

    let outbound_url = amazon_affiliate_url(&alert.product_url);
    let body = format!(
        "Good news!\n\nProduct: {}\nSite: {}\nCurrent Price: {}\n{}\nLink: {}{}\n\nHappy saving!\nSahiDaam Price Tracker",
        alert.product_title, alert.site_name, current, ref_line, outbound_url, sale_note
    );
    (subject, body)
}
