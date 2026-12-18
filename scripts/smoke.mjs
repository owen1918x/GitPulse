import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { execa } from 'execa';
import { executable } from './desktop/output.mjs';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const address = server.address();
  await new Promise(resolve => server.close(resolve));
  return String(address.port);
}
async function exercise(dir) {
  const fixture = join(dir, 'fixture');
  await mkdir(fixture);
  const git = (...args) =>
    execa(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        `core.hooksPath=${join(dir, 'no-hooks')}`,
        ...args,
      ],
      { cwd: fixture, env: { GIT_CONFIG_GLOBAL: join(dir, 'empty'), GIT_CONFIG_NOSYSTEM: '1' } },
    );
  await git('init', '-b', 'main');
  await writeFile(join(fixture, 'example.ts'), 'export const a = 1\n');
  await git('add', 'example.ts');
  await git('commit', '-m', 'feat: smoke fixture');
  const { stdout: day } = await git('log', '-1', '--format=%as');

  const result = await execa(executable, ['--smoke-test'], {
    cwd: dir,
    env: { GITPULSE_HOME: dir, GITPULSE_PORT: await freePort(), GITPULSE_FIXTURE_DAY: day },
    timeout: 30000,
    reject: false,
    windowsHide: true,
  });
  const output = JSON.parse(
    await readFile(join(dir, 'desktop-test.json'), 'utf8').catch(() => '{}'),
  );
  if (result.exitCode !== 0 || !output.ok)
    throw new Error(output.error || result.stderr || result.shortMessage || '桌面测试失败');
  if (!Number.isSafeInteger(output.servicePid) || output.mainPid === output.servicePid)
    throw new Error('服务未在独立进程启动');
  try {
    process.kill(output.servicePid, 0);
    throw new Error('后台服务未退出');
  }
  catch (error) {
    if (error.code !== 'ESRCH')
      throw error;
  }
  process.stdout.write(`${JSON.stringify(output)}\n`);
}
async function crash() {
  const dir = await mkdtemp(join(tmpdir(), 'gitpulse-desktop-crash-'));
  try {
    const result = await execa(executable, ['--smoke-test', '--smoke-service-exit'], {
      cwd: dir,
      env: { GITPULSE_HOME: dir },
      timeout: 15000,
      reject: false,
      windowsHide: true,
    });
    const output = JSON.parse(await readFile(join(dir, 'desktop-test.json'), 'utf8'));
    const health = JSON.parse(await readFile(join(dir, 'test-profile', 'health.json'), 'utf8'));
    if (
      result.exitCode !== 1
      || !output.error?.includes('后台服务已停止')
      || health.filter(h => h.source === 'service' && h.event === 'crash').length !== 1
    ) {
      throw new Error('后台服务异常退出未按预期处理');
    }
  }
  finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
const dir = await mkdtemp(join(tmpdir(), 'gitpulse-desktop-'));
try {
  await exercise(dir);
  await crash();
}
finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
