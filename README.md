# Multi-Tenant E-Commerce SaaS Monorepo

Multi-tenant e-commerce SaaS platform built with Node.js/Express (ES6 modules), React/Vite (JavaScript/JSX), Supabase PostgreSQL, Midtrans Snap, and Cloudflare for SaaS.

---

## System Architecture

```mermaid
flowchart LR
    BrowserTenant["Customer Browser\n(subdomain or custom domain)"] --> WebTenant["apps/web-tenant\nReact + Vite Storefront"]
    BrowserMgmt["Admin / Merchant Browser\n(MANAGEMENT_ORIGIN)"] --> WebMgmt["apps/web-management\nReact + Vite Portal"]

    WebTenant -->|"Host / X-Forwarded-Host\n(dev: ?tenant= / X-Tenant-Domain)"| Backend["apps/backend\nExpress API (Node.js ESM)"]
    WebMgmt -->|"JWT Bearer\nStrict MANAGEMENT_ORIGIN CORS"| Backend

    Backend -->|"service_role + explicit tenant_id"| Supabase[("Supabase PostgreSQL\nRLS + create_atomic_checkout RPC\n+ Storage Bucket")]
    Backend -->|"Basic Auth Snap API"| Midtrans["Midtrans Snap"]
    Midtrans -->|"POST /api/webhooks/midtrans\nSHA-512 Signature"| Backend
    Backend -->|"Custom Hostnames API"| Cloudflare["Cloudflare for SaaS"]
    Backend -->|"Verification Links"| Resend["Resend Email API"]
    Backend -->|"6-Digit OTP"| Baileys["WhatsApp Socket (Baileys)"]
```

### Monorepo Workspace Structure

```text
.
├── package.json                       # Root NPM workspace scripts
├── pnpm-workspace.yaml                # PNPM workspace definition
├── README.md                          # Platform overview and developer guide
├── DATABASE.md                        # PostgreSQL schema, RLS, RPC, and indexing reference
├── packages/                          # Shared workspace packages directory
└── apps/
    ├── backend/                       # Express REST API, custom JWT auth, Midtrans, Cloudflare
    │   ├── package.json
    │   ├── .env.example
    │   ├── src/
    │   │   ├── index.js               # Express entry point and route mounting
    │   │   ├── config/env.js          # Zod-validated environment configuration
    │   │   ├── lib/                   # supabase, jwt, midtrans, resend, baileys, logger, auditLog
    │   │   ├── middleware/            # tenantResolver, authenticate, optionalAuthenticate,
    │   │   │                          # requireRole, verifyTenantOwner, security, requestLogger, errorHandler
    │   │   └── routes/                # auth, admin, merchant, plans, storefront, storefrontAuth,
    │   │                              # storefrontVerification, products, tenantSettings,
    │   │                              # merchantOrders, customDomain, webhooks
    │   └── tests/
    │       └── security.integration.test.js
    ├── web-management/                # Role-split Admin Console & Merchant Dashboard
    │   ├── package.json
    │   ├── .env.example
    │   └── src/
    │       ├── components/            # DashboardLayout, ProtectedRoute, ProductFormModal, OrderDetailModal
    │       ├── context/               # AuthContext
    │       ├── lib/                   # api, format, imageUpload, midtrans, roles
    │       └── pages/                 # Login, Register, VerifyEmail, admin/*, merchant/*
    └── web-tenant/                    # White-label Multi-Tenant Storefront
        ├── package.json
        ├── .env.example
        └── src/
            ├── components/            # Layout, Navbar, Footer, ProductCard, CartDrawer, StoreUnavailable
            ├── context/               # TenantContext, CustomerAuthContext, CartContext
            ├── lib/                   # api, format, guestOrders, midtrans, tenant
            └── pages/                 # HomePage, ProductDetailPage, Checkout, Orders,
                                       # TrackOrder, CustomerLogin, CustomerRegister,
                                       # CustomerProfile, VerifyEmail, NotFoundPage
```

