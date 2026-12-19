import type { Config } from './config';
import type { Stats } from './statistics';

type Identity = Stats['people'][number];

export function personId(config: Config, email: string) {
  return (Object.hasOwn(config.aliases, email) && config.aliases[email].id) || email;
}
export function defaultPeople(config: Config): string[] {
  const scope = config.defaultScope || 'me';
  if (scope === 'all')
    return [];
  if (scope === 'me')
    return config.meId ? [`id:${config.meId}`] : config.me ? [config.me] : [];
  return [`scope:${scope}`];
}
export function isSelf(config: Config, p: Identity) {
  return config.meId ? config.meId === personId(config, p.email) : !!config.me && (config.me === p.name || config.me === p.email);
}
export function updateMembership(config: Config, ids: string[], action: '关注' | '取消关注' | '忽略' | '恢复') {
  const followed = new Set(config.following);
  const ignored = new Set(config.ignored);
  for (const id of ids) {
    if (action === '关注' && !ignored.has(id))
      followed.add(id);
    if (action === '取消关注' || action === '忽略')
      followed.delete(id);
    if (action === '忽略')
      ignored.add(id);
    if (action === '恢复')
      ignored.delete(id);
  }
  config.following = [...followed];
  config.ignored = [...ignored];
}

// Keep the primary person's identifier, including when a second mailbox is added.
export function mergeMembership(config: Config, items: Identity[], id: string) {
  const merged = new Set(items.map(p => personId(config, p.email)));
  function replace(values: string[]) {
    return [...new Set(values.map(v => merged.has(v) ? id : v))];
  }
  config.ignored = replace(config.ignored);
  config.following = replace(config.following).filter(v => !config.ignored.includes(v));
  config.collections = config.collections.map(c => ({ ...c, members: replace(c.members) }));
}
export function restoreIdentity(config: Config, p: Identity, newId: string) {
  const id = personId(config, p.email);
  const aliases = { ...config.aliases };
  delete aliases[p.email];
  const split = Object.values(aliases).some(alias => alias.id === id);
  // A primary mailbox may still be the ID of the person it is leaving.
  // Preserve that person's links and assign the detached mailbox its own ID.
  if (Object.values(aliases).some(alias => alias.id === p.email))
    aliases[p.email] = { id: split ? newId : id, name: p.author || p.email, team: '', bot: p.bot };
  const restored = aliases[p.email]?.id || p.email;
  if (!split && id !== restored)
    mergeMembership(config, [p], restored);
  if (!split && isSelf(config, p)) {
    config.meId = restored;
    config.me = p.author || p.email;
  }
  config.aliases = aliases;
}
