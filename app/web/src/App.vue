<script setup>
import { ref, computed, onMounted } from 'vue';
import { api } from './api/index.js';
import { GAMES, match, fmtNums, prizeText, decodeCode, periodsInRange } from '../../shared/engine.js';
import Balls from './components/Balls.vue';

const page = ref('dashboard');
const games = GAMES;
const tickets = ref([]);
const draws = ref([]);
const queries = ref([]);
const scans = ref([]);
const stats = ref(null);
const error = ref('');
const modal = ref(null);

/* 侧栏分组与页面标题：对齐 PC 原型 */
const NAV = [
  { group: '工作台', items: [{ k: 'dashboard', t: '总览', ic: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z' }] },
  { group: '我的彩票', items: [
    { k: 'scan', t: '扫码识票', ic: 'M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4zM9 6h6M6 9v6M18 9v6M9 18h6' },
    { k: 'entry', t: '号码录入', ic: 'M12 3v18M3 12h18' }
  ] },
  { group: '数据与查询', items: [
    { k: 'draws', t: '开奖数据', ic: 'M4 5h16v14H4zM4 9h16M8 5v14' },
    { k: 'tickets', t: '历次录入', ic: 'M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z' },
    { k: 'queries', t: '查询结果', ic: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l5 5' }
  ] },
  { group: '分析与设置', items: [
    { k: 'stats', t: '统计报表', ic: 'M4 20V10M10 20V4M16 20v-7' },
    { k: 'system', t: '设置与备份', ic: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3' }
  ] }
];
const TITLES = { dashboard: '总览', scan: '扫码识票', entry: '号码录入', draws: '开奖数据', tickets: '历次录入', queries: '查询结果', stats: '统计报表', system: '设置与备份' };
const CRUMB = { dashboard: '工作台', scan: '我的彩票', entry: '我的彩票', draws: '数据与查询', tickets: '数据与查询', queries: '数据与查询', stats: '分析与设置', system: '分析与设置' };

async function loadAll() {
  try {
    error.value = '';
    const [t, d, q, s, sc] = await Promise.all([
      api.tickets(), api.draws(), api.queries(), api.stats(), api.scans()
    ]);
    tickets.value = t; draws.value = d; queries.value = q; stats.value = s; scans.value = sc;
  } catch (e) { error.value = e.message; }
}
onMounted(loadAll);

function go(p) { page.value = p; }
function gameName(code) { return games[code]?.name || code; }
function showModal(title, body) { modal.value = { title, body }; }
function ballRange(cfg) { const out = []; for (let i = cfg.min; i <= cfg.max; i++) out.push(i); return out; }

/* ---------- 号码录入（对齐原型：彩种 tab / 金额 / 说明卡 / 就地结果） ---------- */
const entry = ref({ game: 'ssq', period: '', amount: '2', front: [], back: [] });
const entryResult = ref(null);
const cfgFront = computed(() => games[entry.value.game]?.front || {});
const cfgBack = computed(() => games[entry.value.game]?.back || null);
function pickGame(k) {
  entry.value.game = k; entry.value.front = []; entry.value.back = []; entry.value.period = ''; entryResult.value = null;
}
function toggleNum(arr, n, cfg) {
  const i = arr.indexOf(n);
  if (i >= 0) arr.splice(i, 1);
  else if (arr.length < cfg.n) arr.push(n);
  else { showModal('超出数量', `<p>${cfg.label}最多选 ${cfg.n} 个。</p>`); return; }
  arr.sort((a, b) => a - b);
}
function pickFront(n) { toggleNum(entry.value.front, n, cfgFront.value); entryResult.value = null; }
function pickBack(n) { if (cfgBack.value) { toggleNum(entry.value.back, n, cfgBack.value); entryResult.value = null; } }
function clearEntry() {
  entry.value.front = []; entry.value.back = []; entry.value.period = ''; entry.value.amount = '2'; entryResult.value = null;
}
const pickedHint = computed(() => {
  const e = entry.value, g = games[e.game];
  return '已选：' + g.front.label + ' ' + (e.front.length ? fmtNums(e.front) : '—') +
    (g.back ? ' ｜ ' + g.back.label + ' ' + (e.back.length ? fmtNums(e.back) : '—') : '');
});
const gameInfo = computed(() => {
  const g = games[entry.value.game];
  return {
    structure: g.front.label + ' ' + g.front.n + ' 个' + (g.back ? ' + ' + g.back.label + ' ' + g.back.n + ' 个' : ''),
    range: g.front.min + '–' + g.front.max + (g.back ? ' / ' + g.back.min + '–' + g.back.max : ''),
    levels: g.levels.map(l => `${l.name} ${l.c} → ${typeof l.amt === 'number' ? '¥' + l.amt : l.amt}`).join('；')
  };
});
function readEntry() {
  const e = entry.value, g = games[e.game];
  if (!e.period.trim()) { showModal('提示', '<p>请填写期号</p>'); return null; }
  if (e.front.length !== g.front.n) { showModal('提示', `<p>${g.front.label}需选 ${g.front.n} 个，当前 ${e.front.length} 个</p>`); return null; }
  if (g.back && e.back.length !== g.back.n) { showModal('提示', `<p>${g.back.label}需选 ${g.back.n} 个，当前 ${e.back.length} 个</p>`); return null; }
  return { gameCode: e.game, period: e.period.trim(), numbers: { front: [...e.front], back: [...e.back] }, amount: Number(e.amount) || 0, inputType: '手动' };
}
async function saveTicket(doQuery) {
  const t = readEntry(); if (!t) return;
  try {
    const saved = await api.addTicket(t);
    if (doQuery) {
      const r = await api.query(saved.id);
      if (r.matched) {
        entryResult.value = { m: r.result, draw: r.result.drawNumbers, at: new Date().toLocaleString('zh-CN', { hour12: false }) };
      } else showModal('暂无开奖数据', '<p>该期开奖数据尚未录入，请先到「开奖数据」页添加，再回来查询。</p>');
    } else showModal('已保存', '<p>号码已保存到「历次录入」。</p>');
    clearEntry();
    await loadAll();
  } catch (e) { showModal('错误', `<p>${e.message}</p>`); }
}

/* ---------- 开奖数据（对齐原型：双模式 / 月份→期号 / 本周期号 / 提示条） ---------- */
const drawForm = ref({ game: 'ssq', period: '', front: [], back: [], periodMode: 'auto', month: '', editId: null });
const drawCfgFront = computed(() => games[drawForm.value.game]?.front || {});
const drawCfgBack = computed(() => games[drawForm.value.game]?.back || null);
const drawMonths = (() => {
  const now = new Date(), out = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.getFullYear() + '年' + (d.getMonth() + 1) + '月', y: d.getFullYear(), m: d.getMonth() + 1 });
  }
  return out;
})();
if (!drawForm.value.month) drawForm.value.month = drawMonths[0].key;
const monthPeriods = computed(() => {
  const x = drawMonths.find(m => m.key === drawForm.value.month) || drawMonths[0];
  return periodsInRange(drawForm.value.game, new Date(x.y, x.m - 1, 1), new Date(x.y, x.m, 0));
});
const weekPeriods = computed(() => {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const wd = (now.getDay() + 6) % 7;
  const mon = new Date(now.getTime() - wd * 864e5);
  const sun = new Date(mon.getTime() + 6 * 864e5);
  return periodsInRange(drawForm.value.game, mon, sun);
});
const drawFormTitle = computed(() => drawForm.value.editId ? '编辑开奖数据' : '添加开奖数据');
const drawHint = computed(() => {
  const p = drawForm.value.period.trim();
  if (drawForm.value.editId) return { cls: 'loaded', text: '已找到本地开奖数据，号码已回填（选中态）。可直接修改后保存。' };
  if (p) return { cls: '', text: `本地暂无「${p}」的开奖数据。本工具不联网抓取开奖结果，请在下方点选号码后保存；接入开奖数据源后即可自动显示并回填。` };
  return { cls: 'empty', text: '请先选择或输入期号，再点选开奖号码。' };
});
function pickDrawFront(n) { toggleNum(drawForm.value.front, n, drawCfgFront.value); }
function pickDrawBack(n) { if (drawCfgBack.value) toggleNum(drawForm.value.back, n, drawCfgBack.value); }
function onDrawPeriodInput() {
  const e = drawForm.value, p = e.period.trim();
  const d = p ? draws.value.find(x => x.gameCode === e.game && x.period === p) : null;
  e.editId = d ? d.id : null;
  e.front = d ? [...d.numbers.front] : [];
  e.back = d ? [...(d.numbers.back || [])] : [];
}
function setPeriodInput(p) { drawForm.value.period = p; onDrawPeriodInput(); }
function setPeriodMode(mode) {
  drawForm.value.periodMode = mode;
  if (mode === 'auto' && monthPeriods.value.length && monthPeriods.value.indexOf(drawForm.value.period) < 0) setPeriodInput('');
}
function onDrawMonthChange() { setPeriodInput(''); }
function pickDrawPeriod(p) { setPeriodInput(p); }
function drawGameChange() { const e = drawForm.value; e.front = []; e.back = []; e.editId = null; setPeriodInput(''); }
function resetDrawForm() { const e = drawForm.value; e.front = []; e.back = []; e.editId = null; setPeriodInput(''); }
async function saveDraw() {
  const e = drawForm.value, g = games[e.game], p = e.period.trim();
  if (!p) { showModal('提示', '<p>请填写期号</p>'); return; }
  if (e.front.length !== g.front.n) { showModal('提示', `<p>${g.front.label}需 ${g.front.n} 个</p>`); return; }
  if (g.back && e.back.length !== g.back.n) { showModal('提示', `<p>${g.back.label}需 ${g.back.n} 个</p>`); return; }
  if (draws.value.find(d => d.gameCode === e.game && d.period === p && d.id !== e.editId)) {
    showModal('提示', '<p>该彩种该期已有开奖数据，请直接编辑</p>'); return;
  }
  try {
    await api.saveDraw({ id: e.editId || undefined, gameCode: e.game, period: p, numbers: { front: e.front, back: e.back } });
    resetDrawForm(); await loadAll();
  } catch (er) { showModal('错误', `<p>${er.message}</p>`); }
}
function editDraw(d) {
  const e = drawForm.value; e.game = d.gameCode;
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth() - 2, 1), end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  if (e.periodMode === 'auto' && periodsInRange(d.gameCode, start, end).indexOf(d.period) < 0) e.periodMode = 'manual';
  e.editId = d.id; e.period = d.period; e.front = [...d.numbers.front]; e.back = [...(d.numbers.back || [])];
}
async function delDraw(d) { if (!confirm('删除这条开奖数据？')) return; try { await api.delDraw(d.id); await loadAll(); } catch (e) { showModal('错误', `<p>${e.message}</p>`); } }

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
const prizeByGame = computed(() => {
  const out = {};
  queries.value.forEach(q => { const v = Number(q.prize); if (!isNaN(v) && v > 0) out[q.gameCode] = (out[q.gameCode] || 0) + v; });
  return Object.entries(out);
});

/* ---------- 设置与备份 ---------- */
function exportData() {
  const payload = { exportedAt: new Date().toISOString(), source: 'cash-winning', tickets: tickets.value, draws: draws.value, queries: queries.value, scans: scans.value };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'lotto-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click(); URL.revokeObjectURL(a.href);
}
async function importData(ev) {
  const f = ev.target.files && ev.target.files[0]; if (!f) return;
  if (!confirm('导入备份将替换当前 Oracle 中的全部数据，确定继续？')) { ev.target.value = ''; return; }
  try {
    const data = JSON.parse(await f.text());
    await api.importData(data);
    await loadAll(); showModal('导入完成', '<p>备份已导入 Oracle。</p>');
  } catch (e) { showModal('导入失败', `<p>${e.message}</p>`); }
  finally { ev.target.value = ''; }
}
async function clearAll() {
  if (!confirm('将清空 Oracle 中本工具的全部数据（票、开奖、查询、扫码记录），确定？')) return;
  try { await api.clearAll(); await loadAll(); showModal('已清空', '<p>全部数据已清空。</p>'); }
  catch (e) { showModal('错误', `<p>${e.message}</p>`); }
}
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
        <div class="crumb">{{ CRUMB[page] }} / <b>{{ TITLES[page] }}</b></div>
        <div class="env">● 数据已连接</div>
      </div>
      <div class="content">
        <div v-if="error" class="alert a-warn">后端连接失败：{{ error }}。请确认服务已启动。</div>

        <!-- 工作台 -->
        <template v-if="page==='dashboard'">
          <div class="page-title">总览</div>
          <div class="page-desc">录入我买的号码，与同期开奖号码比对，看中没中、中多少，留存历次记录 —— 结果仅供参考，以官方公布为准</div>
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
          <div class="page-desc">点选我的号码，保存为一张票；若该期开奖数据已录入，可直接匹配</div>
          <div class="grid g21">
            <div class="card">
              <div class="card-h"><div class="card-t">选择彩种</div></div>
              <div class="games">
                <div v-for="(g,k) in games" :key="k" class="game" :class="{on:entry.game===k}" @click="pickGame(k)">{{ g.name }}</div>
              </div>
              <div class="row" style="margin-top:6px">
                <div class="col"><label class="fl">期号</label><input class="inp" v-model="entry.period" placeholder="如 2024150"></div>
                <div class="col"><label class="fl">金额（元）</label><input class="inp" v-model="entry.amount" type="number" min="0" step="1"></div>
              </div>
              <div style="margin-top:14px"><label class="fl">{{ cfgFront.label }}（选 {{ cfgFront.n }} 个）</label>
                <div class="front-row">
                  <div v-for="n in ballRange(cfgFront)" :key="n" class="ball" :class="[cfgFront.cls, entry.front.includes(n)?'sel':'', entryResult && entry.front.includes(n) && !entryResult.m.hitF[entry.front.indexOf(n)]?'miss':'']" @click="pickFront(n)">{{ n }}</div>
                </div>
              </div>
              <div v-if="cfgBack" style="margin-top:10px"><label class="fl">{{ cfgBack.label }}（选 {{ cfgBack.n }} 个）</label>
                <div class="balls">
                  <div v-for="n in ballRange(cfgBack)" :key="n" class="ball" :class="[cfgBack.cls, entry.back.includes(n)?'sel':'', entryResult && entry.back.includes(n) && !entryResult.m.hitB[entry.back.indexOf(n)]?'miss':'']" @click="pickBack(n)">{{ n }}</div>
                </div>
              </div>
              <div class="hint">{{ pickedHint }}</div>
              <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn btn-p" @click="saveTicket(false)">保存这张票</button>
                <button class="btn" @click="saveTicket(true)">保存并查询匹配</button>
                <button class="btn" @click="clearEntry">清空</button>
              </div>
              <div v-if="entryResult" class="result" :class="{win:entryResult.m.prize && entryResult.m.prize!==0}">
                <div class="meta">开奖号码：{{ fmtNums(entryResult.draw.front) }}<span v-if="entryResult.draw.back?.length"> / {{ fmtNums(entryResult.draw.back) }}</span></div>
                <div style="margin-top:6px" class="meta">命中：{{ entryResult.m.hit }}</div>
                <div class="lv">{{ entryResult.m.level }}</div>
                <div class="amt">{{ prizeText(entryResult.m.prize) }}</div>
                <div class="meta">查询时间 {{ entryResult.at }} · 仅供参考，以官方公布为准</div>
              </div>
            </div>
            <div class="card">
              <div class="card-h"><div class="card-t">录入说明</div></div>
              <div class="kv">
                <div class="k">号码构成</div><div class="v">{{ gameInfo.structure }}</div>
                <div class="k">号码范围</div><div class="v">{{ gameInfo.range }}</div>
                <div class="k">奖级规则</div><div class="v">{{ gameInfo.levels }}</div>
              </div>
              <div class="alert a-warn" style="margin-top:14px">扫码识票得到的是<b>票号</b>，不是投注号码。号码请手动点选录入，避免误判。</div>
            </div>
          </div>
        </template>

        <!-- 开奖数据 -->
        <template v-if="page==='draws'">
          <div class="page-title">开奖数据</div>
          <div class="page-desc">维护各彩种各期开奖号码。期号可选「系统选择」（先月份后期号，按开奖周期推算）或「手工输入」；选中本地已有期号后开奖号自动回填</div>
          <div class="card">
            <div class="card-h"><div class="card-t">{{ drawFormTitle }}</div></div>
            <div class="row">
              <div class="col"><label class="fl">彩种</label>
                <select class="inp" v-model="drawForm.game" @change="drawGameChange">
                  <option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option>
                </select>
              </div>
              <div class="col"><label class="fl">期号来源</label>
                <div class="seg">
                  <span :class="{on:drawForm.periodMode==='auto'}" @click="setPeriodMode('auto')">系统选择</span>
                  <span :class="{on:drawForm.periodMode==='manual'}" @click="setPeriodMode('manual')">手工输入</span>
                </div>
              </div>
            </div>
            <div v-if="drawForm.periodMode==='auto'">
              <div class="row" style="margin-top:10px">
                <div class="col"><label class="fl">月份</label>
                  <select class="inp" v-model="drawForm.month" @change="onDrawMonthChange">
                    <option v-for="m in drawMonths" :key="m.key" :value="m.key">{{ m.label }}</option>
                  </select>
                </div>
                <div class="col"><label class="fl">期号</label>
                  <select class="inp" v-model="drawForm.period" @change="onDrawPeriodInput">
                    <option value="">请选择期号</option>
                    <option v-for="p in monthPeriods" :key="p" :value="p">{{ p }}</option>
                  </select>
                </div>
              </div>
              <div class="period-chips">
                <span class="meta">本周开奖期号：</span>
                <span v-for="p in weekPeriods" :key="p" class="chip" :class="{on:drawForm.period===p}" @click="pickDrawPeriod(p)">{{ p }}</span>
                <span v-if="!weekPeriods.length" class="meta">本周该彩种无开奖期号</span>
              </div>
            </div>
            <div v-else style="margin-top:10px">
              <label class="fl">期号（自定义输入）</label>
              <input class="inp" v-model="drawForm.period" placeholder="如 2024150" @input="onDrawPeriodInput">
            </div>
            <div class="draw-hint" :class="drawHint.cls">{{ drawHint.text }}</div>
            <div style="margin-top:12px"><label class="fl">{{ drawCfgFront.label }}</label>
              <div class="front-row">
                <div v-for="n in ballRange(drawCfgFront)" :key="n" class="ball" :class="[drawCfgFront.cls, drawForm.front.includes(n)?'sel':'']" @click="pickDrawFront(n)">{{ n }}</div>
              </div>
            </div>
            <div v-if="drawCfgBack" style="margin-top:8px"><label class="fl">{{ drawCfgBack.label }}</label>
              <div class="balls">
                <div v-for="n in ballRange(drawCfgBack)" :key="n" class="ball" :class="[drawCfgBack.cls, drawForm.back.includes(n)?'sel':'']" @click="pickDrawBack(n)">{{ n }}</div>
              </div>
            </div>
            <div style="margin-top:12px;display:flex;gap:8px">
              <button class="btn btn-p" @click="saveDraw">保存开奖数据</button>
              <button class="btn" @click="resetDrawForm">清空</button>
            </div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">已存开奖数据</div><div class="card-sub">{{ draws.length }} 期</div></div>
            <table>
              <thead><tr><th>彩种</th><th>期号</th><th>开奖号码</th><th>录入时间</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="d in draws" :key="d.id">
                  <td>{{ gameName(d.gameCode) }}</td><td class="mono">{{ d.period }}</td>
                  <td><Balls :game-code="d.gameCode" :nums="d.numbers.front" tight/><span v-if="d.numbers.back?.length"> <Balls :game-code="d.gameCode" :nums="d.numbers.back" which="back" tight/></span></td>
                  <td class="meta">{{ d.createdAt }}</td>
                  <td><button class="btn btn-sm" @click="editDraw(d)">编辑</button> <button class="btn btn-sm" @click="delDraw(d)">删除</button></td>
                </tr>
                <tr v-if="!draws.length"><td colspan="5" class="empty">暂无数据</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 历次录入 -->
        <template v-if="page==='tickets'">
          <div class="page-title">历次录入</div>
          <div class="page-desc">历次输入的号码记录，点「查询」就地展开这张票的号码与开奖号对照；中选球实心显示、未中球半透明</div>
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
                      <div class="td-title">我的号码 <span class="meta">实心 = 中选 · 半透明 = 未中</span></div>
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
          <div class="page-desc">每次匹配的结果留痕，我的号码与开奖号并列展示；中选球实心、未中球半透明。同一张票多次查询保留多条</div>
          <div class="card">
            <div class="card-h"><div class="card-t">结果列表</div><div class="card-sub"><span class="meta">实心 = 中选 · 半透明 = 未中</span> · {{ queries.length }} 条</div></div>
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
          <div class="page-desc">扫描票面码记录票号留痕。官方未公开编码规则，解码不出投注号码，号码仍需手动点选录入</div>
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

        <!-- 统计报表 -->
        <template v-if="page==='stats'">
          <div class="page-title">统计报表</div>
          <div class="page-desc">累计录入、中奖次数、固定奖金与彩种分布</div>
          <div class="kpis">
            <div class="kpi"><div class="lb">累计录入</div><div class="num">{{ stats?.tickets ?? 0 }}</div><div class="sub">张票</div></div>
            <div class="kpi"><div class="lb">累计投入</div><div class="num">¥{{ stats?.amount ?? 0 }}</div><div class="sub">元</div></div>
            <div class="kpi"><div class="lb">中奖次数</div><div class="num">{{ stats?.wins ?? 0 }}</div><div class="sub">次</div></div>
            <div class="kpi"><div class="lb">固定奖金</div><div class="num">¥{{ stats?.cash ?? 0 }}</div><div class="sub">元（不含浮动）</div></div>
          </div>
          <div class="grid g2">
            <div class="card">
              <div class="card-h"><div class="card-t">各彩种录入分布</div></div>
              <div v-for="[code,count] in gameEntries" :key="code" style="margin-bottom:12px">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><span>{{ gameName(code) }}</span><b>{{ count }} 张</b></div>
                <div class="stat-bar"><div :style="{width:(count/Math.max(stats?.tickets||1,1)*100)+'%'}"></div></div>
              </div>
              <div v-if="!gameEntries.length" class="empty">暂无数据</div>
            </div>
            <div class="card">
              <div class="card-h"><div class="card-t">各彩种固定奖金</div></div>
              <div v-for="[code,amount] in prizeByGame" :key="code" style="margin-bottom:12px">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><span>{{ gameName(code) }}</span><b>¥{{ amount }}</b></div>
                <div class="stat-bar"><div :style="{width:(amount/Math.max(prizeByGame.reduce((s,x)=>s+x[1],0),1)*100)+'%'}"></div></div>
              </div>
              <div v-if="!prizeByGame.length" class="empty">暂无固定奖金</div>
            </div>
          </div>
          <div class="card"><div class="card-h"><div class="card-t">数据说明</div></div>
            <div class="meta">所有数据存储在本机 Oracle（LOTTO 用户）。前端不保留本地副本，换浏览器数据不丢失。固定奖金统计不含浮动奖（一等奖/二等奖）。</div>
          </div>
        </template>

        <!-- 设置与备份 -->
        <template v-if="page==='system'">
          <div class="page-title">设置与备份</div>
          <div class="page-desc">数据备份、恢复、正式版 Oracle 说明</div>
          <div class="grid g2">
            <div class="card">
              <div class="card-h"><div class="card-t">数据管理</div></div>
              <div class="form-row">
                <button class="btn btn-p" @click="exportData">导出备份（JSON）</button>
                <button class="btn" @click="$refs.impFile.click()">导入备份</button>
                <input ref="impFile" type="file" accept=".json" style="display:none" @change="importData">
                <button class="btn" @click="clearAll">清空全部数据</button>
              </div>
              <div class="hint">数据保存在本机 Oracle，导出备份可用于迁移或留存；导入会替换现有全部数据，操作前会二次确认。</div>
            </div>
            <div class="card">
              <div class="card-h"><div class="card-t">正式版数据层（Oracle）</div></div>
              <div class="kv">
                <div class="k">环境</div><div class="v">Oracle 11g · SID=ORACLE · localhost:1521</div>
                <div class="k">专用用户</div><div class="v mono">LOTTO</div>
                <div class="k">表空间</div><div class="v mono">LOTTO_TBS</div>
                <div class="k">建表脚本</div><div class="v mono">db/01_create_user.sql · db/02_schema.sql</div>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="card-h"><div class="card-t">免责声明</div></div>
            <div class="alert a-warn">本工具仅供个人号码记录与辅助核对，<b>不核验彩票真伪、不兑奖、不涉及资金</b>。所有匹配结果仅供参考，最终以彩票发行机构官方信息及实体票兑奖结果为准。</div>
          </div>
        </template>
      </div>
    </main>

    <div v-if="modal" class="mask" @click.self="modal=null">
      <div class="modal"><h3>{{ modal.title }}</h3><div v-html="modal.body"></div>
        <div class="foot"><button class="btn btn-p" @click="modal=null">知道了</button></div>
      </div>
    </div>
  </div>
</template>
