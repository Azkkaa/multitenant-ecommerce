import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = (process.env.TEST_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const PRIMARY_SAAS_DOMAIN = (
  process.env.TEST_PRIMARY_DOMAIN ||
  process.env.PRIMARY_SAAS_DOMAIN ||
  'etoko.my.id'
).toLowerCase();

const CREDENTIALS = {
  admin: {
    email: process.env.TEST_ADMIN_EMAIL || 'admin@storefront.com',
    password: process.env.TEST_ADMIN_PASSWORD || process.env.TEST_PASSWORD || 'Admin69'
  },
  kopisenja: {
    email: process.env.TEST_MERCHANT_A_EMAIL || 'merchant@kopisenja.com',
    password: process.env.TEST_MERCHANT_A_PASSWORD || process.env.TEST_PASSWORD || 'kopi69'
  },
  techgear: {
    email: process.env.TEST_MERCHANT_B_EMAIL || 'merchant@techgear.com',
    password: process.env.TEST_MERCHANT_B_PASSWORD || process.env.TEST_PASSWORD || 'tech69'
  }
};

const FORGED_BEARER_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDAiLCJyb2xlIjoiYWRtaW4ifQ.forged_invalid_signature';

/**
 * Lightweight fetch wrapper returning { status, body, headers }.
 */
async function apiFetch(path, { method = 'GET', token = null, tenantHost = null, body = null } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (tenantHost) {
    headers['X-Tenant-Domain'] = tenantHost;
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000)
  });

  let parsed = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
  }

  return { status: res.status, body: parsed, headers: res.headers };
}

async function loginAs(label, creds) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email: creds.email, password: creds.password }
  });

  assert.equal(
    res.status,
    200,
    `Expected login for ${label} (${creds.email}) to succeed with 200, got ${res.status}: ${JSON.stringify(res.body)}`
  );
  assert.ok(res.body?.session?.accessToken, `Missing accessToken for ${label}`);

  return {
    token: res.body.session.accessToken,
    user: res.body.user,
    tenant: res.body.tenant || null
  };
}

function buildTenantHost(tenant, fallbackSubdomain) {
  if (tenant?.custom_domain) return tenant.custom_domain;
  const sub = tenant?.subdomain || fallbackSubdomain;
  return `${sub}.${PRIMARY_SAAS_DOMAIN}`;
}

