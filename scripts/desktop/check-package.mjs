import { createHash } from 'node:crypto';
import { lstatSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';

// Use the same ASAR reader as the current packager. Never execute packaged code.
const require = createRequire(import.meta.url);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
class CheckError extends Error {}
const allowed
  = /^(?:package\.json|main\.mjs|git-worker\.mjs|service-worker\.mjs|preload\.cjs|web(?:\/(?:index\.html|mark\.svg|shadcn-vue-LICENSE\.txt|assets(?:\/[\w-][\w.-]*\.(?:css|js))?))?)$/;

export function checkArchive(archive) {
  const files = new Set();
  try {
    for (const entry of asar.listPackage(archive)) {
      const name = entry.replaceAll('\\', '/').slice(1);
      if (!allowed.test(name))
        throw new CheckError('应用归档含有发布清单之外的路径');
      const info = asar.statFile(archive, entry.slice(1), false);
      if (info.files)
        continue;
      if (info.link || info.unpacked || !info.size)
        throw new CheckError('应用归档包含链接、外置文件或空文件');
      const digest = createHash('sha256')
        .update(asar.extractFile(archive, entry.slice(1)))
        .digest('hex');
      if (digest !== info.integrity?.hash)
        throw new CheckError('应用归档内容校验失败');
      files.add(name);
    }
    for (const name of [
      'package.json',
      'main.mjs',
      'git-worker.mjs',
      'service-worker.mjs',
      'web/index.html',
      'web/mark.svg',
      'web/shadcn-vue-LICENSE.txt',
    ]) {
      if (!files.has(name))
        throw new CheckError('应用归档缺少必需文件');
    }
    const pkg = JSON.parse(asar.extractFile(archive, 'package.json').toString());
    if (pkg.name !== 'gitpulse' || pkg.main !== 'main.mjs' || pkg.type !== 'module')
      throw new CheckError('桌面入口配置不正确');
    if (pkg.productName === 'GitPulse' && !files.has('preload.cjs'))
      throw new CheckError('预加载脚本缺失');
    const html = asar.extractFile(archive, join('web', 'index.html')).toString();
    const refs = Array.from(html.matchAll(/\b(?:src|href)=["']\/([^"']+)["']/g), match => match[1]);
    if (
      !refs.some(ref => ref.endsWith('.js'))
      || !refs.some(ref => ref.endsWith('.css'))
      || refs.some(ref => !files.has(`web/${ref}`))
    ) {
      throw new CheckError('首页入口资源不完整');
    }
    return files.size;
  }
  finally {
    asar.uncache(archive);
  }
}

if (import.meta.main) {
  const { target, executable, mac } = await import('./output.mjs');
  try {
    const binary = lstatSync(executable);
    if (!binary.isFile() || !binary.size)
      throw new CheckError('缺少可执行文件');
    for (const path of readdirSync(target, { recursive: true })) {
      if (
        /(?:^|[\\/])(?:\.env(?:\..*)?|\.git|\.gitpulse|\.local|app\.asar\.unpacked|.*\.(?:db|sqlite3?|pem|pfx|key|log)(?:-wal|-shm)?)$/i.test(
          path,
        )
      ) {
        throw new CheckError('发布目录包含本地数据或未归档资源');
      }
    }
    const files = checkArchive(join(target, mac ? 'Contents/Resources' : 'resources', 'app.asar'));
    process.stdout.write(`${JSON.stringify({ ok: true, files })}\n`);
  }
  catch (error) {
    // Parser errors can quote unexpected file contents. Only print controlled diagnostics.
    process.stderr.write(
      error instanceof CheckError
        ? `${error.message}\n`
        : '无法读取桌面产物，请检查发布目录与归档格式\n',
    );
    process.exitCode = 1;
  }
}
