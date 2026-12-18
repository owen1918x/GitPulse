<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  GitBranch,
  PanelLeft,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Sun,
  Moon,
  RefreshCw,
  FilePenLine,
  CalendarDays,
  Plus,
  Search,
  Check,
  CircleAlert,
  FolderSearch,
  ArrowUpRight,
  GitCommitHorizontal,
  SquareActivity,
  ChartNoAxesColumn,
  ChartSpline,
  X,
  ListFilter,
  SquareArrowOutUpRight,
  CheckCheck,
  Folder,
  Copy,
  FileText,
  Ellipsis,
  UserRound,
} from 'lucide-vue-next';
import { nav, projects, items, authors, sum, dateAt } from './data';
import Trend from './Trend.vue';
const params = new URLSearchParams(location.search);
const page = ref(
  ['home', 'projects', 'analytics'].indexOf(params.get('page')) < 0
    ? 0
    : ['home', 'projects', 'analytics'].indexOf(params.get('page')),
);
const variant = ref(['A', 'B', 'C'].includes(params.get('variant')) ? params.get('variant') : 'A');
const dark = ref(params.get('theme') === 'dark'),
  compact = ref(false),
  feedback = ref(''),
  panel = ref(''),
  detail = ref(null),
  range = ref(14),
  bars = ref(false),
  compare = ref(true),
  person = ref('Owen'),
  repo = ref(-1),
  query = ref(''),
  group = ref('全部分组'),
  tab = ref('全部'),
  selected = ref(0),
  offline = ref(true),
  note = ref(''),
  review = ref([true, true, false]),
  sub = ref('概览'),
  hidden = ref(false);
const variants = { A: '侧栏 · 概览优先', B: '顶栏 · 活动优先', C: '窄栏 · 项目优先' };
const sync = ref('刚刚同步'),
  listDate = ref(''),
  count = ref(0);
const visible = computed(() =>
  items.filter(
    r => (!person.value || r.person === person.value) && (repo.value < 0 || repo.value === r.id),
  ),
);
const dayRows = computed(() => visible.value.filter(r => r.i === 0)),
  rows = computed(() => visible.value.filter(r => r.i < (page.value === 2 ? range.value : 1)));
