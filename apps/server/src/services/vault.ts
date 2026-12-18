import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execa } from 'execa';

interface Codec {
  encryptString: (s: string) => Buffer | Promise<Buffer>
  decryptString: (b: Buffer) => string | Promise<string>
  isEncryptionAvailable: () => boolean | Promise<boolean>
}
export class Vault {
  constructor(
    private root: string,
    private codec?: Codec,
  ) {}

  private file(id: string) {
    if (!/^[\w-]{1,80}$/.test(id))
      throw new Error('密钥名称无效');
    return join(this.root, 'secrets', id);
  }

  async list() {
    return readdir(join(this.root, 'secrets')).catch(() => [] as string[]);
  }

  private async dpapi(action: 'Protect' | 'Unprotect', input: Buffer) {
    if (process.platform !== 'win32')
      throw new Error('此平台请在桌面版保存凭据');
    const command = `Add-Type -AssemblyName System.Security; $ErrorActionPreference='Stop'; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}($b,$null,'CurrentUser'))`;
    const { stdout } = await execa(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { input: input.toString('base64'), windowsHide: true, timeout: 12000 },
    ).catch(() => {
      throw new Error('系统凭证保护不可用');
    });
    return Buffer.from(stdout, 'base64');
  }

  async set(id: string, value: string) {
    const path = this.file(id);
    if (!value) {
      await rm(path, { force: true });
      return;
    }
    try {
      await mkdir(join(this.root, 'secrets'), { recursive: true, mode: 0o700 });
      const bytes
        = process.platform !== 'win32' && this.codec && (await this.codec.isEncryptionAvailable())
          ? await this.codec.encryptString(value)
          : await this.dpapi('Protect', Buffer.from(value));
      await writeFile(path, bytes, { mode: 0o600 });
    }
    catch {
      throw new Error('凭证保存失败，请检查系统凭证服务和目录权限后重新配置');
    }
  }

  async get(id: string) {
    const path = this.file(id);
    const unavailable = () => new Error(
      id === 'slack'
        ? 'Slack 凭证不可用，请在工作报告中重新配置 Slack Webhook'
        : '模型凭证不可用，请在 AI 管理中重新配置 API Key',
    );
    const b = await readFile(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT')
        return null;
      throw unavailable();
    });
    if (!b)
      return '';
    try {
      const value = process.platform !== 'win32' && this.codec && (await this.codec.isEncryptionAvailable())
        ? await this.codec.decryptString(b)
        : (await this.dpapi('Unprotect', b)).toString();
      if (!value)
        throw unavailable();
      return value;
    }
    catch {
      throw unavailable();
    }
  }
}
