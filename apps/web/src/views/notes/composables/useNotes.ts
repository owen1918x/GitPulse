import type { Note } from '@gitpulse/shared';
import { day } from '@gitpulse/shared';
import { useNow } from '@vueuse/core';
import { formatInTimeZone } from 'date-fns-tz';
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { isSettingsLink } from '@/layouts/desktop';

import { confirm as confirmAction } from '@/services/dialog';

export function useNotes() {
  const { state, post, refresh, notify } = useApp();
  const route = useRoute();
  const router = useRouter();
  const now = useNow({ interval: 30000 });
  const today = () => day(now.value, state.config.zone);
  const date = ref(today());
  const calendar = ref(true);
  const query = ref('');
  const busy = ref(false);
  const editing = ref<Note>();
  const savedDraft = ref('');
  const dirty = computed(() => editing.value && JSON.stringify(editing.value) !== savedDraft.value);
  function allowDiscard() {
    return (
      !busy.value
      && (!dirty.value
        || confirmAction(
          '记录中的修改尚未保存，放弃后无法恢复。',
          '放弃工作记录修改？',
          '放弃修改',
          true,
        ))
    );
  }
  onBeforeRouteLeave(to => isSettingsLink(to) || allowDiscard());
  async function cancel() {
    if (await allowDiscard())
      editing.value = undefined;
  }
  watch(today, (current, previous) => {
    if (date.value === previous && !editing.value)
      date.value = current;
  });
  const projects = computed(() => new Map([...(state.pastProjects ?? []), ...(state.removedProjects ?? []), ...state.projects].map(p => [p.id, p.name])));
  const search = computed(() => query.value.trim().toLowerCase());
  const records = computed(() =>
    state.notes.filter(
      n =>
        (!calendar.value || n.date === date.value)
        && [n.text, n.category, project(n.pid), n.date, n.time]
          .join(' ')
          .toLowerCase()
          .includes(search.value),
    ),
  );
  function project(pid: string) {
    return pid ? projects.value.get(pid) || '原项目已移除' : '';
  }
  async function edit(n?: Note) {
    if (busy.value || (editing.value && !(await allowDiscard())))
      return;
    const at = Date.now();
    editing.value = n
      ? { ...n }
      : {
          id: '',
          time: formatInTimeZone(at, state.config.zone, 'HH:mm'),
          date: calendar.value ? date.value : day(at, state.config.zone),
          category: '开发',
          text: '',
          pid: '',
        };
    savedDraft.value = JSON.stringify(editing.value);
  }
  watch(
    () => route.query.new,
    (newItem) => {
      if (newItem) {
        edit();
        router.replace('/notes');
      }
    },
    { immediate: true },
  );
  watch(() => route.query.edit, async (id) => {
    if (typeof id !== 'string')
      return;
    const note = state.notes.find(n => n.id === id);
    if (note) {
      date.value = note.date;
      await edit(note);
    }
    else {
      notify('工作记录已不存在', 'error');
    }
    await router.replace('/notes');
  }, { immediate: true });
  async function save(n: Note, remove = false) {
    if (busy.value || (!remove && !n.text.trim()))
      return;
    if (
      remove
      && !(await confirmAction(
        `将永久删除 ${n.date} ${n.time} 的「${n.text.slice(0, 48)}${n.text.length > 48 ? '…' : ''}」。已生成的报告不受影响。`,
        '删除工作记录？',
        '删除记录',
        true,
      ))
    ) {
      return;
    }
    busy.value = true;
    try {
      await post(remove ? '/notes/delete' : '/notes/save', n);

      if (!remove || editing.value?.id === n.id) {
        date.value = n.date;
        editing.value = undefined;
      }
      if (!remove)
        query.value = '';
      await refresh();
      notify(remove ? '已删除' : '已保存工作记录');
    }
    catch (e) {
      notify(String(e), 'error');
    }
    finally {
      busy.value = false;
    }
  }

  return { cancel, today, date, calendar, query, busy, editing, records, project, edit, save };
}
