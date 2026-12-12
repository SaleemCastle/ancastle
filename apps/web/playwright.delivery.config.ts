import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Run through e2e/run-poultry.mjs against its owned disposable PostgreSQL database.
export default defineConfig({ ...base, testMatch: '**/delivery.browser.ts' });
