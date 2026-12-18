<script setup lang="ts">
import { Merge, Search, Settings2, Users } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { Button, Checkbox, Input, SelectField } from '@/components/ui';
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
import AutomationRulesDialog from './components/AutomationRulesDialog.vue';
import IdentityDetail from './components/IdentityDetail.vue';
import IdentityDialog from './components/IdentityDialog.vue';
import { usePeople } from './composables/usePeople';

const {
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
} = usePeople();
const identity = ref<InstanceType<typeof IdentityDialog>>();
const rules = ref<InstanceType<typeof AutomationRulesDialog>>();
const active = ref('');
const current = computed(
  () =>
    visible.value.find(p => p.email === active.value)
    ?? visible.value.find(p => p.name === state.config.me)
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
        <span class="pill">{{ people.length }}</span>
      </div>
      <Button variant="outline" @click="rules?.open()">
        <Settings2 />自动化规则
      </Button>
    </div>
    <DetailSplit>
      <div class="stack directory">
        <div class="toolbar">
          <SelectField
            v-model="team"
            aria-label="团队"
            :options="[
              { value: '', label: '全部团队' },
              ...teams.map(t => ({ label: t, value: t })),
            ]"
          />
          <SelectField
            v-model="scope"
            aria-label="身份类型"
            :options="[
              { value: '', label: '全部身份' },
              { value: '开发者', label: '开发者' },
              { value: '自动化', label: '自动化' },
            ]"
          />

          <span class="grow" /><label class="query"><Search :size="15" /><Input
            v-model="search"
            type="search"
            placeholder="搜索人员、作者或邮箱"
            aria-label="搜索人员、作者或邮箱"
          /></label>
        </div>
        <div v-if="checks.length" class="toolbar selected">
          <strong class="grow">已选择 {{ selected.length }} 个身份</strong>
          <Button variant="outline" @click="checks = []">
            清空
          </Button><Button variant="outline" @click="identity?.open(selected, true)">
            批量设置团队
          </Button>
          <Button :disabled="selected.length < 2" @click="identity?.open(selected)">
            <Merge />合并身份
          </Button>
        </div>
        <div v-if="!visible.length" class="empty">
          <Users :size="32" />
          <h3>{{ people.length ? '没有匹配的身份' : '等待发现 Git 作者' }}</h3>
          <Button
            v-if="people.length"
            variant="outline"
            @click="
              search = '';
              team = '';
              scope = '';
            "
          >
            清除筛选
          </Button>
          <p v-else>
            项目完成索引后，按邮箱识别原始作者。
          </p>
          <router-link v-if="!people.length" class="btn" to="/projects">项目管理</router-link>
        </div>
        <div v-else class="scroll">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Checkbox
                    aria-label="全选"
                    :model-value="
                      all || (visible.some(p => checks.includes(p.email)) ? 'indeterminate' : false)
                    "
                    @update:model-value="toggle"
                  />
                </TableHead>
                <TableHead>人员</TableHead>
                <TableHead>原始作者 / 邮箱</TableHead>
                <TableHead>团队</TableHead>
                <TableHead>操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow
                v-for="p in visible"
                :key="p.email"
                :class="{ checked: checks.includes(p.email), active: current?.email === p.email }"
                @click="!($event.target as Element).closest('button') && focus(p.email)"
              >
                <TableCell>
                  <Checkbox
                    :model-value="checks.includes(p.email)"
                    :aria-label="p.email"
                    @update:model-value="
                      checks = $event ? [...checks, p.email] : checks.filter(k => k !== p.email)
                    "
                  />
                </TableCell>
                <TableCell>
                  <button
                    class="person"
                    :aria-pressed="current?.email === p.email"
                    @click="focus(p.email)"
                  >
                    <span class="avatar">{{ p.name.slice(0, 2).toUpperCase() }}</span><span class="ellipsis">{{ p.name }}</span><span v-if="p.name === state.config.me" class="pill">本人</span><small v-if="p.bot">自动化</small>
                  </button>
                </TableCell>
                <TableCell>
                  <div class="ellipsis" :title="[p.author, p.email].join(' · ')">
                    {{ p.author }} <span class="muted">· {{ p.email }}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <div class="ellipsis" :title="p.team">
                    {{ p.team || '—' }}
                  </div>
                </TableCell>
                <TableCell>
                  <div class="toolbar">
                    <Button variant="link" @click="identity?.open([p])">
                      编辑
                    </Button><Button
                      v-if="p.name !== state.config.me && !p.bot"
                      variant="link"
                      @click="setMe(p)"
                    >
                      设为本人
                    </Button>
                    <Button
                      v-if="Object.hasOwn(state.config.aliases, p.email)"
                      variant="link"
                      @click="reset(p)"
                    >
                      还原
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <small role="status">显示 {{ visible.length }} / {{ people.length }} 个身份 · {{ teams.length }} 个团队 ·
          {{ people.filter(p => p.bot).length }} 个自动化身份</small>
      </div>
      <template #detail>
        <IdentityDetail
          :person="current"
          :people="people"
          :selected="selected"
          @edit="identity?.open([$event])"
          @clear="checks = checks.filter(email => email !== $event)"
          @focus="
            search = team = scope = '';
            focus($event);
          "
        />
      </template>
    </DetailSplit>
    <IdentityDialog
      ref="identity"
      :teams="teams"
      @mark="mark"
      @saved="checks = []"
    /><AutomationRulesDialog ref="rules" />
  </div>
</template>

<style scoped src="./people.css"></style>
