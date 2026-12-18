import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Vault } from '../../apps/server/src/services/vault';

it.runIf(process.platform === 'win32')(
  'dPAPI 只保存密文，并支持本机读取和删除',
  async () => {
    const tmp = await mkdtemp(join(tmpdir(), 'gp-secret-'));
    try {
      const vault = new Vault(tmp);
      const id = randomUUID();
      const value = `中文密钥 ${randomUUID()}`;
      await vault.set(id, value);
      expect(await vault.get(id)).toBe(value);
      expect((await readFile(join(tmp, 'secrets', id))).includes(Buffer.from(value))).toBe(false);
      await expect(vault.get('../data.sqlite')).rejects.toThrow();
      await vault.set(id, '');
      expect(await vault.list()).toEqual([]);
    }
    finally {
      await rm(tmp, { recursive: true, force: true });
    }
  },
  65000,
);
