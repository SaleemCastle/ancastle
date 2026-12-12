import { z } from 'zod';

export const envSchema = z.object({
  // Release operators enable only after the M5 compatibility manifest is signed.
  SALES_FULFILMENT_ENABLED: z.enum(['false', 'true']).default('false'),
  M6_INVOICE_ISSUANCE_ENABLED: z.enum(['false', 'true']).default('false'),
  M6_INVOICE_TAX_POLICY_READY: z.enum(['false', 'true']).default('false'),
  NOTIFICATION_WORKER_ENABLED: z.enum(['false', 'true']).default('true'),
  // Parsed strictly by the issuance gate so invalid policy cannot prevent M5 API boot.
  M6_INVOICE_TAX_POLICY_CONFIG: z
    .string()
    .default('{"state":"PENDING_POLICY"}'),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  API_PORT: z.coerce.number().int().positive().max(65535).default(4000),

  WEB_APP_URL: z.url(),

  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (value) =>
        value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection URL',
    ),

  REDIS_URL: z
    .string()
    .min(1, 'REDIS_URL is required')
    .refine(
      (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
      'REDIS_URL must be a Redis connection URL',
    ),

  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must contain at least 32 characters'),

  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must contain at least 32 characters'),

  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),

  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(604800),

  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export type Environment = z.infer<typeof envSchema>;
