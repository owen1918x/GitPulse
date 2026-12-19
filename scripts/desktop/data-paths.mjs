import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

// Resolve junctions even if the database/profile has not been created yet.
function canonical(path) {
  try {
    return realpathSync.native(path);
  }
  catch (error) {
    const parent = dirname(path);
    if (error.code !== 'ENOENT' || parent === path)
      throw error;
    return join(canonical(parent), relative(parent, path));
  }
}

function within(dir, target) {
  const rel = relative(dir, target);
  return !isAbsolute(rel) && !rel.startsWith(`..${sep}`) && rel !== '..';
}

export function checkDataPaths(development, args, configuredHome, root = '.') {
  const local = resolve(root, '.local');
  const dev = join(local, 'dev-desktop');
  const web = join(local, 'dev-web');
  const data = resolve(configuredHome || join(homedir(), '.gitpulse'));
  const profileArgs = args.filter(arg => /^[-/]+user-data-dir(?:=|$)/i.test(arg));
  if (development) {
    if (profileArgs.length)
      throw new Error('开发版使用独立的 Electron 配置目录');
    for (const path of [local, dev, join(dev, 'profile'), join(dev, 'data.sqlite')]) {
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1))
        throw new Error('开发数据目录或数据库存在文件链接，请检查 .local/dev-desktop');
    }
    return;
  }
  const reserved = [dev, web].map(canonical);
  const paths = [data, join(data, 'data.sqlite')];
  for (const arg of profileArgs) {
    if (!arg.includes('=') || arg.endsWith('='))
      throw new Error('请使用 --user-data-dir=目录 指定正式版配置目录');
    paths.push(resolve(arg.slice(arg.indexOf('=') + 1)));
  }
  for (const target of paths.map(canonical)) {
    if (reserved.some(dir => within(dir, target)))
      throw new Error('正式数据和配置不得指向开发目录，请检查 GITPULSE_HOME 与 --user-data-dir');
  }
}
