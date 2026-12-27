<script setup>
/**
 * 正式版前端 · 按 PC 端原型 prototype/index.html + js/app.js 1:1 生成
 * 布局、页面元素、交互、浅粉喜庆配色、号码球规则均与原型一致；
 * 唯一差别：数据层由 localStorage 改为本机 Oracle（经 /api），并新增联网抓取官方开奖结果。
 */
import { ref, reactive, computed, onMounted } from 'vue';
import { api } from './api/index.js';
import { GAMES, match, fmtNums, decodeCode, periodsInRange } from '../../shared/engine.js';
import { WEATHER_OPTIONS, MOOD_OPTIONS, DEFAULT_RULES, LUCKY_MIN, LUCKY_MAX, LUCKY_SEPARATOR, autoFactors } from '../../shared/lucky.js';
import { THEME_PRESETS, findPreset, customTheme, cssVars } from '../../shared/themes.js';
import Balls from './components/Balls.vue';

const games = GAMES;
const page = ref('dashboard');
const DB = reactive({ tickets: [], draws: [], queries: [], scans: [] });
const error = ref('');
const modal = ref(null);

const NAV = [
  { group: '工作台', items: [{ k: 'dashboard', t: '总览', ic: 'i-dash' }] },
  { group: '我的彩票', items: [{ k: 'scan', t: '扫码识票', ic: 'i-scan' }, { k: 'entry', t: '号码录入', ic: 'i-in' }, { k: 'lucky', t: '幸运号码', ic: 'i-star' }] },
  { group: '数据与查询', items: [{ k: 'draws', t: '开奖数据', ic: 'i-grid' }, { k: 'tickets', t: '历次录入', ic: 'i-db' }, { k: 'queries', t: '查询结果', ic: 'i-search' }] },
  { group: '分析与设置', items: [{ k: 'trend', t: '基本走势图', ic: 'i-trend' }, { k: 'stats', t: '统计报表', ic: 'i-chart' }, { k: 'system', t: '设置与备份', ic: 'i-gear' }] }
];
const TOP_NAV = [{ k: 'dashboard', t: '工作台' }, { k: 'scan', t: '扫码识票' }, { k: 'entry', t: '号码录入' }];
const TITLES = { dashboard: '总览', scan: '扫码识票', entry: '号码录入', lucky: '幸运号码', draws: '开奖数据', tickets: '历次录入', queries: '查询结果', trend: '基本走势图', stats: '统计报表', system: '设置与备份' };
const CRUMB = { dashboard: '工作台', scan: '我的彩票', entry: '我的彩票', lucky: '我的彩票', draws: '数据与查询', tickets: '数据与查询', queries: '数据与查询', trend: '分析与设置', stats: '分析与设置', system: '分析与设置' };
const PAGE_DESC = {
  dashboard: '录入我买的号码，与同期开奖号码比对，留存历次记录 —— 结果仅供参考，以官方公布为准',
  scan: '扫描票面码记录票号留痕。官方未公开编码规则，解码不出投注号码，号码仍需手动点选录入',
  entry: '点选我的号码，保存为一张票；若该期开奖数据已录入，可直接匹配',
  lucky: '自定义录入幸运数字，配置随机规则；选彩种后一键生成多组符合该彩种规则的号码，可保存为票并留痕',
  trend: '按彩种展示近 N 期号码分布矩阵、逐期遗漏与走势连线；数据来自本机开奖数据（官方抓取 / 新浪走势页补齐），页面不直连第三方',
  draws: '维护各彩种各期开奖号码，并展示官网同步的开奖日期与中奖结果通报。期号可选「系统选择」（先月份后期号）或「手工输入」；选中本地已有期号后开奖号自动回填',
  tickets: '历次输入的号码记录，点「查询」就地展开这张票的号码与开奖号对照；中选球实心显示、未中球半透明',
  queries: '每次匹配的结果留痕，我的号码与开奖号并列展示；中选球实心、未中球半透明。同一张票多次查询保留多条',
  stats: '累计录入、中奖次数、固定奖金与彩种分布',
  system: '界面风格切换、数据备份、开奖数据源与正式版 Oracle 说明'
};

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function gameName(g) { return GAMES[g] ? GAMES[g].name : g; }
function ptext(p) { return p && p !== 0 ? (typeof p === 'number' ? '¥' + p : '浮动') : '—'; }
function nowStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0'); }
function ballRange(cfg) { const out = []; for (let i = cfg.min; i <= cfg.max; i++) out.push(i); return out; }
/** 与原型 renderBalls 一致：前区号码一行铺开，按容器宽度自适应折行 */
function ballGridStyle(cfg) { return { display: 'flex' }; }
const pad2 = n => String(n).padStart(2, '0');
/** 期号选填：留空时以「前后加标识」的当前日期代替，明确区别于官方真实期号 */
function autoPeriod() {
  const d = new Date();
  return '#' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '#';
}
const gameCfg = code => GAMES[code];
function go(p) { page.value = p; }
function openModal(title, body) { modal.value = { title, body }; }

async function loadAll() {
  try {
    error.value = '';
    const [t, d, q, s] = await Promise.all([api.tickets(), api.draws(), api.queries(), api.scans()]);
    DB.tickets = t; DB.draws = d; DB.queries = q; DB.scans = s;
  } catch (e) { error.value = e.message; }
}
const getDraw = (g, p) => DB.draws.find(d => d.gameCode === g && d.period === p);
const getTicket = id => DB.tickets.find(t => t.id === id);
const lastQuery = tid => DB.queries.find(q => q.ticketId === tid);

/* ---------- 工作台 ---------- */
const wins = computed(() => DB.queries.filter(q => q.prize && q.prize !== 0).length);
const cash = computed(() => DB.queries.reduce((s, q) => s + (typeof q.prize === 'number' ? q.prize : 0), 0));
const kpis = computed(() => [
  { c: 'c1', lb: '累计录入票数', num: DB.tickets.length, sub: '张票已保存', ic: 'i-db' },
  { c: 'c2', lb: '查询次数', num: DB.queries.length, sub: '次匹配留痕', ic: 'i-search' },
  { c: 'c3', lb: '中奖票数', num: wins.value, sub: '次命中奖级', ic: 'i-check' },
  { c: 'c4', lb: '已中固定奖金', num: '¥' + cash.value, sub: '不含浮动奖', ic: 'i-chart' }
]);
const flowSteps = [['① 选彩种录号码', '点选/扫码解码'], ['② 保存为一张票', '录入即留痕'], ['③ 匹配开奖号', '按奖级规则'], ['④ 查看历次结果', '可多次查询']];
const recentTickets = computed(() => DB.tickets.slice(0, 5).map(t => ({
  game: gameName(t.gameCode), period: t.period,
  nums: fmtNums(t.numbers.front) + (t.numbers.back && t.numbers.back.length ? ' / ' + fmtNums(t.numbers.back) : ''),
  q: lastQuery(t.id), createdAt: t.createdAt
})));
const quicks = [
  { ic: 'i-scan', t: '扫码识票', s: '记录票号留痕', p: 'scan' },
  { ic: 'i-in', t: '号码录入', s: '点选号码并保存', p: 'entry' },
  { ic: 'i-grid', t: '开奖数据', s: '联网获取/维护开奖号', p: 'draws' },
  { ic: 'i-chart', t: '统计报表', s: '中奖概览', p: 'stats' }
];

/* ---------- 扫码识票 ---------- */
const DEMO_CODES = [
  { label: '体彩序列号(40位)', code: '1234567890123456789012345678901234567890' },
  { label: '福彩特征码', code: 'FC2024150001234567890123' },
  { label: '即开票物流码', code: '0690123456789012' },
  { label: 'Code128示例', code: 'A1B2C3D4E5' },
  { label: '未知码串', code: 'abc-xyz-123' }
];
const scanInput = ref(''), scanDecodeResult = ref(null), cam = ref(null);
async function doScan() {
  try {
    const d = await api.decode(scanInput.value);
    if (!d.ok) { openModal('解析失败', `<p>${esc(d.msg)}</p>`); return; }
    scanDecodeResult.value = d;
    await api.addScan({ rawCode: d.code, codeType: d.codeType, decodedType: d.decodedType, decodedText: d.code });
    DB.scans = await api.scans();
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
function fillDemo(i) { scanInput.value = DEMO_CODES[i].code; doScan(); }
function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    openModal('不支持', '当前浏览器不支持摄像头调用，请使用 Chrome/Edge，或直接用扫码枪/粘贴码串。'); return;
  }
  const v = cam.value; v.style.display = 'block';
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(s => {
    v.srcObject = s;
    if ('BarcodeDetector' in window) {
      const bd = new BarcodeDetector();
      const tick = () => {
        if (v.readyState >= 2) {
          bd.detect(v).then(codes => {
            if (codes.length) { scanInput.value = codes[0].rawValue; doScan(); s.getTracks().forEach(t => t.stop()); v.style.display = 'none'; }
            else requestAnimationFrame(tick);
          }).catch(() => requestAnimationFrame(tick));
        } else requestAnimationFrame(tick);
      };
      tick();
    } else openModal('摄像头已开启', '当前浏览器不支持 BarcodeDetector 自动识别，请手动抄录码串粘贴到输入框，或使用扫码枪。');
  }).catch(() => openModal('无法访问摄像头', '请检查摄像头权限，或直接使用扫码枪/粘贴码串。'));
}

/* ---------- 号码录入 ---------- */
const entry = reactive({ game: 'ssq', period: '', amount: '2', front: [], back: [] });
const entryResult = ref(null);
/** 本次录入会话：一次可连续录入多组（相同期号），保存后保留期号继续录入下一组 */
const entrySession = reactive({ records: [] });
const cfgFront = computed(() => GAMES[entry.game].front);
const cfgBack = computed(() => GAMES[entry.game].back || null);
function toggleNum(arr, v, cfg) {
  const i = arr.indexOf(v);
  if (i >= 0) arr.splice(i, 1);
  else if (arr.length < cfg.n) arr.push(v);
  else { openModal('超出数量', `<p>${esc(cfg.label)}最多选 ${cfg.n} 个。</p>`); return; }
  arr.sort((a, b) => a - b);
}
function pickGame(k) { entry.game = k; entry.front = []; entry.back = []; entry.period = ''; entryResult.value = null; }
function selFront(v) { toggleNum(entry.front, v, cfgFront.value); entryResult.value = null; }
function selBack(v) { if (cfgBack.value) { toggleNum(entry.back, v, cfgBack.value); entryResult.value = null; } }
/** 清空只重置号码与金额，保留本次录入的期号，便于连续录入同期的多组号码 */
function clearEntry() { entry.front = []; entry.back = []; entry.amount = '2'; entryResult.value = null; }
const pickedHint = computed(() => {
  const g = GAMES[entry.game];
  return '已选：' + g.front.label + ' ' + (entry.front.length ? fmtNums(entry.front) : '—') + (g.back ? ' ｜ ' + g.back.label + ' ' + (entry.back.length ? fmtNums(entry.back) : '—') : '');
});
const gameInfo = computed(() => {
  const g = GAMES[entry.game];
  return {
    structure: g.front.label + ' ' + g.front.n + ' 个' + (g.back ? ' + ' + g.back.label + ' ' + g.back.n + ' 个' : ''),
    range: g.front.min + '–' + g.front.max + (g.back ? ' / ' + g.back.min + '–' + g.back.max : ''),
    levels: g.levels.map(l => `${l.name} ${l.c} → ${typeof l.amt === 'number' ? '¥' + l.amt : l.amt}`).join('；')
  };
});
function readEntry() {
  const g = GAMES[entry.game];
  if (entry.front.length !== g.front.n) { openModal('提示', `${esc(g.front.label)}需选 ${g.front.n} 个，当前 ${entry.front.length} 个`); return null; }
  if (g.back && entry.back.length !== g.back.n) { openModal('提示', `${esc(g.back.label)}需选 ${g.back.n} 个，当前 ${entry.back.length} 个`); return null; }
  return { period: String(entry.period).trim() || autoPeriod(), amount: entry.amount };
}
function makeTicket(v) {
  return { gameCode: entry.game, period: v.period, numbers: { front: [...entry.front], back: [...entry.back] }, amount: v.amount, inputType: '手动' };
}
function rememberEntry(saved) {
  entrySession.records.unshift({ ...saved, createdAt: saved.createdAt || nowStr() });
}
async function saveTicket() {
  const v = readEntry(); if (!v) return;
  try {
    const saved = await api.addTicket(makeTicket(v));
    rememberEntry(saved); entry.period = v.period; clearEntry(); await loadAll();
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
async function saveAndQuery() {
  const v = readEntry(); if (!v) return;
  try {
    const d = await api.getDraw(entry.game, v.period);
    if (!d) { openModal('暂无开奖数据', '<p>该期开奖数据尚未录入，请先到「开奖数据」页联网获取或添加；也可保存后用下方记录的「查询」按钮选择任意历史期号比对。</p>'); return; }
    const saved = await api.addTicket(makeTicket(v));
    rememberEntry(saved);
    const r = await api.query(saved.id, v.period);
    entryResult.value = { m: r.result, draw: d.numbers, at: nowStr() };
    entry.period = v.period; clearEntry(); await loadAll();
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}

/* ---------- 开奖数据（对齐原型：双模式 / 月份→期号 / 本周期号 / 提示条） ---------- */
const drawForm = reactive({ game: 'ssq', period: '', front: [], back: [], periodMode: 'auto', month: '', editId: null });
const drawCfgFront = computed(() => GAMES[drawForm.game].front);
const drawCfgBack = computed(() => GAMES[drawForm.game].back || null);
const drawMonths = (() => {
  const now = new Date(), out = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.getFullYear() + '年' + (d.getMonth() + 1) + '月', y: d.getFullYear(), m: d.getMonth() + 1 });
  }
  return out;
})();
drawForm.month = drawMonths[0].key;
const monthPeriods = computed(() => {
  const x = drawMonths.find(m => m.key === drawForm.month) || drawMonths[0];
  return periodsInRange(drawForm.game, new Date(x.y, x.m - 1, 1), new Date(x.y, x.m, 0));
});
const weekPeriods = computed(() => {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const wd = (now.getDay() + 6) % 7;
  const mon = new Date(now.getTime() - wd * 864e5);
  const sun = new Date(mon.getTime() + 6 * 864e5);
  return periodsInRange(drawForm.game, mon, sun);
});
const drawFormTitle = computed(() => drawForm.editId ? '编辑开奖数据' : '添加开奖数据');

