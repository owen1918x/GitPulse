import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Vault } from '../../apps/server/src/services/vault';

it('区分未配置、凭证文件不可读和解密失败，并提供对应恢复入口', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gp-vault-'));
  try {
    const vault = new Vault(root);
    expect(await vault.get('optional')).toBe('');
    await mkdir(join(root, 'secrets', 'model'), { recursive: true });
    await expect(vault.get('model')).rejects.toThrow('请在 AI 管理中重新配置 API Key');
    await writeFile(join(root, 'secrets', 'slack'), 'invalid');
    await expect(vault.get('slack')).rejects.toThrow('请在工作报告中重新配置 Slack Webhook');
  }
  finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20000);
