import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { execa } from 'execa';

const dir = await mkdtemp(join(tmpdir(), 'gitpulse-package-test-'));
try {
  const options = {
    stdio: 'inherit',
    env: {
      GITPULSE_RELEASE_DIR: dir,
      GITPULSE_HOME: join(dir, 'home'),
      GITPULSE_PLATFORM_SIGN: 'false',
    },
  };
  await execa('pnpm', ['desktop'], options);
  await execa(process.execPath, ['scripts/smoke.mjs'], options);
}
finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