---

## Core Capabilities and Security Model

- **Multi-Tenant Resolution (`apps/backend/src/middleware/tenantResolver.js`):**
  - Resolves incoming storefront requests by subdomain (`*.PRIMARY_SAAS_DOMAIN`) or mapped `custom_domain`.
  - In production (`NODE_ENV=production`), strictly reads `X-Forwarded-Host` / `Host` headers and ignores client overrides. In non-production, permits `?tenant=` and `X-Tenant-Domain` for local testing (`apps/web-tenant/src/lib/api.js` enforces the same boundary via `import.meta.env.DEV`).
  - Returns structured availability codes (`404 TENANT_NOT_FOUND`, `403 TENANT_SUSPENDED`, `403 TENANT_INACTIVE`) rendered as dedicated full-page states in `StoreUnavailable.jsx`.
- **Custom JWT Authentication and RBAC:**
  - Separate identity tables per role (`profile_admin`, `profile_merchant`, `profile_user`) using `bcryptjs` password hashing and `jsonwebtoken` access/refresh token pairs (`apps/backend/src/lib/jwt.js`).
  - Refresh tokens are stored as SHA-256 hashes in `refresh_tokens` and rotated on every refresh (`rotateRefreshToken`), with role and `tenant_id` binding.
  - Authorization enforced via `authenticate`, `requireRole(...)`, and anti-IDOR `verifyTenantOwner` middleware.
  - Global defenses in `apps/backend/src/middleware/security.js`: Helmet security headers, `50kb` JSON payload cap, recursive HTML/control-character input sanitization, dynamic CORS (`MANAGEMENT_ORIGIN` strict lock for `/api/auth`, `/api/admin`, `/api/merchant`, `/api/plans`, `/api/tenants`), and tiered rate limiters (`generalLimiter`, `strictLimiter`, `authLimiter`, `guestCheckoutLimiter`).
- **Atomic Checkout (`create_atomic_checkout` RPC):**
  - `POST /api/storefront/checkout` delegates stock verification, stock deduction, guest cap checks (max `3` items and `Rp 300.000` for unauthenticated guests), and `orders` + `order_items` insertion to a single PostgreSQL transaction with row-level `FOR UPDATE` locks ordered by `product_id`.
  - Client-supplied prices are ignored; prices and shipping costs are resolved strictly from `products` and `tenant_shipping_methods`.
- **Payments, Merchant Subscriptions, and Webhooks:**
  - Storefront checkout supports `QRIS`, `EWALLET` (GoPay, ShopeePay), and `BANK_TRANSFER` (BCA, BNI, BRI, Mandiri e-channel, Permata VA) via Midtrans Snap (`apps/backend/src/lib/midtrans.js`).
  - New merchant storefronts default to `subscription_status = 'inactive'` and remain inaccessible publicly until a subscription invoice (`SUB-*`) settles via `POST /api/merchant/billing/subscribe`.
  - `POST /api/webhooks/midtrans` verifies the SHA-512 signature with constant-time comparison (`crypto.timingSafeEqual`) using `MIDTRANS_SIGNATURE_SECRET_KEY` (falling back to `MIDTRANS_SERVER_KEY`), enforces idempotency guards, and branches by order prefix (`SUB-*` activates/extends tenant subscription; `ORD-*` settles or cancels customer orders).
- **Guest Checkout, Public Tracking, and Order Claiming:**
  - Guest order codes are stored locally scoped per host (`guest_orders:${window.location.host}`), viewable via `POST /api/storefront/orders/guest-lookup` and public `GET /api/storefront/orders/track/:orderCode`.
  - Public tracking strictly filters `.is('customer_id', null)` and strips all PII (`customer_whatsapp`, `shipping_address`, `customer_name`) so registered customer orders are never exposed publicly.
  - Upon customer login, `CustomerAuthContext.jsx` calls `POST /api/storefront/orders/claim` to permanently attach unclaimed guest orders to `customer_id` and clears `localStorage`.
