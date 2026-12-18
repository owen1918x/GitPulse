<script setup>
import { ref, computed } from 'vue';
import {
  Activity,
  PanelLeft,
  ArrowLeft,
  ArrowRight,
  Search,
  Minus,
  Square,
  X,
  House,
  FolderGit2,
  ChartNoAxesColumn,
  Users,
  NotebookPen,
  Files,
  Clock3,
  Settings2,
  ChevronsUpDown,
  GitBranch,
  CloudCheck,
  HardDrive,
  Keyboard,
  ChevronDown,
  CalendarDays,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  FilePenLine,
  Sparkles,
  PanelRight,
  ArrowUpRight,
  FolderOpen,
  MoreHorizontal,
  Star,
  Check,
  Send,
  FileText,
  Download,
  ChevronRight,
  PencilLine,
  Bold,
  Italic,
  List,
  ListOrdered,
  Link2,
  Heading2,
  Undo2,
  Redo2,
  Quote,
  Command,
  Bell,
  Bot,
  GripVertical,
} from 'lucide-vue-next';
import ActivityList from './ActivityList.vue';
import DesktopPanel from './DesktopPanel.vue';
import { log, notes, repos } from './data';
const pages = ['home', 'projects', 'reports'];
const nav = [
  ['工作台', House],
  ['项目管理', FolderGit2],
  ['统计分析', ChartNoAxesColumn],
  ['人员管理', Users],
  ['工作记录', NotebookPen],
  ['工作报告', Files],
  ['AI 管理', Bot],
  ['任务中心', Clock3],
];
const keys = [0, 1, 5];
const screen = ref(Math.max(0, pages.indexOf(new URLSearchParams(location.search).get('variant'))));
const collapsed = ref(false),
  query = ref(''),
  selected = ref(0),
  filter = ref(-1),
  modal = ref(''),
  hidden = ref(false),
  width = ref(0),
  resizing = ref(false),
  toast = ref(''),
  confirmed = ref(false),
  records = ref([...notes]),
  active = ref(false);
