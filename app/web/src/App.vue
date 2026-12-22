<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { api } from './api/index.js';
import { GAMES, match, fmtNums, prizeText, decodeCode } from '../../shared/engine.js';
import Balls from './components/Balls.vue';

const page = ref('dashboard');
const games = GAMES;
const meta = ref(null);
const tickets = ref([]);
const draws = ref([]);
const queries = ref([]);
const scans = ref([]);
const stats = ref(null);
const error = ref('');
const modal = ref(null);

const NAV = [
  { group: '总览', items: [{ k: 'dashboard', t: '工作台', ic: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z' }] },
  { group: '我的彩票', items: [
    { k: 'scan', t: '扫码识票', ic: 'M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4zM9 6h6M6 9v6M18 9v6M9 18h6' },
    { k: 'entry', t: '号码录入', ic: 'M12 3v18M3 12h18' },
    { k: 'draws', t: '开奖数据', ic: 'M4 5h16v14H4zM4 9h16M8 5v14' }
  ] },
  { group: '记录', items: [
    { k: 'tickets', t: '历次录入', ic: 'M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z' },
    { k: 'queries', t: '查询结果', ic: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l5 5' },
    { k: 'stats', t: '统计报表', ic: 'M4 20V10M10 20V4M16 20v-7' }
  ] }
];
const TITLES = { dashboard: '工作台', scan: '扫码识票', entry: '号码录入', draws: '开奖数据', tickets: '历次录入', queries: '查询结果', stats: '统计报表' };

async function loadAll() {
  try {
    error.value = '';
    const [m, t, d, q, s, sc] = await Promise.all([
      api.meta(), api.tickets(), api.draws(), api.queries(), api.stats(), api.scans()
    ]);
    meta.value = m; tickets.value = t; draws.value = d; queries.value = q; stats.value = s; scans.value = sc;
  } catch (e) { error.value = e.message; }
}
onMounted(loadAll);
watch(page, () => { if (page.value === 'stats') api.stats().then(s => stats.value = s).catch(() => {}); });

function go(p) { page.value = p; }
function gameName(code) { return games[code]?.name || code; }
function showModal(title, body) { modal.value = { title, body }; }

/* ---------- 号码录入 ---------- */
const entry = ref({ game: 'ssq', period: '', front: [], back: [] });
const entryPreview = ref(null);
const cfgFront = computed(() => games[entry.value.game]?.front || {});
const cfgBack = computed(() => games[entry.value.game]?.back || null);

function pickFront(n) {
  const e = entry.value, arr = e.front, i = arr.indexOf(n);
  if (i >= 0) arr.splice(i, 1);
  else if (arr.length < cfgFront.value.n) arr.push(n);
  arr.sort((a, b) => a - b);
  entryPreview.value = null;
}
function pickBack(n) {
  const e = entry.value, arr = e.back, i = arr.indexOf(n);
  if (i >= 0) arr.splice(i, 1);
  else if (arr.length < cfgBack.value.n) arr.push(n);
  arr.sort((a, b) => a - b);
  entryPreview.value = null;
}
function entryGameChange() {
  entry.value.front = []; entry.value.back = []; entry.value.period = ''; entryPreview.value = null;
}
function ballRange(cfg) {
  const out = []; for (let i = cfg.min; i <= cfg.max; i++) out.push(i); return out;
}
async function doPreview() {
  const e = entry.value;
  if (!e.period.trim()) return showModal('提示', '<p>请先填写期号。</p>');
  try {
    const r = await api.preview({ gameCode: e.game, period: e.period.trim(), numbers: { front: e.front, back: e.back } });
    entryPreview.value = r;
  } catch (er) { showModal('错误', `<p>${er.message}</p>`); }
}
async function saveTicket(doQuery) {
  const e = entry.value;
  if (!e.period.trim() || !e.front.length) return showModal('提示', '<p>请填写期号并选择号码。</p>');
  try {
    const t = await api.addTicket({
      gameCode: e.game, period: e.period.trim(), numbers: { front: e.front, back: e.back },
      amount: 2, inputType: '手动'
    });
    if (doQuery) {
      const r = await api.query(t.id);
      if (r.matched) {
        showModal('查询完成', `<p>奖级：<b>${r.result.level}</b>，奖金：<b>${prizeText(r.result.prize)}</b></p>`);
      } else {
        showModal('已保存', '<p>该期暂无开奖数据，票已保存，之后到「历次录入」再查询。</p>');
      }
    } else showModal('已保存', '<p>号码已存入 Oracle，可稍后查询。</p>');
    e.front = []; e.back = []; entryPreview.value = null;
    await loadAll();
  } catch (er) { showModal('错误', `<p>${er.message}</p>`); }
}

/* ---------- 历次录入 ---------- */
const ticketFilter = ref({ game: '', period: '' });
const expandedTicket = ref(null);
const ticketResult = ref(null);
const filteredTickets = computed(() => tickets.value.filter(t =>
  (!ticketFilter.value.game || t.gameCode === ticketFilter.value.game) &&
  (!ticketFilter.value.period || t.period.includes(ticketFilter.value.period.trim()))
));
function lastQuery(tid) { return queries.value.find(q => q.ticketId === tid); }
async function requery(t) {
  try {
    const r = await api.query(t.id);
    if (!r.matched) return showModal('暂无数据', '<p>该期开奖数据尚未录入。</p>');
    expandedTicket.value = t.id;
    ticketResult.value = { ...r.result, ticket: r.ticket, draw: r.draw };
    await loadAll();
  } catch (e) { showModal('错误', `<p>${e.message}</p>`); }
}
async function delTicket(t) {
  if (!confirm('删除这张票？相关查询结果也会删除')) return;
  await api.delTicket(t.id);
  if (expandedTicket.value === t.id) { expandedTicket.value = null; ticketResult.value = null; }
  await loadAll();
}

/* ---------- 查询结果 ---------- */
function queryTicket(qid) { return tickets.value.find(t => t.id === qid); }
function hitsFor(q) {
  const t = queryTicket(q.ticketId);
  if (!t) return { f: null, b: null };
  const df = q.drawNumbers?.front || [], db = q.drawNumbers?.back || [];
  return { f: t.numbers.front.map(x => df.includes(x)), b: (t.numbers.back || []).map(x => db.includes(x)) };
}

/* ---------- 开奖数据 ---------- */
const drawForm = ref({ game: 'ssq', period: '', front: [], back: [] });
const drawCfgFront = computed(() => games[drawForm.value.game]?.front || {});
const drawCfgBack = computed(() => games[drawForm.value.game]?.back || null);
function pickDrawFront(n) {
  const e = drawForm.value, i = e.front.indexOf(n);
  if (i >= 0) e.front.splice(i, 1); else if (e.front.length < drawCfgFront.value.n) e.front.push(n);
  e.front.sort((a, b) => a - b);
}
function pickDrawBack(n) {
  const e = drawForm.value, i = e.back.indexOf(n);
  if (i >= 0) e.back.splice(i, 1); else if (e.back.length < drawCfgBack.value.n) e.back.push(n);
  e.back.sort((a, b) => a - b);
}
function drawGameChange() { drawForm.value.game = document.getElementById('drawGameSel')?.value || 'ssq'; drawForm.value.front = []; drawForm.value.back = []; }
async function onPeriodInput() {
  const e = drawForm.value;
  const d = draws.value.find(d => d.gameCode === e.game && d.period === e.period.trim());
  if (d) { e.front = [...d.numbers.front]; e.back = [...(d.numbers.back || [])]; }
  else { e.front = []; e.back = []; }
}
async function saveDraw() {
  const e = drawForm.value;
  if (!e.period.trim() || !e.front.length) return showModal('提示', '<p>请填写期号并选择开奖号码。</p>');
  const exist = draws.value.find(d => d.gameCode === e.game && d.period === e.period.trim());
  await api.saveDraw({ id: exist?.id, gameCode: e.game, period: e.period.trim(), numbers: { front: e.front, back: e.back } });
  e.front = []; e.back = []; e.period = '';
  await loadAll();
  showModal('已保存', '<p>开奖数据已写入 Oracle。</p>');
}
async function delDraw(d) { if (!confirm('删除这条开奖数据？')) return; await api.delDraw(d.id); await loadAll(); }

/* ---------- 扫码识票 ---------- */
const scanInput = ref('');
const scanRaw = ref('');
const scanResult = ref(null);
const demoCodes = [
  { label: '体彩二代票序列号', code: '1234567890123456789012345678901234567890' },
  { label: '福彩特征码', code: 'AB123456789012345' },
  { label: '票号短码', code: '2024150000123' },
  { label: '物流码', code: '0690123456789' }
];
async function doDecode() {
  try { scanResult.value = await api.decode(scanInput.value); scanRaw.value = scanInput.value; }
  catch (e) { showModal('错误', `<p>${e.message}</p>`); }
}
async function saveScan() {
  if (!scanResult.value?.ok) return;
  await api.addScan({ rawCode: scanRaw.value, codeType: scanResult.value.codeType, decodedType: scanResult.value.decodedType, decodedText: scanResult.value.code });
  scanInput.value = ''; scanResult.value = null;
  scans.value = await api.scans();
  showModal('已留痕', '<p>扫码解码记录已存入 Oracle。</p>');
}

/* ---------- 统计 ---------- */
const gameEntries = computed(() => stats.value ? Object.entries(stats.value.byGame || {}) : []);
</script>

<template>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand"><span class="logo">彩</span>号码查询</div>
      <div v-for="g in NAV" :key="g.group" class="side-group">
        <div class="side-group-title">{{ g.group }}</div>
        <div v-for="it in g.items" :key="it.k" class="nav-item" :class="{active: page===it.k}" @click="go(it.k)">
          <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path :d="it.ic"/></svg>
          {{ it.t }}
        </div>
      </div>
      <div class="side-foot">本地版 · Oracle 存储</div>
    </aside>

    <main class="main">
      <div class="topbar">
        <div class="crumb">彩票号码查询匹配 / <b>{{ TITLES[page] }}</b></div>
        <div class="env">● 数据已连接</div>
      </div>
      <div class="content">
        <div v-if="error" class="alert a-warn">后端连接失败：{{ error }}。请确认服务已启动。</div>

        <!-- 工作台 -->
        <template v-if="page==='dashboard'">
          <div class="page-title">工作台</div>
          <div class="page-desc">录入我的号码，与开奖号码比对，查看中奖结果与历次记录</div>
          <div class="kpis">
            <div class="kpi"><div class="lb">累计录入</div><div class="num">{{ stats?.tickets ?? 0 }}</div><div class="sub">张票</div></div>
            <div class="kpi"><div class="lb">累计投入</div><div class="num">¥{{ stats?.amount ?? 0 }}</div><div class="sub">元</div></div>
            <div class="kpi"><div class="lb">中奖次数</div><div class="num">{{ stats?.wins ?? 0 }}</div><div class="sub">次</div></div>
            <div class="kpi"><div class="lb">固定奖金</div><div class="num">¥{{ stats?.cash ?? 0 }}</div><div class="sub">元（不含浮动）</div></div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">快捷入口</div></div>
            <div class="chips">
              <span class="chip" @click="go('entry')">号码录入</span>
              <span class="chip" @click="go('scan')">扫码识票</span>
              <span class="chip" @click="go('draws')">开奖数据</span>
              <span class="chip" @click="go('queries')">查询结果</span>
            </div>
          </div>
          <div class="alert a-info">提示：本工具只做号码查询与匹配，不兑奖、不涉及资金。所有号码请手动点选录入——彩票条码解不出投注号码。</div>
        </template>

        <!-- 号码录入 -->
        <template v-if="page==='entry'">
          <div class="page-title">号码录入</div>
          <div class="page-desc">选彩种、点选号码、填期号，保存后可与开奖号匹配</div>
          <div class="card">
            <div class="row">
              <div class="col"><label class="fl">彩种</label>
                <select class="inp" v-model="entry.game" @change="entryGameChange">
                  <option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option>
                </select>
              </div>
              <div class="col"><label class="fl">期号</label><input class="inp" v-model="entry.period" placeholder="如 2024150"></div>
            </div>
            <div style="margin-top:14px">
              <label class="fl">{{ cfgFront.label }}（选 {{ cfgFront.n }} 个）</label>
              <div class="front-row">
                <div v-for="n in ballRange(cfgFront)" :key="n" class="ball" :class="[cfgFront.cls, entry.front.includes(n)?'sel':'']" @click="pickFront(n)">{{ n }}</div>
              </div>
            </div>
            <div v-if="cfgBack" style="margin-top:14px">
              <label class="fl">{{ cfgBack.label }}（选 {{ cfgBack.n }} 个）</label>
              <div class="balls">
                <div v-for="n in ballRange(cfgBack)" :key="n" class="ball" :class="[cfgBack.cls, entry.back.includes(n)?'sel':'']" @click="pickBack(n)">{{ n }}</div>
              </div>
            </div>
            <div style="margin-top:18px;display:flex;gap:10px">
              <button class="btn" @click="doPreview">试算匹配</button>
              <button class="btn" @click="saveTicket(false)">仅保存</button>
              <button class="btn btn-p" @click="saveTicket(true)">保存并查询</button>
            </div>
            <div v-if="entryPreview" class="alert" :class="entryPreview.matched?'a-ok':'a-warn'" style="margin-top:16px">
              <template v-if="entryPreview.matched">
                开奖号：<b>{{ fmtNums(entryPreview.result.drawNumbers.front) }}</b>
                <span v-if="entryPreview.result.drawNumbers.back?.length"> / {{ fmtNums(entryPreview.result.drawNumbers.back) }}</span>
                —— 奖级：<b>{{ entryPreview.result.level }}</b>，奖金：<b>{{ prizeText(entryPreview.result.prize) }}</b>
              </template>
              <template v-else>该期暂无开奖数据，无法试算。可先保存，待录入开奖数据后再查询。</template>
            </div>
          </div>
        </template>

        <!-- 开奖数据 -->
        <template v-if="page==='draws'">
          <div class="page-title">开奖数据</div>
          <div class="page-desc">维护各彩种各期开奖号码，供号码匹配使用</div>
          <div class="card">
            <div class="row">
              <div class="col"><label class="fl">彩种</label>
                <select class="inp" id="drawGameSel" v-model="drawForm.game" @change="drawGameChange">
                  <option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option>
                </select>
              </div>
              <div class="col"><label class="fl">期号</label><input class="inp" v-model="drawForm.period" placeholder="如 2024150" @input="onPeriodInput"></div>
            </div>
            <div style="margin-top:14px"><label class="fl">{{ drawCfgFront.label }}</label>
              <div class="front-row">
                <div v-for="n in ballRange(drawCfgFront)" :key="n" class="ball" :class="[drawCfgFront.cls, drawForm.front.includes(n)?'sel':'']" @click="pickDrawFront(n)">{{ n }}</div>
              </div>
            </div>
            <div v-if="drawCfgBack" style="margin-top:14px"><label class="fl">{{ drawCfgBack.label }}</label>
              <div class="balls">
                <div v-for="n in ballRange(drawCfgBack)" :key="n" class="ball" :class="[drawCfgBack.cls, drawForm.back.includes(n)?'sel':'']" @click="pickDrawBack(n)">{{ n }}</div>
              </div>
            </div>
            <div style="margin-top:18px"><button class="btn btn-p" @click="saveDraw">保存开奖数据</button></div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">已存开奖数据</div><div class="card-sub">{{ draws.length }} 条</div></div>
            <table>
              <thead><tr><th>彩种</th><th>期号</th><th>开奖号码</th><th>录入时间</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="d in draws" :key="d.id">
                  <td>{{ gameName(d.gameCode) }}</td><td class="mono">{{ d.period }}</td>
                  <td><Balls :game-code="d.gameCode" :nums="d.numbers.front" tight/><span v-if="d.numbers.back?.length"> <Balls :game-code="d.gameCode" :nums="d.numbers.back" which="back" tight/></span></td>
                  <td class="meta">{{ d.createdAt }}</td>
                  <td><button class="btn btn-sm" @click="drawForm={game:d.gameCode,period:d.period,front:[...d.numbers.front],back:[...(d.numbers.back||[])]}">编辑</button> <button class="btn btn-sm" @click="delDraw(d)">删除</button></td>
                </tr>
                <tr v-if="!draws.length"><td colspan="5" class="empty">暂无开奖数据</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 历次录入 -->
        <template v-if="page==='tickets'">
          <div class="page-title">历次录入</div>
          <div class="page-desc">历次输入的号码记录，点「查询」就地展开号码与开奖号对照（实心=中选，半透明=未中）</div>
          <div class="card">
            <div class="row">
              <div class="col"><label class="fl">彩种筛选</label>
                <select class="inp" v-model="ticketFilter.game"><option value="">全部彩种</option><option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option></select>
              </div>
              <div class="col"><label class="fl">期号筛选</label><input class="inp" v-model="ticketFilter.period" placeholder="期号包含"></div>
            </div>
          </div>
          <div class="card">
            <table>
              <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead>
              <tbody>
                <template v-for="t in filteredTickets" :key="t.id">
                  <tr>
                    <td>{{ gameName(t.gameCode) }}</td><td class="mono">{{ t.period }}</td>
                    <td class="nums-cell"><Balls :game-code="t.gameCode" :nums="t.numbers.front" tight/><span v-if="t.numbers.back?.length"> <Balls :game-code="t.gameCode" :nums="t.numbers.back" which="back" tight/></span></td>
                    <td>¥{{ t.amount }}</td><td class="meta">{{ t.createdAt }}</td>
                    <td><span v-if="lastQuery(t.id)" class="badge" :class="lastQuery(t.id).level!=='未中奖'?'b-win':'b-gray'">{{ lastQuery(t.id).level }}</span><span v-else class="meta">未查询</span></td>
                    <td><button class="btn btn-sm" @click="requery(t)">查询</button> <button class="btn btn-sm" @click="delTicket(t)">删除</button></td>
                  </tr>
                  <tr v-if="expandedTicket===t.id && ticketResult" class="detail-row">
                    <td colspan="7">
                      <div class="td-title">我的号码</div>
                      <Balls :game-code="t.gameCode" :nums="t.numbers.front" :hits="ticketResult.hitF" tight/>
                      <span v-if="t.numbers.back?.length"> <Balls :game-code="t.gameCode" :nums="t.numbers.back" which="back" :hits="ticketResult.hitB" tight/></span>
                      <div class="td-title">开奖号码</div>
                      <Balls :game-code="t.gameCode" :nums="ticketResult.drawNumbers.front" tight/>
                      <span v-if="ticketResult.drawNumbers.back?.length"> <Balls :game-code="t.gameCode" :nums="ticketResult.drawNumbers.back" which="back" tight/></span>
                      <div style="margin-top:8px">奖级：<b>{{ ticketResult.level }}</b> · 奖金：<b>{{ prizeText(ticketResult.prize) }}</b></div>
                    </td>
                  </tr>
                </template>
                <tr v-if="!filteredTickets.length"><td colspan="7" class="empty">暂无录入记录</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 查询结果 -->
        <template v-if="page==='queries'">
          <div class="page-title">查询结果</div>
          <div class="page-desc">每次匹配的结果留痕，我的号码与开奖号并列展示（实心=中选，半透明=未中）</div>
          <div class="card">
            <div class="card-h"><div class="card-t">结果列表</div><div class="card-sub">{{ queries.length }} 条</div></div>
            <table>
              <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>开奖号码</th><th>命中</th><th>奖级</th><th>奖金</th><th>查询时间</th></tr></thead>
              <tbody>
                <tr v-for="q in queries" :key="q.id">
                  <td>{{ gameName(q.gameCode) }}</td><td class="mono">{{ q.period }}</td>
                  <td class="nums-cell"><Balls v-if="queryTicket(q.ticketId)" :game-code="q.gameCode" :nums="queryTicket(q.ticketId).numbers.front" :hits="hitsFor(q).f" tight/></td>
                  <td class="nums-cell"><Balls :game-code="q.gameCode" :nums="q.drawNumbers.front" tight/><span v-if="q.drawNumbers.back?.length"> <Balls :game-code="q.gameCode" :nums="q.drawNumbers.back" which="back" tight/></span></td>
                  <td class="meta">{{ q.hit }}</td>
                  <td><span class="badge" :class="q.level!=='未中奖'?'b-win':'b-gray'">{{ q.level }}</span></td>
                  <td>{{ prizeText(q.prize) }}</td><td class="meta">{{ q.queriedAt }}</td>
                </tr>
                <tr v-if="!queries.length"><td colspan="8" class="empty">暂无查询记录</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 扫码识票 -->
        <template v-if="page==='scan'">
          <div class="page-title">扫码识票</div>
          <div class="page-desc">解出票面条码/二维码的码串并判别类型，作为票号留痕</div>
          <div class="alert a-warn">彩票条码/二维码编码规则官方未公开，解码只能得到<b>票号/序列号/特征码</b>，<b>不能直接解出投注号码</b>。号码请手动点选录入。</div>
          <div class="card">
            <div class="card-t" style="margin-bottom:12px">扫描或粘贴码串</div>
            <div class="row">
              <div class="col"><input class="inp" v-model="scanInput" placeholder="扫码枪扫描后回车，或粘贴码串" @keyup.enter="doDecode"></div>
              <div style="display:flex;gap:8px"><button class="btn btn-p" @click="doDecode">解码</button></div>
            </div>
            <div style="margin-top:12px"><span class="meta">演示码：</span>
              <div class="chips" style="margin-top:6px"><span v-for="d in demoCodes" :key="d.code" class="chip" @click="scanInput=d.code;doDecode()">{{ d.label }}</span></div>
            </div>
            <div v-if="scanResult" :class="scanResult.ok?'a-info':'a-warn'" class="alert" style="margin-top:14px">
              <template v-if="scanResult.ok">码型：<b>{{ scanResult.codeType }}</b> · 判别：<b>{{ scanResult.decodedType }}</b> · {{ scanResult.note }}
                <div style="margin-top:8px"><button class="btn btn-sm" @click="saveScan">保存留痕</button></div>
              </template>
              <template v-else>{{ scanResult.msg }}</template>
            </div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">识票记录</div><div class="card-sub">{{ scans.length }} 条</div></div>
            <table><thead><tr><th>原始码串</th><th>码型</th><th>判别</th><th>时间</th></tr></thead>
              <tbody><tr v-for="s in scans" :key="s.id"><td class="mono">{{ s.rawCode }}</td><td>{{ s.codeType }}</td><td>{{ s.decodedType }}</td><td class="meta">{{ s.scannedAt }}</td></tr>
                <tr v-if="!scans.length"><td colspan="4" class="empty">暂无识票记录</td></tr></tbody>
            </table>
          </div>
        </template>

        <!-- 统计 -->
        <template v-if="page==='stats'">
          <div class="page-title">统计报表</div>
          <div class="page-desc">录入、投入、中奖与奖金汇总，按彩种分布</div>
          <div class="kpis">
            <div class="kpi"><div class="lb">累计录入</div><div class="num">{{ stats?.tickets ?? 0 }}</div><div class="sub">张票</div></div>
            <div class="kpi"><div class="lb">累计投入</div><div class="num">¥{{ stats?.amount ?? 0 }}</div><div class="sub">元</div></div>
            <div class="kpi"><div class="lb">中奖次数</div><div class="num">{{ stats?.wins ?? 0 }}</div><div class="sub">次</div></div>
            <div class="kpi"><div class="lb">固定奖金</div><div class="num">¥{{ stats?.cash ?? 0 }}</div><div class="sub">元</div></div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">各彩种录入分布</div></div>
            <div v-for="[code,count] in gameEntries" :key="code" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><span>{{ gameName(code) }}</span><b>{{ count }} 张</b></div>
              <div style="height:8px;background:var(--primary-l);border-radius:4px;overflow:hidden">
                <div :style="{height:'100%',width:(count/Math.max(stats?.tickets||1,1)*100)+'%',background:'var(--primary)'}"></div>
              </div>
            </div>
            <div v-if="!gameEntries.length" class="empty">暂无数据</div>
          </div>
          <div class="card"><div class="card-h"><div class="card-t">数据说明</div></div>
            <div class="meta">所有数据存储在本机 Oracle（LOTTO 用户）。前端不保留本地副本，换浏览器数据不丢失。固定奖金统计不含浮动奖（一等奖/二等奖）。</div>
          </div>
        </template>
      </div>
    </main>

    <div v-if="modal" class="mask" @click.self="modal=null">
      <div class="modal"><h3>{{ modal.title }}</h3><div v-html="modal.body"></div>
        <div class="foot"><button class="btn btn-p" @click="modal=null">确定</button></div>
      </div>
    </div>
  </div>
</template>
