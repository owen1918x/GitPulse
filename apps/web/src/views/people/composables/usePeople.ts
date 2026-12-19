import type { Stats } from '@gitpulse/shared';
import { isSelf, personId, restoreIdentity, updateMembership } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { revision, useApp } from '@/client';

export type Person = Stats['people'][number];
export function usePeople() {
  const { post, state, filter, notify, save } = useApp();
  const people = ref<Person[]>([]);
  const search = ref('');
  const team = ref('');
  const scope = ref('已关注');
  const idOf = (p: Person) => personId(state.config, p.email);
  const followed = computed(() => new Set(state.config.following));
  const ignored = computed(() => new Set(state.config.ignored));
  function accepts(p: Person) {
    switch (scope.value) {
      case '已关注':return !p.bot && followed.value.has(idOf(p)) && !ignored.value.has(idOf(p));
      case '已忽略':return ignored.value.has(idOf(p));
      case '开发者':return !p.bot && !ignored.value.has(idOf(p));
      case '自动化':return p.bot;
      default:return true;
    }
  }
  const checks = ref<string[]>([]);
  const teams = computed(() => [...new Set(people.value.map(i => i.team).filter(Boolean))]);
  const checked = computed(() => new Set(checks.value));
  const selected = computed(() => people.value.filter(p => checked.value.has(p.email)));
  const visible = computed(() => {
    const seen = new Set<string>();
    return people.value.filter(
      p =>
        (!team.value || p.team === team.value)
        && accepts(p)
        && [p.author, p.email, p.name]
          .join(' ')
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    ).filter((p) => {
      if (scope.value !== '已关注')
        return true;
      const id = idOf(p);
      if (seen.has(id))
        return false;
      seen.add(id);
      return true;
    });
  });
  const all = computed(
    () => visible.value.length > 0 && visible.value.every(p => checked.value.has(p.email)),
  );
  let request = 0;
  const loading = ref(false);
  const failure = ref('');
  async function load() {
    const n = ++request;
    loading.value = true;
    failure.value = '';
    try {
      const data = await post<Stats>('/stats', {
        summary: true,
        filter: { ...filter, from: filter.to },
      });
      if (n !== request)
        return;
      people.value = data.people;
      const known = new Set(data.people.map(p => p.email));
      checks.value = checks.value.filter(email => known.has(email));
      if (team.value && !teams.value.includes(team.value))
        team.value = '';
    }
    catch (error) {
      if (n === request)
        failure.value = error instanceof Error ? error.message : '读取 Git 作者失败';
    }
    finally {
      if (n === request)
        loading.value = false;
    }
  }
  watch(revision, load, { immediate: true });
  function toggle() {
    const current = new Set(visible.value.map(p => p.email));
    checks.value = all.value
      ? checks.value.filter(k => !current.has(k))
      : [...new Set([...checks.value, ...current])];
  }
  function mark(person: string, id: string) {
    state.config.me = person;
    state.config.meId = id;
    if (id && state.config.defaultScope === 'unresolved')
      state.config.defaultScope = 'me';
    if (id)
      updateMembership(state.config, [id], '关注');
  }
  const saving = ref(false);
  async function persist(change: () => void, message: string) {
    if (saving.value)
      return false;
    const before = { ...state.config };
    saving.value = true;
    try {
      change();
      await save();
      notify(message);
      return true;
    }
    catch (error) {
      Object.assign(state.config, before);
      notify(error instanceof Error ? error.message : '保存人员设置失败', 'error');
      return false;
    }
    finally { saving.value = false; }
  }
  function reset(p: Person) {
    return persist(() => restoreIdentity(state.config, p, crypto.randomUUID()), '已恢复 Git 原始身份');
  }
  function setMe(p: Person) {
    return persist(() => mark(p.name, idOf(p)), '本人身份已更新');
  }
  async function membership(list: Person[], action: Parameters<typeof updateMembership>[2]) {
    if (action === '忽略' && list.some(p => isSelf(state.config, p))) {
      notify('请先取消本人标记，再忽略该人员。', 'warning');
      return;
    }
    if (action === '关注' && list.some(p => p.bot || ignored.value.has(idOf(p)))) {
      notify('仅可关注未忽略的开发者，请检查选择。', 'warning');
      return;
    }
    if (await persist(() => updateMembership(state.config, list.map(idOf), action), '人员名单已更新'))
      checks.value = [];
  }
  return {
    idOf,
    followed,
    ignored,
    membership,
    persist,
    saving,
    people,
    loading,
    failure,
    load,
    search,
    team,
    scope,
    checks,
    checked,
    teams,
    selected,
    visible,
    all,
    toggle,
    reset,
    setMe,
    state,
    mark,
  };
}
