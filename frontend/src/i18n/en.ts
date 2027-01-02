export type Lang = "en" | "hi";

export const en = {
  brandName: "SahiDaam",
  brandTagline: "Asli daam pehchano. Buy at the real low.",
  navHome: "Check Price",
  navGrocery: "Grocery Compare",
  navMyTracks: "Watchlist",
  navSales: "Sale Calendar",
  navSignIn: "Sign In",
  navSignOut: "Sign Out",
  langToggleLabel: "हिन्दी",
  themeToggleDark: "Dark mode",
  themeToggleLight: "Light mode",

  heroBadge: "Free • India • Zero-Spam Alerts",
  heroTitle: "Search any product or paste a link. Find the real lowest price.",
  heroSubtitle:
    "Type a product name (like ON whey protein, iPhone 15) or paste any store link. We compare prices across Amazon.in, Flipkart, HealthKart, Nutrabay & Croma automatically.",
  urlPlaceholder: "Type product name (e.g. ON whey protein) or paste any store link...",
  inspectBtn: "Compare Prices",
  inspectingBtn: "Searching stores...",
  supportedSitesLabel: "Popular stores + any link:",

  loadingTitle: "Fetching verified live price...",
  loadingSubtitle: "Checking store page and calculating 90-day average & sale calendar.",

  examplesTitle: "Try a live example",
  examplesSub: "Click any product below to check its live price, discount verdict, and store comparison.",
  exampleAction: "Check live price",
  exampleProteinCat: "Protein",
  exampleProteinTitle: "ON Gold Standard Whey (4 Kg)",
  exampleProteinMeta: "Amazon.in • Multi-store compare",
  examplePhoneCat: "Phone",
  examplePhoneTitle: "Samsung Galaxy S26 Ultra 5G",
  examplePhoneMeta: "Croma • Flagship smartphone",
  exampleMixerCat: "Mixer",
  exampleMixerTitle: "Philips 750W 3-Jar Mixer Grinder",
  exampleMixerMeta: "Croma • Home & kitchen",

  emptyHomeTitle: "Ready to verify your next purchase",
  emptyHomeSub:
    "Paste any link above to inspect the live price, see whether a discount is real or inflated, and set a target alert.",
  emptyStep1Title: "1. Paste Any Link",
  emptyStep1Desc: "Works across phones, protein, appliances, bikes & more.",
  emptyStep2Title: "2. Spot Fake Sales",
  emptyStep2Desc: "Compare current price against the 90-day average.",
  emptyStep3Title: "3. Get One Alert",
  emptyStep3Desc: "Email alert when target or 3/6-month low hits.",

  errInvalidUrl: "Please enter a valid product link starting with https://",
  errUnsupportedSite:
    "This store is not supported yet. Try Amazon.in, Flipkart, HealthKart, Nutrabay, or Croma.",
  errSiteBlocked:
    "{site} blocked this automated request right now. No wrong price was guessed — try again later or open the store link directly.",
  errOutOfStockTitle: "Currently Out of Stock",
  errOutOfStock: "This product is currently unavailable on {site}. No price was fabricated.",
  errParseError:
    "Could not extract a verified price from {site}. To avoid showing a wrong price, nothing was saved.",
  errGeneric: "Something went wrong while checking the product.",
  retryHintBtn: "Clear & try another link",

  currentPrice: "Current Price",
  avg90dLabel: "90-Day Avg",
  lowestAllTime: "All-Time Low",
  highestAllTime: "All-Time High",
  lowest3m: "3-Month Low",
  lowest6m: "6-Month Low",
  inStock: "In Stock",
  outOfStock: "Out of Stock",
  openStore: "Open on {site}",
  notEnoughData: "Need at least 2 price checks to plot history trend",
  priceHistoryTitle: "Price History",
  priceHistorySub: "Twice-daily checks build your verified 3-month and 6-month baseline.",
  targetLineLabel: "Target",
  pointsLabel: "{count} checks",

  verdictRealTitle: "Real Discount — {pct}% below 90-day average",
  verdictRealSub: "Genuinely cheaper than its 90-day average ({avg}). Good time to buy or track.",
  verdictFakeTitle: "Fake Sale Warning — price was inflated before this offer",
  verdictFakeWithPctTitle: "Fake Sale Warning — {pct}% above 90-day average",
  verdictFakeSub: "Recent price spiked above its 90-day baseline ({avg}). Avoid rushing!",
  verdictFairTitle: "Normal Price — near its 90-day average",
  verdictFairSub: "Currently trading close to the 90-day average ({avg}). Set a drop target below.",
  verdictBaselineTitle: "Baseline Started — tracking from today",
  verdictBaselineSub: "We need 2+ checks to confirm Real vs Fake discount. Twice-daily checks are automatic.",

  compareTitle: "Compare Across Stores",
  compareSubtitle: "Live prices sorted from lowest to highest across Indian stores.",
  compareLoading: "Checking prices across stores...",
  compareBestBanner: "Lowest price: {price} on {site} — Save up to {savings}",
  compareBestRateBanner: "Best value: {rate}/{unit} on {site} ({size}) — compared per {unit} across pack sizes",
  compareCheapestBadge: "Cheapest",
  compareBestRateBadge: "Best per {unit}",
  compareSizeLabel: "Size: {size}",
  compareRateLabel: "{rate}/{unit}",
  compareSaveBadge: "Save {amount}",
  compareHigherBadge: "+{amount} higher",
  compareSamePrice: "Same price",
  compareUnavailableHint: "Price not available",
  compareOpenOfferBtn: "View Product",
  nameSearchTitle: "Live Prices Across Stores for \"{query}\"",
  nameSearchSubtitle: "Sorted by lowest price first. Unavailable or blocked stores show honestly.",
  nameSearchNewHint: "Want price history & drop alerts? Paste any product URL above.",

  variantsTitle: "Available Variants",
  variantsCount: "{count} options",
  variantSelectedBadge: "Selected",
  variantsShowAll: "Show all {count} variants",
  variantsShowLess: "Show fewer variants",
  variantClickHint: "Tap any variant to check its live price & track it.",
  targetCardTitle: "Set Price Drop Alert",
  targetModeExact: "Exact Target Price (₹)",
  targetMode3m: "Below 3-Month Lowest",
  targetMode6m: "Below 6-Month Lowest",
  targetInputPlaceholder: "e.g. 1999",
  targetHint3m: "Alerts when price drops below the 3-month low ({price})",
  targetHint6m: "Alerts when price drops below the 6-month low ({price})",
  targetHintNoBaseline: "Starts building history now; alerts as soon as it beats the tracked low.",
  saveAlertBtn: "Track & Notify Me",
  savingAlertBtn: "Saving...",
  alertSavedMsg: "Alert active! You will receive one email when the target hits.",
  loginToTrackPrompt: "Sign in with your email to save this alert.",

  saleBannerHeadline: "Sale aa rahi hai — waiting may save you more!",
  saleActiveHeadline: "Major sale live right now — compare before buying!",
  saleDaysLeft: "Starts in {days} days",
  saleWindowLabel: "{start} to {end}",
  saleCalendarTitle: "Indian Sale Calendar",
  saleCalendarSub: "Plan big purchases around major annual sales. Easy to update anytime.",
  saleAllSites: "All major stores",
  noUpcomingSales: "No major sale scheduled in the next 3 weeks.",

  watchlistTitle: "My Tracked Products",
  watchlistSub: "Checked automatically twice daily. One-time email alert per drop.",
  watchlistLoading: "Loading your watchlist...",
  watchlistEmptyTitle: "Your watchlist is empty",
  watchlistEmptySub: "Paste a product link above to inspect its live price and set a target.",
  watchlistGoInspectBtn: "Check a Product Link",
  watchlistLoginTitle: "Sign in to view your watchlist",
  watchlistLoginSub: "Use your email to receive price-drop alerts and manage tracked items.",
  pauseBtn: "Pause",
  resumeBtn: "Resume",
  deleteBtn: "Delete",
  pausedBadge: "Paused",
  activeBadge: "Watching",
  alertSentBadge: "Alert sent",
  targetLabelExact: "Target: {price}",
  targetLabel3m: "Below 3M low",
  targetLabel6m: "Below 6M low",
  lastErrorLabel: "Last check note: {err}",

  authTitle: "Sign in with Email",
  authSub: "No password needed. We send a 6-digit login code.",
  emailLabel: "Email address",
  emailPlaceholder: "you@example.com",
  sendOtpBtn: "Send Login Code",
  sendingOtpBtn: "Sending...",
  otpLabel: "6-digit code",
  otpPlaceholder: "123456",
  verifyOtpBtn: "Verify & Sign In",
  verifyingOtpBtn: "Verifying...",
  changeEmailBtn: "Use a different email",
  devOtpNotice: "Dev mode (no RESEND_API_KEY): your OTP is {code}",
  closeBtn: "Close",
  footerText: "SahiDaam • India's honest price tracker • Verified prices, zero fake discounts.",

  groceryBadge: "Grocery • Pincode Basket Compare",
  groceryTitle: "Compare your full grocery list across Indian stores",
  grocerySubtitle:
    "Live pincode check on DMart Ready, Spencer's, JioMart & Amazon.in Grocery — showing both pack price and per 100g/100ml rate plus delivery fees.",
  groceryPincodeLabel: "Delivery Pincode",
  groceryPincodePlaceholder: "e.g. 400001",
  groceryDmartModeLabel: "DMart Ready Mode",
  groceryDmartDelivery: "Home Delivery (₹49)",
  groceryDmartPickup: "Self Pickup (₹0)",
  groceryCompareBtn: "Compare Basket",
  groceryComparingBtn: "Checking {done}/{total} items...",
  groceryListTitle: "Your Grocery List",
  groceryCountBadge: "{count} / 20 items",
  groceryItemPlaceholder: "Search & add item (e.g. Paneer, Amul Butter, Rice)",
  groceryQtyPlaceholder: "Qty",
  groceryAddBtn: "Add",
  grocerySearchAddTerm: "Add search term: \"{term}\"",
  groceryTypedTermHint: "Custom search term",
  grocerySearchingSuggestions: "Searching live stores for \"{term}\"...",
  grocerySuggestionsHeading: "Live product matches at pincode {pin}",
  groceryNoSuggestions:
    "No live preview found — add \"{term}\" to search when comparing basket.",
  groceryPresetBtn: "Reset 10-item basket",
  groceryMaxItemsHint: "Up to 20 items supported per comparison.",
  groceryNeedOneItem: "Add at least 1 grocery item and a valid 6-digit pincode.",
  grocerySummaryTitle: "Estimated Basket Totals",
  groceryBestBadge: "Lowest Total",
  groceryMatchedCount: "{matched}/{total} items matched",
  grocerySubtotalLabel: "Items Subtotal",
  groceryDeliveryLabel: "Delivery Fee",
  groceryTotalLabel: "Estimated Total",
  groceryFreeDeliveryTag: "Free",
  groceryPickupTag: "Pickup ₹0",
  groceryFreeGapHint: "Add {amount} more for free delivery",
  groceryNotServiceable: "Not serviceable at pincode {pin}",
  groceryFeeNote:
    "Estimated fees shown (delivery thresholds & DMart ₹0 pickup vs ₹49 delivery included). Surge/rain fees and Prime/One memberships are excluded.",
  groceryUnitRateLabel: "Rate:",
  groceryPerUnit: "₹{price}/{unit}",
  groceryNotFound: "Not found",
  groceryBlocked: "Blocked",
  groceryAmazonFallbackLabel: "Amazon.in Grocery",
  groceryQuickCommerceTitle: "Check on 10-min apps:",
  groceryQuickCompareRow: "Quick apps:",

  footerAbout: "About",
  footerTerms: "Terms",
  footerPrivacy: "Privacy Policy",
  footerContact: "Contact",
  trustBackHome: "Back to SahiDaam",

  homeMetaTitle: "SahiDaam — Real Price Tracker & Fake Discount Detector for India",
  homeMetaDesc:
    "Check live prices across Indian stores, catch inflated sale discounts with 90-day history, set zero-spam price alerts, and compare pincode grocery baskets.",

  aboutMetaTitle: "About SahiDaam — Honest Price Tracking & Store Comparison",
  aboutMetaDesc:
    "Learn how SahiDaam verifies live prices across Indian stores, spots fake sale price hikes, compares grocery baskets, and handles limitations honestly.",
  aboutBadge: "About SahiDaam",
  aboutTitle: "Asli daam pehchano — built for honest Indian shopping",
  aboutIntro:
    "SahiDaam is an independent Indian price tracker and comparison tool designed to help shoppers see past inflated MRP tags and short-lived festive price spikes.",
  aboutWhyTitle: "Why we built SahiDaam",
  aboutWhyBody:
    "Online prices shift multiple times a day, and sale banners often show a large discount percentage over a recently raised price. Checking five websites manually or opening dozens of tabs on a phone wastes time. SahiDaam brings verified prices, 90-day baselines, and size-matched store comparisons into one fast screen in both English and Hindi.",
  aboutHowTitle: "How SahiDaam works",
  aboutFeature1Title: "Product Search & Link Check",
  aboutFeature1Body:
    "Type a product name or paste any product link to inspect live pricing and available variants (pack sizes, car trims, flavors) without leaving the page.",
  aboutFeature2Title: "Size-Matched Store Comparison",
  aboutFeature2Body:
    "We check prices across Amazon.in, Flipkart, HealthKart, Nutrabay, and Croma (and automotive portals for vehicles), matching equivalent pack weights and showing per-kg/per-L rates when sizes vary.",
  aboutFeature3Title: "Fake vs Real Discount Verdict",
  aboutFeature3Body:
    "Tracked links build 3-month and 6-month price charts via twice-daily checks so you can see whether an offer is genuinely below the 90-day average or priced up before a sale.",
  aboutFeature4Title: "Zero-Spam Email Drop Alerts",
  aboutFeature4Body:
    "Set an exact target price or alert below the 3-month or 6-month lowest price. We notify you once when the threshold is hit—never daily promotional spam.",
  aboutFeature5Title: "Pincode Grocery Basket Compare",
  aboutFeature5Body:
    "Enter your delivery pincode and build a 10–20 item grocery list to compare estimated basket totals across DMart Ready (including ₹0 self-pickup), Spencer's, JioMart, and Amazon.in Grocery with unit rates.",
  aboutLimitsTitle: "How prices are verified & our limitations",
  aboutLimitsBody1:
    "Every displayed price is extracted from live store pages or public catalog feeds at check time—SahiDaam never guesses, invents, or fills in fake prices.",
  aboutLimitsBody2:
    "If a store temporarily blocks automated checks or does not carry a matching size/variant, we state \"Price not available\" clearly. Merchant prices, delivery/surge fees, coupons, and stock change rapidly; always confirm the final payable price on the store's own checkout page.",

  termsMetaTitle: "Terms & Conditions — SahiDaam",
  termsMetaDesc:
    "Read the SahiDaam Terms & Conditions covering informational pricing disclaimers, affiliate disclosures, third-party trademarks, and Indian governing law.",
  termsBadge: "Legal & Terms",
  termsTitle: "Terms & Conditions",
  termsUpdated: "Last updated: January 2027",
  termsS1Title: "1. About the service",
  termsS1Body:
    "SahiDaam provides free informational tools for product search, cross-store price comparison, historical price tracking, email price-drop alerts, and pincode-based grocery basket estimation.",
  termsS2Title: "2. Price accuracy & merchant confirmation",
  termsS2Body:
    "Prices, discounts, stock status, delivery charges, and handling fees change frequently on third-party stores and vary by city, account, or bank offer. SahiDaam does not guarantee uninterrupted availability or real-time checkout parity; final price and terms apply only on the merchant's own website or app.",
  termsS3Title: "3. Not a seller or marketplace",
  termsS3Body:
    "SahiDaam is an independent comparison and tracking service. We do not sell any goods, process payments, accept orders, arrange shipping, or handle returns, refunds, or warranties. All purchases occur directly between you and the third-party merchant.",
  termsS4Title: "4. Affiliate & referral disclosure",
  termsS4Body:
    "Some outbound links on SahiDaam may contain referral or affiliate tags. If you choose to purchase through those links, SahiDaam may earn a small commission at no additional cost to you. Referral relationships never influence our price sorting or fake-discount verdicts.",
  termsS5Title: "5. Third-party trademarks",
  termsS5Body:
    "Store names, product titles, and logos such as Amazon.in, Flipkart, HealthKart, Nutrabay, Croma, DMart Ready, Spencer's, JioMart, Blinkit, Zepto, Swiggy Instamart, and BigBasket belong to their respective owners and are used solely to identify products and stores accurately.",
  termsS6Title: "6. Acceptable use",
  termsS6Body:
    "You agree to use SahiDaam only for lawful personal shopping research. Automated scraping, API abuse, denial-of-service attempts, or submitting malicious links against SahiDaam are strictly prohibited.",
  termsS7Title: "7. Limitation of liability",
  termsS7Body:
    "SahiDaam is provided on an \"as is\" and \"as available\" basis without warranties of any kind. We are not liable for missed email alerts, temporary store blocks, pricing discrepancies, or any loss arising from third-party transactions.",
  termsS8Title: "8. Changes to terms & governing law",
  termsS8Body:
    "We may revise these Terms & Conditions from time to time by updating this page. These terms are governed by and construed in accordance with the laws of India, with jurisdiction in Indian courts.",

  privacyMetaTitle: "Privacy Policy — SahiDaam",
  privacyMetaDesc:
    "Read SahiDaam's Privacy Policy detailing what minimal data we collect, cookie usage, Google AdSense advertising cookies, opt-out options, and data deletion.",
  privacyBadge: "Your Privacy",
  privacyTitle: "Privacy Policy",
  privacyUpdated: "Last updated: January 2027",
  privacyS1Title: "1. Information we collect & why",
  privacyS1Body:
    "We collect only the minimum information required to run the features you choose: your email address (when you sign in with a one-time code to save alerts), the product links and target prices in your Watchlist (so we can email you once when a target hits), and the delivery pincode you enter in Grocery Compare to check regional store availability.",
  privacyS2Title: "2. Cookies & browser storage",
  privacyS2Body:
    "SahiDaam stores lightweight preferences locally in your browser—such as your selected language (English or Hindi), light/dark theme choice, and your login session token—so the site stays fast and remembers your settings.",
  privacyS3Title: "3. Google AdSense & third-party advertising cookies",
  privacyS3Body:
    "Third-party vendors, including Google, may use cookies to serve ads based on your prior visits to SahiDaam or other websites on the internet. Google's use of advertising cookies enables it and its partners to serve relevant ads. You may opt out of personalized advertising anytime by visiting Google Ads Settings (https://adssettings.google.com) or https://www.aboutads.info.",
  privacyS4Title: "4. We never sell your personal data",
  privacyS4Body:
    "We do not sell, rent, or trade your email address or tracked product list to data brokers or marketers. Email login codes and drop alerts are delivered via transactional email infrastructure solely for the alerts you requested.",
  privacyS5Title: "5. Your control & data deletion",
  privacyS5Body:
    "You can pause or delete any tracked item directly from your Watchlist at any time. To request complete deletion of your account, email address, and saved tracking records, write to us at thesahidaam@gmail.com from your registered address.",
  privacyS6Title: "6. Contact for privacy questions",
  privacyS6Body:
    "For any privacy concern or data deletion request, please email us at thesahidaam@gmail.com.",

  contactMetaTitle: "Contact Us — SahiDaam",
  contactMetaDesc:
    "Contact SahiDaam at thesahidaam@gmail.com to report an inaccurate price, suggest a new store, or ask privacy and data questions.",
  contactBadge: "Get in Touch",
  contactTitle: "Contact SahiDaam",
  contactIntro:
    "Have feedback, noticed a wrong price match, or want us to support a new Indian store? Reach us directly by email.",
  contactEmailLabel: "Support & Inquiries Email",
  contactEmailBtn: "Email thesahidaam@gmail.com",
  contactTopicsTitle: "What you can reach out for",
  contactTopic1Title: "Report a wrong price or mismatched variant",
  contactTopic1Desc:
    "Share the product link or search term along with a brief note so we can inspect and fix the store match quickly.",
  contactTopic2Title: "Request a new store or category",
  contactTopic2Desc:
    "Tell us which Indian online stores or product categories you compare most often so we can prioritize them.",
  contactTopic3Title: "Privacy, account & data deletion requests",
  contactTopic3Desc:
    "Write from your signed-in email address if you want your watchlist or account records permanently deleted.",
  contactNote:
    "Note: SahiDaam does not sell products or process orders. For order tracking, returns, or delivery issues, please contact the store where you placed your order.",
} as const;

export type TranslationKeys = keyof typeof en;
