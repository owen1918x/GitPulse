<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import {
  Activity,
  ArrowUpRight,
  Clock3,
  ChevronDown,
  Search,
  Check,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
  FilePenLine,
  House,
  FolderGit2,
  RefreshCw,
  NotebookPen,
  Tag,
  GitCommitHorizontal,
  PanelTopOpen,
  ChevronRight,
} from 'lucide-vue-next';
import { repos } from './data';
const props = defineProps({ name: String, filter: Number, confirmed: Boolean });
const emit = defineEmits(['close', 'open', 'go', 'project', 'filter', 'save']);
const box = ref(),
  field = ref(),
  current = ref(0),
  text = ref(''),
  term = ref(''),
  menu = ref(''),
  project = ref(0),
  category = ref('开发'),
  sync = ref('2 分钟前同步');
const categories = ['开发', '评审', '会议', '文档', '其他'];
const actions = [
  ['快速记录', NotebookPen, '新建', 'Ctrl Shift N', () => emit('open', '快速记录'), 'note'],
  ['查看今日日报', FilePenLine, '报告', '3', () => emit('go', 2), 'report'],
  ['打开托盘面板', PanelTopOpen, '预览', '6', () => emit('open', '系统托盘'), 'tray'],
  ['工作台', House, '页面', '1', () => emit('go', 0), 'home'],
  ['项目管理', FolderGit2, '页面', '2', () => emit('go', 1), 'projects'],
  ...repos.map((r, i) => [r[0], r[2], '项目', '', () => emit('project', i), r[1], r[3]]),
];
const hits = computed(() =>
  actions
    .filter(a => (a[0] + a[5]).toLowerCase().includes(term.value.trim().toLowerCase()))
    .slice(0, term.value ? actions.length : 6),
);
watch(term, () => (current.value = 0));
function save() {
  if (text.value.trim())
    emit('save', {
      text: text.value.trim(),
      tag: [repos[project.value]?.[0], category.value].filter(Boolean).join(' · '),
    });
}
function toggle(key) {
  menu.value = menu.value === key ? '' : key;
}
function key(e) {
  if (e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (menu.value) menu.value = '';
    else emit('close');
    return;
  }
  if (
    props.name === '快速记录' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !menu.value &&
    e.target === field.value
  ) {
    e.preventDefault();
    save();
  }
  if (props.name !== '全局命令' || !hits.value.length || e.target !== field.value) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    hits.value[current.value][4]();
  }
  if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault();
    current.value =
      (current.value + (e.key === 'ArrowDown' ? 1 : -1) + hits.value.length) % hits.value.length;
    nextTick(() => box.value?.querySelector('.hot')?.scrollIntoView({ block: 'nearest' }));
  }
}
let timer;
function simulate() {
  sync.value = '模拟同步中…';
  clearTimeout(timer);
  timer = setTimeout(() => (sync.value = '模拟同步完成'), 900);
}
onMounted(() => {
  if (props.name === '筛选项目') {
    const pos = document.querySelector('.slim').getBoundingClientRect();
    box.value.style.margin = pos.bottom + 5 + 'px ' + (innerWidth - pos.right) + 'px auto auto';
  }
  box.value.showModal();
  field.value?.focus();
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  box.value.close();
});
</script>
<template>
  <dialog
    ref="box"
    :aria-label="name"
    @keydown="key"
    @cancel.prevent="$emit('close')"
    @click.self="$emit('close')"
    :class="{ tray: name === '系统托盘', quick: name === '快速记录', filter: name === '筛选项目' }"
  >
    <div v-if="name === '快速记录'" @click="menu = ''">
      <div class="line top">
        <b class="logo"><Activity /></b><strong>快速记录</strong><span class="grow" /><Clock3 />今天
        17:45<button @click="$emit('close')"><kbd>Esc</kbd></button>
      </div>
      <textarea
        ref="field"
        v-model="text"
        maxlength="10000"
        placeholder="刚刚完成了什么？"
        aria-label="工作内容"
      ></textarea>
      <div class="line tags">
        <div class="anchor">
          <button class="chip" @click.stop="toggle('项目')">
            <i class="dot" :style="{ background: repos[project]?.[3] || '#aaa' }" />{{
              repos[project]?.[0] || '不关联项目'
            }}<ChevronDown />
          </button>
          <div class="options" v-if="menu === '项目'">
            <button v-for="(r, i) in [...repos, ['不关联项目']]" @click="project = i">
              <i class="dot" :style="{ background: r[3] || '#aaa' }" />{{ r[0]
              }}<Check v-if="project === i" />
            </button>
          </div>
        </div>
        <div class="anchor">
          <button class="chip" @click.stop="toggle('分类')">
            <Tag />{{ category }}<ChevronDown />
          </button>
          <div class="options" v-if="menu === '分类'">
            <button v-for="c in categories" @click="category = c">
              {{ c }}<Check v-if="category === c" />
            </button>
          </div>
        </div>
        <span class="grow" />{{ text.length.toLocaleString() }} / 10,000
      </div>
      <div class="line base">
        <kbd>Shift</kbd><kbd>↵</kbd>换行<span class="grow" /><button
          class="btn primary"
          :disabled="!text.trim()"
          @click="save"
        >
          保存记录<CornerDownLeft />
        </button>
      </div>
    </div>
    <div v-else-if="name === '全局命令'">
      <div class="line find">
        <Search /><input
          ref="field"
          v-model="term"
          placeholder="搜索命令、页面或项目…"
          aria-label="搜索命令"
        /><button @click="$emit('close')"><kbd>Esc</kbd></button>
      </div>
      <div class="results">
        <template v-for="(a, i) in hits" :key="a[0]">
          <div
            v-if="
              !i || (i === 3 && !term) || (!term && a[2] === '项目' && hits[i - 1]?.[2] !== '项目')
            "
            class="caption"
          >
            {{ term ? '搜索结果' : !i ? '常用操作' : i === 3 ? '前往' : '项目' }}
          </div>
          <button
            class="command"
            :class="{ hot: current === i }"
            @pointermove="current = i"
            @click="a[4]()"
          >
            <span class="icon" :style="{ color: a[6] }"><component :is="a[1]" /></span>{{ a[0]
            }}<span class="grow" /><em>{{ a[2] }}</em
            ><kbd v-if="a[3]" v-for="k in a[3].split(' ')">{{ k }}</kbd>
          </button>
        </template>
        <p v-if="!hits.length">没有找到匹配的命令或项目</p>
      </div>
      <div class="line base">
        <b class="logo"><Activity /></b> GitPulse <span class="grow" /><kbd><ArrowUp /></kbd
        ><kbd><ArrowDown /></kbd>选择<i class="sep" /><kbd><CornerDownLeft /></kbd>执行
      </div>
    </div>
    <div v-else-if="name === '系统托盘'">
      <div class="line top">
        <b class="logo"><Activity /></b><strong>GitPulse</strong><span class="grow" /><i
          class="dot green"
        />{{ sync }}
      </div>
      <div class="today">
        <div class="line"><b>今日开发</b><span class="grow" />12 月 18 日 · 周五</div>
        <div class="line numbers">
          <strong>13</strong>次提交<i class="sep" />4 个项目<span class="grow" /><b>+1,284</b
          ><b>−326</b>
        </div>
        <div class="stack">
          <i v-for="r in repos.slice(0, 4)" :style="{ flex: r[4], background: r[3] }" />
        </div>
        <div class="line recent"><GitCommitHorizontal />17:38　优化项目列表的筛选与加载体验</div>
      </div>
      <div class="links">
        <button @click="$emit('open', '快速记录')">
          <NotebookPen />快速记录<span class="grow" /><kbd>Ctrl Shift N</kbd>
        </button>
        <button @click="$emit('go', 2)">
          <FilePenLine />查看今日日报<span class="grow" /><mark>{{
            confirmed ? '已确认' : '草稿'
          }}</mark
          ><ChevronRight />
        </button>
        <button @click="simulate">
          <RefreshCw />同步全部项目<span class="grow" /> <em>8 个项目</em>
        </button>
      </div>
      <div class="line base">
        <button @click="$emit('go', 0)">打开 GitPulse <ArrowUpRight /></button
        ><span class="grow" /><button @click="$emit('close')">收起</button>
      </div>
    </div>
    <div v-else class="links">
      <button
        v-for="(r, i) in ['全部项目', ...repos.slice(0, 4).map(r => r[0])]"
        @click="$emit('filter', i - 1)"
      >
        <i class="dot" :style="{ background: repos[i - 1]?.[3] || '#aaa' }" />{{ r
        }}<span class="grow" /><Check v-if="i === filter + 1" />
      </button>
    </div>
  </dialog>
