import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { signingPlan } from './signing-plan.ts';

const repo = 'owen1918x/GitPulse';
const environment = 'release';
const endpoint = `repos/${repo}/environments/${environment}`;
const secret = 'GITPULSE_SIGNING_KEY';
const variable = 'GITPULSE_UPDATE_PUBLIC_KEY';

function run(file, args, input, failure) {
  const result = spawnSync(file, args, {
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
    env: { ...process.env, GH_HOST: 'github.com', GH_DEBUG: '', GH_PROMPT_DISABLED: '1' },
  });
  if (result.status !== 0)
    throw new Error(failure);
  return result.stdout.trim();
}

function dpapi(action, input) {
  const powershell = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const cmd = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}($data,$null,'CurrentUser'))`;
  return run(powershell, ['-NoProfile', '-NonInteractive', '-Command', cmd], input, '无法使用当前 Windows 用户保护或读取发布私钥');
}

function load(file) {
  let encrypted;
  try {
    encrypted = readFileSync(file, 'utf8');
  }
  catch (error) {
    if (error.code === 'ENOENT')
      return;
    throw error;
  }
  const der = dpapi('Unprotect', encrypted);
  const key = createPrivateKey({ key: Buffer.from(der, 'base64'), type: 'pkcs8', format: 'der' });
  if (key.asymmetricKeyType !== 'ed25519')
    throw new Error('私钥类型不符');
  return { der, publicKey: createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64') };
}

function initialize(file) {
  const { privateKey } = generateKeyPairSync('ed25519');
  const encoded = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, dpapi('Protect', encoded), { flag: 'wx', flush: true });
  const pair = load(file);
  if (pair?.der !== encoded)
    throw new Error('本机密钥恢复验证失败');
  return pair;
}

function setup() {
  if (process.platform !== 'win32')
    throw new Error('请在 Windows 发布设备运行');
  const gh = join(process.env.ProgramFiles, 'GitHub CLI/gh.exe');
  const file = join(process.env.LOCALAPPDATA, 'GitPulseSigning/owen1918x-GitPulse.dpapi');
  function list(type) {
    const raw = run(gh, ['api', '--paginate', '--slurp', `${endpoint}/${type}`], undefined, '请检查 GitHub CLI 登录、release 环境及密钥和变量管理权限');
    const pages = JSON.parse(raw);
    if (!pages.length || pages.some(page => !Array.isArray(page[type])))
      throw new Error('无法确认远端配置');
    return pages.flatMap(page => page[type]);
  }
  function inspect() {
    const entry = list('variables').find(item => item.name.toUpperCase() === variable);
    const hasSecret = list('secrets').some(item => item.name.toUpperCase() === secret);
    return { publicKey: entry ? entry.value ?? '' : undefined, hasSecret };
  }

  const remote = inspect();
  const local = load(file);
  const plan = signingPlan(remote, local?.publicKey);
  if (plan === 'configured') {
    console.log('release 已配置更新变量和密钥，未修改。密钥配对由发布流水线验签确认。');
    return;
  }
  const pair = local ?? initialize(file);
  if (!remote.publicKey) {
    // POST creates only. A concurrently created variable must not be replaced.
    run(gh, ['api', '--method', 'POST', `${endpoint}/variables`, '--input', '-'], JSON.stringify({ name: variable, value: pair.publicKey }), '创建公钥变量失败，请核对远端配置后重试');
  }
  if (signingPlan(inspect(), pair.publicKey) !== 'restore-secret')
    throw new Error('远端配置已变更，停止上传');
  run(gh, ['secret', 'set', secret, '--repo', repo, '--env', environment], pair.der, '上传密钥失败，请在本机重试');
  if (signingPlan(inspect(), pair.publicKey) !== 'configured')
    throw new Error('远端配置尚未生效，请稍后重试');
  console.log('release 更新密钥配置完成。本机恢复文件已由当前用户 DPAPI 加密。');
}

try {
  setup();
}
catch (error) {
  console.error(error.code || error.name !== 'Error' ? '未能完成配置，请检查 Windows 用户目录、密钥文件和 GitHub CLI 安装。' : error.message);
  process.exitCode = 1;
}