/* 已存开奖数据：显示行数可设置，默认 10 条；偏好存浏览器本地，不写入 Oracle */
const DRAW_PAGE_KEY = 'lotto_draw_pagesize_v1';
const DRAW_PAGE_OPTIONS = [5, 10, 20, 50, 0];
const drawPageSize = ref(Number(localStorage.getItem(DRAW_PAGE_KEY)) || 10);
const drawPage = ref(1);
const drawPageCount = computed(() => drawPageSize.value === 0 ? 1 : Math.max(1, Math.ceil(DB.draws.length / drawPageSize.value)));
const drawVisible = computed(() => {
  if (drawPageSize.value === 0) return DB.draws;
  const p = Math.min(drawPage.value, drawPageCount.value);
  return DB.draws.slice((p - 1) * drawPageSize.value, p * drawPageSize.value);
});
function onDrawPageSize() {
  localStorage.setItem(DRAW_PAGE_KEY, String(drawPageSize.value));
  drawPage.value = 1;
}
function drawPageTo(p) { drawPage.value = Math.max(1, Math.min(drawPageCount.value, p)); }

/* ---------- 开奖日期与中奖结果通报（官网接口结构化数据，存 T_DRAW.NOTICE_JSON） ---------- */
const currentDraw = computed(() => {
  const p = String(drawForm.period).trim();
  return p ? DB.draws.find(d => d.gameCode === drawForm.game && d.period === p) || null : null;
});
const currentNotice = computed(() => currentDraw.value?.notice || null);
/** 官网金额/注数为字符串，可能带千分位逗号 */
function numOf(s) { return Number(String(s == null ? '' : s).replace(/[^\d.-]/g, '')); }
function fmtAmount(s) {
  if (s == null || s === '') return '—';
  const n = numOf(s);
  return Number.isFinite(n) && n > 0 ? n.toLocaleString('zh-CN') : '—';
}
function fmtCount(s) {
  if (s == null || s === '') return '—';
  const n = numOf(s);
  return Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
}
/** 已存列表一键定位到某期的通报 */
function viewNotice(d) {
  drawForm.game = d.gameCode;
  drawForm.periodMode = 'manual';
  setPeriodInput(d.period);
  onDrawPeriodInput();
  const el = document.getElementById('noticeCard');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
const drawHint = computed(() => {
  const p = String(drawForm.period).trim();
  if (drawForm.editId) return { cls: 'loaded', text: '已找到本地开奖数据，号码已回填（选中态）。可直接修改后保存。' };
  if (p) return { cls: '', text: `本地暂无「${p}」的开奖数据。点击上方「获取本期开奖结果」联网抓取官方号码并自动回填，或在下方点选号码后保存。` };
  return { cls: 'empty', text: '请先选择或输入期号，再联网获取或点选开奖号码。' };
});
function onDrawPeriodInput() {
  const p = String(drawForm.period).trim();
  const d = p ? getDraw(drawForm.game, p) : null;
  drawForm.editId = d ? d.id : null;
  drawForm.front = d ? [...d.numbers.front] : [];
  drawForm.back = d ? [...(d.numbers.back || [])] : [];
}
function setPeriodInput(p) { drawForm.period = p; }
function setPeriodMode(mode) {
  drawForm.periodMode = mode;
  if (mode === 'auto' && monthPeriods.value.length && monthPeriods.value.indexOf(drawForm.period) < 0) setPeriodInput('');
  onDrawPeriodInput();
}
function onDrawMonthChange() { setPeriodInput(''); onDrawPeriodInput(); }
function pickDrawPeriod(p) { setPeriodInput(p); onDrawPeriodInput(); }
function drawGameChange() { drawForm.front = []; drawForm.back = []; drawForm.editId = null; setPeriodInput(''); }
function selDrawFront(v) { toggleNum(drawForm.front, v, drawCfgFront.value); }
function selDrawBack(v) { if (drawCfgBack.value) toggleNum(drawForm.back, v, drawCfgBack.value); }
function resetDrawForm() { drawForm.front = []; drawForm.back = []; drawForm.editId = null; setPeriodInput(''); }
async function saveDraw() {
  const g = GAMES[drawForm.game], p = String(drawForm.period).trim();
  if (!p) { openModal('提示', '请填写期号'); return; }
  if (drawForm.front.length !== g.front.n) { openModal('提示', `${esc(g.front.label)}需 ${g.front.n} 个`); return; }
  if (g.back && drawForm.back.length !== g.back.n) { openModal('提示', `${esc(g.back.label)}需 ${g.back.n} 个`); return; }
  if (DB.draws.find(d => d.gameCode === drawForm.game && d.period === p && d.id !== drawForm.editId)) { openModal('提示', '该彩种该期已有开奖数据，请直接编辑'); return; }
  try {
    await api.saveDraw({ id: drawForm.editId || undefined, gameCode: drawForm.game, period: p, numbers: { front: drawForm.front, back: drawForm.back } });
    resetDrawForm(); await loadAll();
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
function editDraw(d) {
  drawForm.editId = d.id; drawForm.game = d.gameCode;
  if (drawForm.periodMode === 'auto') {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1), end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    if (periodsInRange(d.gameCode, start, end).indexOf(d.period) < 0) drawForm.periodMode = 'manual';
  }
  setPeriodInput(d.period);
  drawForm.front = [...d.numbers.front]; drawForm.back = [...(d.numbers.back || [])];
}
async function delDraw(d) {
  if (!confirm('删除这条开奖数据？')) return;
  try { await api.delDraw(d.id); await loadAll(); } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}

/* ---------- 联网抓取（正式版新增能力） ---------- */
const fetching = ref(false), fetchNotice = ref(null), fetchCount = ref('10');
const sourceMeta = ref(null), sourceStatus = ref([]), fetchLogs = ref([]);
async function loadFetchMeta() {
  try {
    sourceMeta.value = await api.fetchSources();
    const l = await api.fetchLogs(50); fetchLogs.value = l.logs || [];
  } catch (e) { /* 数据源元数据失败不影响主流程 */ }
}
function notice(cls, text) { fetchNotice.value = { cls, text }; }
async function refreshAfterFetch() { await loadAll(); await loadFetchMeta(); onDrawPeriodInput(); }
async function fetchCurrentPeriod() {
  const p = String(drawForm.period).trim();
  if (!p) { notice('', '请先选择或输入期号，再点击「获取本期开奖结果」。'); return; }
  fetching.value = true; notice('', `正在联网获取 ${GAMES[drawForm.game].name} 第 ${p} 期官方开奖结果…`);
  try {
    const r = await api.fetchPeriod(drawForm.game, p);
    if (r.ok) {
      await refreshAfterFetch();
      notice('loaded', `${r.message}（${r.draw.numbers.front.join(' ')}${r.draw.numbers.back?.length ? ' / ' + r.draw.numbers.back.join(' ') : ''}），已自动回填下方号码球。`);
    } else notice('', r.message);
  } catch (e) { notice('', '抓取失败：' + e.message); }
  finally { fetching.value = false; }
}
async function fetchRecentDraws() {
  fetching.value = true; notice('', `正在同步 ${GAMES[drawForm.game].name} 最近 ${fetchCount.value} 期官方开奖结果…`);
  try {
    const r = await api.fetchRecent(drawForm.game, Number(fetchCount.value));
    if (r.ok) { await refreshAfterFetch(); notice('loaded', `${r.message}：${(r.periods || []).slice(0, 8).join('、')}${(r.periods || []).length > 8 ? ' …' : ''}`); }
    else notice('', r.message);
  } catch (e) { notice('', '同步失败：' + e.message); }
  finally { fetching.value = false; }
}
async function checkSources() {
  try {
    const r = await api.fetchCheck(); sourceStatus.value = r.results || [];
    await loadFetchMeta();
    notice(sourceStatus.value.every(x => x.ok) ? 'loaded' : '', '数据源检测：' + sourceStatus.value.map(x => `${x.name} ${x.ok ? '可用' : '不可用'}${x.ok && x.sample ? '（官方最新期号 ' + x.sample + '）' : ''}`).join('；'));
  } catch (e) { notice('', '检测失败：' + e.message); }
}
function sourceName(id) { return (sourceMeta.value?.sources || []).find(s => s.id === id)?.name || id; }

/* ---------- 历次录入 ---------- */
const filterGame = ref(''), filterPeriod = ref('');
const expandedTicketId = ref(null);
const filteredTickets = computed(() => DB.tickets.filter(t =>
  (!filterGame.value || t.gameCode === filterGame.value) && (!filterPeriod.value || t.period.indexOf(filterPeriod.value.trim()) >= 0)
));
const ticketDetail = computed(() => {
  const t = getTicket(expandedTicketId.value); const last = lastQuery(expandedTicketId.value);
  if (!t || !last) return null;
  const m = match(t, { numbers: last.drawNumbers });
  return { t, last, hitF: m.hitF, hitB: m.hitB };
});
/* ---------- 查询小窗口：录入的号码只是一组常用数据，可与任意历史期号比对 ---------- */
const queryDlg = reactive({ show: false, ticket: null, period: '', options: [], busy: false });
function openQueryDialog(t) {
  const options = DB.draws.filter(d => d.gameCode === t.gameCode).map(d => d.period)
    .slice().sort((a, b) => String(b).localeCompare(String(a), undefined, { numeric: true }));
  queryDlg.ticket = t;
  queryDlg.options = options;
  // 默认是录入的期号（必须是本机已有的有效期号），否则退到最新一期
  queryDlg.period = options.includes(t.period) ? t.period : (options[0] || '');
  queryDlg.busy = false;
  queryDlg.show = true;
}
async function doQueryDialog() {
  const t = queryDlg.ticket; if (!t) return;
  if (!queryDlg.period) { openModal('暂无开奖数据', '<p>该彩种暂无开奖数据，请先到「开奖数据」页联网获取。</p>'); return; }
  queryDlg.busy = true;
  try {
    const r = await api.query(t.id, queryDlg.period);
    if (!r.matched) { openModal('暂无开奖数据', '<p>所选期号暂无开奖数据。</p>'); return; }
    await loadAll();
    queryDlg.show = false;
    expandedTicketId.value = t.id;
    const q = r.result;
    openModal('比对完成', `<p>与第 <b>${esc(queryDlg.period)}</b> 期开奖号比对：<b>${esc(q.level)}</b> · ${ptext(q.prize)}</p><p class="meta">${esc(q.hit)}；结果已留痕，可在「查询结果」页查看。</p>`);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
  finally { queryDlg.busy = false; }
}
async function requery(t) { openQueryDialog(t); }
async function delTicket(t) {
  if (!confirm('删除这张票？相关查询结果也会一并删除')) return;
  try {
    await api.delTicket(t.id);
    if (expandedTicketId.value === t.id) expandedTicketId.value = null;
    await loadAll();
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}

/* ---------- 查询结果 ---------- */
const queryRows = computed(() => DB.queries.map(q => {
  const t = getTicket(q.ticketId);
  const m = t ? match(t, { numbers: q.drawNumbers }) : { hitF: [], hitB: [] };
  return { q, my: t ? t.numbers : { front: [], back: [] }, hitF: m.hitF, hitB: m.hitB };
}));

/* ---------- 统计 ---------- */
const amount = computed(() => DB.tickets.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0));
const statCards = computed(() => [
  { c: 'c1', lb: '累计录入', num: DB.tickets.length, sub: '张票', ic: 'i-db' },
  { c: 'c2', lb: '累计投入', num: '¥' + amount.value, sub: '元', ic: 'i-in' },
  { c: 'c3', lb: '中奖次数', num: wins.value, sub: '次', ic: 'i-check' },
  { c: 'c4', lb: '固定奖金', num: '¥' + cash.value, sub: '元（不含浮动）', ic: 'i-chart' }
]);
function bars(data) {
  const max = Math.max(1, ...data.map(d => d.v));
  return data.map(d => ({ k: d.k, v: d.v, w: (d.v / max * 100).toFixed(1) + '%' }));
}
const gameBars = computed(() => {
  const by = {}; DB.tickets.forEach(t => { by[t.gameCode] = (by[t.gameCode] || 0) + 1; });
  return bars(Object.keys(by).map(k => ({ k: gameName(k), v: by[k] })));
});
const prizeBars = computed(() => {
  const by = {}; DB.queries.forEach(q => { if (typeof q.prize === 'number') by[q.gameCode] = (by[q.gameCode] || 0) + q.prize; });
  return bars(Object.keys(by).map(k => ({ k: gameName(k), v: by[k] })));
});

/* ---------- 基本走势图（后端 /api/trend 计算，前端只渲染） ---------- */
const SINA_LOTTO = { ssq: 'ssq', fc3d: '3d', dlt: 'dlt', pl3: 'p3' };
const trend = reactive({ game: 'ssq', limit: '30', sort: 'desc', data: null, notice: null, busy: false, pick: null });
const trendStatRows = [['出现次数', 'appear'], ['平均遗漏', 'avgOmit'], ['最大遗漏', 'maxOmit'], ['当前遗漏', 'curOmit']];
const trendTitle = computed(() => trend.data ? GAMES[trend.data.gameCode].name + ' · 基本走势' : '基本走势');
const trendCfg = computed(() => GAMES[trend.data?.gameCode || trend.game]);
function statAppear(area, n) {
  const arr = area === 'f' ? trend.data?.statF : trend.data?.statB;
  return arr?.find(s => s.n === n)?.appear ?? 0;
}
const trendSub = computed(() => {
  if (!trend.data) return '';
  const g = GAMES[trend.data.gameCode];
  return `近 ${trend.data.total} 期 · ${g.front.label} ${g.front.min}–${g.front.max}` + (g.back ? ` / ${g.back.label} ${g.back.min}–${g.back.max}` : '');
});
async function loadTrend() {
  try { trend.data = await api.trend(trend.game, Number(trend.limit)); }
  catch (e) { trend.notice = { cls: '', text: '走势图数据加载失败：' + e.message }; }
}
function onTrendChange() { trend.pick = null; loadTrend(); }

/* 期号正反排序：正序（旧→新）时连号改为「与上方相邻（更新）一期同号」 */
const trendRows = computed(() => {
  const rows = trend.data?.rows || [];
  if (trend.sort !== 'asc') return rows;
  const rev = rows.slice().reverse();
  return rev.map((r, j) => {
    const newer = rev[j - 1];
    const fh = new Set(newer?.front || []), bh = new Set(newer?.back || []);
    return {
      ...r,
      fCells: r.fCells.map(c => ({ ...c, cont: c.hit && fh.has(c.n) })),
      bCells: r.bCells.map(c => ({ ...c, cont: c.hit && bh.has(c.n) }))
    };
  });
});
/* 「最近一期下新增一行」：倒序时最近一期在首行，正序时在末行 */
const trendDisplayRows = computed(() => {
  const out = trendRows.value.slice();
  if (!trend.pick) return out;
  out.splice(trend.sort === 'asc' ? out.length : 1, 0, { __predict: true });
  return out;
});
const predictOk = computed(() => {
  const p = trend.pick; if (!p || !trend.data) return false;
  const g = GAMES[trend.data.gameCode];
  return p.pickedF.length === g.front.n && (!g.back || p.pickedB.length === g.back.n);
});
/** 按当前走势图数据，取出现次数（历史概率）最高的一组数字 */
function trendPredict() {
  const d = trend.data;
  if (!d || !d.rows.length) { trend.notice = { cls: '', text: '该彩种暂无开奖数据，请先同步官方最近 N 期，再随机生成。' }; return; }
  const g = GAMES[d.gameCode];
  const rank = (arr, need) => {
    const sorted = arr.slice().sort((a, b) => b.appear - a.appear || a.n - b.n).filter(x => x.appear > 0);
    const cut = sorted[need - 1]?.appear ?? 0;
    const top = sorted.slice(0, need);
    // 相同出现次数且超出规则数量 → 全部列为候选，闪烁让操作员自己取舍
    const tie = sorted.slice(need).filter(x => cut > 0 && x.appear === cut);
    return { cand: [...top, ...tie].map(x => x.n), top: top.map(x => x.n), ambiguous: tie.length > 0, cut };
  };
  const f = rank(d.statF, g.front.n);
  const b = g.back ? rank(d.statB, g.back.n) : { cand: [], top: [], ambiguous: false, cut: 0 };
  trend.pick = {
    front: f.cand, back: b.cand,
    pickedF: f.ambiguous ? [] : f.top.slice(),
    pickedB: b.ambiguous ? [] : b.top.slice(),
    ambiguousF: f.ambiguous, ambiguousB: b.ambiguous,
    cutF: f.cut, cutB: b.cut
  };
  trend.notice = {
    cls: 'loaded',
    text: `已按近 ${d.total} 期出现次数生成候选：${g.front.label} ${f.cand.length} 个` +
      (f.ambiguous ? '（同频次并列，闪烁待选）' : '') +
      (g.back ? `、${g.back.label} ${b.cand.length} 个` + (b.ambiguous ? '（并列待选）' : '') : '') +
      '。在最近一期下方新增的候选行点选到规则数量，再点「保存至历次录入」。'
  };
}
function togglePredict(area, n) {
  const p = trend.pick; if (!p || !trend.data) return;
  const g = GAMES[trend.data.gameCode];
  const arr = area === 'f' ? p.pickedF : p.pickedB;
  const need = area === 'f' ? g.front.n : (g.back?.n || 0);
  const i = arr.indexOf(n);
  if (i >= 0) arr.splice(i, 1);
  else if (arr.length < need) arr.push(n);
  else { openModal('超出数量', `<p>最多选 ${need} 个，请先取消一个再选。</p>`); return; }
  arr.sort((a, b) => a - b);
}
async function savePredict() {
  const p = trend.pick, d = trend.data; if (!p || !d) return;
  if (!predictOk.value) { openModal('提示', '<p>请先把候选号码点选到该彩种规则要求的前区/后区数量，再保存。</p>'); return; }
  try {
    await api.addTicket({
      gameCode: d.gameCode, period: autoPeriod(),
      numbers: { front: [...p.pickedF], back: [...p.pickedB] },
      amount: '2', inputType: '走势推荐'
    });
    await loadAll();
    const per = autoPeriod();
    trend.pick = null;
    trend.notice = { cls: 'loaded', text: `已保存到「历次录入」，期号记为 ${per}（日期标识，非真实期号），可用查询窗口与任意一期比对。` };
    openModal('已保存', `<p>该组号码已保存至「历次录入」，期号 ${esc(per)} 为日期标识而非真实期号。</p>`);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
/* 鼠标移动时横纵行列同时高亮，清晰指示当前单元格 */
function clearTrendHi() {
  document.querySelectorAll('table.trend td.hi-row,table.trend td.hi-col,table.trend td.hi-cell')
    .forEach(x => x.classList.remove('hi-row', 'hi-col', 'hi-cell'));
}
function onTrendHover(e) {
  const td = e.target.closest?.('td'); if (!td) return;
  const table = td.closest('table.trend');
  if (!table || table.classList.contains('stat-tbl')) return;
  const tbody = table.tBodies[0]; if (!tbody || !tbody.contains(td)) return;
  clearTrendHi();
  const col = td.cellIndex;
  td.parentElement.querySelectorAll('td').forEach(x => x.classList.add('hi-row'));
  tbody.querySelectorAll('tr').forEach(r => { const c = r.cells[col]; if (c) c.classList.add('hi-col'); });
  td.classList.add('hi-cell');
}
async function trendSync() {
  trend.busy = true; trend.notice = { cls: '', text: `正在同步 ${GAMES[trend.game].name} 官方最近 ${trend.limit} 期开奖结果…` };
  try {
    const r = await api.fetchRecent(trend.game, Number(trend.limit));
    await loadAll(); await loadTrend();
    trend.notice = { cls: r.ok ? 'loaded' : '', text: r.message };
  } catch (e) { trend.notice = { cls: '', text: '同步失败：' + e.message }; }
  finally { trend.busy = false; }
}
async function trendSina() {
  trend.busy = true; trend.notice = { cls: '', text: `正在从新浪走势图页面补齐 ${GAMES[trend.game].name} 近 100 期历史（第三方转载）…` };
  try {
    const r = await api.fetchSina(trend.game, 100);
    await loadAll(); await loadTrend();
    trend.notice = { cls: r.ok ? 'loaded' : '', text: r.message };
  } catch (e) { trend.notice = { cls: '', text: '补齐失败：' + e.message }; }
  finally { trend.busy = false; }
}
function trendOpen() {
  window.open('https://lotto.sina.cn/viewlt/trend?lottoType=' + SINA_LOTTO[trend.game] + '&actionType=chzs&type=50', '_blank', 'noopener');
}

/* ---------- 我的幸运号码 ---------- */
const factorsToday = autoFactors();
const lucky = reactive({ numbers: [], rules: [], gens: [], draft: [], result: null, game: 'ssq', period: '', count: '5', input: '', note: '', picked: [], busy: false });
const luckyRange = Array.from({ length: LUCKY_MAX - LUCKY_MIN + 1 }, (_, i) => LUCKY_MIN + i);
const isLuckySaved = n => lucky.numbers.some(x => x.val === n);
const cloneRules = r => JSON.parse(JSON.stringify(r));
async function loadLucky() {
  try {
    const d = await api.lucky();
    lucky.numbers = d.numbers; lucky.rules = d.rules; lucky.gens = d.gens; lucky.draft = cloneRules(d.rules);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
async function refreshLuckyNumbers() {
  const d = await api.lucky(); lucky.numbers = d.numbers; lucky.gens = d.gens;
}
function toggleLuckyPick(n) { const i = lucky.picked.indexOf(n); if (i >= 0) lucky.picked.splice(i, 1); else lucky.picked.push(n); }
function clearLuckyPick() { lucky.picked = []; }
async function saveLuckyPick() {
  if (!lucky.picked.length) { openModal('提示', '<p>请先在 1–40 中点选数字，再点「保存所选」。</p>'); return; }
  try {
    const pickedCount = lucky.picked.length;
    const exists = new Set(lucky.numbers.map(x => x.val)); let added = 0;
    for (const v of [...lucky.picked].sort((a, b) => a - b)) { if (exists.has(v)) continue; await api.addLuckyNumber(v, lucky.note || null); exists.add(v); added++; }
    lucky.picked = []; await refreshLuckyNumbers();
    openModal('已保存', `<p>所选 ${pickedCount} 个，新增 ${added} 个幸运数字${added < pickedCount ? `（${pickedCount - added} 个已存在，跳过）` : ''}。</p>`);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
async function addLucky() {
  const vals = String(lucky.input).trim().split(LUCKY_SEPARATOR).filter(Boolean).map(Number);
  if (!vals.length || vals.some(v => !Number.isInteger(v) || v < LUCKY_MIN || v > LUCKY_MAX)) {
    openModal('提示', `<p>请输入 ${LUCKY_MIN}–${LUCKY_MAX} 的整数，多个数字可用逗号、分号、顿号或空格分隔。</p>`); return;
  }
  try {
    const exists = new Set(lucky.numbers.map(x => x.val)); let added = 0;
    for (const v of vals) { if (exists.has(v)) continue; await api.addLuckyNumber(v, lucky.note || null); exists.add(v); added++; }
    lucky.input = ''; await refreshLuckyNumbers();
    openModal('已保存', `<p>新增 ${added} 个幸运数字${added < vals.length ? `（${vals.length - added} 个已存在，跳过）` : ''}。</p>`);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
async function delLucky(id) {
  try { await api.delLuckyNumber(id); await refreshLuckyNumbers(); } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
function addLuckyRule() { lucky.draft.push({ key: 'custom' + Date.now().toString(36), name: '自定义规则', type: 'manual', value: '1', weight: 1, enabled: true }); }
async function saveLuckyRules() {
  try {
    const rules = lucky.draft.map(r => ({ ...r, weight: Math.max(0, Math.min(10, Math.round(Number(r.weight) || 0))) }));
    const r = await api.saveLuckyRules(rules); lucky.rules = r.rules; lucky.draft = cloneRules(r.rules);
    openModal('已保存', '<p>随机规则已保存，下次生成即按新规则参与。</p>');
  }
  catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
async function resetLuckyRules() {
  try { const r = await api.saveLuckyRules(DEFAULT_RULES); lucky.rules = r.rules; lucky.draft = cloneRules(r.rules); openModal('已恢复', '<p>已恢复默认规则（今天的日期 / 农历 / 星期 / 天气 / 心情 / 本次种子数）。</p>'); }
  catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}
function autoVal(key) { return { date: factorsToday.date, lunar: factorsToday.lunar, weekday: factorsToday.weekday }[key] ?? '—'; }
function onLuckyGameChange() { lucky.result = null; }
async function doLuckyGenerate() {
  lucky.busy = true;
  try {
    lucky.result = await api.generateLucky({ gameCode: lucky.game, period: String(lucky.period).trim(), count: Number(lucky.count) });
    const d = await api.lucky(); lucky.gens = d.gens;
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
  finally { lucky.busy = false; }
}
async function saveLuckyAsTicket(g) {
  const p = String(lucky.period).trim();
  if (!p) { openModal('提示', '<p>请先填写期号，再保存为一张票。</p>'); return; }
  try {
    await api.addTicket({ gameCode: lucky.result.gameCode, period: p, numbers: { front: [...g.front], back: [...g.back] }, amount: '2', inputType: '幸运生成' });
    await loadAll(); openModal('已保存', `<p>第 ${g.no} 组号码已保存到「历次录入」。</p>`);
  } catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}

/** 双击「生成留痕」行：展示该次生成保存的全部组号码（T_LUCKY_GEN.GROUPS_JSON） */
function showGenDetail(x) {
  let groups = [];
  try { groups = JSON.parse(x.groupsJson || '[]'); } catch (e) { groups = []; }
  const g = GAMES[x.gameCode] || { front: { cls: 'digit', label: '前区' }, back: null };
  const one = (cfg, nums) => (nums || []).map(n => `<div class="ball show ${cfg.cls || 'digit'} plain">${esc(n)}</div>`).join('');
  const cards = groups.map((gr, i) => `<div class="gen-card"><div class="gh"><span>第 ${i + 1} 组</span><span class="meta">${esc(g.front.label)}${g.back ? ' + ' + esc(g.back.label) : ''}</span></div><div class="balls">${one(g.front, gr.front)}${g.back ? one(g.back, gr.back) : ''}</div></div>`).join('');
  const body = `<p>彩种：<b>${esc(gameName(x.gameCode))}</b>　期号：<b>${esc(x.period || '—')}</b>　共 <b>${esc(x.countNo)}</b> 组</p>`
    + `<p class="meta" style="line-height:1.7">规则因子：${esc(x.factors || '—')}<br>随机种子 ${esc(x.seed)}　生成时间 ${esc(x.createdAt)}</p>`
    + (groups.length ? `<div class="gen-detail">${cards}</div>` : '<p class="meta">该次生成未保存号码明细（旧记录）。</p>');
  openModal('生成留痕 · 详细保存号码', body);
}

/* ---------- 界面风格切换（与原型同源：cssVars 派生 + localStorage 持久化） ---------- */
const THEME_KEY = 'lotto_theme_v1';
const theme = reactive({ current: 'festive', custom: { primary: '#D83B5B', bg: '#FFF6F8', card: '#FFFFFF' } });
function readTheme() { try { return JSON.parse(localStorage.getItem(THEME_KEY) || 'null'); } catch { return null; } }
function writeTheme(v) { try { localStorage.setItem(THEME_KEY, JSON.stringify(v)); } catch { /* 无痕模式忽略 */ } }
function themeIdFromUrl() { const u = new URLSearchParams(location.search).get('theme'); return u && THEME_PRESETS.some(t => t.id === u) ? u : null; }
function setThemeVars(t) { const v = cssVars(t); for (const k in v) document.documentElement.style.setProperty(k, v[k]); document.documentElement.setAttribute('data-theme', t.id); }
function clearThemeVars() { const v = cssVars(findPreset('festive')); for (const k in v) document.documentElement.style.removeProperty(k); document.documentElement.removeAttribute('data-theme'); }
function syncThemeState() { const s = readTheme(); theme.current = themeIdFromUrl() || (s && s.custom ? 'custom' : (s && s.preset || 'festive')); if (s && s.custom) theme.custom = s.custom; }
function pickTheme(id) { setThemeVars(findPreset(id)); writeTheme({ preset: id }); syncThemeState(); }
function previewCustomTheme() { setThemeVars(customTheme(theme.custom)); }
function applyCustomTheme() {
  const c = { primary: theme.custom.primary, bg: theme.custom.bg, card: theme.custom.card };
  setThemeVars(customTheme(c)); writeTheme({ custom: c }); syncThemeState();
  openModal('已应用', '<p>自定义配色已应用并保存在浏览器本地。</p>');
}
function resetTheme() {
  clearThemeVars(); try { localStorage.removeItem(THEME_KEY); } catch { /* ignore */ }
  syncThemeState(); openModal('已恢复', '<p>界面风格已恢复默认（喜庆浅粉）。</p>');
}
function initTheme() {
  const u = themeIdFromUrl();
  if (u) { setThemeVars(findPreset(u)); writeTheme({ preset: u }); syncThemeState(); return; }
  const s = readTheme();
  if (s && s.custom) setThemeVars(customTheme(s.custom));
  else if (s && s.preset && s.preset !== 'festive') setThemeVars(findPreset(s.preset));
  syncThemeState();
}

/* ---------- 设置与备份 ---------- */
function exportData() {
  const payload = { exportedAt: new Date().toISOString(), source: 'cash-winning', tickets: DB.tickets, draws: DB.draws, queries: DB.queries, scans: DB.scans };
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
    await api.importData(data); await loadAll();
    openModal('导入完成', '<p>备份已导入 Oracle。</p>');
  } catch (e) { openModal('导入失败', `<p>${esc(e.message)}</p>`); }
  finally { ev.target.value = ''; }
}
async function clearAll() {
  if (!confirm('将清空 Oracle 中本工具的全部数据（票、开奖、查询、扫码、抓取日志），确定？')) return;
  try { await api.clearAll(); await loadAll(); await loadFetchMeta(); openModal('已清空', '<p>全部数据已清空。</p>'); }
  catch (e) { openModal('错误', `<p>${esc(e.message)}</p>`); }
}

onMounted(async () => {
  initTheme();
  await loadAll(); await loadFetchMeta(); await loadTrend(); await loadLucky();
  const h = (location.hash || '').replace(/^#/, '');
  if (TITLES[h]) page.value = h;   // 支持 #trend / #lucky 直达页，便于核对设计稿
});
</script>

<template>
<div>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="i-dash" viewBox="0 0 16 16"><rect x="2" y="2" width="5" height="5" rx="1.2"/><rect x="9" y="2" width="5" height="5" rx="1.2"/><rect x="2" y="9" width="5" height="5" rx="1.2"/><rect x="9" y="9" width="5" height="5" rx="1.2"/></symbol>
  <symbol id="i-scan" viewBox="0 0 16 16"><path d="M2 5.5V3.4A1.4 1.4 0 0 1 3.4 2h2.1M13.5 5.5V3.4A1.4 1.4 0 0 0 12.1 2H10M2 10.5v2.1A1.4 1.4 0 0 0 3.4 14h2.1M13.5 10.5v2.1a1.4 1.4 0 0 1-1.4 1.4H10M4 8h8"/></symbol>
  <symbol id="i-in" viewBox="0 0 16 16"><path d="M8 2.2v8.2m0 0 2.9-2.9M8 10.4 5.1 7.5M2.2 13.2h11.6"/></symbol>
  <symbol id="i-grid" viewBox="0 0 16 16"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></symbol>
  <symbol id="i-search" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="m10.3 10.3 3 3"/></symbol>
  <symbol id="i-chart" viewBox="0 0 16 16"><path d="M2 13.5h12M4 11V7M8 11V3.5M12 11V5.5"/></symbol>
  <symbol id="i-check" viewBox="0 0 16 16"><path d="M3 8.5 6.2 11.5 13 4.5"/></symbol>
  <symbol id="i-db" viewBox="0 0 16 16"><ellipse cx="8" cy="3.6" rx="5.5" ry="2"/><path d="M2.5 3.6v8.8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V3.6M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2"/></symbol>
  <symbol id="i-gear" viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.3"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4"/></symbol>
  <symbol id="i-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.9v.1"/></symbol>
  <symbol id="i-star" viewBox="0 0 16 16"><path d="M8 1.8 9.9 5.8 14.2 6.2 11 9.1 12 13.4 8 11.3 4 13.4 5 9.1 1.8 6.2 6.1 5.8Z"/></symbol>
  <symbol id="i-trend" viewBox="0 0 16 16"><path d="M2 12.2 6 8.2 9 10.2 14 4.2M11 4.2h3v3"/></symbol>
</svg>

<div class="app">
  <header class="topbar">
    <div class="brand"><span class="logo">彩</span>彩票号码查询匹配小工具<span class="ver">正式版 · Oracle</span></div>
    <div class="top-sep"></div>
    <div class="top-nav">
      <span v-for="n in TOP_NAV" :key="n.k" :data-page="n.k" :class="{on: page===n.k}" @click="go(n.k)">{{ n.t }}</span>
    </div>
    <div class="top-right">
      <span class="env">本机服务</span>
      <span class="org">数据存于本机 Oracle</span>
      <span class="avatar">我</span>
    </div>
  </header>

  <aside class="sidebar">
    <div v-for="g in NAV" :key="g.group" class="side-group">
      <div class="side-group-title">{{ g.group }}</div>
      <div v-for="it in g.items" :key="it.k" class="nav-item" :class="{active: page===it.k}" @click="go(it.k)">
        <svg class="ic16"><use :href="'#'+it.ic"/></svg>{{ it.t }}
      </div>
    </div>
  </aside>

  <main class="content">
    <div v-if="error" class="alert a-warn">后端连接失败：{{ error }}。请确认服务已启动。</div>

    <!-- 工作台 -->
    <section class="page" :class="{active: page==='dashboard'}">
      <div class="page-head">
        <div><div class="crumb">工作台 / <b>总览</b></div><div class="page-title">总览</div><div class="page-desc">{{ PAGE_DESC.dashboard }}</div></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-p" @click="go('scan')"><svg class="ic14"><use href="#i-scan"/></svg>扫码识票</button>
          <button class="btn" @click="go('entry')"><svg class="ic14"><use href="#i-in"/></svg>录入号码</button>
        </div>
      </div>
      <div class="alert a-info"><b>关于扫码识票：</b>彩票条码/二维码的编码规则官方未公开，解码只能得到票号/序列号/特征码，<b>不能直接解出投注号码</b>。投注号码请手动点选录入（二期可做拍照 OCR 识别）。</div>
      <div class="grid g4">
        <div v-for="k in kpis" :key="k.lb" class="stat" :class="k.c"><div class="lb">{{ k.lb }}</div><div class="num">{{ k.num }}</div><div class="sub">{{ k.sub }}</div><div class="ic"><svg class="ic20"><use :href="'#'+k.ic"/></svg></div></div>
      </div>
      <div class="card" style="margin-top:14px">
        <div class="card-h"><div class="card-t">使用流程</div><div class="card-sub">录入 → 匹配 → 留痕</div></div>
        <div class="flow">
          <div v-for="(s,i) in flowSteps" :key="i" class="flow-step" :class="{hot:i===0}"><div class="fn">{{ s[0] }}</div><div class="fi">{{ s[1] }}</div><span v-if="i<flowSteps.length-1" class="arrow">›</span></div>
        </div>
      </div>
      <div class="grid g21">
        <div class="card">
          <div class="card-h"><div class="card-t">最近录入</div><button class="btn btn-sm" @click="go('tickets')">查看全部 →</button></div>
          <div class="tbl-wrap"><table>
            <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>结果</th><th>录入时间</th></tr></thead>
            <tbody>
              <tr v-for="(r,i) in recentTickets" :key="i"><td>{{ r.game }}</td><td>{{ r.period }}</td><td class="mono">{{ r.nums }}</td><td><span v-if="r.q" class="badge" :class="r.q.prize&&r.q.prize!==0?'b-win':'b-gray'">{{ r.q.level }}</span><span v-else class="badge b-gray">未查询</span></td><td class="meta">{{ r.createdAt }}</td></tr>
              <tr v-if="!recentTickets.length"><td colspan="5" class="meta">暂无数据</td></tr>
            </tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card-h"><div class="card-t">快捷入口</div></div>
          <div class="quick-grid">
            <div v-for="q in quicks" :key="q.p" class="quick" @click="go(q.p)"><svg class="ic20"><use :href="'#'+q.ic"/></svg><b>{{ q.t }}</b><span>{{ q.s }}</span></div>
          </div>
        </div>
      </div>
    </section>

    <!-- 扫码识票 -->
    <section class="page" :class="{active: page==='scan'}">
      <div class="page-head"><div><div class="crumb">我的彩票 / <b>扫码识票</b></div><div class="page-title">扫码识票</div><div class="page-desc">{{ PAGE_DESC.scan }}</div></div></div>
      <div class="scanbar">
        <div style="flex:1">
          <label class="fl">码串输入（扫码枪扫描 / 粘贴 / 摄像头识别）</label>
          <input class="inp" v-model="scanInput" placeholder="扫码枪扫描，或粘贴条码/二维码解码结果，回车解析" @keydown.enter="doScan">
          <div class="demo-chips"><span v-for="(d,i) in DEMO_CODES" :key="d.code" class="chip" @click="fillDemo(i)">{{ d.label }}</span></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;justify-content:flex-end">
          <button class="btn btn-p" @click="doScan">解析码串</button>
          <button class="btn" @click="openCamera">调用摄像头</button>
        </div>
      </div>
      <video ref="cam" style="display:none;width:260px;border-radius:8px;border:1px solid var(--border)" autoplay playsinline muted></video>
      <div v-if="!scanDecodeResult" class="alert a-info">点击演示码或输入码串后点「解析码串」。解码结果只作为票号留痕，<b>不是投注号码</b>。</div>
      <div v-else class="decode-box">
        <div class="card-t">解码结果</div>
        <div class="meta">原始码串（长度 {{ scanDecodeResult.rawLength }}）</div>
        <div class="raw">{{ scanDecodeResult.code }}</div>
        <div class="kv"><div class="k">码制判别</div><div class="v">{{ scanDecodeResult.codeType }}</div><div class="k">解码类型</div><div class="v"><span class="badge" :class="scanDecodeResult.decodedType==='未识别'?'b-gray':'b-info'">{{ scanDecodeResult.decodedType }}</span></div><div class="k">说明</div><div class="v">{{ scanDecodeResult.note }}</div></div>
        <div class="alert a-warn" style="margin-top:10px">官方未公开票面编码规范，解码只能得到票号/序列号/特征码。<b>投注号码仍需手动录入</b>（二期可做拍照 OCR 识别）。</div>
        <button class="btn btn-p" @click="go('entry')">去录入号码 →</button>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">最近扫码记录</div><div class="card-sub">{{ DB.scans.length }} 条记录</div></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>原始码串</th><th>码制判别</th><th>解码类型</th><th>时间</th></tr></thead>
          <tbody>
            <tr v-for="s in DB.scans.slice(0,8)" :key="s.id"><td class="mono">{{ s.rawCode.length>30?s.rawCode.slice(0,30)+'…':s.rawCode }}</td><td>{{ s.codeType }}</td><td><span class="badge" :class="s.decodedType==='未识别'?'b-gray':'b-info'">{{ s.decodedType }}</span></td><td class="meta">{{ s.scannedAt }}</td></tr>
            <tr v-if="!DB.scans.length"><td colspan="4" class="meta">暂无扫码记录，试试上方演示码</td></tr>
          </tbody>
        </table></div>
      </div>
    </section>

    <!-- 号码录入 -->
    <section class="page" :class="{active: page==='entry'}">
      <div class="page-head"><div><div class="crumb">我的彩票 / <b>号码录入</b></div><div class="page-title">号码录入</div><div class="page-desc">{{ PAGE_DESC.entry }}</div></div></div>
      <div class="grid g21">
        <div class="card">
          <div class="card-h"><div class="card-t">选择彩种</div></div>
          <div class="games"><div v-for="(g,k) in games" :key="k" class="game" :class="{on:entry.game===k}" @click="pickGame(k)">{{ g.name }}</div></div>
          <div class="row" style="margin-top:6px">
            <div class="col"><label class="fl">期号（选填）</label><input class="inp" v-model="entry.period" placeholder="留空自动记为 #日期#"></div>
            <div class="col"><label class="fl">金额（元）</label><input class="inp" v-model="entry.amount" type="number" min="0" step="1"></div>
          </div>
          <div style="margin-top:14px"><label class="fl">{{ cfgFront.label }}（选 {{ cfgFront.n }} 个）</label>
            <div class="balls" :style="ballGridStyle(cfgFront)">
              <div v-for="n in ballRange(cfgFront)" :key="n" class="ball" :class="[cfgFront.cls, entry.front.includes(n)?'sel':'']" @click="selFront(n)">{{ n }}</div>
            </div>
          </div>
          <div v-if="cfgBack" style="margin-top:10px"><label class="fl">{{ cfgBack.label }}（选 {{ cfgBack.n }} 个）</label>
            <div class="balls" :style="ballGridStyle(cfgBack)">
              <div v-for="n in ballRange(cfgBack)" :key="n" class="ball" :class="[cfgBack.cls, entry.back.includes(n)?'sel':'']" @click="selBack(n)">{{ n }}</div>
            </div>
          </div>
          <div class="hint">{{ pickedHint }}</div>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-p" @click="saveTicket">保存这张票</button>
            <button class="btn" @click="saveAndQuery">保存并查询匹配</button>
            <button class="btn" @click="clearEntry">清空</button>
          </div>
          <div v-if="entryResult" class="result" :class="{win:entryResult.m.prize&&entryResult.m.prize!==0}">
            <div class="meta">开奖号码：{{ fmtNums(entryResult.draw.front) }}<span v-if="entryResult.draw.back?.length"> / {{ fmtNums(entryResult.draw.back) }}</span></div>
            <div style="margin-top:6px" class="meta">命中：{{ entryResult.m.hit }}</div>
            <div class="lv">{{ entryResult.m.level }}</div><div class="amt">{{ ptext(entryResult.m.prize) }}</div>
            <div class="meta">查询时间 {{ entryResult.at }} · 仅供参考，以官方公布为准</div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><div class="card-t">录入说明</div></div>
          <div class="kv"><div class="k">号码构成</div><div class="v">{{ gameInfo.structure }}</div><div class="k">号码范围</div><div class="v">{{ gameInfo.range }}</div><div class="k">奖级规则</div><div class="v">{{ gameInfo.levels }}</div></div>
          <div class="alert a-warn" style="margin-top:14px">扫码识票得到的是<b>票号</b>，不是投注号码。号码请手动点选录入，避免误判。</div>
        </div>
      </div>
      <div class="card" style="margin-top:14px">
        <div class="card-h"><div class="card-t">本次录入记录</div><div class="card-sub">{{ entrySession.records.length }} 组 · 期号已保留，可继续录入下一组</div></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="t in entrySession.records" :key="t.id"><td>{{ gameName(t.gameCode) }}</td><td class="mono">{{ t.period }}</td><td class="nums-cell"><Balls :game-code="t.gameCode" :front="t.numbers.front" :back="t.numbers.back||[]" tight/></td><td>¥{{ t.amount }}</td><td class="meta">{{ t.createdAt }}</td><td><span v-if="lastQuery(t.id)" class="badge" :class="lastQuery(t.id).prize&&lastQuery(t.id).prize!==0?'b-win':'b-gray'">{{ lastQuery(t.id).level }}</span><span v-else class="meta">未查询</span></td><td><button class="btn btn-sm" @click="openQueryDialog(t)">查询</button></td></tr>
            <tr v-if="!entrySession.records.length"><td colspan="7" class="meta">本次尚未录入。保存一组后，这里会显示记录并保留期号，可继续录入同期的多组号码。</td></tr>
          </tbody>
        </table></div>
        <div class="hint">期号留空时自动记为 <b>#当天日期#</b> 形式，用于区别真实开奖期号；此类记录可用「查询」按钮与任意历史期号比对。</div>
      </div>
    </section>

    <!-- 幸运号码 -->
    <section class="page" :class="{active: page==='lucky'}">
      <div class="page-head"><div><div class="crumb">我的彩票 / <b>幸运号码</b></div><div class="page-title">幸运号码</div><div class="page-desc">{{ PAGE_DESC.lucky }}</div></div></div>
      <div class="grid g21">
        <div class="card">
          <div class="card-h"><div class="card-t">我的幸运数字</div><div class="card-sub">{{ lucky.numbers.length }} 个数字</div></div>
          <label class="fl">点选数字（1–40，覆盖各彩种号码范围；可多选后批量保存）</label>
          <div class="balls lucky-pick">
            <div v-for="n in luckyRange" :key="n" class="ball" :class="{on: lucky.picked.includes(n), saved: isLuckySaved(n)}" :title="isLuckySaved(n)?'已入库':'点击选择'" @click="toggleLuckyPick(n)">{{ n }}</div>
          </div>
          <div class="lucky-pick-tools">
            <span class="meta">已选 {{ lucky.picked.length }} 个</span>
            <button class="btn btn-p" @click="saveLuckyPick">保存所选</button>
            <button class="btn" @click="clearLuckyPick">清空选择</button>
          </div>
          <div class="form-row" style="margin-top:10px">
            <input class="inp" v-model="lucky.input" placeholder="辅助输入：3,12（逗号/空格/分号分隔）" style="flex:1;min-width:170px" @keydown.enter="addLucky">
            <input class="inp" v-model="lucky.note" placeholder="备注（可选）" style="width:130px">
            <button class="btn" @click="addLucky">添加数字</button>
          </div>
          <div class="hint">以点选为主、输入为辅。支持 1–40 的两位数；批量输入分隔符为英文/中文逗号、分号、顿号或空格（如 <span class="mono">3,12 8；25</span>）。已保存的数字即为「候选池」：生成时先按彩种号码范围筛出符合条件的数字，加权优先抽出，不足部分从全范围补齐；3D/排列三按位 0–9，幸运数字 1–9 参与加权，0 由全范围补齐。</div>
          <div class="lucky-list">
            <span v-for="x in lucky.numbers" :key="x.id" class="lucky-chip"><b>{{ x.val }}</b><small v-if="x.note">{{ x.note }}</small><span class="lk-x" @click="delLucky(x.id)">×</span></span>
            <span v-if="!lucky.numbers.length" class="meta">暂无幸运数字，点选或输入后保存。</span>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><div class="card-t">随机规则</div><button class="btn btn-sm" @click="addLuckyRule">+ 自定义规则</button></div>
          <div v-for="(r,i) in lucky.draft" :key="i" class="rule-row" :class="{off:!r.enabled}">
            <input type="checkbox" v-model="r.enabled" title="启用/停用">
            <span class="rn">{{ r.name }}</span><span class="rt">{{ r.type }}</span>
            <span v-if="r.type==='auto'" class="rt">自动 {{ autoVal(r.key) }}</span>
            <select v-else-if="r.key==='weather'" class="inp rv" v-model="r.value"><option v-for="o in WEATHER_OPTIONS" :key="o.v" :value="String(o.v)">{{ o.label }}</option></select>
            <select v-else-if="r.key==='mood'" class="inp rv" v-model="r.value"><option v-for="o in MOOD_OPTIONS" :key="o.v" :value="String(o.v)">{{ o.label }}</option></select>
            <input v-else class="inp rv" v-model="r.value" placeholder="数值">
            <input class="inp rw" type="number" min="0" max="10" step="1" title="整数倍 0–10" v-model.number="r.weight"><span class="rm">倍</span>
            <span class="rk" title="删除" @click="lucky.draft.splice(i,1)">×</span>
          </div>
          <div v-if="!lucky.draft.length" class="meta">暂无规则，点「+ 自定义规则」添加。</div>
          <div class="form-row" style="margin-top:10px">
            <button class="btn" @click="saveLuckyRules">保存规则</button>
            <button class="btn" @click="resetLuckyRules">恢复默认</button>
          </div>
          <div class="hint">auto = 系统自动取值（今天的日期、农历、星期）；manual = 操作者选择/填写（天气、心情、本次种子数或自定义项）。末列输入框为<b>整数倍</b>（0–10 的整数，不是小数权重），停用则不参与；「本次种子数」为手填整数，改动它即改变本次随机种子。规则数值与幸运数字共同决定种子化随机序列，再叠加系统随机算法。</div>
          <div class="alert a-info" style="margin-top:10px"><b>今日自动因子</b>　{{ factorsToday.dateLabel }}（日 {{ factorsToday.date }}） · {{ factorsToday.lunarLabel }}（{{ factorsToday.lunar }}） · {{ factorsToday.weekdayLabel }}（{{ factorsToday.weekday }}）
            <div class="meta">自动因子与手动规则值共同决定本次随机种子；点「保存规则」后生效。</div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">随机生成</div><div class="card-sub">娱乐性选号辅助，不提高中奖概率</div></div>
        <div class="form-row">
          <span class="meta">彩种</span><select class="inp" v-model="lucky.game" @change="onLuckyGameChange"><option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option></select>
          <span class="meta">期号</span><input class="inp" v-model="lucky.period" placeholder="如 2026148" style="width:130px">
          <span class="meta">生成组数</span><select class="inp" v-model="lucky.count"><option v-for="n in 10" :key="n" :value="String(n)">{{ n }}</option></select>
          <button class="btn btn-p" :disabled="lucky.busy" @click="doLuckyGenerate">随机生成</button>
        </div>
        <div class="hint">选好彩种 → 点「随机生成」：先用幸运数字筛出本彩种范围内的候选池，再叠加本次规则因子与系统随机算法，一次生成 1–10 组号码。每组可直接「存为一张票」。</div>
        <div v-if="lucky.result">
          <div class="gen-factors"><b>本次随机因子</b>　{{ lucky.result.factors.text }}
            <div class="meta">候选池（幸运数字 ∩ {{ games[lucky.result.gameCode].front.label }}范围）：{{ lucky.result.pool.front.length ? lucky.result.pool.front.join(', ') : '无' }}<span v-if="games[lucky.result.gameCode].back"> ｜ {{ games[lucky.result.gameCode].back.label }}：{{ lucky.result.pool.back.length ? lucky.result.pool.back.join(', ') : '无' }}</span> · 随机种子 {{ lucky.result.seed }} · {{ lucky.result.note }}</div>
          </div>
          <div class="gen-grid">
            <div v-for="g in lucky.result.groups" :key="g.no" class="gen-card">
              <div class="gh"><span>第 {{ g.no }} 组</span><button class="btn btn-sm" @click="saveLuckyAsTicket(g)">存为一张票</button></div>
              <Balls :game-code="lucky.result.gameCode" :front="g.front" :back="g.back"/>
            </div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">生成留痕</div><div class="card-sub">{{ lucky.gens.length }} 次 · 双击任意一行查看该次生成的详细保存号码</div></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>彩种</th><th>期号</th><th>组数</th><th>规则因子</th><th>生成时间</th></tr></thead>
          <tbody>
            <tr v-for="x in lucky.gens" :key="x.id" class="gen-row" title="双击查看该次生成的详细保存号码" @dblclick="showGenDetail(x)"><td>{{ gameName(x.gameCode) }}</td><td>{{ x.period || '—' }}</td><td>{{ x.countNo }} 组</td><td class="meta">{{ x.factors }}</td><td class="meta">{{ x.createdAt }}</td></tr>
            <tr v-if="!lucky.gens.length"><td colspan="5" class="meta">暂无生成记录</td></tr>
          </tbody>
        </table></div>
      </div>
      <div class="alert a-warn">随机生成仅为娱乐性选号辅助，<b>不提高中奖概率</b>，不构成任何预测或投注建议。彩票开奖为独立随机事件，最终结果以官方公布为准。</div>
    </section>

    <!-- 开奖数据 -->
    <section class="page" :class="{active: page==='draws'}">
      <div class="page-head"><div><div class="crumb">数据与查询 / <b>开奖数据</b></div><div class="page-title">开奖数据</div><div class="page-desc">{{ PAGE_DESC.draws }}</div></div></div>

      <div class="fetchbar">
        <div class="fetchbar-t">联网获取官方开奖结果 <span class="meta">数据源：中国福彩网（双色球 / 福彩3D）、中国体彩网（大乐透 / 排列三）</span></div>
        <div class="form-row">
          <button class="btn btn-p" :disabled="fetching" @click="fetchCurrentPeriod">获取本期开奖结果</button>
          <span class="meta">同步最近</span>
          <select class="inp" v-model="fetchCount"><option value="5">5</option><option value="10">10</option><option value="30">30</option><option value="50">50</option><option value="100">100</option></select>
          <button class="btn" :disabled="fetching" @click="fetchRecentDraws">期</button>
          <button class="btn" :disabled="fetching" @click="checkSources">检测数据源</button>
          <button class="btn" @click="go('system')">抓取日志 →</button>
        </div>
        <div class="hint">由用户手动触发，从官网接口读取该彩种该期的<b>正式开奖号码、开奖日期与中奖结果通报</b>并写入本机 Oracle；号码按彩种规则校验后自动回填下方，通报展示在下方卡片中。体彩接口不支持按期号过滤，按期抓取会在官方最近 100 期中定位。{{ sourceMeta?.periodHint?.[drawForm.game] ? '期号格式：' + sourceMeta.periodHint[drawForm.game] : '' }}</div>
        <div v-if="fetchNotice" class="draw-hint" :class="fetchNotice.cls">{{ fetchNotice.text }}</div>
      </div>

      <div class="card">
        <div class="card-h"><div class="card-t">{{ drawFormTitle }}</div></div>
        <div class="row">
          <div class="col"><label class="fl">彩种</label><select class="inp" v-model="drawForm.game" @change="drawGameChange"><option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option></select></div>
          <div class="col"><label class="fl">期号来源</label><div class="seg"><span :class="{on:drawForm.periodMode==='auto'}" @click="setPeriodMode('auto')">系统选择</span><span :class="{on:drawForm.periodMode==='manual'}" @click="setPeriodMode('manual')">手工输入</span></div></div>
          <div class="col" v-if="drawForm.periodMode==='manual'"><label class="fl">期号（自定义输入）</label><input class="inp" v-model="drawForm.period" placeholder="如 2024150" @input="onDrawPeriodInput"></div>
        </div>
        <div v-if="drawForm.periodMode==='auto'">
          <div class="row" style="margin-top:10px">
            <div class="col"><label class="fl">月份</label><select class="inp" v-model="drawForm.month" @change="onDrawMonthChange"><option v-for="m in drawMonths" :key="m.key" :value="m.key">{{ m.label }}</option></select></div>
            <div class="col"><label class="fl">期号</label><select class="inp" v-model="drawForm.period" @change="onDrawPeriodInput"><option value="">请选择期号</option><option v-for="p in monthPeriods" :key="p" :value="p">{{ p }}</option></select></div>
          </div>
          <div class="period-chips">
            <span class="meta">本周开奖期号：</span><span v-for="p in weekPeriods" :key="p" class="chip" :class="{on:drawForm.period===p}" @click="pickDrawPeriod(p)">{{ p }}</span>
            <span v-if="!weekPeriods.length" class="meta">本周该彩种无开奖期号</span>
          </div>
        </div>
        <div class="draw-hint" :class="drawHint.cls">{{ drawHint.text }}</div>
        <div style="margin-top:12px"><label class="fl">{{ drawCfgFront.label }}</label>
          <div class="balls wide" :style="ballGridStyle(drawCfgFront)"><div v-for="n in ballRange(drawCfgFront)" :key="n" class="ball" :class="[drawCfgFront.cls, drawForm.front.includes(n)?'sel':'']" @click="selDrawFront(n)">{{ n }}</div></div>
        </div>
        <div v-if="drawCfgBack" style="margin-top:8px"><label class="fl">{{ drawCfgBack.label }}</label>
          <div class="balls" :style="ballGridStyle(drawCfgBack)"><div v-for="n in ballRange(drawCfgBack)" :key="n" class="ball" :class="[drawCfgBack.cls, drawForm.back.includes(n)?'sel':'']" @click="selDrawBack(n)">{{ n }}</div></div>
        </div>
        <div style="margin-top:12px;display:flex;gap:8px"><button class="btn btn-p" @click="saveDraw">保存开奖数据</button><button class="btn" @click="resetDrawForm">清空</button></div>
      </div>

      <div class="card" id="noticeCard">
        <div class="card-h"><div class="card-t">开奖日期与中奖结果通报</div><div class="card-sub">{{ currentDraw ? gameName(currentDraw.gameCode) + ' 第 ' + currentDraw.period + ' 期 · ' + (currentDraw.source || '手工录入') : '选择期号后展示' }}</div></div>
        <div v-if="!currentDraw" class="notice-empty">请先在上方选择或输入期号，且该期开奖数据已录入；也可点击下方「已存开奖数据」任一期的「通报」按钮直接查看。</div>
        <template v-else-if="currentNotice">
          <div class="notice-meta">
            <div class="notice-item"><span class="k">开奖日期</span><span class="v">{{ currentNotice.drawDate || '—' }}<span v-if="currentNotice.weekday" class="wk">周{{ currentNotice.weekday }}</span></span></div>
            <div class="notice-item"><span class="k">本期销售额</span><span class="v">{{ currentNotice.sales ? fmtAmount(currentNotice.sales) + ' 元' : '—' }}</span></div>
            <div class="notice-item"><span class="k">奖池余额</span><span class="v">{{ currentNotice.poolBalance && numOf(currentNotice.poolBalance) > 0 ? fmtAmount(currentNotice.poolBalance) + ' 元' : '—' }}</span></div>
            <div class="notice-item"><span class="k">官方公告</span><span class="v"><a v-if="currentNotice.noticeUrl" :href="currentNotice.noticeUrl" target="_blank" rel="noopener">{{ currentNotice.noticeLabel || '查看官方公告' }} ↗</a><span v-else>—</span></span></div>
          </div>
          <div v-if="currentNotice.prizeLevels && currentNotice.prizeLevels.length" class="tbl-wrap"><table>
            <thead><tr><th>奖级</th><th>中奖注数</th><th>单注奖金（元）</th><th>该奖级奖金总额（元）</th></tr></thead>
            <tbody><tr v-for="(p,i) in currentNotice.prizeLevels" :key="i"><td>{{ p.level }}</td><td class="mono">{{ fmtCount(p.count) }}</td><td class="mono">{{ fmtAmount(p.amount) }}</td><td class="mono">{{ fmtAmount(p.total) }}</td></tr></tbody>
          </table></div>
          <div v-else class="notice-empty">该期官网未公布分奖级明细（福彩3D 等数字型玩法常见），可点上方「官方公告」查看原文。</div>
          <div v-if="currentNotice.note" class="notice-note"><b>官方说明：</b>{{ currentNotice.note }}</div>
          <div class="hint">开奖日期与中奖结果通报随「获取本期开奖结果 / 同步最近 N 期」从官网接口一并抓取，存入本机 Oracle（T_DRAW.NOTICE_JSON）；手工录入或第三方转载补齐的期次不含通报。金额单位为元，仅供参考，最终以官方公告为准。</div>
        </template>
        <div v-else class="notice-empty">第 {{ currentDraw.period }} 期暂无官方中奖结果通报（该期可能来自手工录入或新浪走势页补齐）。点击上方「获取本期开奖结果」，即可从官网同步该期开奖日期、销售额、奖池与各奖级中奖情况。</div>
      </div>

      <div class="card">
        <div class="card-h">
          <div class="card-t">已存开奖数据</div>
          <div class="form-row">
            <span class="meta">共 {{ DB.draws.length }} 期</span>
            <label class="meta" for="drawPageSize">每页显示</label>
            <select class="inp" id="drawPageSize" v-model.number="drawPageSize" @change="onDrawPageSize">
              <option v-for="n in DRAW_PAGE_OPTIONS" :key="n" :value="n">{{ n === 0 ? '全部' : n + ' 条' }}</option>
            </select>
            <button class="btn btn-sm" :disabled="drawPage <= 1" @click="drawPageTo(drawPage - 1)">上一页</button>
            <span class="meta">{{ Math.min(drawPage, drawPageCount) }} / {{ drawPageCount }} 页</span>
            <button class="btn btn-sm" :disabled="drawPage >= drawPageCount" @click="drawPageTo(drawPage + 1)">下一页</button>
          </div>
        </div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>彩种</th><th>期号</th><th>开奖号码</th><th>录入时间</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="d in drawVisible" :key="d.id"><td>{{ gameName(d.gameCode) }}</td><td>{{ d.period }}</td><td class="mono">{{ fmtNums(d.numbers.front) }}{{ d.numbers.back&&d.numbers.back.length?' / '+fmtNums(d.numbers.back):'' }}</td>
              <td class="meta">{{ d.createdAt }}<div class="src-line"><span class="badge" :class="d.source&&d.source!=='手工录入'?'b-src':'b-manual'">{{ d.source||'手工录入' }}</span><span v-if="d.notice" class="badge b-info">含通报</span><span v-if="d.drawDate">{{ d.drawDate }} 开奖</span><span v-if="d.fetchedAt">· 抓取 {{ d.fetchedAt }}</span></div></td>
              <td><button class="btn btn-sm" @click="viewNotice(d)">通报</button> <button class="btn btn-sm" @click="editDraw(d)">编辑</button> <button class="btn btn-sm" @click="delDraw(d)">删除</button></td></tr>
            <tr v-if="!DB.draws.length"><td colspan="5" class="meta">暂无数据</td></tr>
          </tbody>
        </table></div>
      </div>
    </section>

    <!-- 历次录入 -->
    <section class="page" :class="{active: page==='tickets'}">
      <div class="page-head"><div><div class="crumb">数据与查询 / <b>历次录入</b></div><div class="page-title">历次录入</div><div class="page-desc">{{ PAGE_DESC.tickets }}</div></div></div>
      <div class="card">
        <div class="card-h"><div class="card-t">录入记录</div><div class="form-row">
          <select class="inp" v-model="filterGame"><option value="">全部彩种</option><option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option></select>
          <input class="inp" v-model="filterPeriod" placeholder="筛选期号" style="width:130px">
        </div></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入方式</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead>
          <tbody>
            <template v-for="t in filteredTickets" :key="t.id">
              <tr><td>{{ gameName(t.gameCode) }}</td><td>{{ t.period }}</td><td class="nums-cell"><Balls :game-code="t.gameCode" :front="t.numbers.front" :back="t.numbers.back||[]" tight/></td><td>¥{{ t.amount }}</td><td>{{ t.inputType }}</td><td class="meta">{{ t.createdAt }}</td><td><span v-if="lastQuery(t.id)" class="badge" :class="lastQuery(t.id).prize&&lastQuery(t.id).prize!==0?'b-win':'b-gray'">{{ lastQuery(t.id).level }}</span><span v-else class="meta">未查询</span></td><td><button class="btn btn-sm" @click="requery(t)">查询</button> <button class="btn btn-sm" @click="delTicket(t)">删除</button></td></tr>
              <tr v-if="expandedTicketId===t.id && ticketDetail" class="detail-row"><td colspan="8"><div class="ticket-detail">
                <div class="td-block flex1"><div class="td-title">我的号码 <span class="td-tip">实心 = 中选 · 半透明 = 未中</span></div><Balls :game-code="t.gameCode" :front="t.numbers.front" :back="t.numbers.back||[]" :hit-f="ticketDetail.hitF" :hit-b="ticketDetail.hitB" tight/></div>
                <div class="td-block flex1"><div class="td-title">当期开奖号</div><Balls :game-code="t.gameCode" :front="ticketDetail.last.drawNumbers.front" :back="ticketDetail.last.drawNumbers.back||[]" tight/></div>
                <div class="td-block td-result"><div class="td-title">本次结果</div><div class="td-level">{{ ticketDetail.last.level }}</div><div class="td-prize">{{ ptext(ticketDetail.last.prize) }}</div><div class="meta">{{ ticketDetail.last.hit }} · {{ ticketDetail.last.queriedAt }}</div></div>
              </div></td></tr>
            </template>
            <tr v-if="!filteredTickets.length"><td colspan="8" class="meta">暂无录入记录</td></tr>
          </tbody>
        </table></div>
      </div>
    </section>

    <!-- 查询结果 -->
    <section class="page" :class="{active: page==='queries'}">
      <div class="page-head"><div><div class="crumb">数据与查询 / <b>查询结果</b></div><div class="page-title">查询结果</div><div class="page-desc">{{ PAGE_DESC.queries }}</div></div></div>
      <div class="card">
        <div class="card-h"><div class="card-t">结果列表</div><div class="card-sub"><span class="td-tip">实心 = 中选 · 半透明 = 未中</span> · {{ DB.queries.length }} 条</div></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>开奖号码</th><th>命中情况</th><th>奖级</th><th>奖金</th><th>查询时间</th></tr></thead>
          <tbody>
            <tr v-for="r in queryRows" :key="r.q.id"><td>{{ gameName(r.q.gameCode) }}</td><td>{{ r.q.period }}</td>
              <td class="nums-cell qcell"><Balls :game-code="r.q.gameCode" :front="r.my.front" :back="r.my.back||[]" :hit-f="r.hitF" :hit-b="r.hitB" tight/></td>
              <td class="nums-cell qcell"><Balls :game-code="r.q.gameCode" :front="r.q.drawNumbers.front" :back="r.q.drawNumbers.back||[]" tight/></td>
              <td class="meta">{{ r.q.hit }}</td><td><span class="badge" :class="r.q.prize&&r.q.prize!==0?'b-win':'b-gray'">{{ r.q.level }}</span></td><td>{{ ptext(r.q.prize) }}</td><td class="meta">{{ r.q.queriedAt }}</td></tr>
            <tr v-if="!queryRows.length"><td colspan="8" class="meta">暂无查询记录</td></tr>
          </tbody>
        </table></div>
      </div>
    </section>

    <!-- 基本走势图 -->
    <section class="page" :class="{active: page==='trend'}">
      <div class="page-head"><div><div class="crumb">分析与设置 / <b>基本走势图</b></div><div class="page-title">基本走势图</div><div class="page-desc">{{ PAGE_DESC.trend }}</div></div></div>
      <div class="fetchbar">
        <div class="fetchbar-t">走势图数据与补齐 <span class="meta">由本机后端抓取，页面不直连第三方</span></div>
        <div class="form-row">
          <span class="meta">彩种</span><select class="inp" v-model="trend.game" @change="onTrendChange"><option v-for="(g,k) in games" :key="k" :value="k">{{ g.name }}</option></select>
          <span class="meta">显示期数</span><select class="inp" v-model="trend.limit" @change="onTrendChange"><option value="30">30</option><option value="50">50</option><option value="100">100</option></select>
          <span class="meta">期号排序</span><select class="inp" v-model="trend.sort"><option value="desc">倒序（新→旧）</option><option value="asc">正序（旧→新）</option></select>
          <button class="btn btn-p" :disabled="trend.busy" @click="trendSync">同步官方最近 N 期</button>
          <button class="btn" :disabled="trend.busy" @click="trendSina">从新浪补齐近 100 期</button>
          <button class="btn" @click="trendOpen">在新浪打开原图 ↗</button>
        </div>
        <div class="hint">走势图完全基于本机 T_DRAW 计算：号码分布矩阵中实心球为该期开出的号码，灰色数字为「当前遗漏」（连续未开期数），竖线表示与相邻期连号；底部给出出现次数、平均遗漏、最大遗漏、当前遗漏。补齐数据由用户手动触发，写入本机 Oracle 并标注来源，<b>官方源结果始终优先，不被第三方转载覆盖</b>。</div>
        <div v-if="trend.notice" class="draw-hint" :class="trend.notice.cls">{{ trend.notice.text }}</div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">{{ trendTitle }}</div><div class="form-row"><button class="btn btn-p btn-sm" :disabled="!trend.data" @click="trendPredict">随机生成</button><div class="card-sub">{{ trendSub }}</div></div></div>
        <div v-if="trend.data" class="trend-wrap"><table class="trend" @mouseover="onTrendHover" @mouseleave="clearTrendHi">
          <thead>
            <tr><th rowspan="2">期号</th><th rowspan="2">开奖号码</th>
              <th class="area-f" :colspan="trend.data.colsF.length">{{ games[trend.data.gameCode].front.label }}分布（{{ games[trend.data.gameCode].front.min }}–{{ games[trend.data.gameCode].front.max }}）</th>
              <th v-if="trend.data.colsB.length" class="area-b" :colspan="trend.data.colsB.length">{{ games[trend.data.gameCode].back.label }}分布（{{ games[trend.data.gameCode].back.min }}–{{ games[trend.data.gameCode].back.max }}）</th>
              <th colspan="2">形态</th></tr>
            <tr><th v-for="n in trend.data.colsF" :key="'tf'+n">{{ pad2(n) }}</th><th v-for="n in trend.data.colsB" :key="'tb'+n">{{ pad2(n) }}</th><th>和值</th><th>奇:偶</th></tr>
          </thead>
          <tbody>
            <template v-for="(r,ri) in trendDisplayRows" :key="r.__predict ? 'predict' : r.period">
              <tr v-if="r.__predict && trend.pick" class="predict-row"><td class="period predict-label">随机生成<span class="predict-tag">候选</span></td>
                <td class="nums predict-act">
                  <div class="predict-count">已选 {{ trend.pick.pickedF.length }}/{{ trendCfg.front.n }}<template v-if="trendCfg.back"> + {{ trend.pick.pickedB.length }}/{{ trendCfg.back.n }}</template></div>
                  <div class="predict-btns"><button class="btn btn-p btn-sm" :disabled="!predictOk" @click="savePredict">保存至历次录入</button> <button class="btn btn-sm" @click="trend.pick=null">取消</button></div>
                </td>
                <td v-for="n in trend.data.colsF" :key="'pf'+n">
                  <span v-if="trend.pick.front.includes(n)" class="tb-ball predict-ball" :class="[trendCfg.front.cls, trend.pick.pickedF.includes(n)?'on':'', trend.pick.ambiguousF?'flash':'']" :title="'出现 '+statAppear('f',n)+' 次，点击选择/取消'" @click="togglePredict('f',n)">{{ pad2(n) }}</span>
                  <span v-else class="tb-omit">·</span>
                </td>
                <td v-for="(n,i) in trend.data.colsB" :key="'pb'+n" :class="{sep:i===0}">
                  <span v-if="trend.pick.back.includes(n)" class="tb-ball predict-ball" :class="[trendCfg.back.cls, trend.pick.pickedB.includes(n)?'on':'', trend.pick.ambiguousB?'flash':'']" :title="'出现 '+statAppear('b',n)+' 次，点击选择/取消'" @click="togglePredict('b',n)">{{ pad2(n) }}</span>
                  <span v-else class="tb-omit">·</span>
                </td>
                <td>{{ trend.pick.pickedF.length ? trend.pick.pickedF.reduce((a,b)=>a+b,0) : '—' }}</td>
                <td>{{ trend.pick.pickedF.length ? trend.pick.pickedF.filter(x=>x%2===1).length + ':' + (trend.pick.pickedF.length - trend.pick.pickedF.filter(x=>x%2===1).length) : '—' }}</td>
              </tr>
              <tr v-else>
                <td class="period">{{ r.period }}</td>
                <td class="nums">{{ fmtNums(r.front) }}<span v-if="r.back.length"> / {{ fmtNums(r.back) }}</span></td>
                <td v-for="c in r.fCells" :key="'cf'+r.period+c.n" :class="{'tb-cont':c.cont}"><span v-if="c.hit" class="tb-ball" :class="trendCfg.front.cls">{{ pad2(c.n) }}</span><span v-else class="tb-omit">{{ c.omit }}</span></td>
                <td v-for="(c,i) in r.bCells" :key="'cb'+r.period+c.n" :class="[{'tb-cont':c.cont},{sep:i===0}]"><span v-if="c.hit" class="tb-ball" :class="trendCfg.back.cls">{{ pad2(c.n) }}</span><span v-else class="tb-omit">{{ c.omit }}</span></td>
                <td>{{ r.sum }}</td><td>{{ r.odd }}:{{ r.front.length-r.odd }}</td>
              </tr>
            </template>
            <tr v-if="!trend.data.rows.length"><td :colspan="4+trend.data.colsF.length+trend.data.colsB.length" class="meta">该彩种暂无开奖数据。点击上方「同步官方最近 N 期」或「从新浪补齐」后即可查看走势。</td></tr>
          </tbody>
        </table></div>
        <div class="hint"><b>实心球</b> = 该期开出　<b>灰色数字</b> = 当前遗漏（连续未开出期数）　<b>竖线</b> = 与相邻期同一号码连号（倒序看下方、正序看上方）　<b>和值 / 奇数</b> = 前区号码形态。鼠标移动时当前行、列与单元格同步高亮；点「随机生成」按历史出现次数取最高频候选，同频次并列超出规则数量会闪烁提示人工取舍。表格可横向滚动。</div>
      </div>
      <div class="card" v-if="trend.data">
        <div class="card-h"><div class="card-t">号码统计</div><div class="card-sub">出现次数 / 平均遗漏 / 最大遗漏 / 当前遗漏</div></div>
        <div class="trend-wrap"><table class="trend stat-tbl">
          <thead><tr><th>统计项</th><th v-for="n in trend.data.colsF" :key="'sf'+n">{{ pad2(n) }}</th><th v-for="n in trend.data.colsB" :key="'sb'+n">{{ pad2(n) }}</th></tr></thead>
          <tbody>
            <tr v-for="row in trendStatRows" :key="row[0]"><td class="stat-lb">{{ row[0] }}</td><td v-for="s in trend.data.statF" :key="'a'+row[0]+s.n">{{ s[row[1]] }}</td><td v-for="s in trend.data.statB" :key="'b'+row[0]+s.n">{{ s[row[1]] }}</td></tr>
          </tbody>
        </table></div>
      </div>
      <div class="alert a-warn">走势图仅用于观察历史号码形态，<b>不能预测未来开奖结果</b>。新浪走势图页面为第三方转载，非官方数据源，仅用于补齐历史期数；正式开奖结果以中国福彩网 / 中国体彩网公布为准。</div>
    </section>

    <!-- 统计 -->
    <section class="page" :class="{active: page==='stats'}">
      <div class="page-head"><div><div class="crumb">分析与设置 / <b>统计报表</b></div><div class="page-title">统计报表</div><div class="page-desc">{{ PAGE_DESC.stats }}</div></div></div>
      <div class="grid g4"><div v-for="k in statCards" :key="k.lb" class="stat" :class="k.c"><div class="lb">{{ k.lb }}</div><div class="num">{{ k.num }}</div><div class="sub">{{ k.sub }}</div><div class="ic"><svg class="ic20"><use :href="'#'+k.ic"/></svg></div></div></div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><div class="card-h"><div class="card-t">各彩种录入分布</div></div>
          <div v-for="b in gameBars" :key="b.k" class="bar-row"><span class="bl">{{ b.k }}</span><div class="bar-track"><div class="bar-fill" :style="{width:b.w}"></div></div><span class="bar-val">{{ b.v }}</span></div>
          <div v-if="!gameBars.length" class="meta">暂无数据</div>
        </div>
        <div class="card"><div class="card-h"><div class="card-t">各彩种固定奖金</div></div>
          <div v-for="b in prizeBars" :key="b.k" class="bar-row"><span class="bl">{{ b.k }}</span><div class="bar-track"><div class="bar-fill" :style="{width:b.w}"></div></div><span class="bar-val">{{ b.v }}</span></div>
          <div v-if="!prizeBars.length" class="meta">暂无数据</div>
        </div>
      </div>
    </section>

    <!-- 设置 -->
    <section class="page" :class="{active: page==='system'}">
      <div class="page-head"><div><div class="crumb">分析与设置 / <b>设置与备份</b></div><div class="page-title">设置与备份</div><div class="page-desc">{{ PAGE_DESC.system }}</div></div></div>
      <div class="card">
        <div class="card-h"><div class="card-t">界面风格</div><div class="card-sub">当前：{{ theme.current==='custom' ? '自定义配色' : findPreset(theme.current).name }}</div></div>
        <label class="fl">主流设计风格备选（点击色卡即切换整套配色）</label>
        <div class="theme-grid">
          <div v-for="t in THEME_PRESETS" :key="t.id" class="theme-card" :class="{on: theme.current===t.id}" @click="pickTheme(t.id)">
            <div class="theme-sw"><i :style="{background:t.bg}"></i><i :style="{background:t.card}"></i><i class="p" :style="{background:t.primary}"></i></div>
            <div class="theme-name">{{ t.name }}<em v-if="theme.current===t.id">使用中</em></div>
            <div class="theme-desc">{{ t.desc }}</div>
          </div>
        </div>
        <div class="hint">切换后主色、背景、卡片、边框、按钮、表格、提示条会同步变化；号码球颜色属业务语义，任何风格下都保持不变。风格偏好保存在浏览器本地，不随数据备份导出。</div>
        <label class="fl" style="margin-top:12px">自定义色盘</label>
        <div class="palette">
          <label>主色 <input type="color" v-model="theme.custom.primary" @input="previewCustomTheme"></label>
          <label>页面底色 <input type="color" v-model="theme.custom.bg" @input="previewCustomTheme"></label>
          <label>卡片 / 表面 <input type="color" v-model="theme.custom.card" @input="previewCustomTheme"></label>
          <div class="palette-view"><span :style="{display:'inline-block',width:'12px',height:'12px',borderRadius:'2px',background:theme.custom.primary}"></span><span :style="{display:'inline-block',width:'12px',height:'12px',borderRadius:'2px',background:theme.custom.bg,border:'1px solid var(--border)'}"></span>主色 · 背景 · 卡片</div>
          <button class="btn btn-p" @click="applyCustomTheme">应用自定义</button>
          <button class="btn" @click="resetTheme">恢复默认</button>
        </div>
        <div class="hint">拖动色盘即时预览整站效果；点「应用自定义」保存为当前风格。卡片底色偏暗时自动按深色风格派生文字与边框。</div>
      </div>
      <div class="grid g2">
        <div class="card">
          <div class="card-h"><div class="card-t">数据管理</div></div>
          <div class="form-row">
            <button class="btn btn-p" @click="exportData">导出备份（JSON）</button>
            <button class="btn" @click="$refs.imp.click()">导入备份</button>
            <input ref="imp" type="file" accept=".json" style="display:none" @change="importData">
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
            <div class="k">建表脚本</div><div class="v mono">db/01_create_user.sql · db/02_schema.sql · db/03_upgrade_fetch.sql</div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">开奖数据源（联网抓取）</div><div class="card-sub"><button class="btn btn-sm" @click="checkSources">检测连通性</button></div></div>
        <div v-for="s in (sourceMeta?.sources||[])" :key="s.id" class="src-card">
          <div><b>{{ s.name }}</b> <span class="badge b-src">{{ s.id }}</span>
            <div class="meta">覆盖：{{ s.covers.map(c=>gameName(c)).join(' / ') }}</div>
            <div class="meta">{{ s.note }}</div>
            <div class="meta mono">{{ s.endpoint }}</div>
          </div>
          <span v-if="sourceStatus.length" :class="sourceStatus.find(x=>x.id===s.id)?.ok?'dot-ok':'dot-fail'">● {{ sourceStatus.find(x=>x.id===s.id)?.ok?'可用':'不可用' }}</span>
          <span v-else class="meta">未检测</span>
        </div>
        <div class="alert a-warn" style="margin-top:10px">{{ sourceMeta?.compliance || '官网前端内部 JSON 接口，非开放 API，仅限个人本机低频查询。' }}</div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">抓取日志</div><div class="card-sub">{{ fetchLogs.length }} 条</div></div>
        <div class="tbl-wrap"><table class="fetch-log">
          <thead><tr><th>时间</th><th>动作</th><th>彩种 / 期号</th><th>数据源</th><th>状态</th><th>说明</th><th>耗时</th></tr></thead>
          <tbody>
            <tr v-for="l in fetchLogs" :key="l.id"><td class="meta">{{ l.createdAt }}</td><td>{{ l.action }}</td><td class="mono">{{ l.gameCode||'—' }}{{ l.period?' / '+l.period:'' }}</td><td>{{ l.source==='ALL'?'全部':sourceName(l.source) }}</td>
              <td><span :class="l.status==='success'?'st-ok':(l.status==='failed'?'st-fail':'st-empty')">{{ l.status==='success'?'成功':(l.status==='failed'?'失败':'无数据') }}</span></td><td class="meta">{{ l.message }}</td><td class="meta">{{ l.elapsedMs }}ms</td></tr>
            <tr v-if="!fetchLogs.length"><td colspan="7" class="meta">暂无抓取记录。到「开奖数据」页点击「获取本期开奖结果」即可联网抓取。</td></tr>
          </tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-h"><div class="card-t">免责声明</div></div>
        <div class="alert a-warn">本工具仅供个人号码记录与辅助核对，<b>不核验彩票真伪、不兑奖、不涉及资金</b>。联网抓取的开奖号码来自官网公开信息，所有匹配结果仅供参考，最终以彩票发行机构官方信息及实体票兑奖结果为准。</div>
      </div>
    </section>
  </main>
</div>

<div class="mask" :class="{show:!!modal}" @click.self="modal=null">
  <div class="modal"><div class="modal-h"><span>{{ modal?.title || '提示' }}</span><span class="x" @click="modal=null">×</span></div>
    <div class="modal-b" v-html="modal?.body || ''"></div>
    <div class="modal-f"><button class="btn btn-p" @click="modal=null">知道了</button></div>
  </div>
</div>

<div class="mask" :class="{show:queryDlg.show}" @click.self="queryDlg.show=false">
  <div class="modal qdlg"><div class="modal-h"><span>查询 · 选择比对期号</span><span class="x" @click="queryDlg.show=false">×</span></div>
    <div class="modal-b">
      <div v-if="queryDlg.ticket" class="qdlg-num"><span class="meta">本组号码</span><Balls :game-code="queryDlg.ticket.gameCode" :front="queryDlg.ticket.numbers.front" :back="queryDlg.ticket.numbers.back||[]" tight/></div>
      <label class="fl">选择要比对的开奖期号</label>
      <select class="inp" v-model="queryDlg.period"><option v-for="p in queryDlg.options" :key="p" :value="p">{{ p }}</option></select>
      <div class="qdlg-tip">默认是录入的期号（须为本机已有的有效期号）。录入的号码只是一组常用数据，可与任意一期开奖结果比对，原记录不变；结果会写入「查询结果」留痕。</div>
      <div v-if="!queryDlg.options.length" class="alert a-warn">该彩种暂无开奖数据，请先到「开奖数据」页联网获取。</div>
    </div>
    <div class="modal-f"><button class="btn btn-p" :disabled="queryDlg.busy||!queryDlg.options.length" @click="doQueryDialog">开始比对</button> <button class="btn" @click="queryDlg.show=false">取消</button></div>
  </div>
</div>
</div>
</template>
