# SahiDaam — Generic India Price Tracker ($0 Free-Tier Stack)

Independent price-tracking web app for any online product (electronics, mixers, protein supplements, apparel, car accessories, etc.).

## Tech Stack ($0 Free Tier)
- **Backend**: Rust + Axum (`presentation -> application -> domain <- infrastructure`) on **Render**
- **Frontend**: React + Vite + Tailwind CSS + EN/Hindi i18n on **Cloudflare Pages**
- **Database**: **Neon Postgres** (optional locally — backend boots & tests cleanly without `DATABASE_URL`)
- **Email Alerts**: **Resend** free tier (optional locally — falls back to console logging + `dev_otp`)

## Supported Sites (Pluggable Parsers)
- `Amazon.in`
- `Flipkart`
- `HealthKart`
- `Nutrabay`
- `Croma`

Adding a new site (e.g., CarDekho, Myntra, Ajio): create a new module under `backend/src/infrastructure/parsers/` implementing `domain::ports::SiteParser` and register it in `SiteParserRegistry::with_default_sites()`. No changes needed in `domain` or `application`.

## Sale Calendar
Major Indian sales are configured in `backend/config/sales_calendar.json` (and seeded into Neon `sales_events` when `DATABASE_URL` is configured). When a sale is active or upcoming within 21 days, product pages and alert emails automatically display a helpful waiting hint.

## Phase 2 Roadmap (Architectural Hooks Ready)
- **Grocery Basket Compare**: `Product` & `ProductSnapshot` include an optional `quantity` unit field (e.g. `500g`, `1L`), and `domain::ports` reserves `LocationSearchProvider` + `LocationContext` (pincode-based item search & delivery-fee basket totals) for future Blinkit, Amazon Now, Flipkart Minutes, Swiggy Instamart, and BigBasket integrations.

## Local Development (Without `DATABASE_URL`)
### Backend
```bash
cd backend
cargo test
cargo run
```
Runs at `http://localhost:8080` with in-memory storage and console OTP fallback.

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Runs at `http://localhost:5173` (proxies `/api` to `http://localhost:8080`).

## Deployment
- **Backend (Render)**: Connect repo with `render.yaml` (`plan: free`), set `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `FRONTEND_ORIGIN` (`https://sahidaam.yashss.com`).
- **Frontend (Cloudflare Pages)**: Root directory `frontend`, build command `npm run build`, output directory `dist`, set `VITE_API_BASE_URL` to your Render API URL and attach custom domain `https://sahidaam.yashss.com`.
- **Background Checker**: Built-in 12-hour loop (`CHECK_INTERVAL_SECONDS=43200`) + `POST /api/checker/run` with `x-cron-secret` header, triggered twice daily (`09:00 AM` & `09:00 PM` IST) by the `$0` Cloudflare Cron Worker (`cron-worker/`) and GitHub Actions (`.github/workflows/price-check-cron.yml`) so checks keep running even when Render Free tier sleeps.
