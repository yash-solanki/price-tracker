# Repository & Engineering Rules (AGENTS.md)

## 1. Project Identity
- **Independent project**: `price-tracker` is a standalone application. Never copy or share code from any unrelated repository.
- **$0 Free-Tier Infra Only**: Backend on Render (Rust + Axum), Frontend on Cloudflare Pages (React + Vite + Tailwind), Database on Neon Postgres, Emails via Resend free tier.
- **Generic Product Tracking**: Never hardcode product categories (electronics, supplements, apparel, vehicles, groceries, etc.). Products are modeled generically (`title`, `quantity`, `image_url`, `price`, `site`, `url`).
- **Phase 2 Readiness (Grocery Compare)**: Keep `Product.quantity` (e.g. `500g`, `1L`) and `domain::ports::LocationSearchProvider` (`LocationContext` with pincode, basket total + delivery fee quotes) decoupled from MVP URL parsers so Blinkit, Amazon Now, Flipkart Minutes, Swiggy Instamart, and BigBasket can plug in cleanly in Phase 2.

## 2. Clean Architecture (Strict Dependency Rule)
Backend follows strict inward dependencies:
`presentation -> application -> domain <- infrastructure`

- **`domain`**: Pure business models, invariants, and trait ports (`SiteParser`, repositories, `EmailSender`). **Zero** dependencies on `axum`, `sqlx`, `reqwest`, `scraper`, or web/DB frameworks.
- **`application`**: Use-case services depending **only** on `domain`. Orchestrates workflows (inspect URL, track product, evaluate 3m/6m lowest targets, run background checks, match upcoming sales).
- **`infrastructure`**: Implements `domain` traits (`parsers/*`, `persistence/*`, `email/*`, `sales_config`). Adding a new e-commerce site means adding one module under `infrastructure/parsers/` and registering it in the parser registry without modifying `domain` or `application`.
- **`presentation`**: Axum routes, DTOs, auth middleware, HTTP error mapping. Depends **only** on `application` and `domain`.

## 3. Data Integrity ("Never Show a Wrong Price")
- Each site parser extracts only from its verified authoritative price field (never a naive currency regex across the page).
- If a site blocks requests (`403`, `503`, CAPTCHA, `E002`) or a product is out of stock, return `ParseOutcome::Blocked` or `ParseOutcome::OutOfStock` and surface a clear message to the user. Never fabricate, cache-guess, or store an invalid/zero price.

## 4. Boot & Test Without `DATABASE_URL`
- The backend **must** boot cleanly and pass all unit and HTTP integration tests even when `DATABASE_URL` is unset (using the in-memory repository fallback in `infrastructure::persistence::memory`).
- When `RESEND_API_KEY` is unset, email sending falls back to structured console logging so auth and alert flows work locally at $0.

## 5. Frontend i18n Rule
- **Every user-facing UI string** (labels, buttons, errors, empty states, sale hints, chart legends, dates/status badges) must come from `frontend/src/i18n/` (`en` + `hi`). Never hardcode visible prose in React components.

## 6. Code Style & Comments
- Keep functions small, cohesive, and free of duplicated logic.
- Write **1–2 line plain-English comments** explaining the non-obvious *why* behind important invariants, parser quirks, or anti-spam/architecture decisions.

## 7. Git & PR Workflow
- Use **small, atomic commits** scoped to one logical step or module.
- **Never merge a Pull Request without explicit owner approval.**
