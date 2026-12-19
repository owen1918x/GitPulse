import type { Store } from '@gitpulse/database';
import type { Jobs } from '../modules/tasks/jobs';
import type { Vault } from '../services/vault';

export interface Desktop {
  directory?: (path: string) => Promise<void>
  reveal?: (path: string) => Promise<void>
  pick: () => Promise<string>
  startup: (enabled: boolean) => void | Promise<void>
  isEnabled: () => boolean | Promise<boolean>
  codec: ConstructorParameters<typeof Vault>[1]
}

export interface Context {
  store: Store
  jobs: Jobs
  vault: Vault
  desktop?: Desktop
}
