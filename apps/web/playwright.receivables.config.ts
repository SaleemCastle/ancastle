import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
    ...base,
    testMatch: '**/receivables.browser.ts',
    use: { ...base.use, actionTimeout: 12_000 },
});
