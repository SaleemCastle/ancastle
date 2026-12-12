import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.validation.js';

const validEnvironment = {
  NODE_ENV: 'test',
  API_PORT: '4000',
  WEB_APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/ancastle',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  LOG_LEVEL: 'info',
};

describe('validateEnvironment', () => {
  it('returns validated and transformed configuration', () => {
    const result = validateEnvironment(validEnvironment);

    expect(result).toMatchObject({
      NODE_ENV: 'test',
      API_PORT: 4000,
      WEB_APP_URL: 'http://localhost:3000',
      LOG_LEVEL: 'info',
    });
  });

  it('applies supported defaults', () => {
    const {
      NODE_ENV: _nodeEnv,
      API_PORT: _apiPort,
      LOG_LEVEL: _logLevel,
      ...environment
    } = validEnvironment;

    const result = validateEnvironment(environment);

    expect(result.NODE_ENV).toBe('development');
    expect(result.API_PORT).toBe(4000);
    expect(result.LOG_LEVEL).toBe('info');
    expect(result.SALES_FULFILMENT_ENABLED).toBe('false');
    expect(result.M6_INVOICE_ISSUANCE_ENABLED).toBe('false');
    expect(result.M6_INVOICE_TAX_POLICY_READY).toBe('false');
    expect(result.NOTIFICATION_WORKER_ENABLED).toBe('true');
    expect(result.M6_INVOICE_TAX_POLICY_CONFIG).toBe(
      '{"state":"PENDING_POLICY"}',
    );
  });

  it('accepts only explicit server fulfilment activation values', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        SALES_FULFILMENT_ENABLED: 'true',
      }).SALES_FULFILMENT_ENABLED,
    ).toBe('true');
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        SALES_FULFILMENT_ENABLED: '1',
      }),
    ).toThrow(/SALES_FULFILMENT_ENABLED/);
  });

  it('accepts only explicit notification worker activation values', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        NOTIFICATION_WORKER_ENABLED: 'false',
      }).NOTIFICATION_WORKER_ENABLED,
    ).toBe('false');
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        NOTIFICATION_WORKER_ENABLED: '0',
      }),
    ).toThrow(/NOTIFICATION_WORKER_ENABLED/);
  });

  it('rejects missing required configuration', () => {
    const { DATABASE_URL: _databaseUrl, ...environment } = validEnvironment;

    expect(() => validateEnvironment(environment)).toThrow(/DATABASE_URL/);
  });

  it('rejects invalid application configuration', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        API_PORT: '99999',
        WEB_APP_URL: 'not-a-url',
      }),
    ).toThrow(/Invalid environment configuration/);
  });

  it('rejects weak authentication secrets', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        JWT_SECRET: 'short',
      }),
    ).toThrow(/JWT_SECRET/);
  });
});
