import type { Stats } from '@gitpulse/shared';
import { computed, ref, watch } from 'vue';
import { revision, useApp } from '@/client';

export type Person = Stats['people'][number];
export function usePeople() {
  const { post, state, filter, notify, save } = useApp();
  const people = ref<Person[]>([]);
  const search = ref('');
  const team = ref('');
  const scope = ref('');
  const checks = ref<string[]>([]);
  const teams = computed(() => [...new Set(people.value.map(i => i.team).filter(Boolean))]);
  const selected = computed(() => people.value.filter(p => checks.value.includes(p.email)));
  const visible = computed(() =>
    people.value.filter(
      p =>
        (!team.value || p.team === team.value)
        && (!scope.value || (scope.value === '自动化' ? p.bot : !p.bot))
        && [p.author, p.email, p.name]
          .join(' ')
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    ),
  );
  const all = computed(
    () => visible.value.length > 0 && visible.value.every(p => checks.value.includes(p.email)),
  );
  let request = 0;
  watch(
    revision,
    async () => {
      const n = ++request;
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
    },
    { immediate: true },
  );
  function toggle() {
    const current = new Set(visible.value.map(p => p.email));
    checks.value = all.value
      ? checks.value.filter(k => !current.has(k))
      : [...new Set([...checks.value, ...current])];
  }
  function mark(person: string) {
    state.config.me = person;
    filter.people = person ? [person] : [];
  }
  async function reset(p: Person) {
    const cleared = { ...state.config.aliases };
    delete cleared[p.email];
    state.config.aliases = cleared;
    if (
      p.name === state.config.me
      && !people.value.some(i => i.name === p.name && i.email !== p.email)
    ) {
      mark('');
    }
    await save();
    notify('已恢复 Git 原始身份');
  }
  async function setMe(p: Person) {
    mark(p.name);
    await save();
    notify('默认统计身份已更新');
  }
  return {
    people,
    search,
    team,
    scope,
    checks,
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
