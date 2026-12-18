export interface SigningState {
  publicKey?: string
  hasSecret: boolean
}

// A deployment secret cannot be read back. Never infer its identity from its name.
export function signingPlan(remote: SigningState, localPublicKey?: string) {
  if (remote.publicKey !== undefined && (!remote.publicKey || (localPublicKey && localPublicKey !== remote.publicKey)))
    throw new Error('release 环境公钥与本机不匹配，请保留现有配置并核对原发布设备');
  if (remote.hasSecret) {
    if (!remote.publicKey)
      throw new Error('release 已有私钥但缺少公钥，请从原发布设备核对并恢复公钥');
    return 'configured';
  }
  if (localPublicKey)
    return remote.publicKey ? 'restore-secret' : 'restore-pair';
  if (remote.publicKey !== undefined)
    throw new Error('release 已有公钥，请在保存对应私钥的原发布设备上恢复');
  return 'initialize';
}