- **Merchant Storefront Customization and Verified Contact:**
  - Per-merchant CRUD for products (with Supabase Storage signed upload URLs), branding (`theme_color`, logo upload), custom shipping methods (`tenant_shipping_methods`, including `0` IDR free shipping), Cloudflare for SaaS custom domains, and merchant profile (`store_address` + WhatsApp OTP verification via Baileys).
  - `GET /api/storefront/config` exposes `contact.email` and `contact.phone` strictly when `email_verified` / `phone_verified` are `true`, along with `storeAddress`.
  - `GET /api/storefront/products` provides server-side pagination (`page`, `limit`, `category`, `search`).

For complete PostgreSQL schema, RLS posture, stored procedure contracts, and indexes, see [DATABASE.md](./DATABASE.md).

---

## Environment Variables

Copy each app's `.env.example` to `.env` before running locally. Never commit `.env` files or real credentials.

### `apps/backend/.env`

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `5000` | HTTP port for Express server |
| `NODE_ENV` | No | `development` | `development`, `production`, or `test` |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`) |
| `SUPABASE_URL` | Yes | — | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | — | Supabase Service Role key (server-side only) |
| `SUPABASE_STORAGE_BUCKET` | No | `store-assets` | Supabase Storage bucket for product images and store logos |
| `PRIMARY_SAAS_DOMAIN` | Yes | `etoko.my.id` | Root domain for tenant subdomains |
| `MANAGEMENT_ORIGIN` | Yes | `http://localhost:3001` | Exact allowed CORS origin for management/admin APIs |
| `JWT_ACCESS_SECRET` | Yes | — | Signing secret for access JWTs (startup fails if unset) |
| `JWT_REFRESH_SECRET` | Yes | — | Signing secret for refresh JWTs (startup fails if unset) |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Access JWT lifetime |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh JWT lifetime |
| `MIDTRANS_IS_PRODUCTION` | No | `false` | `'true'` for Midtrans production Snap URL, else sandbox |
| `MIDTRANS_SERVER_KEY` | Yes | — | Midtrans Server Key for Snap Basic Auth |
| `MIDTRANS_SIGNATURE_SECRET_KEY` | No | `MIDTRANS_SERVER_KEY` | Secret key used for SHA-512 Midtrans webhook signature verification |
| `MIDTRANS_CLIENT_KEY` | No | — | Midtrans Client Key |
| `CLOUDFLARE_ZONE_ID` | For custom domains | — | Cloudflare Zone ID for Custom Hostnames API |
| `CLOUDFLARE_API_TOKEN` | For custom domains | — | Cloudflare API token with SSL for SaaS permissions |
| `RESEND_API_KEY` | For email verification | — | Resend API key for merchant and customer verification links |
| `RESEND_FROM_EMAIL` | No | `noreply@etoko.my.id` | Sender address for transactional verification emails |
| `ENABLE_WHATSAPP_BOT` | No | `false` | Set `'true'` to initialize Baileys WhatsApp OTP socket on startup |

### `apps/web-management/.env`

| Variable | Required | Example / Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | Yes | `http://localhost:5000` | Backend API base URL |
| `VITE_PRIMARY_SAAS_DOMAIN` | No | `etoko.my.id` | Primary domain used to render storefront URL previews |
| `VITE_MIDTRANS_CLIENT_KEY` | Yes | `SB-Mid-client-...` | Midtrans client key for merchant subscription Snap popup |
| `VITE_MIDTRANS_SNAP_URL` | No | `https://app.sandbox.midtrans.com/snap/snap.js` | Midtrans Snap.js script URL |

### `apps/web-tenant/.env`

