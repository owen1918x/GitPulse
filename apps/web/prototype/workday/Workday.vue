<script setup>
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  CornerDownRight,
  FileText,
  FolderGit2,
  FolderOpen,
  GitCommitHorizontal,
  Layers,
  Moon,
  NotebookPen,
  PanelLeft,
  PanelRight,
  PencilLine,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Undo2,
  X,
} from 'lucide-vue-next';
// Throwaway prototype: compare A/B/C on one offline workbench via ?variant=.
import { computed, h, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { groups } from '../../src/layouts/navigation';

const params = new URLSearchParams(location.search);
const variants = { A: '接续优先', B: '工作日记', C: '逐项核对' };
const variant = ref(Object.hasOwn(variants, params.get('variant')) ? params.get('variant') : 'A');
const small = window.innerWidth < 1150;
const left = ref(!small);
const right = ref(true);
const dark = ref(false);
const page = ref('/');
const stage = ref('day');
const mode = ref('items');
const focus = ref(0);
const fold = ref(false);
const expanded = ref(-1);
const modal = ref('');
const dialog = ref();
const draft = ref('');
const link = ref(-1);
const message = ref('');
const report = ref('');
const editIndex = ref(-1);
const undo = ref(null);
const repos = ['store-h5', 'order-api', 'console-web'];
const selected = ref([...repos]);
const importStep = ref(0);
const previous = ref(null);
const showAll = ref(false);
const items = ref([]);
const events = ref([]);
const day = ref(0);
const names = ['支付失败重试', '退款明细导出', '订单列表筛选', '接口文档评审'];
const sceneLabels = { start: '首次使用', morning: '早上接续', day: '白天工作', end: '下班核对' };
const sample = [
  [0, '09:24', '支付失败后允许重新发起支付', 0, 'e18bc3a'],
  [0, '10:06', '增加重复回调的幂等校验', 1, '58d71b9'],
  [1, '10:48', '补充部分退款的金额字段', 1, 'cb19712'],
  [1, '11:23', '导出表格保留两位小数', 2, '152efa0'],
  [2, '14:12', '保留切换页签前的筛选条件', 2, 'a455c3d'],
  [3, '14:40', '和后端核对了订单状态枚举，补充两个异常示例。', -1, ''],
  [0, '15:18', '沙箱重复回调未复现，订单状态正常。', -1, ''],
];
function load(scene) {
  stage.value = scene;
  previous.value = null;
  showAll.value = false;
  day.value = 0;
  page.value = '/';
  mode.value = 'items';
  expanded.value = -1;
  focus.value = 0;
  fold.value = false;
  importStep.value = 0;
  selected.value = [...repos];
  undo.value = null;
  message.value = '';
  report.value = '';
  items.value = names.map((name, i) => ({
    name,
    pin: i === 0,
    done: false,
    past: i === 0 ? '上周五 · 两端已接入重试流程，沙箱偶发超时。' : '',
    plan: i === 0 ? '核对重复回调，验证订单状态。' : '',
  }));
  events.value
    = scene === 'morning' || scene === 'start'
      ? []
      : sample.map(([id, time, text, p, sha]) => ({ id, time, text, p, sha }));
  if (events.value.length)
    items.value[0].plan = '在弱网环境复测支付回调。';
  if (scene === 'end')
    preview();
}
function change(d) {
  variant.value = 'ABC'[('ABC'.indexOf(variant.value) + d + 3) % 3];
  const url = new URL(location.href);
  url.searchParams.set('variant', variant.value);
  try {
    history.replaceState(null, '', url);
  }
  catch {
    /* local file viewer */
  }
  mode.value = 'items';
  expanded.value = -1;
  page.value = '/';
}
const notes = computed(() => events.value.filter(e => !e.sha));
const commits = computed(() => events.value.length - notes.value.length);
const active = computed(() =>
  items.value.map((t, i) => i).filter(i => source(i).length || items.value[i].pin),
);
const pinned = computed(() => active.value.filter(i => items.value[i].pin));
const visiblePins = computed(() =>
  fold.value ? [] : pinned.value.slice(0, showAll.value ? undefined : 3),
);
const listed = computed(() =>
  active.value.filter(i => source(i).length && !visiblePins.value.includes(i)),
);
const chosen = computed(() => (active.value.includes(focus.value) ? focus.value : active.value[0]));
const today = computed(() => (day.value ? '12 月 15 日' : '12 月 14 日'));
const nav = groups.flatMap(g => g.links);
const title = computed(() => nav.find(n => n[0] === page.value)?.[2]);
function source(i) {
  return events.value.filter(e => e.id === i);
}
function projects(i) {
  return [
    ...new Set(
      source(i)
        .filter(e => e.p >= 0)
        .map(e => repos[e.p]),
    ),
  ].join('  /  ');
}
function summary(i) {
  return source(i).at(-1)?.text || items.value[i].past;
}
function pick(i) {
  focus.value = i;
  expanded.value = expanded.value === i ? -1 : i;
}
function snap() {
  const state = JSON.stringify([items.value, events.value]);
  undo.value = () => {
    [items.value, events.value] = JSON.parse(state);
    undo.value = null;
    message.value = '';
  };
}
let timer;
function tell(text, keep = false) {
  if (!keep)
    undo.value = null;
  message.value = text;
  clearTimeout(timer);
  timer = setTimeout(() => (message.value = ''), 5200);
}
function pin(i) {
  snap();
  const t = items.value[i];
  t.pin = !t.pin;
  t.done = false;
  fold.value = false;
  tell(t.pin ? '已加入下次继续' : '已取消接续，保留原记录', true);
}
function complete(i) {
  snap();
  const t = items.value[i];
  t.done = !t.done;
  t.pin = false;
  tell(t.done ? '已完成，未新增日报内容' : '已重新打开', true);
}
function show(kind) {
  modal.value = kind;
  nextTick(() => {
    dialog.value.showModal();
    dialog.value.querySelector('textarea,input')?.focus();
  });
}
function close() {
  dialog.value?.close();
  modal.value = '';
}
function note(i = -1, event = null) {
  editIndex.value = event ? events.value.indexOf(event) : -1;
  link.value = i;
  draft.value = event?.text || '';
  show('note');
}
function save() {
  if (!draft.value.trim())
    return;
  snap();
  let id = link.value;
  const text = draft.value.trim();
  if (id < 0) {
    id = items.value.length;
    items.value.push({ name: text.slice(0, 20), past: '', plan: '', pin: false, done: false });
  }
  const prev = events.value[editIndex.value];
  if (prev) {
    if (
      prev.id === id
      && items.value[id].name === prev.text.slice(0, 20)
      && source(id).length === 1
    ) {
      items.value[id].name = text.slice(0, 20);
    }
    prev.id = id;
    prev.text = text;
  }
  else {
    events.value.push({
      id,
      time: day.value || stage.value === 'morning' ? '09:15' : '16:30',
      text,
      p: -1,
      sha: '',
    });
  }
  focus.value = id;
  close();
  tell(prev ? '原记录已更新' : '已保存到工作记录', true);
}
function rename(i) {
  focus.value = i;
  draft.value = items.value[i].name;
  show('rename');
}
function saveName() {
  if (!draft.value.trim())
    return;
  snap();
  items.value[focus.value].name = draft.value.trim();
  close();
  tell('已更新事项名称', true);
}
function separate(e) {
  snap();
  e.id = items.value.length;
  items.value.push({ name: e.text.slice(0, 20), past: '', plan: '', pin: false, done: false });
  tell('已单独展示，原始提交不变', true);
}
function preview() {
  const ids = [...new Set(events.value.map(e => e.id))];
  draft.value = ids
    .map((i, n) => {
      const rows = source(i);
      const name = items.value[i].name;
      const label = `${String(n + 1)}. `;
      if (rows.length === 1 && name === rows[0].text.slice(0, 20))
        return label + rows[0].text;
      return `${label + name}\n${rows.map(e => `   · ${e.text}`).join('\n')}`;
    })
    .join('\n\n');
  show('report');
}
function syncSample() {
  const fresh = sample
    .filter(row => row[4])
    .map(([id, time, text, p, sha]) => ({ id, time, text, p, sha }));
  events.value.push(...fresh);
  stage.value = 'day';
  tell('已模拟同步 5 次提交，保留已有记录');
}
function tomorrow() {
  previous.value = {
    report: report.value,
    notes: notes.value.map(e => e.text),
    commits: commits.value,
  };
  items.value.forEach((t, i) => {
    if (source(i).length)
      t.past = `昨天 · ${summary(i)}`;
  });
  day.value = 1;
  stage.value = 'morning';
  events.value = [];
  page.value = '/';
  mode.value = 'items';
  expanded.value = -1;
  fold.value = false;
  report.value = '';
  tell('已切换到次日，昨日内容仅作背景');
}
function enter() {
  const allowed = [...selected.value];
  load('day');
  selected.value = allowed;
  events.value = events.value.filter(e => allowed.includes(repos[e.p]));
  items.value.forEach((t) => {
    t.pin = false;
    t.past = '';
    t.plan = '';
  });
  tell('已按本人身份整理示例提交，可展开核对');
}
function go(path) {
  if (path === '/reports' && !report.value && events.value.length) {
    preview();
    return;
  }
  page.value = path;
  if (window.innerWidth < 950)
    left.value = false;
}
function DetailsView({ id }) {
  const t = items.value[id];
  const rows = source(id);
  const btn = (label, fn) => h('button', { onClick: fn }, label);
  return h('div', { class: 'details' }, [
    h('small', rows.length > 1 ? '按同一工作目标整理 · 今日来源' : '原始依据'),
    ...rows.map(e =>
      h('div', { class: 'row evidence' }, [
        h(e.sha ? GitCommitHorizontal : NotebookPen),
        h('span', [
          e.text,
          h('small', `${e.time} · ${e.sha ? `${repos[e.p]} / ${e.sha}` : '工作记录'}`),
        ]),
        h('i'),
        e.sha
          ? rows.length > 1
            ? btn('移出', () => separate(e))
            : null
          : btn('编辑', () => note(id, e)),
      ]),
    ),
    !rows.length ? h('p', t.past || '今天还没有新增进展') : null,
    h('div', { class: 'row wrap' }, [
      btn('改名', () => rename(id)),
      btn('补进展', () => note(id)),
      !t.done ? btn(t.pin ? '取消接续' : '下次继续', () => pin(id)) : null,
      btn(t.done ? '重新打开' : '完成', () => complete(id)),
    ]),
  ]);
}
function key(e) {
  if (stage.value === 'start' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')
    return;
  if (modal.value || e.target.closest('input,textarea,select,[contenteditable]'))
    return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    show('search');
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    change(e.key === 'ArrowRight' ? 1 : -1);
  }
  if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    note();
  }
  if (e.key === 'Escape') {
    expanded.value = -1;
    left.value = window.innerWidth < 950 ? false : left.value;
  }
}
watch(dark, v => document.documentElement.classList.toggle('dark', v));
function adjustWidth() {
  if (window.innerWidth < 1150)
    left.value = false;
}
onMounted(() => {
  window.addEventListener('resize', adjustWidth);
  load(Object.hasOwn(sceneLabels, params.get('scene')) ? params.get('scene') : 'day');
  window.addEventListener('keydown', key);
});
onUnmounted(() => {
  window.removeEventListener('resize', adjustWidth);
  window.removeEventListener('keydown', key);
  clearTimeout(timer);
});
</script>

