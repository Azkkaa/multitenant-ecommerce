import express from 'express';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { requestLogger } from './middleware/requestLogger.js';
import {
  securityHeaders,
  jsonBodyParser,
  generalLimiter,
  inputSanitizer,
  dynamicCors
} from './middleware/security.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import plansRoutes from './routes/plans.js';
import storefrontRoutes from './routes/storefront.js';
import storefrontAuthRoutes from './routes/storefrontAuth.js';
import storefrontVerificationRoutes from './routes/storefrontVerification.js';
import customDomainRoutes from './routes/customDomain.js';
import productsRoutes from './routes/products.js';
import tenantSettingsRoutes from './routes/tenantSettings.js';
import merchantOrdersRoutes from './routes/merchantOrders.js';
import merchantRoutes from './routes/merchant.js';
import webhooksRoutes from './routes/webhooks.js';
import { initWhatsAppBot } from './lib/baileys.js';

const app = express();

// Trust reverse proxy (Cloudflare / NGINX on VPS)
app.set('trust proxy', 1);

// Global Security Headers & Request Logger
app.use(securityHeaders);
app.use(requestLogger);
app.use(dynamicCors);
app.use(generalLimiter);
app.use(jsonBodyParser);
app.use(inputSanitizer);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Auth, Admin, Storefront, Tenant Management & Webhook Routes
app.use('/api/webhooks', webhooksRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/merchant', merchantRoutes);
app.use('/api/plans', plansRoutes);
app.use('/api/storefront', storefrontRoutes);
app.use('/api/storefront', storefrontAuthRoutes);
app.use('/api/storefront', storefrontVerificationRoutes);
app.use('/api/tenants/:tenantId/products', productsRoutes);
app.use('/api/tenants/:tenantId/settings', tenantSettingsRoutes);
app.use('/api/tenants/:tenantId/orders', merchantOrdersRoutes);
app.use('/api/tenants', customDomainRoutes);

// Catch-all for undefined routes
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found', requestId: req.id });
});

// Centralized Error Handler
app.use(errorHandler);

// Start server
app.listen(env.PORT, () => {
  logger.info(`Multi-tenant backend running on port ${env.PORT} [${env.NODE_ENV}]`);

  if (process.env.ENABLE_WHATSAPP_BOT === 'true') {
    initWhatsAppBot().catch((err) => {
      logger.error({ err }, 'Unhandled error while starting WhatsApp OTP bot');
    });
  }
});

export default app;
