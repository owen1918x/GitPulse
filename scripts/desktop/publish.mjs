import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { newerVersion, verifyManifest } from '../../apps/desktop/src/main/update-policy.ts';

const repo = 'owen1918x/GitPulse';
function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}
function api(path) {
  return JSON.parse(gh('api', `repos/${repo}/${path}`));
}

export function validateVersion(version, previous) {
  assert(newerVersion(version, previous), '发行版本必须高于现有稳定版');
}

export async function assets(directory, version, key) {
  const manifest = 'gitpulse-win32-x64.json';
  const bytes = await readFile(join(directory, manifest));
  assert(bytes.length <= 16384);
  const release = verifyManifest(bytes.toString(), key, 'win32', 'x64', '0.0.0');
  assert(release?.patch && release.version === version, '发行资源与目标不符');
  const digest = data => createHash('sha256').update(data).digest('hex');
  for (const [item, limit] of [[release, 350], [release.patch, 100]]) {
    const contents = await readFile(join(directory, item.file));
    assert(contents.length > 0 && contents.length <= limit * 1024 * 1024);
    assert.equal(digest(contents), item.sha256);
  }
  return new Map([[manifest, digest(bytes)], [release.file, release.sha256], [release.patch.file, release.patch.sha256]]);
}

export function releaseHistory(load = api) {
  const history = [];
  for (let page = 1; ; page++) {
    const list = load(`releases?per_page=100&page=${page}`);
    history.push(...list);
    if (list.length < 100)
      return history;
  }
}
async function publish() {
  const { GITHUB_SHA: sha, VERSION: version, GITPULSE_UPDATE_PUBLIC_KEY: key } = process.env;
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
  assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  assert.equal(version, JSON.parse(await readFile('package.json', 'utf8')).version);
  const tag = `v${version}`;
  const releases = releaseHistory();
  assert(!releases.some(r => r.tag_name === tag), '已存在该版本或草稿，请核对后再操作');
  const previous = releases.filter(r => !r.draft && !r.prerelease);
  validateVersion(version, '0.0.0');
  for (const r of previous) validateVersion(version, r.tag_name.replace(/^v/, ''));
  const hashes = await assets('release', version, key);
  assert.equal(api('git/ref/heads/main').object.sha, sha, 'main 已更新，请重新构建');
  assert(!api(`git/matching-refs/tags/${tag}`).some(ref => ref.ref === `refs/tags/${tag}`), '标签已存在');
  const signed = process.env.PLATFORM_SIGNED === 'true';
  const notes = [
    'Windows x64 · 下载 Setup.exe 安装。升级前请备份数据并退出托盘应用。',
    signed ? 'Windows 安装包已进行代码签名。' : '此安装包未做 Windows 代码签名，系统可能提示未知发布者。',
    '应用更新使用 Ed25519 签名清单。旧版未内置更新公钥时，请先手动安装此版本。无需手工下载或替换 ASAR 文件。',
    `构建提交 ${sha}`,
    ...Array.from(hashes, ([file, hash]) => `- ${file} SHA-256 \`${hash}\``),
  ].join('\n\n');
  // The stable endpoint changes only after all draft assets match local hashes.
  gh('release', 'create', tag, '--repo', repo, '--draft', '--target', sha, '--title', `GitPulse ${tag}`, '--notes', notes, ...Array.from(hashes.keys(), name => join('release', name)));
  const draft = releaseHistory().find(r => r.tag_name === tag);
  assert(draft?.draft && draft.target_commitish === sha && draft.assets.length === hashes.size);
  for (const asset of draft.assets) {
    assert.equal(asset.state, 'uploaded');
    assert.equal(asset.digest, `sha256:${hashes.get(asset.name)}`);
    hashes.delete(asset.name);
  }
  assert.equal(hashes.size, 0);
  assert.equal(api('git/ref/heads/main').object.sha, sha);
  gh('release', 'edit', tag, '--repo', repo, '--draft=false', '--latest');
  assert.equal(api('releases/latest').tag_name, tag);
  console.log(`https://github.com/${repo}/releases/tag/${tag}`);
}

if (import.meta.main)
  await publish();