<template>
  <div class="window">
    <aside v-if="left">
      <div class="row logo">
        <Activity /> GitPulse <i /><button title="收起导航" @click="left = false">
          <PanelLeft />
        </button>
      </div>
      <button class="search" :disabled="stage === 'start'" @click="show('search')">
        <Search />快捷入口<i /><small>Ctrl K</small>
      </button>
      <div class="nav">
        <template v-for="g in groups.slice(0, 3)" :key="g.label">
          <small>{{ g.label }}</small>
          <button
            v-for="[path, icon, label] in g.links"
            :key="path"
            :class="{ sel: page === path }"
            :disabled="!['/', '/notes', '/reports'].includes(path) || stage === 'start'"
            @click="go(path)"
          >
            <component :is="icon" />{{ label }}
          </button>
        </template>
        <template v-if="stage !== 'start'">
          <small>置顶项目</small>
          <div v-for="r in selected" :key="r" class="repo">
            <FolderGit2 />{{ r }}
          </div>
        </template>
      </div>
      <div class="sync">
        <CircleCheck />{{ stage === 'start' ? '本地示例环境' : '已同步 · 刚刚' }}
      </div>
      <div class="row account">
        <b class="avatar">O</b>{{ stage === 'start' ? '本地用户' : 'Owen' }}<i /><Settings />
      </div>
    </aside>
    <main>
      <header class="row">
        <button v-if="!left" title="展开导航" @click="left = true">
          <PanelLeft />
        </button>
        <button v-if="page !== '/'" title="回到工作台" @click="go('/')">
          <ChevronLeft />
        </button>
        <strong>{{ title }}</strong><i />
        <button v-if="stage !== 'start'" title="快速记录" @click="note()">
          <NotebookPen />
        </button>
        <button title="切换主题" @click="dark = !dark">
          <Sun v-if="dark" /><Moon v-else />
        </button>
        <button
          v-if="stage !== 'start' && variant !== 'C' && selected.length && page === '/'"
          title="右侧概览"
          @click="right = !right"
        >
          <PanelRight />
        </button>
      </header>
      <section v-if="stage === 'start'" class="onboard">
        <template v-if="!importStep">
          <Activity class="hero" />
          <h1>从最近的工作开始</h1>
          <p>选择本地仓库，找回上次的进展。无需配置 AI。</p>
          <button class="solid" @click="importStep = 1">
            <FolderOpen />选择示例目录
          </button><button
            @click="
              items = [];
              selected = [];
              stage = 'morning';
              note();
            "
          >
            先记一笔
          </button>
        </template>
        <template v-else-if="importStep === 1">
          <h1>选择要整理的项目</h1>
          <p>示例目录 · D:/workspace 仅模拟扫描</p>
          <label v-for="r in repos" :key="r"><input v-model="selected" type="checkbox" :value="r"><FolderGit2 />{{ r }}</label>
          <button @click="importStep = 0">
            返回
          </button><button class="solid" :disabled="!selected.length" @click="importStep = 2">
            导入 {{ selected.length }} 个项目 <ArrowRight />
          </button>
        </template>
        <template v-else>
          <h1>哪些提交是你的？</h1>
          <p>确认本人身份后，只整理你在所选仓库的工作。</p>
          <label><CircleCheck />Owen owen@example.com</label><button @click="importStep = 1">
            返回
          </button><button class="solid" @click="enter">
            确认本人并查看工作台
          </button>
        </template>
      </section>
      <section v-else-if="page !== '/'" class="archive">
        <h1>{{ title }}</h1>
        <p>{{ today }} · 本人</p>
        <template v-if="page === '/notes'">
          <button class="solid" @click="note()">
            <Plus />新增记录
          </button>
          <p v-if="!notes.length">
            今天还没有工作记录。
          </p>
          <button v-for="(e, k) in notes" :key="k" class="event" @click="note(e.id, e)">
            <NotebookPen /><span>{{ e.text }}<small>{{ e.time }} · {{ items[e.id].name }}</small></span><i /><PencilLine />
          </button>
        </template>
        <template v-else>
          <pre>{{ report || '当日暂未保存日报' }}</pre>
          <button :disabled="!events.length" @click="preview()">
            按当前进展重新生成
          </button>
        </template>
        <template v-if="previous">
          <h2>昨天 · 12 月 14 日</h2>
          <pre>{{
            page === '/notes'
              ? previous.notes.join('\n') || '无记录'
              : previous.report || '未保存草稿'
          }}</pre>
        </template>
        <button @click="go('/')">
          <ChevronLeft />回到工作台
        </button>
      </section>
      <template v-else>
        <div class="workspace">
          <article>
            <div class="row heading">
              <div>
                <h1>
                  今天 <span>{{ today }} · {{ day ? '周二' : '周一' }}</span>
                </h1>
              </div>
              <i /> <button class="outline" @click="note()">
                <Plus />记一笔
              </button><button class="solid" :disabled="!events.length" @click="preview()">
                <FileText />生成日报
              </button>
            </div>
            <div class="row scope">
              <CalendarDays />本人 <em>·</em>
              {{ !selected.length ? '独立记录' : selected.length === repos.length ? '全部项目' : `${selected.length} 个项目` }}
              <em>·</em> {{ commits }} 次提交 <em>·</em> {{ notes.length }} 条记录
            </div>

            <button
              v-if="stage === 'morning' && !day && selected.length"
              class="outline"
              style="margin-top: 14px"
              @click="syncSample"
            >
              模拟同步白天的提交
            </button>
            <template v-if="variant === 'A'">
              <div v-if="pinned.length" class="row section">
                <button class="group" @click="fold = !fold">
                  <ChevronRight v-if="fold" /><ChevronDown v-else />下次继续
                  <small>{{ pinned.length }}</small>
                </button>
              </div>
              <div v-for="i in visiblePins" :key="i" class="resume">
                <div class="row">
                  <Pin /><button class="name" @click="pick(i)">
                    {{ items[i].name }}
                  </button><i /><button title="取消接续" @click="pin(i)">
                    <X />
                  </button>
                </div>
                <p v-if="items[i].past">
                  {{ items[i].past }}
                </p>
                <div v-if="source(i).length" class="progress">
                  今天 {{ summary(i) }}
                </div>
                <div v-if="items[i].plan" class="row plan">
                  <CornerDownRight />{{ items[i].plan }}
                </div>
                <div class="row tools">
                  <button class="outline" @click="note(i)">
                    <Plus />补进展
                  </button><button @click="complete(i)">
                    <Check />完成
                  </button><i /><button @click="pick(i)">
                    {{ expanded === i ? '收起' : '查看依据' }}<ChevronDown />
                  </button>
                </div>
                <DetailsView v-if="expanded === i" :id="i" />
              </div>
              <button v-if="!fold && pinned.length > 3" @click="showAll = !showAll">
                {{ showAll ? '仅显示前三项' : '展开其余接续' }}
              </button>
              <div v-if="!pinned.length && !events.length && items.some(t => t.past && !t.done)" class="resume">
                <strong>上次工作</strong>
                <p>{{ items.find(t => t.past && !t.done).past }}</p>
              </div>
              <div class="row section">
                <h2>{{ mode === 'items' && pinned.length && !fold ? '其他进展' : '今日工作' }}</h2>
                <i />
                <div class="segment">
                  <button :class="{ sel: mode === 'items' }" @click="mode = 'items'">
                    <Layers />按事项
                  </button><button :class="{ sel: mode === 'time' }" @click="mode = 'time'">
                    <Clock3 />时间线
                  </button>
                </div>
              </div>
              <template v-if="mode === 'items'">
                <div v-for="i in listed" :key="i" class="item">
                  <button class="event" @click="pick(i)">
                    <CircleCheck v-if="items[i].done" /><NotebookPen
                      v-else-if="!projects(i)"
                    /><Layers v-else />
                    <span><strong>{{ items[i].name }}</strong><small>{{ projects(i) || '工作记录' }} · {{ source(i).length }} 条来源</small></span><i /><small>{{ source(i).at(-1).time }}</small><ChevronDown v-if="expanded === i" /><ChevronRight v-else />
                  </button>
                  <DetailsView v-if="expanded === i" :id="i" />
                </div>
                <p v-if="!listed.length" class="empty">
                  {{
                    events.length
                      ? '今天的进展已显示在接续中。'
                      : '今天还没有新进展。联调、排查或评审都可以记一笔。'
                  }}
                </p>
              </template>
            </template>
            <template v-if="variant === 'B'">
              <div class="row section">
                <h2>工作日记</h2>
                <i /><small>按发生时间</small>
              </div>
              <button class="composer" @click="note()">
                <PencilLine />刚刚做了什么？<i />Ctrl Shift N
              </button>
              <button v-for="i in pinned" :key="i" class="reminder" @click="note(i)">
                <Pin />{{ items[i].name }} · {{ items[i].plan || '下次继续' }}<i /><Plus />
              </button>
            </template>
            <template v-if="variant === 'B' || (variant === 'A' && mode === 'time')">
              <div v-for="(e, j) in [...events].reverse()" :key="j" class="history">
                <time>{{ e.time }}</time>
                <div><component :is="e.sha ? GitCommitHorizontal : NotebookPen" /></div>
                <button @click="e.sha ? pick(e.id) : note(e.id, e)">
                  <span>{{ e.text
                  }}<small>{{ items[e.id].name }} ·
                    {{ e.sha ? `${repos[e.p]} / ${e.sha}` : '工作记录' }}</small></span>
                </button>
                <button title="补进展" @click="note(e.id)">
                  <Plus />
                </button>
              </div>
              <DetailsView v-if="active.includes(expanded)" :id="expanded" />
              <p v-if="!events.length">
                暂无当日记录。
              </p>
            </template>
            <div v-if="variant === 'C'" class="review">
              <div>
                <h2>工作事项 · {{ active.length }}</h2>
                <button
                  v-for="i in active"
                  :key="i"
                  :class="{ sel: chosen === i }"
                  @click="focus = i"
                >
                  <Pin v-if="items[i].pin" /><CircleCheck v-else-if="items[i].done" /><Layers
                    v-else
                  /><span>{{ items[i].name }}<small>{{ source(i).length }} 条今日来源</small></span>
                </button>
              </div>
              <div v-if="chosen != null">
                <h2>{{ items[chosen].name }}</h2>
                <p>{{ items[chosen].past }}</p>
                <p v-if="items[chosen].pin">
                  {{ items[chosen].plan }}
                </p>
                <DetailsView :id="chosen" />
              </div>
              <p v-else>
                从第一笔工作记录开始。
              </p>
            </div>
          </article>
          <div v-if="right && selected.length && variant !== 'C'" class="rail">
            <h3>近七日提交</h3>
            <div class="chart">
              <div
                v-for="(num, i) in day
                  ? [7, 5, 9, 0, 0, previous.commits, commits]
                  : [3, 7, 5, 9, 0, 0, commits]"
                :key="i"
              >
                <small>{{ num }}</small><b
                  :style="{ height: `${Math.max(2, num * 8)}px` }"
                  :class="{ today: i === 6 }"
                /><small>{{ (day ? '三四五六日一二' : '二三四五六日一')[i] }}</small>
              </div>
            </div>
            <h3>今日项目</h3>
            <div
              v-for="r in selected.filter(r => events.some(e => repos[e.p] === r))"
              :key="r"
              class="project"
            >
              <div class="row">
                {{ r }}<i />{{ events.filter(e => repos[e.p] === r).length }}
              </div>
              <div>
                <b
                  :style="{
                    width: `${(100 * events.filter(e => repos[e.p] === r).length) / commits}%`,
                  }"
                />
              </div>
            </div>
            <p v-if="!commits">
              暂无提交
            </p>
            <div class="row">
              <h3>今日记录</h3>
              <i /><button title="打开工作记录" @click="go('/notes')">
                <ArrowUpRight />
              </button>
            </div>
            <button
              v-for="(e, j) in [...notes].reverse()"
              :key="j"
              class="excerpt"
              @click="note(e.id, e)"
            >
              <span>{{ e.text }}<small>{{ e.time }} · {{ items[e.id].name }}</small></span>
            </button>
            <button @click="note()">
              <Plus />快速记录
            </button>
          </div>
        </div>
      </template>
    </main>
  </div>
  <div class="switcher" title="切换布局保留操作，切换场景会重置示例">
    <span>原型</span><select aria-label="示例场景" :value="stage" @change="load($event.target.value)">
      <option v-for="(s, k) in sceneLabels" :key="k" :value="k">
        {{ s }}
      </option>
    </select>
    <button title="上一布局" @click="change(-1)">
      <ChevronLeft />
    </button><strong>{{ variant }} · {{ variants[variant] }}</strong><button title="下一布局" @click="change(1)">
      <ChevronRight />
    </button>
    <button v-if="!day && stage !== 'start'" @click="tomorrow">
      次日 <ArrowRight />
    </button><button title="重置场景" @click="load(stage)">
      <RotateCcw />
    </button>
  </div>
  <div v-if="message" class="toast row" role="status">
    {{ message }} <button v-if="undo" @click="undo()">
      <Undo2 />撤销
    </button>
  </div>
  <dialog ref="dialog" @cancel="modal = ''" @click.self="close">
    <div class="dialogBody">
      <div class="row">
        <h2>
          {{
            {
              note: editIndex >= 0 ? '编辑工作记录' : '快速记录',
              report: '日报预览',
              rename: '修改名称',
              search: '快捷入口',
            }[modal]
          }}
        </h2>
        <i /><button title="关闭" @click="close">
          <X />
        </button>
      </div>
      <template v-if="modal === 'note'">
        <textarea
          v-model="draft"
          rows="5"
          placeholder="刚刚做了什么？"
          @keydown.ctrl.enter="save"
          @keydown.meta.enter="save"
        />
        <div class="row wrap">
          <select v-model="link" aria-label="关联事项">
            <option :value="-1">
              独立记录
            </option>
            <option v-for="i in active" :key="i" :value="i">
              {{ items[i].name }}
            </option>
          </select><i /><small>Ctrl + Enter</small><button class="solid" :disabled="!draft.trim()" @click="save">
            保存
          </button>
        </div>
      </template>
      <template v-if="modal === 'report'">
        <p>{{ today }} · {{ commits }} 次提交 · {{ notes.length }} 条记录 · 本地草稿</p>
        <textarea v-model="draft" rows="13" placeholder="暂无当日进展" />
        <div class="row">
          <small>只包含今天的来源</small><i /><button @click="close">
            返回
          </button><button
            class="solid"
            :disabled="!draft.trim()"
            @click="
              report = draft;
              close();
              go('/reports');
              tell('已保存示例草稿');
            "
          >
            保存草稿
          </button>
        </div>
      </template>
      <template v-if="modal === 'rename'">
        <input v-model="draft" @keydown.enter="saveName"><button class="solid" @click="saveName">
          确定
        </button>
      </template>
      <template v-if="modal === 'search'">
        <button
          v-for="n in nav.filter(n => ['/', '/notes', '/reports'].includes(n[0]))"
          :key="n[0]"
          @click="
            close();
            go(n[0]);
          "
        >
          {{ n[2] }}
        </button>
      </template>
    </div>
  </dialog>
</template>
