# Database Architecture and Schema Reference

## Overview and Security Posture

The platform runs on PostgreSQL hosted on Supabase.

- **Row Level Security (RLS):** Enabled on all application tables in the `public` schema with default-deny posture for `anon` and `authenticated` roles.
- **Mediated Data Access:** Frontend applications (`apps/web-tenant`, `apps/web-management`) never query Supabase directly. All reads and writes pass through `apps/backend` using the Supabase `service_role` client (`apps/backend/src/lib/supabase.js`).
- **Tenant Isolation:** Every multi-tenant query in `apps/backend` scopes explicitly by `tenant_id` (resolved from host in `tenantResolver` or verified via `owner_id` in `verifyTenantOwner` / `resolveMerchantTenantId`).
- **Separated Role Identities:** Admin, merchant, and storefront customer accounts live in distinct tables (`profile_admin`, `profile_merchant`, `profile_user`) rather than a shared auth table, allowing tenant-scoped customer emails (`UNIQUE (tenant_id, email)`) and eliminating cross-role privilege confusion.

---

## Entity Relationship Overview

```mermaid
erDiagram
    profile_admin ||--o{ audit_logs : "records"
    profile_admin ||--o{ reserved_subdomains : "creates"
    profile_merchant ||--o| tenants : "owns"
    subscription_plans ||--o{ tenants : "assigned_to"
    subscription_plans ||--o{ subscription_invoices : "billed_for"
    tenants ||--o{ subscription_invoices : "has"
    tenants ||--o{ profile_user : "isolates"
    tenants ||--o{ products : "lists"
    tenants ||--o{ tenant_shipping_methods : "configures"
    tenants ||--o{ orders : "receives"
    profile_user ||--o{ orders : "places_optional"
    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "referenced_by"
    tenants ||--o{ refresh_tokens : "scopes_optional"
```

Note: `refresh_tokens` and `verification_tokens` use polymorphic references (`account_id` + `account_role` in `'admin' | 'merchant' | 'customer'`) to support all three identity tables.

---

## Table Reference

### 1. Identity and Authentication

#### `public.profile_admin`
Platform administrator accounts for moderation, plan management, and reserved subdomain control.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Admin account identifier |
| `email` | `text` NOT NULL, `UNIQUE` | Login email (normalized lowercase) |
| `password_hash` | `text` NOT NULL | `bcryptjs` password hash |
| `full_name` | `text` | Display name |
| `created_at` | `timestamptz` | Account creation timestamp |

#### `public.profile_merchant`
Merchant owner accounts linked to tenant storefronts.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Merchant account identifier |
| `email` | `text` NOT NULL, `UNIQUE` | Login email (normalized lowercase) |
| `password_hash` | `text` NOT NULL | `bcryptjs` password hash |
| `full_name` | `text` | Merchant owner full name |
| `phone` | `text` | Normalized Indonesian WhatsApp number (`628xxx`) |
| `email_verified` | `boolean` NOT NULL DEFAULT `false` | Required `true` before merchant login (`EMAIL_NOT_VERIFIED` gate) |
| `phone_verified` | `boolean` NOT NULL DEFAULT `false` | Controls public WhatsApp contact display on storefront |
| `created_at` | `timestamptz` | Account creation timestamp |

#### `public.profile_user`
Storefront customer accounts isolated per tenant.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Customer account identifier |
| `tenant_id` | `uuid` NOT NULL, FK -> `tenants(id)` | Owning storefront tenant |
| `email` | `text` NOT NULL, `UNIQUE (tenant_id, email)` | Customer email unique within a single storefront |
| `password_hash` | `text` NOT NULL | `bcryptjs` password hash |
| `full_name` | `text` NOT NULL | Customer full name |
| `phone` | `text` | Normalized Indonesian WhatsApp number (`628xxx`) |
| `email_verified` | `boolean` NOT NULL DEFAULT `false` | Verified via Resend email link |
| `phone_verified` | `boolean` NOT NULL DEFAULT `false` | Verified via 6-digit Baileys WhatsApp OTP |
| `created_at` | `timestamptz` | Account creation timestamp |

