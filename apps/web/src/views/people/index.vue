<script setup lang="ts">
import type { Person } from './composables/usePeople';
import { isSelf } from '@gitpulse/shared';
import { Bot, Folder, Merge, Pencil, Search, Settings2, Star, Users } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Checkbox, Input, SelectField } from '@/components/ui';
import EmptyState from '@/components/ui/EmptyState.vue';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import { confirm as confirmAction } from '@/services/dialog';
import AutomationRulesDialog from './components/AutomationRulesDialog.vue';
import CollectionsDialog from './components/CollectionsDialog.vue';
import IdentityDetail from './components/IdentityDetail.vue';
import IdentityDialog from './components/IdentityDialog.vue';
import { usePeople } from './composables/usePeople';

const {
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
} = usePeople();
const collections = ref<InstanceType<typeof CollectionsDialog>>();
const scopes = computed(() => [
  { label: '仅本人', value: 'me', disabled: !state.config.me },
  { label: '已关注人员', value: 'following' },
  { label: '全部人员', value: 'all' },
  ...teams.value.map(t => ({ label: `团队 · ${t}`, value: `team:${t}` })),
  ...(state.config.collections ?? []).map(g => ({ label: `集合 · ${g.name}`, value: `collection:${g.id}` })),
]);
const identity = ref<InstanceType<typeof IdentityDialog>>();
const rules = ref<InstanceType<typeof AutomationRulesDialog>>();
const active = ref('');
const hiddenCount = computed(() => selected.value.length - visible.value.filter(p => checked.value.has(p.email)).length);
function move(event: KeyboardEvent, direction: number) {
  const button = event.currentTarget as HTMLElement;
  const row = button.closest('tr');
  const next = direction > 0 ? row?.nextElementSibling : row?.previousElementSibling;
  next?.querySelector<HTMLElement>(button.matches('[role="checkbox"]') ? '[role="checkbox"]' : '.person')?.focus();
}
const searchLabel = ref<HTMLLabelElement>();
function clearFilters() {
  search.value = team.value = scope.value = '';
}
function reveal(email: string) {
  if (!visible.value.some(p => p.email === email))
    clearFilters();
  focus(email);
}
async function restore(person: Person) {
  if (await confirmAction(`将移除 ${person.email} 的名称、团队和自动化设置，恢复使用 Git 原始作者及识别规则。其他邮箱保持不变。`, '还原此身份？', '还原身份', true))
    await reset(person);
}
async function makeDefault(person: Person) {
  if (!state.config.me || await confirmAction(`将设置 ${person.name} 的统计，替换当前的 ${state.config.me}。`, '更换本人身份？', '设为本人'))
    await setMe(person);
}
const current = computed(
  () =>
    visible.value.find(p => p.email === active.value)
    ?? visible.value.find(p => isSelf(state.config, p))
    ?? visible.value[0],
);
function focus(email: string) {
  active.value = email;
  detailsHidden.value = false;
}
</script>

