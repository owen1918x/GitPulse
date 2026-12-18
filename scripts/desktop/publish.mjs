import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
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

export async function releaseChanges(version, directory = 'docs/releases') {
  validateVersion(version, '0.0.0');
  const source = await readFile(join(directory, `${version}.md`), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT')
      throw error;
    return '';
  });
  const body = source.replaceAll('\r\n', '\n').trim();
  if (!body)
    return '';
  assert(body.length <= 2000 && !body.includes('\0'), '版本日志过长或包含非法字符');
  assert(body.split('\n').every(line => /^- \S/.test(line)), '版本日志请每行填写一条以「- 」开头的更新');
  return body;
}

async function verifyFile(directory, item, limitMiB) {
  const digest = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(join(directory, item.file))) {
    size += chunk.length;
    assert(size <= limitMiB * 1024 * 1024, '发行文件超出客户端限制');
    digest.update(chunk);
  }
  assert(size > 0);
  assert.equal(digest.digest('hex'), item.sha256);
}

export async function assets(directory, version, key) {
  const hashes = new Map();
  for (const [platform, arch] of [['win32', 'x64'], ['darwin', 'arm64'], ['darwin', 'x64']]) {
    const manifest = `gitpulse-${platform}-${arch}.json`;
    const bytes = await readFile(join(directory, manifest));
    assert(bytes.length <= 16384);
    const release = verifyManifest(bytes.toString(), key, platform, arch, '0.0.0');
    assert(release?.version === version, '发行资源与目标不符');
    hashes.set(manifest, createHash('sha256').update(bytes).digest('hex'));
    await verifyFile(directory, release, 350);
    hashes.set(release.file, release.sha256);
    if (platform === 'win32') {
      assert(release.patch, '缺少 Windows 更新资源');
      await verifyFile(directory, release.patch, 100);
      hashes.set(release.patch.file, release.patch.sha256);
    }
  }
  return hashes;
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
export function changesSection(changes) {
  return changes ? ['## 版本更新', changes, '## 安装与更新'] : [];
}
async function publish() {
  const { GITHUB_SHA: sha, VERSION: version, GITPULSE_UPDATE_PUBLIC_KEY: key } = process.env;
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
  assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  assert.equal(version, JSON.parse(await readFile('package.json', 'utf8')).version);
  const changes = await releaseChanges(version);
  const tag = `v${version}`;
  const releases = releaseHistory();
  assert(!releases.some(r => r.tag_name === tag), '已存在该版本或草稿，请核对后再操作');
  const previous = releases.filter(r => !r.draft && !r.prerelease);
  for (const r of previous) validateVersion(version, r.tag_name.replace(/^v/, ''));
  const hashes = await assets('release', version, key);
  assert.equal(api('git/ref/heads/main').object.sha, sha, 'main 已更新，请重新构建');
  assert(!api(`git/matching-refs/tags/${tag}`).some(ref => ref.ref === `refs/tags/${tag}`), '标签已存在');
  const signed = process.env.PLATFORM_SIGNED === 'true';
  const notes = [
    ...changesSection(changes),
    '升级前请备份数据并退出托盘或菜单栏中的 GitPulse。',
    'Windows x64 · 下载 x64.exe 安装。',
    'macOS · Apple 芯片下载 arm64.dmg，Intel 芯片下载 x64.dmg。打开磁盘映像后将 GitPulse 拖入「应用程序」，推出映像后从安装位置启动。',
    signed ? 'Windows 安装包已进行代码签名。macOS 应用使用 Developer ID 签名。' : 'Windows 安装包未进行代码签名，系统可能提示未知发布者。macOS 应用仅使用临时签名，未通过 Apple 公证，Gatekeeper 可能阻止打开。如需受信任的安装包，请等待正式签名版本。',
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
