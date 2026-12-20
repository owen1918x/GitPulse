export * from './commit-groups';
export * from './config';
export * from './dates';
export * from './people';
export * from './project';
export * from './recall';
export * from './state';
export * from './statistics';
export * from './templates';
export * from './work-items';

export function redactWebhooks(text: string) {
  return text.replace(/https:\/\/hooks\.slack\.com\/services\/[\w/-]+/gi, '[Webhook 已隐藏]');
}

/** Only the host application knows how local credentials are protected. */
export interface SecretStore {
  get: (id: string) => Promise<string>
  set: (id: string, value: string) => Promise<void>
}
export * from './workspace-files';