const repo = computed(() => repos[selected.value]);
const visible = computed(() => log.filter(l => filter.value < 0 || l[1] === filter.value));
let timer, draft;
function editor(el) {
  if (el && draft && el !== draft) el.replaceChildren(...draft.childNodes);
  if (el) draft = el;
}
function tip(s = '此操作仅展示视觉样式') {
  toast.value = s;
  clearTimeout(timer);
  timer = setTimeout(() => (toast.value = ''), 2000);
}
function go(i) {
  if (i < 0) return tip('本次预览包含工作台、项目管理和工作报告');
  screen.value = i;
  modal.value = '';
  query.value = '';
  filter.value = -1;
  location.hash = pages[i];
}
function project(i) {
  active.value = false;
  hidden.value = false;
  selected.value = i;
  go(1);
}
const panels = ['快速记录', '全局命令', '系统托盘'];
function resize(x) {
  width.value = Math.min(440, Math.max(272, x));
}
function save(record) {
  records.value.unshift(record);
  modal.value = '';
  tip('已添加到本次预览');
}
function key(e) {
  if (e.isComposing || e.defaultPrevented) return;
  if (
    !modal.value &&
    !e.target.closest('[contenteditable],input,textarea') &&
    ['4', '5', '6'].includes(e.key)
  ) {
    e.preventDefault();
    modal.value = panels[+e.key - 4];
    return;
  }

  if (e.ctrlKey && e.shiftKey && e.key === 'N') {
    e.preventDefault();
    modal.value = '快速记录';
    return;
  }
  if (e.key === 'Escape') modal.value = '';
  if (e.ctrlKey && e.key === 'k') {
    e.preventDefault();
    modal.value = '全局命令';
  }
  if (
    !modal.value &&
    !e.target.closest('[contenteditable],input,textarea') &&
    ['1', '2', '3'].includes(e.key)
  )
    go(+e.key - 1);
}
window.addEventListener('keydown', key);
const dates = [
  '12 月 18 日',
  '12 月 17 日',
  '12 月 16 日',
  '12 月 15 日',
  '12 月 14 日',
  '12 月 11 日',
  '12 月 10 日',
];
</script>
<template>
  <div class="frame" :class="{ collapsed }">
    <header>
      <div class="brand">
        <b class="logo"><Activity :size="19" /></b>GitPulse
      </div>
      <button @click="collapsed = !collapsed"><PanelLeft /></button
      ><button @click="go((screen + 2) % 3)"><ArrowLeft /></button
      ><button @click="go((screen + 1) % 3)"><ArrowRight /></button>
      <button class="search" @click="modal = '全局命令'">
        <Search />搜索或执行命令 <kbd>Ctrl K</kbd>
      </button>
      <span class="grow" /><button
        title="切换详情面板"
        :aria-pressed="!hidden"
        @click="hidden = !hidden"
      >
        <PanelRight /></button
      ><button><Bell /></button><i class="sep" /><Minus /><Square /><X />
    </header>
    <nav>
      <template v-for="([name, icon], i) in nav"
        ><small v-if="[0, 4, 6].includes(i)">{{
          i === 0 ? '工作空间' : i === 4 ? '个人工作' : '自动化'
        }}</small
        ><button :class="{ on: keys[screen] === i }" @click="go(keys.indexOf(i))" :title="name">
          <component :is="icon" /><span>{{ name }}</span>
        </button></template
      >
      <small>常用项目</small
      ><button v-for="(r, i) in repos.slice(0, 3)" @click="project(i)">
        <i class="dot" :style="{ background: r[3] }" /><span>{{ r[0] }}</span>
      </button>
      <div class="grow" />
      <button @click="tip()"><Settings2 /><span>系统设置</span></button>
      <div class="account">
        <b>OW</b><span>Owen<em>个人工作区</em></span
        ><ChevronsUpDown />
      </div>
    </nav>
    <main
      :key="screen"
      :class="{ hidden, resizing }"
      :style="{ '--panel': width ? width + 'px' : null }"
    >
      <div class="bar">
        <h1>{{ nav[keys[screen]][0] }}</h1>
        <template v-if="screen === 0"
          ><span class="date">12 月 18 日，星期五</span><span class="grow" /><button
            class="btn"
            @click="modal = '快速记录'"
          >
            <Plus />记录工作</button
          ><button class="btn primary" @click="go(2)"><FilePenLine />查看日报</button></template
        >
        <template v-if="screen === 1"
          ><mark>8</mark><span class="grow" /><button
            class="btn"
            @click="tip('预览中不会访问远程仓库')"
          >
            <RefreshCw />全部同步</button
          ><button class="btn primary" @click="tip('预览中不会读取本地文件')">
            <Plus />添加项目
          </button></template
        >
        <template v-if="screen === 2"
          ><span class="grow" /><button class="btn" @click="tip()"><Download />导出</button
          ><button class="btn primary" @click="tip()"><Plus />生成报告</button></template
        >
      </div>
      <template v-if="screen === 0">
        <section>
          <div class="metrics">
            <div
              v-for="([title, num, color, pts], i) in [
                [
                  '今日提交',
                  '13',
                  '#5959da',
                  '0,32 10,26 20,29 30,13 40,22 50,18 60,26 70,23 80,10 90,15 100,4',
                ],
                [
                  '新增行数',
                  '1,284',
                  '#16956b',
                  '0,32 10,30 20,18 30,22 40,17 50,27 60,26 70,12 80,16 90,6 100,9',
                ],
                [
                  '删除行数',
                  '326',
                  '#dd655b',
                  '0,29 10,22 20,26 30,15 40,24 50,17 60,22 70,20 80,9 90,17 100,12',
                ],
              ]"
              :style="{ '--color': color }"
            >
              <span>{{ title }}</span><strong>{{ num }}</strong>
              <svg viewBox="0 0 100 42">
                <defs>
                  <linearGradient :id="'f' + i" x2="0" y2="1">
                    <stop stop-color="currentColor" stop-opacity=".23" />
                    <stop offset="1" stop-color="currentColor" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <polygon :points="'0,42 ' + pts + ' 100,42'" :fill="'url(#f' + i + ')'" />
                <polyline
                  :points="pts"
                  stroke="currentColor"
                  stroke-width="2"
                  fill="none"
                  stroke-linejoin="round"
                />
              </svg>
            </div>
          </div>
          <div class="row heading">
            <h2>提交动态</h2>
            <mark>{{ visible.length }}</mark><span class="grow" /><button
              class="btn slim"
              @click="modal = '筛选项目'"
            >
              <SlidersHorizontal />{{ filter < 0 ? '全部项目' : repos[filter][0] }}<ChevronDown />
            </button>
          </div>
          <ActivityList :rows="visible" @project="project" />
        </section>
        <aside>
          <div class="row">
            <h2>本周提交</h2>
            <span class="grow" />12 月 14 – 20 日
          </div>
          <strong>48 <span>次</span></strong>
          <div class="week">
            <div v-for="(n, i) in [8, 12, 6, 9, 13, 0, 0]">
              <b>{{ n || '' }}</b><i :style="{ height: n * 6 + 3 + 'px' }" />{{
                '一二三四五六日'[i]
              }}
            </div>
          </div>
          <hr />
          <div class="row">
            <h2>项目分布</h2>
            <span class="grow" />今日
          </div>
          <div class="stack">
            <i v-for="r in repos.slice(0, 4)" :style="{ flex: r[4], background: r[3] }" />
          </div>
          <button v-for="(r, i) in repos.slice(0, 4)" class="legend" @click="project(i)">
            <i class="dot" :style="{ background: r[3] }" />{{ r[0] }}<span class="grow" />{{ r[4] }}
            次
          </button>
          <hr />
          <div class="row">
            <h2>工作记录</h2>
            <mark>{{ records.length }}</mark><span class="grow" /><button
              @click="modal = '快速记录'"
            >
              <Plus />
            </button>
          </div>
          <p v-for="(n, i) in records">
            <em>{{
              i === records.length - 1 ? '11:40' : i === records.length - 2 ? '15:30' : '刚刚'
            }}</em>{{ n.text ?? n }}<em v-if="n.tag">{{ n.tag }}</em>
          </p>
        </aside>
      </template>
      <template v-else-if="screen === 1"
        ><section>
          <div class="row subbar">
            <button class="tab" :class="{ chosen: !active }" @click="active = false">
              全部项目</button
            ><button class="tab" :class="{ chosen: active }" @click="active = true">今日活跃</button
            ><span class="grow" /><label
              ><Search /><input v-model="query" placeholder="搜索项目"
            /></label>
          </div>
          <div class="grid head">
            <span>项目名称</span><span>当前分支</span><span>今日提交</span><span>最近同步</span>
          </div>
          <template v-for="(r, i) in repos"
            ><button
              v-if="r[0].includes(query) && (!active || r[4])"
              class="grid item"
              :class="{ pick: selected === i }"
              @click="selected = i"
            >
              <div class="row">
                <b class="tile" :style="{ color: r[3] }"><component :is="r[2]" /></b>
                <div>
                  {{ r[0] }}<em>{{ r[1] }}</em>
                </div>
              </div>
              <div class="row"><GitBranch />{{ r[5] }}</div>
              <div>{{ r[4] || '—' }}</div>
              <div class="row"><i class="dot green" />{{ r[6] }}</div>
            </button></template
          >
          <p v-if="!repos.some(r => r[0].includes(query) && (!active || r[4]))">没有匹配的项目</p>
        </section>
        <aside :key="selected">
          <div class="row">
            <b class="tile big" :style="{ color: repo[3] }"><component :is="repo[2]" /></b
            ><span class="grow" /><Star /><MoreHorizontal />
          </div>
          <h1>{{ repo[0] }}</h1>
          <div class="row"><FolderOpen />D:\Projects\{{ repo[0] }}</div>
          <div class="row actions">
            <button class="btn" @click="tip()"><RefreshCw />同步</button
            ><button class="btn" @click="tip()"><Settings2 />项目设置</button>
          </div>
          <hr />
          <h2>统计配置</h2>
          <div
            class="row pair"
            v-for="(v, k) in {
              项目分组: repo[1],
              统计范围: '本地及远程分支',
              参与统计: '已启用',
              自动同步: '每 30 分钟',
            }"
          >
            {{ k }}<span class="grow" /><b>{{ v }}</b>
          </div>
          <hr />
          <div class="row">
            <h2>今日提交</h2>
            <span class="grow" /><button
              v-if="repo[4] > 3"
              @click="
                go(0);
                filter = selected;
              "
            >
              查看全部 {{ repo[4] }} 条 <ChevronRight />
            </button>
          </div>
          <p v-if="!repo[4]">今天还没有提交</p>
          <p v-for="l in log.filter(l => l[1] === selected).slice(0, 3)">
            <em>{{ l[0] }} · {{ l[3] }}</em
            >{{ l[2] }}
          </p>
        </aside></template
      >
      <template v-else
        ><section class="history">
          <h2>报告历史</h2>
          <button
            v-for="(d, i) in dates"
            :class="{ pick: !i }"
            @click="i ? tip('本次预览展示今天的日报') : null"
          >
            <FileText />
            <div>
              {{ d }} · 日报<em
                >{{ i || confirmed ? '已确认' : '草稿' }} · {{ i ? '17:50' : '17:42' }}</em
              >
            </div>
          </button>
        </section>
        <article>
          <div class="row tools">
            <button
              v-for="ic in [Undo2, Redo2, Heading2, Bold, Italic, List, ListOrdered, Quote, Link2]"
              @click="tip()"
            >
              <component :is="ic" /></button
            ><span class="grow" /><CloudCheck />本次预览有效
          </div>
          <div class="paper">
            <div class="row">
              <mark>{{ confirmed ? '已确认' : '草稿' }}</mark>12 月 18 日，星期五
            </div>
            <div :ref="editor" :contenteditable="!confirmed">
              <h1>工作日报</h1>
              <h2>今日完成</h2>
              <h3>01　工作区成员与权限</h3>
              <p>
                完成成员列表分页和角色管理，支持邀请成员与修改权限。补充了邀请链接过期提示及权限边界测试。
              </p>
              <h3>02　项目列表与接口性能</h3>
              <p>拆分筛选条件，优化列表加载状态。修复了并发请求导致的缓存失效问题。</p>
              <h3>03　组件库与文档</h3>
              <p>统一表单控件的焦点和禁用状态，新增成员选择器，同步更新权限说明。</p>
              <h2>下个工作日计划</h2>
              <ul>
                <li>联调成员权限流程，验证不同角色的访问范围。</li>
                <li>回归项目列表筛选，并复测接口响应时间。</li>
              </ul>
            </div>
          </div>
        </article>
        <aside>
          <div class="row">
            <h2>报告来源</h2>
            <span class="grow" /><CalendarDays />今天
          </div>
          <div class="source"><b>13 次提交</b> · 4 个项目</div>
          <button v-for="(r, i) in repos.slice(0, 4)" class="legend" @click="project(i)">
            <i class="dot" :style="{ background: r[3] }" />{{ r[0] }}<span class="grow" />{{ r[4]
            }}<ChevronRight />
          </button>
          <hr />
          <h2>工作记录</h2>
          <p v-for="n in records">
            {{ n.text ?? n }}<em v-if="n.tag">{{ n.tag }}</em>
          </p>
          <hr />
          <div class="row">
            <Sparkles />
            <h2>AI 润色</h2>
          </div>
          <div class="actions row">
            <button class="btn" @click="tip('预览不会调用模型')">精简内容</button
            ><button class="btn" @click="tip('预览不会调用模型')">调整语气</button>
          </div>
          <div class="bottom">
            <button class="btn primary" @click="confirmed = !confirmed">
              <Check />{{ confirmed ? '返回编辑' : '确认报告' }}</button
            ><em>仅在本地确认，不会发送至 Slack</em>
          </div>
        </aside></template
      >
      <div
        v-if="!hidden"
        class="divider"
        role="separator"
        aria-orientation="vertical"
        aria-label="详情面板宽度"
        tabindex="0"
        @pointerdown="
          resizing = true;
          $event.target.setPointerCapture($event.pointerId);
        "
        @pointermove="
          resizing &&
          resize($event.target.parentElement.getBoundingClientRect().right - $event.clientX)
        "
        @lostpointercapture="resizing = false"
        @dblclick="width = 0"
        @keydown.left.prevent="
          resize($event.target.parentElement.querySelector('aside').offsetWidth + 20)
        "
        @keydown.right.prevent="
          resize($event.target.parentElement.querySelector('aside').offsetWidth - 20)
        "
      ></div>
    </main>
    <footer>
      <i class="dot green" />本地运行<i class="sep" /><FolderGit2 />8 个项目<i
        class="sep"
      /><RefreshCw />2 分钟前同步<span class="grow" /><Keyboard /><button
        @click="modal = panels[0]"
      >
        快速记录　Ctrl + Shift + N</button
      ><i class="sep" /><HardDrive />本地存储<i class="sep" /><button @click="modal = panels[2]">
        <Activity />托盘预览
      </button>
    </footer>
    <DesktopPanel
      v-if="modal"
      :key="modal"
      :confirmed="confirmed"
      :name="modal"
      :filter="filter"
      @close="modal = ''"
      @open="modal = $event"
      @go="go"
      @project="project"
      @filter="
        filter = $event;
        modal = '';
      "
      @save="save"
    />
    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>