| Variable | Required | Example / Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | Yes | `http://localhost:5000` | Backend API base URL |
| `VITE_MIDTRANS_CLIENT_KEY` | Yes | `SB-Mid-client-...` | Midtrans client key for customer checkout Snap popup |
| `VITE_MIDTRANS_SNAP_URL` | No | `https://app.sandbox.midtrans.com/snap/snap.js` | Midtrans Snap.js script URL |

---

## Local Development

### Prerequisites

- **Node.js:** v18+ (v20+ LTS recommended; uses native `fetch`, `AbortSignal.timeout`, `node:test`, and `node:crypto`).
- **Package Manager:** `npm` v9+ or `pnpm` v8+.
- **Supabase Project:** PostgreSQL database configured with the schema and `create_atomic_checkout` RPC described in [DATABASE.md](./DATABASE.md), plus a public `store-assets` Storage bucket.
- **Midtrans Sandbox Account:** Server Key and Client Key for testing checkout and subscription billing.

### Installation

```bash
npm install
```

### Environment Setup

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/web-management/.env.example apps/web-management/.env
cp apps/web-tenant/.env.example apps/web-tenant/.env
```

Ensure `apps/web-management/.env` and `apps/web-tenant/.env` have `VITE_API_URL` pointing to `apps/backend` (`http://localhost:5000` by default), and `MANAGEMENT_ORIGIN` in `apps/backend/.env` matches the local `apps/web-management` Vite dev origin.

### Running Services

Run each workspace in a separate terminal from the repository root:

```bash
# Backend API (with node --watch)
npm run dev:backend

# Admin & Merchant Management Portal
npm run dev:management

# Customer Storefront (use ?tenant=<subdomain>.<PRIMARY_SAAS_DOMAIN> in dev)
npm run dev:tenant
```

### Production Builds

```bash
npm run build:management
npm run build:tenant
npm run start:backend
```

---

## Testing and Verification

The backend includes an automated security and multi-tenant integration test suite implemented with `node:test` and `node:assert/strict` at `apps/backend/tests/security.integration.test.js`.

### Running the Security Suite

Start the backend server against a seeded local/staging database containing `admin@storefront.com`, `merchant@kopisenja.com`, and `merchant@techgear.com` (with at least one active product on `techgear`), then execute:

```bash
npm --prefix apps/backend run test:security
```

Optional test environment overrides:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `TEST_BASE_URL` | `http://localhost:4000` | Target backend base URL (set to `http://localhost:5000` if using default `PORT`) |
| `TEST_PRIMARY_DOMAIN` | `etoko.my.id` | Primary domain used to build tenant hostnames |
| `TEST_PASSWORD` | `Password123!` | Default password for seeded test accounts (or override per role via `TEST_ADMIN_PASSWORD`, `TEST_MERCHANT_A_PASSWORD`, `TEST_MERCHANT_B_PASSWORD`) |
| `SKIP_RATE_LIMIT_TEST` | `false` | Set `'true'` to skip the `429` burst test |

### Verified Security Assertions

1. **401 Unauthorized:** Missing or forged Bearer tokens on `/api/admin/stores`, `/api/merchant/billing`, `/api/tenants/:tenantId/products`, and `/api/storefront/orders`.
2. **403 RBAC Privilege Escalation:** Merchant token blocked from `/api/admin/stores`; Admin token blocked from merchant billing and product routes.
3. **403 / 404 IDOR and Cross-Tenant Isolation:** Merchant A (`kopisenja`) blocked from `PATCH`/`DELETE` on Merchant B's (`techgear`) product via both Merchant B's and Merchant A's `tenantId`, product verified unchanged, and Merchant B's product excluded from Merchant A's public `/api/storefront/products` catalog.
4. **Webhook Signature Verification:** Forged `signature_key` on `POST /api/webhooks/midtrans` rejected with `401`/`403`.
5. **Rate Limiting:** Rapid burst of failed `POST /api/auth/login` requests triggers `429 Too Many Requests`.
