# Multi-Tenant Backend API (apps/backend)

Hardened, production-ready Express REST API built with Node.js, Supabase (`@supabase/supabase-js`), and Pino to power multi-tenant SaaS storefronts and tenant custom domain management via Cloudflare for SaaS.

---

## Architecture & Security Highlights

- **ES6+ Modules**: Written in native standard JavaScript (`"type": "module"`).
- **Tenant Isolation**: Resolves merchants dynamically via `X-Tenant-Domain` header without leaking database internals.
- **Zero-Trust Pricing**: Completely ignores client-submitted prices; calculates item subtotals and shipping costs server-side against authoritative Supabase catalog rows.
- **Payload Exhaustion Protection**: Caps JSON request payloads at `50kb` to protect VPS memory.
- **Production-Grade Logging (Pino & pino-http)**:
  - Generates unique UUID `X-Request-Id` for every request and response.
  - Automatically enriches HTTP logs with multi-tenant context (`tenantDomain`, `tenantId`).
  - Dynamic log levels: `error` for 5xx/exceptions, `warn` for 4xx, `info` for 2xx/3xx.
  - Automatic redaction of sensitive credentials and PII (`authorization`, `cookie`, `x-api-key`, `customerWhatsapp`, `shippingAddress`).
  - High-performance structured JSON in production; clean colorized output via `pino-pretty` in development.
- **Rate Limiting**:
  - General API: 100 requests / 15 minutes per IP.
  - Sensitive Endpoints (Checkout & Cloudflare API): 15 requests / 15 minutes per IP.
- **Dynamic CORS**:
  - `/api/storefront/*`: Scoped to active tenant custom domains and primary SaaS subdomains (plus `localhost` in development).
  - `/api/tenants/*`: Strictly restricted to `MANAGEMENT_ORIGIN`.
- **Input Sanitization**: Automatically scrubs HTML tags (`<`, `>`) and control characters across all incoming `body`, `query`, and `params`.
- **Centralized Error Handling**: Transforms Zod schema issues into clean 400 field-level responses with `requestId`, logs unhandled exceptions via `req.log.error()`, and shields stack traces/database schema details from 500 error responses.

---

## Directory Structure

```text
apps/backend/
├── .env.example                 # Environment variable templates
├── package.json                 # Backend dependencies and scripts
├── README.md                    # Backend documentation
└── src/
    ├── index.js                 # Express application entrypoint and middleware orchestration
    ├── config/
    │   └── env.js               # Validated environment configuration (Zod)
    ├── lib/
    │   ├── logger.js            # Centralized Pino logger with security redaction & transports
    │   └── supabase.js          # Authoritative Supabase Service Role client
    ├── middleware/
    │   ├── errorHandler.js      # Centralized error handler (Zod, payload limits, generic 500 + requestId)
    │   ├── requestLogger.js     # pino-http middleware with X-Request-Id, tenant props, and minimal serializers
    │   ├── security.js          # Helmet, body limiters, rate limiters, input sanitizer, dynamic CORS
    │   └── tenantResolver.js    # RFC-compliant domain resolver and Supabase tenant loader
    └── routes/
        ├── customDomain.js      # Cloudflare for SaaS custom hostname registration & polling
        └── storefront.js        # Public store config and zero-trust checkout
```

---

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Local server port | `5000` |
| `NODE_ENV` | Environment mode | `development` |
| `LOG_LEVEL` | Pino log level threshold (`fatal`, `error`, `warn`, `info`, `debug`, `trace`) | `info` |
| `SUPABASE_URL` | Supabase project URL | `https://xyzcompany.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role Key | `eyJhbGciOi...` |
| `CLOUDFLARE_ZONE_ID` | Cloudflare Zone identifier | `your_zone_id` |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with SSL for SaaS edit permissions | `your_api_token` |
| `PRIMARY_SAAS_DOMAIN` | Primary SaaS root domain | `etoko.my.id` |
| `MANAGEMENT_ORIGIN` | Allowed origin for tenant admin routes | `http://localhost:3001` |

---

## API Endpoints Reference

### 1. Storefront Endpoints

#### `GET /api/storefront/config`
Resolves store configuration and catalog products for the tenant specified in `X-Tenant-Domain`.

