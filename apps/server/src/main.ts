import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './app';

export { start };
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start()
    .then(() => process.stdout.write(`GitPulse http://127.0.0.1:${process.env.GITPULSE_PORT || 43127}`))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