<template>
  <div class="desktop-page people">
    <div class="page-head">
      <div class="toolbar">
        <h1>人员管理</h1>
        <small class="muted" role="status">{{ visible.length === people.length ? people.length : `${visible.length} / ${people.length}` }} 个身份</small>
      </div>
      <div class="toolbar">
        <Button variant="outline" :disabled="saving" @click="collections?.open()">
          <Folder />人员集合
        </Button><Button variant="outline" @click="rules?.open()">
          <Settings2 />自动化规则
        </Button>
      </div>
    </div>
    <DetailSplit>
      <div class="directory">
        <div class="toolbar tools">
          <SelectionRail class="segment" aria-label="身份类型">
            <button v-for="s in ['已关注', '', '开发者', '已忽略', '自动化']" :key="s" :aria-pressed="scope === s" @click="scope = s">
              {{ s || '全部人员' }}
            </button>
          </SelectionRail>
          <span class="grow" />
          <SelectField
            v-model="team"
            aria-label="团队"
            :options="[
              { value: '', label: '全部团队' },
              ...teams.map(t => ({ label: t, value: t })),
            ]"
          />
          <label ref="searchLabel" class="query"><Search :size="15" /><Input
            v-model="search"
            type="search"
            placeholder="搜索人员、作者或邮箱"
            aria-label="搜索人员、作者或邮箱"
            @keydown.esc="search = ''"
          /></label>
        </div>
        <div v-if="people.length && !state.config.me && !followed.size && !checks.length" class="guide">
          选择一位开发者设为本人，或勾选多位成员加入关注。<span>可在「默认统计范围」中调整统计对象。</span>
        </div>
        <div v-if="checks.length" class="toolbar selected">
          <span class="grow" role="status">已选 {{ selected.length }} 个身份<template v-if="hiddenCount">，含 {{ hiddenCount }} 个隐藏项</template></span>
          <Button variant="outline" :disabled="saving" @click="checks = []">
            清空
          </Button>
          <Button v-if="selected.some(p => ignored.has(idOf(p)))" variant="outline" :disabled="saving" @click="membership(selected, '恢复')">
            恢复
          </Button>
          <template v-else>
            <Button v-if="selected.every(p => !p.bot)" variant="outline" :disabled="saving" @click="membership(selected, selected.every(p => followed.has(idOf(p))) ? '取消关注' : '关注')">
              {{ selected.every(p => followed.has(idOf(p))) ? '取消关注' : '关注' }}
            </Button>
            <Button v-if="selected.every(p => !p.bot)" variant="outline" :disabled="saving" @click="collections?.open(selected)">
              加入集合
            </Button>
            <Button variant="outline" :disabled="saving" @click="membership(selected, '忽略')">
              忽略
            </Button>
          </template>
          <Button variant="outline" :disabled="saving" @click="identity?.open(selected, true)">
            批量设置团队
          </Button>
          <Button :disabled="saving || new Set(selected.map(idOf)).size < 2" @click="identity?.open(selected)">
            <Merge />合并身份
          </Button>
        </div>
        <EmptyState v-if="failure" kind="error" title="无法读取 Git 作者" :description="failure">
          <Button variant="outline" @click="load">
            重新读取
          </Button>
        </EmptyState>
        <EmptyState v-else-if="loading && !people.length" kind="loading" title="正在读取 Git 作者…" />
        <EmptyState
          v-else-if="!people.length"
          :icon="Users"
          title="等待发现 Git 作者"
          description="项目完成索引后，按邮箱识别原始作者。"
        >
          <RouterLink class="btn" to="/projects">前往项目管理</RouterLink>
        </EmptyState>
        <EmptyState v-else-if="!visible.length && scope === '已关注' && !search && !team" :icon="Star" title="还没有关注的人员">
          <Button variant="outline" @click="clearFilters">
            查看全部人员
          </Button>
        </EmptyState>
        <EmptyState v-else-if="!visible.length" :icon="Search" title="没有匹配的身份">
          <Button variant="outline" @click="clearFilters(); searchLabel?.control?.focus()">
            清除筛选
          </Button>
        </EmptyState>
        <div v-else class="roster">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Checkbox
                    aria-label="全选"
                    :model-value="
                      all || (visible.some(p => checked.has(p.email)) ? 'indeterminate' : false)
                    "
                    @update:model-value="toggle"
                  />
                </TableHead>
                <TableHead>人员</TableHead>
                <TableHead>Git 邮箱</TableHead>
                <TableHead>原始作者</TableHead>
                <TableHead>团队</TableHead>
                <TableHead><span class="sr-only">编辑</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow
                v-for="p in visible"
                :key="p.email"
                :class="{ checked: checked.has(p.email), active: current?.email === p.email }"
                @click="!($event.target as Element).closest('button') && focus(p.email)"
              >
                <TableCell>
                  <Checkbox
                    :model-value="checked.has(p.email)"
                    :aria-label="p.email"
                    @keydown.up.prevent="move($event, -1)"
                    @keydown.down.prevent="move($event, 1)"
                    @update:model-value="
                      checks = $event ? [...checks, p.email] : checks.filter(k => k !== p.email)
                    "
                  />
                </TableCell>
                <TableCell>
                  <button
                    class="person"
                    :title="p.name"
                    :aria-pressed="current?.email === p.email"
                    @keydown.up.prevent="move($event, -1)"
                    @keydown.down.prevent="move($event, 1)"
                    @click="focus(p.email)"
                  >
                    <span class="initial"><Bot v-if="p.bot" :size="15" /><template v-else>{{ Array.from(p.name)[0]?.toUpperCase() }}</template></span>
                    <span class="ellipsis">{{ p.name }}</span>
                    <Star v-if="followed.has(idOf(p)) && !p.bot" class="star" fill="currentColor" :size="12" aria-label="已关注" /><small v-if="isSelf(state.config, p)">本人</small>
                    <span v-if="p.bot" class="sr-only">自动化</span>
                  </button>
                </TableCell>
                <TableCell>
                  <div class="ellipsis" :title="p.email">
                    {{ p.email }}
                  </div>
                </TableCell>
                <TableCell>
                  <div class="ellipsis" :title="p.author">
                    {{ p.author }}
                  </div>
                </TableCell>
                <TableCell>
                  <div class="ellipsis" :title="p.team">
                    {{ p.team || '—' }}
                  </div>
                </TableCell>
                <TableCell>
                  <Button class="edit" variant="ghost" uniform title="编辑身份" :aria-label="`编辑 ${p.email}`" @click="identity?.open([p])">
                    <Pencil :size="14" />
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
      <template #detail>
        <div class="defaults">
          <span>默认统计范围</span><SelectField aria-label="默认统计范围" :disabled="saving" :options="scopes" :model-value="state.config.defaultScope" placeholder="请重新选择" @update:model-value="v => persist(() => { state.config.defaultScope = v }, '默认范围已更新')" />
        </div>
        <IdentityDetail
          :person="current"
          :people="people"
          :selected="selected"
          @merge="identity?.open($event)" @edit="identity?.open([$event])"
          @clear="checks = checks.filter(email => email !== $event)"
          @focus="reveal"
          @reset="restore"
          @set-me="makeDefault"
        >
          <template #default="{ person }">
            <div class="toolbar flags">
              <Button v-if="ignored.has(idOf(person))" variant="outline" :disabled="saving" @click="membership([person], '恢复')">
                恢复
              </Button>
              <template v-else>
                <Button v-if="!person.bot" variant="outline" :disabled="saving" @click="membership([person], followed.has(idOf(person)) ? '取消关注' : '关注')">
                  <Star :fill="followed.has(idOf(person)) ? 'currentColor' : 'none'" />{{ followed.has(idOf(person)) ? '取消关注' : '关注' }}
                </Button>
                <Button v-if="!isSelf(state.config, person)" variant="link" :disabled="saving" @click="membership([person], '忽略')">
                  忽略
                </Button>
              </template>
            </div>
          </template>
        </IdentityDetail>
      </template>
    </DetailSplit>
    <CollectionsDialog ref="collections" :people="people" :saving="saving" :persist="persist" /><IdentityDialog
      ref="identity"
      :people="people"
      :teams="teams"
      @mark="mark"
      @saved="checks = []"
    /><AutomationRulesDialog ref="rules" />
  </div>
</template>

<style scoped src="./people.css"></style>