#### `public.refresh_tokens`
Hashed refresh token registry supporting single-use rotation and revocation.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Token row identifier |
| `account_id` | `uuid` NOT NULL | Subject ID (`profile_admin`, `profile_merchant`, or `profile_user`) |
| `account_role` | `text` NOT NULL, `CHECK` (`'admin'`, `'merchant'`, `'customer'`) | Role bound to the session |
| `tenant_id` | `uuid` NULL, FK -> `tenants(id)` | Tenant scope for customer sessions (`NULL` for admin/merchant) |
| `token_hash` | `text` NOT NULL, `UNIQUE` | SHA-256 hex digest of raw refresh JWT |
| `expires_at` | `timestamptz` NOT NULL | Token expiration timestamp |
| `revoked_at` | `timestamptz` NULL | Set on rotation or logout; `NULL` indicates active token |
| `created_at` | `timestamptz` | Issuance timestamp |

#### `public.verification_tokens`
Short-lived hashed tokens for email links (24h TTL) and WhatsApp 6-digit OTPs (5–10m TTL).

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Verification token identifier |
| `account_id` | `uuid` NOT NULL | Target account ID |
| `account_role` | `text` NOT NULL, `CHECK` (`'merchant'`, `'customer'`) | Target account role |
| `type` | `text` NOT NULL, `CHECK` (`'email'`, `'phone'`) | Verification channel |
| `target` | `text` NOT NULL | Destination email address or normalized phone (`628xxx`) |
| `token_hash` | `text` NOT NULL | SHA-256 hex digest of verification code or 6-digit OTP |
| `attempts` | `integer` NOT NULL DEFAULT `0` | Failed OTP verification count (blocked at `>= 5`) |
| `expires_at` | `timestamptz` NOT NULL | Token expiration timestamp |
| `used_at` | `timestamptz` NULL | Set upon successful verification |
| `created_at` | `timestamptz` | Issuance timestamp (used for 60-second resend cooldown) |

---

### 2. Multi-Tenancy and Billing

#### `public.subscription_plans`
Admin-managed SaaS pricing tiers and feature limits.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Plan identifier |
| `code` | `text` NOT NULL, `UNIQUE` | Immutable slug (`^[a-z0-9_-]{2,40}$`) |
| `name` | `text` NOT NULL | Display name |
| `description` | `text` NULL | Plan summary |
| `price_monthly` | `integer` NOT NULL, `CHECK (>= 0)` | Monthly price in IDR |
| `price_yearly` | `integer` NOT NULL, `CHECK (>= 0)` | Yearly price in IDR |
| `max_products` | `integer` NULL, `CHECK (max_products >= 1)` | Product limit (`NULL` = unlimited) |
| `allow_custom_domain` | `boolean` NOT NULL DEFAULT `false` | Whether custom domains are permitted |
| `features` | `jsonb` NOT NULL DEFAULT `'[]'` | Array of display feature strings |
| `is_active` | `boolean` NOT NULL DEFAULT `true` | Controls visibility to merchants |
| `sort_order` | `integer` NOT NULL DEFAULT `0` | Display ordering |
| `created_at` | `timestamptz` | Creation timestamp |
| `updated_at` | `timestamptz` | Last update timestamp |

#### `public.tenants`
Merchant storefront configuration, domain mappings, and subscription state.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Tenant identifier |
| `owner_id` | `uuid` NOT NULL, FK -> `profile_merchant(id)` | Merchant owner (never exposed in public responses) |
| `plan_id` | `uuid` NULL, FK -> `subscription_plans(id)` | Active subscription plan |
| `store_name` | `text` NOT NULL | Storefront display name |
| `store_address` | `text` NULL | Optional physical store address exposed in storefront config |
| `subdomain` | `text` NOT NULL, `UNIQUE` | Platform subdomain under `PRIMARY_SAAS_DOMAIN` |
| `custom_domain` | `text` NULL, `UNIQUE` | Optional external FQDN managed via Cloudflare for SaaS |
| `cf_hostname_id` | `text` NULL | Internal Cloudflare custom hostname UUID (never exposed to clients) |
| `cf_status` | `text` NULL | Synced Cloudflare hostname status |
| `cf_verification_txt` | `text` NULL | Cloudflare TXT ownership verification record value |
| `theme_color` | `text` | 6-digit hex color (`#RRGGBB`) driving storefront CSS tokens |
| `logo_url` | `text` NULL | Validated HTTPS store logo URL |
| `description` | `text` NULL | Storefront tagline/description |
| `subscription_status` | `text` NOT NULL DEFAULT `'inactive'`, `CHECK` (`'active'`, `'inactive'`, `'suspended'`) | Controls storefront availability in `tenantResolver` |
| `subscription_expires_at` | `timestamptz` NULL | Paid subscription period end timestamp |
| `created_at` | `timestamptz` | Storefront creation timestamp |