</template>
<style scoped>
dialog {
  position: fixed;
  margin: auto;
  padding: 0;
  border: 1px solid #ffffffdb;
  border-radius: 18px;
  background: #fff;
  color: #252631;
  width: 650px;
  overflow: visible;
  box-shadow:
    0 0 0 1px #16193216,
    0 32px 90px #171a3438,
    0 7px 25px #171a341a;
  animation: rise 0.19s cubic-bezier(0.2, 0.85, 0.28, 1.12);
}
dialog::backdrop {
  background: #22264133;
  backdrop-filter: blur(5px);
  animation: veil 0.16s ease-out;
}
dialog.tray {
  width: 359px;
  margin: auto 16px 38px auto;
  transform-origin: 95% bottom;
}
.tray::backdrop,
.filter::backdrop {
  background: #2129470d;
  backdrop-filter: none;
}
dialog.filter {
  width: 196px;
  border-radius: 12px;
  margin: 300px calc(30px + var(--panel, 24vw)) auto auto;
}
.line {
  display: flex;
  align-items: center;
  gap: 9px;
  color: #777b89;
  font-size: 12px;
}
.top {
  padding: 18px 20px 13px;
}
strong {
  font-size: 15px;
  letter-spacing: 0;
  line-height: 1.3;
  margin: 0;
}
.logo {
  width: 24px;
  height: 24px;
  border-radius: 7px;
}
.logo svg {
  width: 19px;
  height: 19px;
}
.line > svg,
.chip svg {
  width: 15px;
  height: 15px;
}
kbd {
  margin: 0;
  display: grid;
  place-items: center;
  font: 12px 'Segoe UI';
  min-width: 21px;
  height: 22px;
  border-radius: 5px;
  background: #fff;
  border: 1px solid #dfe1e7;
  box-shadow: 0 1px 1px #1729450a;
  color: #666b79;
}
kbd svg {
  width: 13px;
}
kbd + kbd {
  margin-left: -5px;
}
.base {
  padding: 10px 18px;
  background: #f7f8fb;
  border-radius: 0 0 18px 18px;
  border-top: 1px solid #e9eaf0;
  min-height: 50px;
}
.base .logo {
  width: 20px;
  height: 20px;
}
.base .logo svg {
  width: 15px;
}
.quick textarea {
  width: 100%;
  display: block;
  resize: none;
  font:
    16px/1.8 'Segoe UI',
    'Microsoft YaHei',
    sans-serif;
  padding: 10px 22px;
  height: 121px;
  outline: none;
}
textarea::placeholder,
input::placeholder {
  color: #9296a4;
}
.tags {
  padding: 14px 20px 20px;
}
.chip {
  border: 1px solid #e4e5eb;
  font-size: 13px;
  gap: 7px;
  color: #555a68;
  padding: 5px 9px;
}
.anchor {
  position: relative;
}
.options {
  position: absolute;
  top: 36px;
  left: 0;
  background: white;
  border-radius: 10px;
  padding: 5px;
  box-shadow:
    0 10px 30px #19204820,
    0 0 0 1px #19192614;
  width: 174px;
  max-height: 190px;
  overflow: auto;
  z-index: 2;
  animation: rise 0.15s ease;
}
.options button {
  width: 100%;
  color: #3d4250;
}
.options svg {
  margin-left: auto;
}
.primary:disabled {
  opacity: 0.5;
  cursor: default;
}
.find {
  padding: 13px 17px 13px 22px;
  gap: 15px;
  border-bottom: 1px solid var(--line);
}
.find svg {
  width: 22px;
  height: 22px;
}
.find input {
  font-size: 17px;
  color: #262934;
  outline: none;
}
.results {
  height: min(408px, 65vh);
  overflow: auto;
  scrollbar-width: thin;
  padding: 3px 9px 10px;
}
.results p {
  text-align: center;
  padding: 100px;
  color: #777;
}
.caption {
  padding: 13px 13px 6px;
  font-size: 12px;
  color: #808593;
}
.command {
  width: 100%;
  gap: 11px;
  height: 46px;
  padding: 0 13px;
  border-radius: 9px;
}
.icon {
  color: #606779;
  border-radius: 7px;
  width: 27px;
  height: 27px;
  background: #f3f4f7;
  display: grid;
  place-items: center;
}
.hot {
  background: #efeffd;
  color: #3633ad;
}
.hot .icon {
  color: white;
  background: #605ce0;
}
.hot .icon svg {
  color: white;
}
.command em {
  margin-right: 5px;
}
.tray strong {
  font-size: 17px;
  letter-spacing: -0.45px;
}
.today {
  margin: 6px 17px 10px;
  border: 1px solid #e4e6f0;
  padding: 15px;
  border-radius: 12px;
  background: linear-gradient(130deg, #f4f4ff, #fafaff 70%);
}
.today b {
  color: #353849;
  font-size: 13px;
}
.numbers {
  margin: 11px 0 0;
  gap: 6px;
}
.numbers strong {
  font-size: 28px;
}
.numbers b {
  font: 600 13px Consolas;
  color: #09815b;
}
.numbers b:last-child {
  color: #ce554c;
}
.stack {
  margin: 12px 0 15px;
}
.stack i {
  height: 6px;
}
.recent {
  color: #64697a;
  gap: 6px;
}
.links {
  padding: 6px 10px 12px;
}
.links button {
  width: 100%;
  padding: 10px 11px;
  gap: 12px;
  font-size: 13px;
}
.links svg {
  color: #606776;
}
.links mark {
  color: #996511;
  background: #fff4dc;
}
.tray .base {
  padding: 6px 14px;
}
.tray .base button:first-child {
  color: var(--blue);
  font-weight: 600;
}
@keyframes rise {
  from {
    transform: scale(0.97) translateY(7px);
    opacity: 0;
  }
}
@keyframes veil {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  dialog,
  dialog::backdrop,
  .options {
    animation: none;
  }
}
</style>