describe('Security & Multi-Tenant Integration Suite', () => {
  const sessions = {
    admin: null,
    kopisenja: null,
    techgear: null
  };
  let kopisenjaHost = `kopisenja.${PRIMARY_SAAS_DOMAIN}`;
  let techgearProduct = null;

  before(async () => {
    // Verify backend server is reachable before running integration assertions
    let healthRes;
    try {
      healthRes = await apiFetch('/health');
    } catch (err) {
      throw new Error(
        `Backend is unreachable at ${BASE_URL}. Start the backend server first or set TEST_BASE_URL. (${err.message})`
      );
    }
    assert.equal(healthRes.status, 200, `Expected /health to return 200, got ${healthRes.status}`);

    // Authenticate once per seeded role so we stay well within authLimiter (10 req / 15 min)
    sessions.admin = await loginAs('admin', CREDENTIALS.admin);
    sessions.kopisenja = await loginAs('kopisenja', CREDENTIALS.kopisenja);
    sessions.techgear = await loginAs('techgear', CREDENTIALS.techgear);

    assert.ok(sessions.kopisenja.tenant?.id, 'kopisenja merchant must own a seeded tenant');
    assert.ok(sessions.techgear.tenant?.id, 'techgear merchant must own a seeded tenant');

    kopisenjaHost = buildTenantHost(sessions.kopisenja.tenant, 'kopisenja');

    // Fetch a real product belonging to techgear for cross-tenant IDOR checks
    const techgearProductsRes = await apiFetch(
      `/api/tenants/${sessions.techgear.tenant.id}/products?page=1&limit=10`,
      { token: sessions.techgear.token }
    );
    assert.equal(
      techgearProductsRes.status,
      200,
      `Expected techgear products list to return 200, got ${techgearProductsRes.status}`
    );

    const list = Array.isArray(techgearProductsRes.body?.data) ? techgearProductsRes.body.data : [];
    assert.ok(
      list.length > 0,
      'Expected techgear tenant to have at least one seeded product for IDOR tests'
    );
    techgearProduct = list[0];
  });

  describe('1. 401 Unauthorized (Missing & Forged Tokens)', () => {
    it('rejects GET /api/admin/stores without Authorization header', async () => {
      const res = await apiFetch('/api/admin/stores');
      assert.equal(res.status, 401);
    });

    it('rejects merchant billing and product endpoints without Authorization header', async () => {
      const billingRes = await apiFetch('/api/merchant/billing');
      assert.equal(billingRes.status, 401);

      const productsRes = await apiFetch(
        `/api/tenants/${sessions.kopisenja.tenant.id}/products`
      );
      assert.equal(productsRes.status, 401);
    });

    it('rejects GET /api/storefront/orders without Authorization header', async () => {
      const res = await apiFetch('/api/storefront/orders', {
        tenantHost: kopisenjaHost
      });
      assert.equal(res.status, 401);
    });

    it('rejects merchant endpoints with a forged/invalid Bearer token', async () => {
      const billingRes = await apiFetch('/api/merchant/billing', {
        token: FORGED_BEARER_TOKEN
      });
      assert.equal(billingRes.status, 401);

      const productsRes = await apiFetch(
        `/api/tenants/${sessions.kopisenja.tenant.id}/products`,
        { token: FORGED_BEARER_TOKEN }
      );
      assert.equal(productsRes.status, 401);
    });
  });

  describe('2. 403 Privilege Escalation (RBAC Enforcement)', () => {
    it('blocks Merchant token from accessing GET /api/admin/stores', async () => {
      const res = await apiFetch('/api/admin/stores', {
        token: sessions.kopisenja.token
      });
      assert.equal(res.status, 403);
    });

    it('blocks Admin token from accessing Merchant endpoints', async () => {
      const billingRes = await apiFetch('/api/merchant/billing', {
        token: sessions.admin.token
      });
      assert.equal(billingRes.status, 403);

      const productsRes = await apiFetch(
        `/api/tenants/${sessions.kopisenja.tenant.id}/products`,
        { token: sessions.admin.token }
      );
      assert.equal(productsRes.status, 403);
    });
  });

  describe('3. 403 / 404 IDOR & Cross-Tenant Isolation', () => {
    it('blocks kopisenja merchant from modifying or deleting techgear product via techgear tenantId (403)', async () => {
      const patchRes = await apiFetch(
        `/api/tenants/${sessions.techgear.tenant.id}/products/${techgearProduct.id}`,
        {
          method: 'PATCH',
          token: sessions.kopisenja.token,
          body: { name: 'Hijacked Product Name' }
        }
      );
      assert.ok(
        patchRes.status === 403 || patchRes.status === 404,
        `Expected 403 or 404 on cross-tenant PATCH, got ${patchRes.status}`
      );

      const deleteRes = await apiFetch(
        `/api/tenants/${sessions.techgear.tenant.id}/products/${techgearProduct.id}`,
        {
          method: 'DELETE',
          token: sessions.kopisenja.token
        }
      );
      assert.ok(
        deleteRes.status === 403 || deleteRes.status === 404,
        `Expected 403 or 404 on cross-tenant DELETE, got ${deleteRes.status}`
      );
    });

    it('blocks kopisenja merchant from modifying or deleting techgear product via kopisenja tenantId (404)', async () => {
      const patchRes = await apiFetch(
        `/api/tenants/${sessions.kopisenja.tenant.id}/products/${techgearProduct.id}`,
        {
          method: 'PATCH',
          token: sessions.kopisenja.token,
          body: { name: 'Hijacked Via Own Tenant' }
        }
      );
      assert.ok(
        patchRes.status === 403 || patchRes.status === 404,
        `Expected 403 or 404 on product IDOR PATCH, got ${patchRes.status}`
      );

      const deleteRes = await apiFetch(
        `/api/tenants/${sessions.kopisenja.tenant.id}/products/${techgearProduct.id}`,
        {
          method: 'DELETE',
          token: sessions.kopisenja.token
        }
      );
      assert.ok(
        deleteRes.status === 403 || deleteRes.status === 404,
        `Expected 403 or 404 on product IDOR DELETE, got ${deleteRes.status}`
      );

      // Confirm techgear's product remains intact and unmodified
      const verifyRes = await apiFetch(
        `/api/tenants/${sessions.techgear.tenant.id}/products?page=1&limit=50`,
        { token: sessions.techgear.token }
      );
      assert.equal(verifyRes.status, 200);
      const stillThere = (verifyRes.body?.data || []).find((p) => p.id === techgearProduct.id);
      assert.ok(stillThere, 'Techgear product must remain intact after rejected IDOR attempts');
      assert.equal(stillThere.name, techgearProduct.name);
    });

    it('excludes techgear products when browsing kopisenja storefront catalog', async () => {
      const res = await apiFetch(
        `/api/storefront/products?tenant=${encodeURIComponent(kopisenjaHost)}&page=1&limit=48`
      );
      assert.equal(
        res.status,
        200,
        `Expected kopisenja storefront products to return 200, got ${res.status}: ${JSON.stringify(res.body)}`
      );

      const productIds = (res.body?.data || []).map((p) => p.id);
      assert.equal(
        productIds.includes(techgearProduct.id),
        false,
        `Techgear product ${techgearProduct.id} leaked into kopisenja storefront catalog`
      );
    });
  });

  describe('4. Midtrans Webhook Signature Verification', () => {
    it('rejects POST /api/webhooks/midtrans with an invalid signature_key (401 or 403)', async () => {
      const res = await apiFetch('/api/webhooks/midtrans', {
        method: 'POST',
        body: {
          order_id: 'ORD-FORGED-0001',
          status_code: '200',
          gross_amount: '50000.00',
          signature_key: '0'.repeat(128),
          transaction_status: 'settlement',
          transaction_id: 'tx-forged-12345',
          fraud_status: 'accept'
        }
      });

      assert.ok(
        res.status === 401 || res.status === 403,
        `Expected 401 or 403 for invalid Midtrans signature, got ${res.status}`
      );
    });
  });

  describe('5. Rate Limiting (429 Too Many Requests)', () => {
    it('triggers 429 on rapid burst of failed login requests', async (t) => {
      if (process.env.SKIP_RATE_LIMIT_TEST === 'true') {
        t.skip('Skipped because SKIP_RATE_LIMIT_TEST=true');
        return;
      }

      const statuses = [];
      for (let i = 0; i < 14; i += 1) {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: {
            email: 'rate-limit-probe@example.com',
            password: 'WrongPassword123!'
          }
        });
        statuses.push(res.status);
        if (res.status === 429) {
          break;
        }
      }

      assert.ok(
        statuses.includes(429),
        `Expected auth rate limiter to return 429 within 14 rapid attempts, got statuses: [${statuses.join(', ')}]`
      );
    });
  });
});
