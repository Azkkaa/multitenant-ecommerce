import dotenv from 'dotenv';
import { z } from 'zod';
import { logger } from '../lib/logger.js';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  SUPABASE_URL: z.string().url().default('https://placeholder-project.supabase.co'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).default('placeholder_service_role_key'),
  CLOUDFLARE_ZONE_ID: z.string().default('placeholder_zone_id'),
  CLOUDFLARE_API_TOKEN: z.string().default('placeholder_token'),
  PRIMARY_SAAS_DOMAIN: z.string().default('etoko.my.id'),
  MANAGEMENT_ORIGIN: z.string().default('http://localhost:3001'),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default('noreply@etoko.my.id'),
  ENABLE_WHATSAPP_BOT: z.string().default('false'),
  JWT_ACCESS_SECRET: z.string().min(1).optional(),
  JWT_REFRESH_SECRET: z.string().min(1).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  MIDTRANS_IS_PRODUCTION: z.string().default('false'),
  MIDTRANS_SERVER_KEY: z.string().optional(),
  MIDTRANS_CLIENT_KEY: z.string().optional(),
  MIDTRANS_SIGNATURE_SECRET_KEY: z.string().optional()
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  logger.error({ errors: parsed.error.format() }, 'Invalid environment configuration');
  process.exit(1);
}

export const env = parsed.data;
