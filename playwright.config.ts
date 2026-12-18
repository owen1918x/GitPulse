import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { defineConfig } from '@playwright/test';

const port = 47279;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 60000,
  use: { baseURL, viewport: { width: 1440, height: 960 }, screenshot: 'only-on-failure' },
  webServer: {
    command: 'node dist/server.mjs',
    url: baseURL,
    reuseExistingServer: false,
    env: {
      GITPULSE_HOME: process.env.GITPULSE_TEST_DIR || mkdtempSync(join(tmpdir(), 'gitpulse-test-')),
      GITPULSE_PORT: String(port),
    },
  },
});