const series = computed(() => visible.value.filter(r => r.i < range.value));
const stats = computed(() => [
  ['有效提交', rows.value.length],
  ['新增行数', '+' + fmt(sum(rows.value, 'add'))],
  ['删除行数', '−' + fmt(sum(rows.value, 'del'))],
  ['总变更行数', fmt(sum(rows.value))],
  ['活跃项目', new Set(rows.value.map(r => r.id)).size],
]);
const grouped = computed(() =>
  projects
    .map(p => ({ ...p, records: rows.value.filter(r => r.id === p.id) }))
    .filter(p => p.records.length)
    .sort((a, b) => sum(b.records) - sum(a.records)),
);
const active = computed(() => projects[selected.value]);
const currentItems = computed(() => items.filter(r => r.id === selected.value && r.i < 7));
const repos = computed(() =>
  projects.filter(
    p =>
      (p.name + ' ' + p.group).toLowerCase().includes(query.value.toLowerCase()) &&
      (group.value === '全部分组' || p.group === group.value) &&
      (tab.value === '全部' || (p.id === 7 && offline.value)),
  ),
);
const scanNames = ['k2-service', 'sync-worker', 'archive-v1'];
const changes = computed(() =>
  Array.from({ length: 26 * 7 }, (_, i) => {
    const d = 26 * 7 - 1 - i;
    return { date: dateAt(d), n: sum(visible.value.filter(r => r.i === d)) };
  }),
);
function fmt(n) {
  return n.toLocaleString('en-US');
}
function cycle(n) {
  variant.value = ['A', 'B', 'C'][('ABC'.indexOf(variant.value) + n + 3) % 3];
}
function url() {
  const u = new URL(location.href);
  u.searchParams.set('page', ['home', 'projects', 'analytics'][page.value]);
  u.searchParams.set('variant', variant.value);
  u.searchParams.set('theme', dark.value ? 'dark' : 'light');
  history.replaceState(null, '', u);
}
watch([variant, dark, page], url);
function navigate(i) {
  if (i > 2) {
    say('当前设计预览包含工作台、项目管理和统计分析');
    return;
  }
  page.value = i;
  panel.value = '';
  window.scrollTo(0, 0);
}
function inspect(r) {
  detail.value = r;
  panel.value = '提交详情';
}
function inspectDate(d) {
  listDate.value = d;
  panel.value = '当日提交';
}
function jump(p) {
  selected.value = p.id;
  sub.value = '概览';
  navigate(1);
}
let timer;
function say(s) {
  feedback.value = s;
  clearTimeout(timer);
  timer = setTimeout(() => (feedback.value = ''), 2300);
}
function refresh() {
  sync.value = '同步中…';
  setTimeout(() => {
    offline.value = false;
    sync.value = '刚刚同步';
    tab.value = '全部';
    say('示例同步完成');
  }, 600);
}
function keys(e) {
  if (e.key === 'Escape') panel.value = '';
  if (e.target.closest('input,textarea,select,[contenteditable]') || panel.value) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') cycle(e.key === 'ArrowLeft' ? -1 : 1);
  if (e.key === '?') hidden.value = !hidden.value;
}
onMounted(() => window.addEventListener('keydown', keys));
onUnmounted(() => window.removeEventListener('keydown', keys));
</script>
<template>
  <div :class="['review', variant, { dark, compact, analytics: page === 2 }]">
    <aside>
      <div class="brand">
        <span><GitBranch :size="20" /></span><b>GitPulse</b
        ><button title="切换导航栏" class="plain" @click="compact = !compact"><PanelLeft /></button>
      </div>
      <nav>
        <template v-for="([label, icon], i) in nav" :key="label">
          <small v-if="i === 0 || i === 4 || i === 7">{{
            i === 0 ? '工作空间' : i === 4 ? '记录与报告' : '管理'
          }}</small>
          <button :class="{ active: i === page }" :title="label" @click="navigate(i)">
            <component :is="icon" /><span>{{ label }}</span
            ><i v-if="i === 1 && offline"></i>
          </button>
        </template>
      </nav>
      <div class="user">
        <span class="avatar">O</span>
        <div><b>Owen</b><small>个人工作区</small></div>
        <button class="plain" title="切换主题" @click="dark = !dark">
          <Sun v-if="dark" /><Moon v-else />
        </button>
      </div>
    </aside>
    <div class="work">
      <header>
        <button class="plain" v-if="compact" @click="compact = false"><PanelLeft /></button
        ><span>个人工作区</span><ChevronRight /><b>{{ nav[page][0] }}</b>
        <div class="fill" />
        <span class="sample">设计预览 · 示例数据</span><span class="rule"></span
        ><button @click="refresh" class="plain"><RefreshCw />{{ sync }}</button
        ><button class="plain" title="切换主题" @click="dark = !dark">
          <Sun v-if="dark" /><Moon v-else />
        </button>
      </header>
      <main>
        <div class="heading">
          <div>
            <small v-if="variant === 'B'">设计预览 · 示例数据</small>
            <h1>{{ ['工作台', '项目管理', '统计分析'][page] }}</h1>
            <p v-if="!page">2026 年 12 月 18 日 <span>·</span> 星期五</p>
            <p v-else-if="page === 1">
              {{ projects.length }} 个项目 <span>·</span> 4 个分组 <span>·</span>
              {{ offline ? '1 个同步异常' : '全部已同步' }}
            </p>
            <p v-else>{{ dateAt(range - 1) }} 至 {{ dateAt(0) }} <span>·</span> 按作者时间统计</p>
          </div>
          <div class="fill" />
          <template v-if="page === 1"
            ><button @click="refresh"><RefreshCw />全部同步</button
            ><button class="primary" @click="panel = '扫描目录'">
              <FolderSearch />扫描目录
            </button></template
          >
          <template v-else
            ><button v-if="!page" @click="panel = '快速记录'"><Plus />快速记录</button
            ><button class="primary" @click="panel = '报告预览'">
              <FilePenLine />{{ page ? '生成报告' : '生成日报' }}
            </button></template
          >
        </div>
        <template v-if="page !== 1">
          <div class="row filters">
            <div class="select">
              <UserRound /><select v-model="person" aria-label="成员">
                <option v-for="u in authors" :key="u" :value="u">
                  {{ u === 'Owen' ? 'Owen（我）' : u }}
                </option>
                <option value="">全部成员</option></select
              ><ChevronDown />
            </div>
            <div class="select">
              <Folder /><select v-model="repo" aria-label="项目">
                <option :value="-1">全部项目</option>
                <option v-for="p of projects" :value="p.id" :key="p.id">
                  {{ p.name }}
                </option></select
              ><ChevronDown />
            </div>
            <button
              v-if="repo !== -1 || person !== 'Owen'"
              class="plain"
              @click="
                repo = -1;
                person = 'Owen';
              "
            >
              重置
            </button>
            <div class="fill" />
            <div v-if="page === 2" class="segment">
              <button
                v-for="n in [7, 14, 30, 90]"
                :key="n"
                :class="{ on: range === n }"
                @click="range = n"
              >
                {{ n }} 天
              </button>
            </div>
            <span v-else class="quiet"><CalendarDays />今日</span>
          </div>
          <div class="metrics">
            <div v-for="([label, num], i) in stats" :key="label">
              <small>{{ label }}</small
              ><strong :class="i === 1 ? 'positive' : i === 2 ? 'negative' : ''">{{ num }}</strong>
            </div>
          </div>
          <div class="body">
            <section class="trend">
              <div class="row">
                <h2>{{ page === 2 ? '每日代码变更' : '代码变更趋势' }}</h2>
                <div class="fill" />
                <div v-if="!page" class="select tiny">
                  <select v-model="range" aria-label="趋势范围">
                    <option v-for="n in [7, 14, 30]" :value="n" :key="n">
                      近 {{ n }} 天
                    </option></select
                  ><ChevronDown />
                </div>
                <div class="segment">
                  <button
                    :class="{ on: !bars }"
                    :title="page ? '柱状图' : '折线图'"
                    @click="bars = false"
                  >
                    <ChartSpline v-if="!page" /><ChartNoAxesColumn v-else /></button
                  ><button
                    :class="{ on: bars }"
                    :title="page ? '折线图' : '柱状图'"
                    @click="bars = true"
                  >
                    <ChartNoAxesColumn v-if="!page" /><ChartSpline v-else />
                  </button>
                </div>
              </div>
              <div class="row legends">
                <span>变更行数</span
                ><label><input type="checkbox" v-model="compare" />上一周期</label>
              </div>
              <Trend
                :n="range"
                :dense="page === 2"
                :rows="visible"
                :compare="compare"
                :bar="bars"
                @inspect="inspectDate"
              />
            </section>
            <section class="ranking">
              <div class="row">
                <h2>项目贡献</h2>
                <div class="fill" />
                <button class="plain" @click="navigate(page === 2 ? 1 : 2)">
                  {{ page === 2 ? '管理项目' : '查看分析' }}<ArrowRight />
                </button>
              </div>
              <div
                class="rank"
                v-for="p in grouped.slice(0, page === 2 ? 8 : 5)"
                :key="p.id"
                @click="jump(p)"
              >
                <div class="row">
                  <component :is="p.icon" /><b>{{ p.name }}</b>
                  <div class="fill" />
                  <code>{{ fmt(sum(p.records)) }}</code>
                </div>
                <div class="track">
                  <i :style="{ width: (100 * sum(p.records)) / sum(grouped[0].records) + '%' }"></i>
                </div>
              </div>
              <p v-if="!grouped.length">所选范围暂无提交</p>
            </section>
            <section v-if="!page" class="feed">
              <div class="row">
                <h2>今日提交</h2>
                <small>{{ dayRows.length }}</small>
                <div class="fill" />
                <button class="plain" @click="navigate(2)">全部记录<ArrowRight /></button>
              </div>
              <button v-for="r of dayRows" :key="r.hash" class="commit" @click="inspect(r)">
                <code>{{ r.time }}</code
                ><GitCommitHorizontal />
                <div>
                  <b>{{ r.subject }}</b
                  ><small
                    >{{ projects[r.id].name }} <span>·</span> <code>{{ r.hash }}</code></small
                  >
                </div>
                <div class="fill" />
                <code class="positive">+{{ r.add }}</code
                ><code class="negative">−{{ r.del }}</code>
              </button>
              <p v-if="!dayRows.length">今天没有匹配的提交</p>
            </section>
            <section v-else class="feed">
              <div class="row">
                <h2>贡献日历</h2>
                <div class="fill" />
                <small>近 26 周 · 每日变更行数</small>
              </div>
              <div class="row months">
                <span v-for="m in [7, 8, 9, 10, 11, 12]" :key="m">{{ m }} 月</span>
              </div>
              <div class="calendar">
                <button
                  v-for="d in changes"
                  :key="d.date"
                  :title="d.date + ' · ' + d.n + ' 行'"
                  :style="{
                    background: d.n
                      ? 'color-mix(in srgb,var(--blue) ' +
                        Math.min(100, 18 + d.n / 16) +
                        '%,var(--soft))'
                      : 'var(--soft)',
                  }"
                  @click="inspectDate(d.date)"
                />
              </div>
            </section>
            <section class="last" v-if="!page">
              <h2>报告与记录</h2>
              <button @click="panel = '报告预览'" class="item">
                <FileText />今日日报
                <div class="fill" />
                <small>草稿</small><ChevronRight />
              </button>
              <button @click="panel = '快速记录'" class="item">
                <FilePenLine />{{ note || '会员需求评审' }}
                <div class="fill" />
                <small>{{ count ? '已保存' : '10:30' }}</small
                ><ChevronRight />
              </button>
              <button
                v-if="offline"
                class="item"
                @click="
                  selected = 7;
                  navigate(1);
                "
              >
                <CircleAlert />1 个仓库同步异常
                <div class="fill" />
                <ChevronRight />
              </button>
            </section>
            <section v-else class="last">
              <h2>新增与删除</h2>
              <div class="balance">
                <i :style="{ width: (100 * sum(series, 'add')) / (sum(series) || 1) + '%' }"></i>
              </div>
              <div class="row">
                <span class="positive">新增 {{ fmt(sum(series, 'add')) }}</span>
                <div class="fill" />
                <span class="negative">删除 {{ fmt(sum(series, 'del')) }}</span>
              </div>
              <p>净增 {{ fmt(sum(series, 'add') - sum(series, 'del')) }} 行</p>
            </section>
          </div>
        </template>
        <template v-else>
          <div class="row filters">
            <label class="search"
              ><Search /><input v-model="query" placeholder="搜索项目或分组"
            /></label>
            <div class="select">
              <ListFilter /><select v-model="group" aria-label="分组">
                <option>全部分组</option>
                <option v-for="g in new Set(projects.map(p => p.group))" :key="g">
                  {{ g }}
                </option></select
              ><ChevronDown />
            </div>
            <div class="fill" />
            <div class="segment">
              <button
                v-for="v in ['全部', '同步异常']"
                :key="v"
                :class="{ on: tab === v }"
                @click="
                  tab = v;
                  if (tab !== '全部' && offline) selected = 7;
                "
              >
                {{ v }}
              </button>
            </div>
          </div>
          <div class="repos">
            <div class="table">
              <div class="tr labels">
                <span>项目名称</span><span>当前分支</span><span>最近同步</span>
              </div>
              <button
                v-for="p in repos"
                :key="p.id"
                :class="['tr', { chosen: active.id === p.id }]"
                @click="
                  selected = p.id;
                  sub = '概览';
                "
              >
                <span
                  ><component :is="p.icon" /><span
                    ><b>{{ p.name }}</b
                    ><small>{{ p.group }} · {{ p.lang }}</small></span
                  ></span
                ><code><GitBranch />{{ p.branch }}</code
                ><span :class="{ warn: p.id === 7 && offline }"
                  ><CircleAlert v-if="p.id === 7 && offline" /><Check v-else />{{
                    p.id === 7 && offline ? '同步失败' : p.time
                  }}</span
                >
              </button>
              <p v-if="!repos.length">未找到匹配的项目</p>
            </div>
            <section class="inspector">
              <div class="row">
                <component :is="active.icon" />
                <h2>{{ active.name }}</h2>
              </div>
              <p class="path">~/projects/{{ active.name }}</p>
              <div class="tabs">
                <button
                  v-for="t in ['概览', '分支', '规则']"
                  :key="t"
                  :class="{ current: sub === t }"
                  @click="sub = t"
                >
                  {{ t }}
                </button>
              </div>
              <template v-if="sub === '概览'">
                <p v-if="active.id === 7 && offline" class="warn">
                  远程连接失败，当前展示本地缓存。
                </p>
                <h3>近 7 天</h3>
                <div class="row totals">
                  <strong>{{ currentItems.length }} <small>提交</small></strong
                  ><strong>{{ fmt(sum(currentItems)) }} <small>行变更</small></strong>
                </div>
                <div class="mini">
                  <div v-for="i in 7" :key="i">
                    <span
                      :style="{
                        height:
                          Math.max(
                            1,
                            (sum(currentItems.filter(r => r.i === 7 - i)) /
                              Math.max(
                                1,
                                ...Array.from({ length: 7 }, (_, n) =>
                                  sum(currentItems.filter(r => r.i === n)),
                                ),
                              )) *
                              76,
                          ) + 'px',
                      }"
                    ></span
                    ><small>{{ dateAt(7 - i).slice(-2) }}</small>
                  </div>
                </div>
                <div class="row">
                  <small>分支范围</small>
                  <div class="fill" />
                  本地与远程
                </div>
                <div class="row">
                  <small>AI 访问</small>
                  <div class="fill" />
                  未授权
                </div>
              </template>
              <template v-else-if="sub === '分支'"
                ><p
                  v-for="n of new Set([active.branch, 'main', 'origin/main', 'origin/develop'])"
                  :key="n"
                >
                  <GitBranch /> {{ n }}
                </p></template
              >
              <template v-else
                ><h3>排除文件</h3>
                <p>node_modules/**</p>
                <p>dist/**</p>
                <p>*.min.js</p>
                <p>pnpm-lock.yaml</p></template
              >
              <div class="row actions">
                <button @click="refresh"><RefreshCw />同步</button
                ><button
                  @click="
                    repo = selected;
                    navigate(2);
                  "
                >
                  查看分析<ArrowUpRight />
                </button>
              </div>
            </section>
          </div>
        </template>
      </main>
    </div>
    <div class="switch" v-if="!hidden">
      <button @click="cycle(-1)" title="上一个"><ArrowLeft /></button
      ><b>{{ variant }}　{{ variants[variant] }}</b
      ><button @click="cycle(1)" title="下一个"><ArrowRight /></button
      ><button @click="hidden = true" title="隐藏，按 ? 恢复"><X /></button>
    </div>
    <button v-else class="restore" @click="hidden = false">切换设计</button>
    <div v-if="feedback" class="toast">{{ feedback }}</div>
    <div v-if="panel" class="overlay" @click.self="panel = ''">
      <section class="drawer">
        <div class="row">
          <h2>{{ panel }}</h2>
          <div class="fill" />
          <button @click="panel = ''" class="plain"><X /></button>
        </div>
        <template v-if="panel === '扫描目录'"
          ><p>~/projects · 发现 3 个新仓库</p>
          <label class="item" v-for="(n, i) in scanNames" :key="i"
            ><input v-model="review[i]" type="checkbox" /><Folder />{{ n }}</label
          ><button
            class="primary"
            @click="
              panel = '';
              say('预览选中 ' + review.filter(Boolean).length + ' 项，未实际添加');
            "
          >
            预览选择 · {{ review.filter(Boolean).length }}
          </button></template
        >
        <template v-else-if="panel === '报告预览'"
          ><p>
            {{ person || '全部成员' }} · {{ page === 2 ? dateAt(range - 1) + ' — ' : '' }}2026-12-18
          </p>
          <h3>{{ rows.length }} 次提交 · {{ fmt(sum(rows)) }} 行变更</h3>
          <template v-for="p of grouped" :key="p.id"
            ><h3>{{ p.name }}</h3>
            <p v-for="s in new Set(p.records.map(r => r.subject))" :key="s">{{ s }}</p></template
          >
          <p>{{ note }}</p></template
        >
        <template v-else-if="panel === '快速记录'">
          <textarea v-model="note" autofocus placeholder="今天还完成了什么？"></textarea
          ><button
            class="primary"
            @click="
              count++;
              panel = '';
              say('已保存在本次预览中');
            "
          >
            保存示例记录
          </button></template
        >
        <template v-else-if="panel === '提交详情'"
          ><h3>{{ detail.subject }}</h3>
          <p>{{ projects[detail.id].name }} · {{ detail.person }} · {{ detail.time }}</p>
          <code
            >{{ detail.hash }}　<span class="positive">+{{ detail.add }}</span
            >　<span class="negative">−{{ detail.del }}</span></code
          ></template
        >
        <template v-else
          ><p>{{ listDate }}</p>
          <button
            class="item"
            v-for="r in visible.filter(r => r.day === listDate)"
            :key="r.hash"
            @click="inspect(r)"
          >
            {{ r.subject }}
          </button>
          <p v-if="!visible.some(r => r.day === listDate)">当日无提交</p></template
        >
      </section>
    </div>
  </div>
</template>
