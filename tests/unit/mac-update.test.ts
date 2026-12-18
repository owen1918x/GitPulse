import { beforeEach, expect, it, vi } from 'vitest';
import { exchangeMacBundle, verifyBundle } from '../../apps/desktop/src/main/mac-update';

const commands = vi.hoisted(() => ({
  execFileSync: vi.fn(),
  spawnSync: vi.fn(),
}));
vi.mock('node:child_process', () => commands);
beforeEach(() => {
  vi.resetAllMocks();
  commands.execFileSync.mockImplementation((file: string, args: string[]) => {
    if (file.endsWith('/file'))
      return process.arch === 'arm64' ? 'arm64' : 'x86_64';
    if (file.endsWith('/plutil'))
      return ({ CFBundleIdentifier: 'local.gitpulse.desktop', CFBundleExecutable: 'GitPulse', CFBundleShortVersionString: '1.0.0' } as Record<string, string>)[args[1]];
    return '';
  });
});

it('developer ID 版本要求同团队签名和 Gatekeeper 检查', () => {
  commands.spawnSync.mockReturnValue({ status: 0, stderr: 'TeamIdentifier=ABC1234567' });
  verifyBundle('current', 'next', '1.0.0');
  expect(commands.execFileSync).toHaveBeenCalledWith('/usr/bin/codesign', expect.arrayContaining([expect.stringContaining('ABC1234567')]), expect.anything());
  expect(commands.execFileSync).toHaveBeenCalledWith('/usr/sbin/spctl', expect.anything(), expect.anything());
  commands.spawnSync.mockReturnValue({ status: 0, stderr: '' });
  expect(() => verifyBundle('current', 'next', '1.0.0')).toThrow('developer team');
});
it('临时签名也要求完整性和版本，交换失败不能被忽略', () => {
  commands.spawnSync.mockReturnValue({ status: 0, stderr: 'Signature=adhoc' });
  verifyBundle('current', 'next', '1.0.0');
  expect(commands.execFileSync).toHaveBeenCalledWith('/usr/bin/codesign', ['--verify', '--deep', '--strict', 'next'], expect.anything());
  expect(() => verifyBundle('current', 'next', '2.0.0')).toThrow();
  commands.execFileSync.mockImplementationOnce(() => {
    throw new Error('busy');
  });
  expect(() => exchangeMacBundle('current', 'next', true)).toThrow('busy');
});