- **Headers**:
  - `X-Tenant-Domain: <hostname>` (e.g., `kopi-senja.etoko.my.id` or `kopisenja.com`)
- **Response Headers**:
  - `X-Request-Id: <uuid>`
- **Response `200 OK`**:
  ```json
  {
    "store": {
      "id": "11111111-1111-1111-1111-111111111111",
      "storeName": "Kopi Senja Artisanal Roastery",
      "themeColor": "#854d0e",
      "logoUrl": "https://...",
      "description": "Artisanal Indonesian roastery"
    },
    "products": [
      {
        "id": "22222222-2222-2222-2222-222222222222",
        "name": "Aceh Gayo Beans (250g)",
        "description": "Single-origin Arabica",
        "price": 85000,
        "image_url": "https://...",
        "category": "Whole Bean",
        "stock": 45
      }
    ]
  }
  ```

#### `POST /api/storefront/checkout`
Executes zero-trust checkout. Prices sent by clients are discarded; authoritative prices and stock are fetched and decremented server-side.

- **Headers**:
  - `X-Tenant-Domain: <hostname>`
  - `Content-Type: application/json`
- **Response Headers**:
  - `X-Request-Id: <uuid>`
- **Request Body**:
  ```json
  {
    "customerName": "Budi Santoso",
    "customerWhatsapp": "081234567890",
    "shippingAddress": "Jl. Sudirman No. 12, Jakarta Selatan, 12190",
    "courier": "JNE",
    "items": [
      {
        "productId": "22222222-2222-2222-2222-222222222222",
        "quantity": 2
      }
    ]
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "orderCode": "ORD-M73ABC-49X2",
    "totalAmount": 188000,
    "status": "pending"
  }
  ```

---

### 2. Custom Domain Management Endpoints

#### `POST /api/tenants/:tenantId/custom-domain`
Registers a new custom hostname on Cloudflare for SaaS and records DNS verification records in Supabase.

- **Headers**:
  - `Origin: process.env.MANAGEMENT_ORIGIN`
  - `Content-Type: application/json`
- **Response Headers**:
  - `X-Request-Id: <uuid>`
- **Request Body**:
  ```json
  {
    "domain": "shop.kopisenja.com"
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "success": true,
    "domain": "shop.kopisenja.com",
    "status": "pending",
    "dnsInstructions": {
      "cname": {
        "type": "CNAME",
        "name": "shop.kopisenja.com",
        "target": "fallback.etoko.my.id"
      },
      "txt": {
        "type": "TXT",
        "name": "_cf-custom-hostname.shop.kopisenja.com",
        "value": "2435d8e1-523c-4467-ba8e-c988b487d29d"
      }
    }
  }
  ```

#### `GET /api/tenants/:tenantId/custom-domain/status`
Polls Cloudflare for custom domain validation and SSL issuance status, syncing the database automatically.

- **Headers**:
  - `Origin: process.env.MANAGEMENT_ORIGIN`
- **Response Headers**:
  - `X-Request-Id: <uuid>`
- **Response `200 OK`**:
  ```json
  {
    "domain": "shop.kopisenja.com",
    "status": "active",
    "sslStatus": "active"
  }
  ```

---

## Supabase Database Schema Reference

```sql
-- Tenants Table
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name TEXT NOT NULL,
  subdomain TEXT UNIQUE NOT NULL,
  custom_domain TEXT UNIQUE,
  theme_color TEXT DEFAULT '#2563eb',
  logo_url TEXT,
  description TEXT,
  subscription_status TEXT DEFAULT 'active' CHECK (subscription_status IN ('active', 'inactive', 'suspended')),
  cf_hostname_id TEXT,
  cf_status TEXT,
  cf_verification_txt TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Products Table
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC NOT NULL CHECK (price >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  image_url TEXT,
  category TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Orders Table
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  order_code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_whatsapp TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  courier TEXT NOT NULL,
  subtotal NUMERIC NOT NULL,
  shipping_cost NUMERIC NOT NULL,
  total_amount NUMERIC NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'shipped', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Order Items Table
CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC NOT NULL,
  total_price NUMERIC NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

---

## Running the Backend

From the workspace root:

```bash
# Development mode with auto-reload (Node --watch)
npm run dev:backend

# Production mode
npm run start:backend
```