#### `public.subscription_invoices`
Merchant subscription billing records settled via Midtrans (`SUB-*`).

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Invoice identifier |
| `tenant_id` | `uuid` NOT NULL, FK -> `tenants(id)` | Billed tenant storefront |
| `plan_id` | `uuid` NOT NULL, FK -> `subscription_plans(id)` | Subscribed plan |
| `invoice_code` | `text` NOT NULL, `UNIQUE` | Midtrans `order_id` with `SUB-` prefix |
| `billing_cycle` | `text` NOT NULL, `CHECK` (`'monthly'`, `'yearly'`) | Duration selector (`30` vs `365` days) |
| `amount` | `integer` NOT NULL, `CHECK (> 0)` | Authoritative IDR invoice amount |
| `status` | `text` NOT NULL, `CHECK` (`'pending'`, `'paid'`, `'expired'`, `'failed'`) | Payment lifecycle status |
| `snap_token` | `text` NULL | Midtrans Snap popup token |
| `snap_redirect_url` | `text` NULL | Midtrans hosted payment fallback URL |
| `payment_gateway_ref` | `text` NULL | Midtrans `transaction_id` |
| `paid_at` | `timestamptz` NULL | Settlement timestamp |
| `period_start` | `timestamptz` NULL | Effective subscription period start |
| `period_end` | `timestamptz` NULL | Effective subscription period end |
| `created_at` | `timestamptz` | Invoice creation timestamp |

---

### 3. Storefront and Commerce

#### `public.products`
Tenant-scoped product catalog.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Product identifier |
| `tenant_id` | `uuid` NOT NULL, FK -> `tenants(id)` | Owning tenant |
| `name` | `text` NOT NULL | Product title |
| `description` | `text` NULL | Product description |
| `price` | `integer` NOT NULL, `CHECK (>= 0)` | Authoritative unit price in IDR |
| `category` | `text` NOT NULL DEFAULT `'General'` | Category filter value |
| `image_url` | `text` NULL | Validated HTTPS product image URL |
| `rating` | `numeric` DEFAULT `0` | Display rating |
| `reviews_count` | `integer` DEFAULT `0` | Review count |
| `stock` | `integer` NOT NULL DEFAULT `0`, `CHECK (>= 0)` | Authoritative inventory count decremented atomically |
| `is_active` | `boolean` NOT NULL DEFAULT `true` | Storefront visibility flag |
| `created_at` | `timestamptz` | Creation timestamp |

#### `public.tenant_shipping_methods`
Per-merchant shipping options and flat-rate costs resolved authoritatively at checkout.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Shipping method identifier |
| `tenant_id` | `uuid` NOT NULL, FK -> `tenants(id)` | Owning tenant |
| `name` | `text` NOT NULL | Shipping option name (e.g., `JNE Reguler`, `Kurir Toko`) |
| `description` | `text` NULL | Optional delivery details |
| `cost` | `integer` NOT NULL, `CHECK (>= 0)` | Authoritative shipping cost in IDR (`0` = free shipping) |
| `estimated_days` | `text` NULL | Optional delivery estimate (e.g., `2-3 hari`) |
| `is_active` | `boolean` NOT NULL DEFAULT `true` | Visibility at storefront checkout |
| `sort_order` | `integer` NOT NULL DEFAULT `0` | Display ordering |
| `created_at` | `timestamptz` | Creation timestamp |
| `updated_at` | `timestamptz` | Last update timestamp |

