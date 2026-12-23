/* 原型 · 幸运号码规则 + 基本走势图计算（由 app/shared/lucky.js 同源转换，勿手工改逻辑） */
(function(){
const GAMES=window.Engine.GAMES;
/**
 * 共享引擎 · 幸运号码规则 + 基本走势图计算（前后端同源，纯函数，无 DOM / 无存储依赖）
 *
 * 说明：随机生成仅为娱乐性选号辅助，不提高中奖概率，不构成任何预测或投注建议。
 * 原型使用同源代码的浏览器版 prototype/js/lucky.js（挂 window.Lucky）。
 */

/* ---------------- 规则因子 ---------------- */
const WEATHER_OPTIONS = [
  { v: 1, label: '晴' }, { v: 2, label: '多云' }, { v: 3, label: '阴' },
  { v: 4, label: '雨' }, { v: 5, label: '雪' }, { v: 6, label: '风' }
];
const MOOD_OPTIONS = [
  { v: 1, label: '低落' }, { v: 2, label: '一般' }, { v: 3, label: '不错' },
  { v: 4, label: '很好' }, { v: 5, label: '超棒' }
];

/** 默认规则：可自定义增删、启停、整数倍数。auto=系统自动取值，manual=操作者选/填 */
const DEFAULT_RULES = [
  { key: 'date', name: '今天的日期', type: 'auto', value: '', weight: 1, enabled: true },
  { key: 'lunar', name: '农历', type: 'auto', value: '', weight: 1, enabled: true },
  { key: 'weekday', name: '星期', type: 'auto', value: '', weight: 1, enabled: true },
  { key: 'weather', name: '天气', type: 'manual', value: '1', weight: 1, enabled: true },
  { key: 'mood', name: '心情', type: 'manual', value: '3', weight: 1, enabled: true },
  { key: 'seed', name: '本次种子数', type: 'manual', value: '1', weight: 1, enabled: true }
];

/** 幸运数字池范围：覆盖双色球红球 1–33、大乐透前区 1–35 及其余彩种；支持两位数 */
const LUCKY_MIN = 1, LUCKY_MAX = 40;
/** 批量输入分隔符：英文/中文逗号、分号、顿号、空格、制表换行 */
const LUCKY_SEPARATOR = /[\s,，、;；]+/;

const pad2 = x => String(x).padStart(2, '0');

/** 系统可自动取得的规则因子：公历日 / 农历日 / 星期（ICU 中国历，实测 Node 22 与 Chrome 均支持） */
function autoFactors(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const tz = 'Asia/Shanghai';
  let lunarMonth = '', lunarDay = 1;
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric', timeZone: tz }).formatToParts(d);
    lunarMonth = parts.find(p => p.type === 'month')?.value || '';
    lunarDay = Number(parts.find(p => p.type === 'day')?.value) || 1;
  } catch { lunarDay = d.getDate(); }
  const wd = d.getDay();
  return {
    date: d.getDate(),
    lunar: lunarDay,
    weekday: wd === 0 ? 7 : wd,
    dateLabel: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    lunarLabel: lunarMonth ? `农历${lunarMonth}${lunarDay}日` : `农历日 ${lunarDay}`,
    weekdayLabel: '星期' + '日一二三四五六'[wd]
  };
}

/** 把规则配置解析为本次生成实际参与的数值因子 */
function resolveFactors(rules, date = new Date()) {
  const auto = autoFactors(date);
  const list = (rules || DEFAULT_RULES).filter(r => r.enabled !== false).map(r => {
    let value;
    if (r.type === 'auto') {
      const map = { date: auto.date, lunar: auto.lunar, weekday: auto.weekday };
      value = map[r.key] ?? 0;
    } else value = Number(r.value) || 0;
    // 整数倍：只接受 0–10 的整数，不再使用小数权重
    const weight = Math.max(0, Math.min(10, Math.round(Number(r.weight) || 0)));
    return { key: r.key, name: r.name, type: r.type, value, weight, contribution: value * weight };
  });
  return {
    auto, list,
    sum: list.reduce((s, x) => s + x.contribution, 0),
    text: list.map(x => `${x.name}=${x.value}${x.weight !== 1 ? '×' + x.weight : ''}`).join('；') || '（未启用任何规则）'
  };
}

/* ---------------- 随机算法 ---------------- */
function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
/** 种子化伪随机（mulberry32） */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 按权重无放回抽样（乐透型，号码不重复）；每位有放回抽样（数字型，允许重复位） */
function pickNumbers(cfg, pool, rng, allowRepeat, factorBoost) {
  const all = [];
  for (let i = cfg.min; i <= cfg.max; i++) all.push(i);
  const inPool = new Set(pool.filter(n => Number.isInteger(n) && n >= cfg.min && n <= cfg.max));
  const boost = 1.5 + Math.min(3, Math.abs(factorBoost) / 30);
  const weightOf = n => 1 + (inPool.has(n) ? boost : 0);
  // 规则种子序列 与 系统随机源 混合，避免结果完全可预测
  const next = () => rng() * 0.62 + Math.random() * 0.38;
  const out = [];
  const bag = [...all];
  for (let k = 0; k < cfg.n; k++) {
    const cur = allowRepeat ? [...all] : bag;
    const total = cur.reduce((s, n) => s + weightOf(n), 0);
    let x = next() * total, chosen = cur[cur.length - 1];
    for (const n of cur) { x -= weightOf(n); if (x <= 0) { chosen = n; break; } }
    out.push(chosen);
    if (!allowRepeat) bag.splice(bag.indexOf(chosen), 1);
  }
  return allowRepeat ? out : out.sort((a, b) => a - b);
}

/**
 * 生成多组对应彩种的号码
 * @param {{gameCode:string,luckyNumbers:number[],rules:Array,count:number,date?:Date,salt?:string,period?:string}} opt
 */
function generateLucky(opt) {
  const gameCode = opt.gameCode;
  const g = GAMES[gameCode];
  if (!g) throw new Error('未知彩种');
  const luckies = (opt.luckyNumbers || []).map(Number).filter(n => Number.isInteger(n));
  const factors = resolveFactors(opt.rules, opt.date || new Date());
  const count = Math.max(1, Math.min(10, Number(opt.count) || 5));   // 生成组数 1–10
  const salt = opt.salt || String(Math.random());
  // 「本次种子数」是 manual 规则：改动它即改变规则因子文本，从而改变本次随机种子
  const seedFactor = factors.list.find(x => x.key === 'seed');
  const seed = hashString(`${factors.text}|${gameCode}|${luckies.join(',')}|${seedFactor ? 'seed=' + seedFactor.value : ''}|${salt}`);
  const rng = mulberry32(seed);
  const allowRepeat = (gameCode === 'fc3d' || gameCode === 'pl3');
  const poolF = [...new Set(luckies.filter(n => n >= g.front.min && n <= g.front.max))];
  const poolB = g.back ? [...new Set(luckies.filter(n => n >= g.back.min && n <= g.back.max))] : [];
  const groups = [];
  for (let i = 0; i < count; i++) {
    groups.push({
      no: i + 1,
      front: pickNumbers(g.front, poolF, rng, allowRepeat, factors.sum),
      back: g.back ? (allowRepeat ? pickNumbers(g.back, poolB, rng, true, factors.sum) : pickNumbers(g.back, poolB, rng, false, factors.sum)) : []
    });
  }
  return {
    gameCode, period: opt.period || '', seed, factors,
    pool: { front: poolF, back: poolB }, groups,
    note: '随机生成仅为娱乐性选号辅助，不提高中奖概率，不构成任何预测或投注建议'
  };
}

/* ---------------- 基本走势图计算 ---------------- */
/**
 * 依据本机开奖数据（T_DRAW / 原型 draws）计算基本走势图：
 * 号码分布矩阵 + 逐期遗漏值 + 相邻期连线标记 + 底部统计（出现次数/平均遗漏/最大遗漏/当前遗漏）。
 * @param {{gameCode:string,draws:Array,limit:number}} opt
 */
function buildTrend(opt) {
  const gameCode = opt.gameCode;
  const g = GAMES[gameCode];
  if (!g) throw new Error('未知彩种');
  const limit = Math.max(1, Math.min(100, Number(opt.limit) || 30));
  const colsF = [], colsB = [];
  for (let i = g.front.min; i <= g.front.max; i++) colsF.push(i);
  if (g.back) for (let i = g.back.min; i <= g.back.max; i++) colsB.push(i);
  // 红球 1-33 与蓝球 1-16 存在号码重叠，统计与遗漏必须按「区域+号码」分开
  const all = [...colsF.map(n => ({ k: 'f' + n, n, area: 'f' })), ...colsB.map(n => ({ k: 'b' + n, n, area: 'b' }))];

  // 按期号倒序（最新在前）；官方期号同彩种内为递增数字
  const draws = (opt.draws || []).filter(d => d.gameCode === gameCode)
    .slice().sort((a, b) => String(b.period).localeCompare(String(a.period), undefined, { numeric: true }))
    .slice(0, limit);
  const chrono = draws.slice().reverse();   // 旧 → 新，用于遗漏与连线计算

  const stat = {}, running = {};
  all.forEach(c => { stat[c.k] = { appear: 0, avgOmit: 0, maxOmit: 0, curOmit: 0, gaps: [] }; running[c.k] = 0; });
  const byPeriod = {};
  for (const d of chrono) {
    const f = d.numbers?.front || [], b = d.numbers?.back || [];
    const hitF = new Set(f), hitB = new Set(b);
    const cells = {};
    for (const c of all) {
      const hit = (c.area === 'f' ? hitF : hitB).has(c.n);
      if (hit) { stat[c.k].appear++; stat[c.k].gaps.push(running[c.k]); running[c.k] = 0; }
      else running[c.k]++;
      cells[c.k] = { hit, omit: running[c.k] };
    }
    byPeriod[d.period] = { cells, front: f, back: b, drawDate: d.drawDate || null, source: d.source || null, period: d.period };
  }
  for (const c of all) {
    const s = stat[c.k];
    s.curOmit = running[c.k];
    s.maxOmit = s.gaps.length ? Math.max(...s.gaps, running[c.k]) : running[c.k];
    s.avgOmit = s.gaps.length ? +(s.gaps.reduce((a, b) => a + b, 0) / s.gaps.length).toFixed(1) : 0;
    delete s.gaps;
  }

  const rows = draws.map((d, idx) => {
    const rec = byPeriod[d.period] || { cells: {}, front: [], back: [] };
    const older = chrono[chrono.length - idx - 2];   // 显示上位于其下方的一期（更旧）
    const olderF = new Set(older?.numbers?.front || []), olderB = new Set(older?.numbers?.back || []);
    const cell = (n, area) => {
      const k = area + n, x = rec.cells[k];
      const olderHits = area === 'f' ? olderF : olderB;
      return { n, hit: x?.hit || false, omit: x?.omit ?? 0, cont: !!x?.hit && olderHits.has(n) };
    };
    return {
      period: d.period, drawDate: rec.drawDate, source: rec.source,
      front: rec.front, back: rec.back,
      sum: rec.front.reduce((a, b) => a + b, 0),
      odd: rec.front.filter(n => n % 2 === 1).length,
      fCells: colsF.map(n => cell(n, 'f')), bCells: colsB.map(n => cell(n, 'b'))
    };
  });
  return {
    gameCode, limit, total: rows.length, colsF, colsB, rows,
    statF: colsF.map(n => ({ n, ...stat['f' + n] })),
    statB: colsB.map(n => ({ n, ...stat['b' + n] }))
  };
}

window.Lucky={WEATHER_OPTIONS,MOOD_OPTIONS,DEFAULT_RULES,LUCKY_MIN,LUCKY_MAX,LUCKY_SEPARATOR,autoFactors,resolveFactors,hashString,mulberry32,generateLucky,buildTrend};
})();
