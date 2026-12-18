import type { Note } from '@gitpulse/shared';
import { day } from '@gitpulse/shared';
import { formatInTimeZone } from 'date-fns-tz';
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';

import { confirm as confirmAction } from '@/services/dialog';

export function useNotes() {
  const { state, post, refresh, notify } = useApp();
  const route = useRoute();
  const router = useRouter();
  const today = () => day(Date.now(), state.config.zone);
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
  onBeforeRouteLeave(allowDiscard);
  async function cancel() {
    if (await allowDiscard())
      editing.value = undefined;
  }
  const records = computed(() =>
    state.notes.filter(
      n =>
        (!calendar.value || n.date === date.value)
        && [n.text, n.category, project(n.pid)]
          .join(' ')
          .toLowerCase()
          .includes(query.value.toLowerCase()),
    ),
  );
  function project(pid: string) {
    return state.projects.find(p => p.id === pid)?.name || '';
  }
  async function edit(n?: Note) {
    if (busy.value || (editing.value && !(await allowDiscard())))
      return;
    editing.value = n
      ? { ...n }
      : {
          id: '',
          time: formatInTimeZone(Date.now(), state.config.zone, 'HH:mm'),
          date: calendar.value ? date.value : today(),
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
  async function save(n: Note, remove = false) {
    if (busy.value || (!remove && !n.text.trim()))
      return;
    if (
      remove
      && !(await confirmAction(
        `将永久删除 ${n.date} 的这条记录。已生成的报告不受影响。`,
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
