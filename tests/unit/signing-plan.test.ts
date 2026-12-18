import { expect, it } from 'vitest';
import { signingPlan } from '../../scripts/desktop/signing-plan';

it('仅空环境且没有备份时初始化更新密钥，重复运行不覆盖已有配置', () => {
  expect(signingPlan({ hasSecret: false })).toBe('initialize');
  expect(signingPlan({ hasSecret: false }, 'mock')).toBe('restore-pair');
  expect(signingPlan({ hasSecret: false, publicKey: 'mock' }, 'mock')).toBe('restore-secret');
  expect(signingPlan({ hasSecret: true, publicKey: 'mock' }, 'mock')).toBe('configured');
  expect(signingPlan({ hasSecret: true, publicKey: 'mock' })).toBe('configured');
});

it('已有未知私钥、公钥不匹配或备份丢失均停止配置', () => {
  expect(() => signingPlan({ hasSecret: true }, 'mock')).toThrow();
  expect(() => signingPlan({ hasSecret: false, publicKey: 'other' }, 'mock')).toThrow();
  expect(() => signingPlan({ hasSecret: true, publicKey: 'other' }, 'mock')).toThrow();
  expect(() => signingPlan({ hasSecret: false, publicKey: 'mock' })).toThrow();
  expect(() => signingPlan({ hasSecret: false, publicKey: '' })).toThrow();
});
