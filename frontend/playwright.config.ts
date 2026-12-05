import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const localChrome = path.join(
  process.env.LOCALAPPDATA ?? '',
  'ms-playwright',
  'chromium-1248',
  'chrome-win64',
  'chrome.exe',
);

export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
    viewport: { width: 1440, height: 900 },
    ...(fs.existsSync(localChrome) ? { launchOptions: { executablePath: localChrome } } : {}),
  },
});