#### `public.orders`
Customer storefront orders (`ORD-*`) supporting both guest (`customer_id IS NULL`) and authenticated checkouts.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Order identifier |
| `tenant_id` | `uuid` NOT NULL, FK -> `tenants(id)` | Owning tenant storefront |
| `customer_id` | `uuid` NULL, FK -> `profile_user(id)` | Linked customer (`NULL` for unclaimed guest orders) |
| `order_code` | `text` NOT NULL, `UNIQUE` | Tracking and Midtrans `order_id` (`ORD-...`) |
| `customer_name` | `text` NOT NULL | Recipient full name |
| `customer_whatsapp` | `text` NOT NULL | Recipient WhatsApp phone number |
| `shipping_address` | `text` NOT NULL | Delivery address |
| `courier` | `text` NOT NULL | Selected shipping method name snapshot (truncated to 30 chars) |
| `subtotal` | `integer` NOT NULL | Authoritative sum of item totals in IDR |
| `shipping_cost` | `integer` NOT NULL | Authoritative shipping cost snapshot in IDR |
| `total_amount` | `integer` NOT NULL | `subtotal + shipping_cost` in IDR |
| `payment_method` | `text` NOT NULL, `CHECK` (`'QRIS'`, `'EWALLET'`, `'BANK_TRANSFER'`, legacy `'COD'`) | Chosen payment channel |
| `payment_status` | `text` | Midtrans payment state (`'pending'`, `'paid'`, `'expired'`, `'failed'`) |
| `snap_token` | `text` NULL | Midtrans Snap popup token |
| `snap_redirect_url` | `text` NULL | Midtrans hosted payment fallback URL |
| `payment_gateway_ref` | `text` NULL | Midtrans `transaction_id` |
| `paid_at` | `timestamptz` NULL | Payment settlement timestamp |
| `status` | `text` NOT NULL, `CHECK` (`'pending'`, `'paid'`, `'shipped'`, `'completed'`, `'cancelled'`) | Order fulfillment lifecycle status |
| `created_at` | `timestamptz` | Order creation timestamp |

#### `public.order_items`
Immutable line-item price and quantity snapshots per order.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Line-item identifier |
| `order_id` | `uuid` NOT NULL, FK -> `orders(id)` | Parent order |
| `product_id` | `uuid` NOT NULL, FK -> `products(id)` | Purchased product reference |
| `quantity` | `integer` NOT NULL, `CHECK (> 0)` | Ordered units |
| `unit_price` | `integer` NOT NULL | Authoritative unit price at checkout |
| `total_price` | `integer` NOT NULL | `quantity * unit_price` |

---

### 4. Operations and Audit

#### `public.audit_logs`
Accountable trail of administrative moderation and configuration actions.

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Log entry identifier |
| `admin_id` | `uuid` NOT NULL, FK -> `profile_admin(id)` | Acting platform admin |
| `action` | `text` NOT NULL | Action enum (`STORE_SUSPENDED`, `STORE_ACTIVATED`, `STORE_DEACTIVATED`, `RESERVED_SUBDOMAIN_ADDED`, `RESERVED_SUBDOMAIN_REMOVED`, `SUBSCRIPTION_PLAN_CREATED`, `SUBSCRIPTION_PLAN_UPDATED`) |
| `target_type` | `text` NOT NULL | Target entity (`tenant`, `reserved_subdomain`, `subscription_plan`) |
| `target_id` | `uuid` NULL | Target record ID |
| `reason` | `text` NULL | Optional/required moderation rationale (required >= 5 chars on store suspension) |
| `metadata` | `jsonb` NOT NULL DEFAULT `'{}'` | Structured transition snapshot |
| `created_at` | `timestamptz` | Action timestamp |

#### `public.reserved_subdomains`
Admin-managed blocklist checked during merchant registration (`POST /api/auth/register`).

| Column | Type / Constraints | Purpose |
| :--- | :--- | :--- |
| `id` | `uuid` PK | Record identifier |
| `subdomain` | `text` NOT NULL, `UNIQUE` | Blocked lowercase subdomain slug |
| `reason` | `text` NULL | Reason for reservation |
| `created_by` | `uuid` NULL, FK -> `profile_admin(id)` | Admin who added the entry (`NULL` for seeded rows) |
| `created_at` | `timestamptz` | Creation timestamp |

---

## Stored Procedures (RPC)

### `public.create_atomic_checkout`

Executes storefront checkout inside a single atomic PostgreSQL transaction invoked from `POST /api/storefront/checkout` (`apps/backend/src/routes/storefront.js`).

#### Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `p_tenant_id` | `uuid` | Resolved active tenant ID |
| `p_customer_id` | `uuid` | Authenticated customer ID, or `NULL` for guest checkout |
| `p_order_code` | `text` | Generated unique `ORD-...` tracking code |
| `p_customer_name` | `text` | Sanitized recipient name |
| `p_customer_whatsapp` | `text` | Validated Indonesian WhatsApp number |
| `p_shipping_address` | `text` | Sanitized delivery address |
| `p_courier` | `text` | Snapshot of active `tenant_shipping_methods.name` (max 30 chars) |
| `p_shipping_cost` | `integer` | Authoritative `tenant_shipping_methods.cost` in IDR |
| `p_payment_method` | `text` | `'QRIS'`, `'EWALLET'`, or `'BANK_TRANSFER'` |
| `p_items` | `jsonb` | Array of `{ "product_id": "<uuid>", "quantity": <int> }` |
| `p_guest_max_amount` | `integer` | Guest total cap (`300000` IDR) |
| `p_guest_max_items` | `integer` | Guest item quantity cap (`3` units) |

#### Transaction Behavior

1. Validates `p_items` is non-empty and aggregates duplicate product IDs.
2. Locks matching active `products` rows scoped to `p_tenant_id` in deterministic ascending order (`ORDER BY product_id ASC` with `FOR UPDATE`) to prevent deadlocks under concurrent checkouts.
3. Verifies every requested product exists and is active, checks `stock >= quantity`, and enforces guest caps (`total_amount <= p_guest_max_amount` and `total_qty <= p_guest_max_items`) when `p_customer_id IS NULL`.
4. Atomically decrements `products.stock`, inserts the `orders` header row (`status = 'pending'`), inserts all `order_items` snapshots, and returns `{ id, order_code, total_amount, status, payment_method }`.

#### Custom SQLSTATE Error Codes

| SQLSTATE | Message / Condition | Backend HTTP Mapping |
| :--- | :--- | :--- |
| `P0001` | `INSUFFICIENT_STOCK:<product_name>:<available_stock>` | `409 Conflict` (`INSUFFICIENT_STOCK`) |
| `P0002` | Requested product missing, inactive, or outside `p_tenant_id` | `404 Not Found` (`PRODUCT_NOT_FOUND`) |
| `P0003` | Guest checkout exceeds `p_guest_max_amount` or `p_guest_max_items` | `403 Forbidden` (`GUEST_LIMIT_EXCEEDED`) |
| `P0004` | Empty or malformed `p_items` payload | `400 Bad Request` (`INVALID_CART`) |

#### Execution Privileges

`EXECUTE` on `public.create_atomic_checkout` is revoked from `PUBLIC`, `anon`, and `authenticated`, and granted exclusively to `service_role`.

---

## Indexing Strategy

| Table | Key Indexes | Purpose |
| :--- | :--- | :--- |
| `tenants` | `UNIQUE (subdomain)`, `UNIQUE (custom_domain)`, `(owner_id)` | O(1) domain resolution in `tenantResolver` and merchant ownership lookup in `verifyTenantOwner` |
| `profile_user` | `UNIQUE (tenant_id, email)` | Tenant-isolated customer login and registration conflict detection |
| `products` | `(tenant_id, is_active, created_at DESC)`, `(tenant_id, category)` | Paginated storefront catalog queries (`GET /api/storefront/products`) and merchant product lists |
| `tenant_shipping_methods` | `(tenant_id, is_active, sort_order)` | Storefront checkout shipping selector and authoritative cost lookup |
| `orders` | `UNIQUE (order_code)`, `(tenant_id, created_at DESC)`, `(tenant_id, customer_id, created_at DESC)`, `(payment_gateway_ref)` | Midtrans webhook lookup (`ORD-*`), guest tracking, customer order history, merchant order inbox, and payment reconciliation |
| `order_items` | `(order_id)`, `(product_id)` | Order detail joins and product delete reference checks |
| `subscription_invoices` | `UNIQUE (invoice_code)`, `(tenant_id, created_at DESC)`, `(payment_gateway_ref)` | Midtrans `SUB-*` webhook settlement and merchant billing history |
| `verification_tokens` | `(token_hash)`, `(account_id, account_role, type, created_at DESC)` | Fast verification link lookup and 60-second OTP cooldown checks |
| `refresh_tokens` | `UNIQUE (token_hash)`, `(account_id, account_role)` | Refresh token rotation and logout revocation |
| `audit_logs` | `(created_at DESC)`, `(action)`, `(target_type)` | Paginated admin audit log filtering |
| `reserved_subdomains` | `UNIQUE (subdomain)` | Fast blocklist validation during merchant registration |
