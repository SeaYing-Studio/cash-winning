/**
 * 联网抓取 · 数据源适配层
 *
 * 重要合规说明（已写入 UI 与文档）：
 * 以下两个接口是「中国福彩网 / 中国体彩网」官网前端正在使用的 JSON 接口，
 * 不是对外开放的官方 API，没有开发者文档、API Key、SLA 与版本兼容承诺，
 * 也没有明确的商用再发布授权。本工具仅用于个人本机、由用户手动触发的低频查询，
 * 不做后台定时抓取、不做批量归档、不对外提供数据服务。
 *
 * 实测日期：2026-12-23（本机实测 200 + 字段结构见下）
 *  - 福彩 findDrawNotice：必须带 Referer: https://www.cwl.gov.cn/
 *    name=ssq / name=3d；issueStart=issueEnd=期号 可精确查单期；issueCount=N 可拉近 N 期
 *    返回 result[].code / date("2026-12-17(四)") / week / red / blue / prizegrades
 *    （中奖通报实测字段：date+week 开奖日期、sales 销售额、poolmoney 奖池、
 *      content 一等奖中奖地分布、prizegrades[].{type,typenum 中奖注数,typemoney 单注奖金}、
 *      detailsLink 开奖公告详情、prizeSpecialInfo/compLimitInfo 特别说明）
 *  - 体彩 getHistoryPageListV1.qry：必须带 Referer: https://www.sporttery.cn/
 *    gameNo=85 大乐透 / gameNo=35 排列3；pageSize=N 可拉近 N 期（实测 100 可用）
 *    该接口不支持按期号过滤参数（实测 lotteryDrawNum / startDrawNum 均被忽略），
 *    因此按期抓取采用「拉近 100 期后在结果中定位」的策略。
 *    返回 value.list[] 与 value.lastPoolDraw，字段 lotteryDrawNum / lotteryDrawResult / lotteryDrawTime
 *    （中奖通报实测字段：lotteryDrawTime 开奖日期、totalSaleAmount 销售额、
 *      poolBalanceAfterdraw 奖池、prizeLevelList[].{prizeLevel,stakeCount 中奖注数,
 *      stakeAmountFormat 单注奖金,totalPrizeamount 奖级奖金总额}、
 *      overRedLineInfo 限额说明、drawPdfUrl 官方开奖公告 PDF）
 *    lastPoolDraw 字段少于 list 项，故解析通报时以 list 项优先。
 */
import { GAMES } from '../../../shared/engine.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export const SOURCES = {
  CWL: {
    id: 'CWL',
    name: '中国福彩网',
    home: 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
    referer: 'https://www.cwl.gov.cn/',
    covers: ['ssq', 'fc3d'],
    endpoint: 'https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice',
    note: '官网前端 JSON 接口 findDrawNotice，需 Referer，支持按期号精确查询'
  },
  SPORTTERY: {
    id: 'SPORTTERY',
    name: '中国体彩网',
    home: 'https://www.lottery.gov.cn/kj/kjlb.html',
    referer: 'https://www.sporttery.cn/',
    covers: ['dlt', 'pl3'],
    endpoint: 'https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry',
    note: '官网前端 JSON 接口 getHistoryPageListV1.qry，需 Referer，按期号需在最近页结果中定位'
  }
};

/** 本工具彩种 → 官方源代号（实测确认） */
export const GAME_SOURCE = {
  ssq:  { source: 'CWL', code: 'ssq' },
  fc3d: { source: 'CWL', code: '3d' },
  dlt:  { source: 'SPORTTERY', gameNo: '85' },
  pl3:  { source: 'SPORTTERY', gameNo: '35' }
};

/** 官方期号格式说明（用于前端输入提示） */
export const PERIOD_HINT = {
  ssq:  '7 位，如 2026145（4 位年份 + 3 位期序）',
  fc3d: '7 位，如 2026342（4 位年份 + 3 位期序）',
  dlt:  '5 位，如 26146（2 位年份 + 3 位期序）',
  pl3:  '5 位，如 26342（2 位年份 + 3 位期序）'
};

/** 带超时 / UA / Referer 的 JSON 请求 */
export async function httpJson(url, referer, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': UA,
        Referer: referer,
        Accept: 'application/json, text/plain, */*'
      }
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let json;
    try { json = JSON.parse(text); } catch { throw new Error('返回内容不是 JSON（可能被网络或风控拦截）'); }
    return json;
  } finally { clearTimeout(timer); }
}

const numsOf = s => String(s || '').split(/[\s,]+/).filter(Boolean).map(Number);
const dateOf = s => String(s || '').replace(/\(.*\)$/, '').trim().slice(0, 10);
const clean = v => String(v == null ? '' : v).trim();
const WEEK_CN = ['日', '一', '二', '三', '四', '五', '六'];
const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 福彩 prizegrades.type 是数字 1..7，转成与体彩一致的「一等奖」写法 */
const cwlLevel = t => `${CN_NUM[Number(t)] || clean(t)}等奖`;
function weekdayOf(dateStr) {
  const d = new Date(String(dateStr || '') + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : WEEK_CN[d.getDay()];
}

/** 号码校验：按共享引擎的彩种规则核对数量与范围 */
export function validateNumbers(gameCode, numbers) {
  const g = GAMES[gameCode];
  if (!g) return { ok: false, reason: '未知彩种' };
  const f = numbers?.front || [], b = numbers?.back || [];
  const chk = (arr, cfg) => {
    if (arr.length !== cfg.n) return false;
    return arr.every(x => Number.isInteger(x) && x >= cfg.min && x <= cfg.max);
  };
  if (!chk(f, g.front)) return { ok: false, reason: `${g.front.label}应为 ${g.front.n} 个 ${g.front.min}-${g.front.max} 的整数` };
  if (g.back && !chk(b, g.back)) return { ok: false, reason: `${g.back.label}应为 ${g.back.n} 个 ${g.back.min}-${g.back.max} 的整数` };
  // 乐透型号码球不允许重复；数字型（3D/排列三）允许重复位
  if (gameCode !== 'fc3d' && gameCode !== 'pl3') {
    if (new Set(f).size !== f.length) return { ok: false, reason: `${g.front.label}出现重复号` };
    if (g.back && new Set(b).size !== b.length) return { ok: false, reason: `${g.back.label}出现重复号` };
  }
  return { ok: true };
}

/** 官方奖级金额摘要 → T_DRAW.PRIZE_AMOUNTS（截断到 480 字符内，兼容旧字段） */
function prizeSummary(items) {
  return (items || []).slice(0, 8).map(x => `${x.level}:${x.amount}`).join(' | ').slice(0, 480);
}

/**
 * 统一「中奖结果通报」模型（随开奖号码一起入库 T_DRAW.NOTICE_JSON）
 * 两家官网字段命名不同，这里抹平差异，前端只需一套渲染：
 *   drawDate/weekday 开奖日期与星期、sales 本期销售额、poolBalance 奖池余额、
 *   prizeLevels[] 各奖级（level 名称 / count 中奖注数 / amount 单注奖金 / total 奖级奖金总额）、
 *   note 官方特别说明（一等奖中奖地分布、限额调整等）、noticeUrl/noticeLabel 官方公告链接。
 * 金额与注数保留官网原始字符串（可能带千分位逗号或 "-1"），由前端格式化。
 */
function noticeModel(o) {
  return {
    drawDate: clean(o.drawDate).slice(0, 20),
    weekday: clean(o.weekday).slice(0, 4),
    sales: clean(o.sales).slice(0, 30),
    poolBalance: clean(o.poolBalance).slice(0, 30),
    prizeLevels: (o.prizeLevels || []).filter(x => x && clean(x.level)).slice(0, 20).map(x => ({
      level: clean(x.level).slice(0, 40), count: clean(x.count).slice(0, 20),
      amount: clean(x.amount).slice(0, 30), total: clean(x.total).slice(0, 30)
    })),
    note: clean(o.note).slice(0, 480),
    noticeUrl: clean(o.noticeUrl).slice(0, 300),
    noticeLabel: clean(o.noticeLabel).slice(0, 60),
    source: clean(o.source)
  };
}

/** 福彩 result → 中奖结果通报 */
function parseCwlNotice(r) {
  return noticeModel({
    drawDate: dateOf(r.date), weekday: clean(r.week),
    sales: r.sales, poolBalance: r.poolmoney,
    prizeLevels: (r.prizegrades || [])
      .filter(x => clean(x.typenum) || clean(x.typemoney))
      .map(x => ({ level: cwlLevel(x.type), count: clean(x.typenum), amount: clean(x.typemoney), total: '' })),
    note: [clean(r.content), clean(r.prizeSpecialInfo), clean(r.compLimitInfo)].filter(Boolean).join('；'),
    noticeUrl: clean(r.detailsLink) ? 'https://www.cwl.gov.cn' + clean(r.detailsLink) : '',
    noticeLabel: '中国福彩网开奖公告', source: 'CWL'
  });
}

/** 体彩 list 项 → 中奖结果通报（stakeAmountFormat="-1" 表示官网无该奖级奖金，置空） */
function parseSportteryNotice(r) {
  const d = dateOf(r.lotteryDrawTime);
  return noticeModel({
    drawDate: d, weekday: weekdayOf(d),
    sales: r.totalSaleAmount, poolBalance: r.poolBalanceAfterdraw || r.poolBalance,
    prizeLevels: (r.prizeLevelList || []).map(x => ({
      level: clean(x.prizeLevel),
      count: clean(x.stakeCount),
      amount: clean(x.stakeAmountFormat) === '-1' ? '' : clean(x.stakeAmountFormat),
      total: clean(x.totalPrizeamount)
    })),
    note: clean(r.overRedLineInfo),
    noticeUrl: clean(r.drawPdfUrl), noticeLabel: '中国体彩网开奖公告 PDF', source: 'SPORTTERY'
  });
}

/** 福彩单条 result → 统一开奖模型 */
function parseCwl(gameCode, r) {
  const code = String(r.code || '').trim();
  const front = numsOf(r.red);
  const back = r.blue ? numsOf(r.blue) : [];
  const grades = (r.prizegrades || [])
    .filter(x => x.typemoney && x.typemoney !== '0')
    .map(x => ({ level: cwlLevel(x.type), amount: x.typemoney }));
  return {
    gameCode, period: code,
    numbers: { front, back },
    drawDate: dateOf(r.date),
    source: 'CWL',
    prizeAmounts: prizeSummary(grades),
    notice: parseCwlNotice(r)
  };
}

/** 体彩单条 list 项 → 统一开奖模型 */
function parseSporttery(gameCode, r) {
  const all = numsOf(r.lotteryDrawResult);
  const g = GAMES[gameCode];
  const front = all.slice(0, g.front.n);
  const back = g.back ? all.slice(g.front.n, g.front.n + g.back.n) : [];
  const grades = (r.prizeLevelList || [])
    .filter(x => x.stakeAmountFormat && x.stakeAmountFormat !== '0')
    .map(x => ({ level: x.prizeLevel, amount: x.stakeAmountFormat }));
  return {
    gameCode, period: String(r.lotteryDrawNum || '').trim(),
    numbers: { front, back },
    drawDate: dateOf(r.lotteryDrawTime),
    source: 'SPORTTERY',
    prizeAmounts: prizeSummary(grades),
    notice: parseSportteryNotice(r)
  };
}

/* ---------------- 福彩 ---------------- */
export async function fetchCwlByPeriod(gameCode, period) {
  const map = GAME_SOURCE[gameCode];
  const url = `${SOURCES.CWL.endpoint}?name=${map.code}&issueStart=${encodeURIComponent(period)}&issueEnd=${encodeURIComponent(period)}&pageNo=1&pageSize=1&systemType=PC`;
  const j = await httpJson(url, SOURCES.CWL.referer);
  if (j.state !== 0) return null;           // state=1「查询失败，没有查到数据」
  if (!Array.isArray(j.result) || !j.result.length) return null;
  if (String(j.result[0].code) !== String(period)) return null;
  return parseCwl(gameCode, j.result[0]);
}

export async function fetchCwlRecent(gameCode, count) {
  const map = GAME_SOURCE[gameCode];
  const n = Math.max(1, Math.min(100, count));
  const url = `${SOURCES.CWL.endpoint}?name=${map.code}&issueCount=${n}&pageNo=1&pageSize=${n}&systemType=PC`;
  const j = await httpJson(url, SOURCES.CWL.referer);
  if (j.state !== 0 || !Array.isArray(j.result)) throw new Error(j.message || '福彩接口返回异常');
  return j.result.map(r => parseCwl(gameCode, r));
}

/* ---------------- 体彩 ---------------- */
export async function fetchSportteryRecent(gameCode, count) {
  const map = GAME_SOURCE[gameCode];
  const n = Math.max(1, Math.min(100, count));
  const url = `${SOURCES.SPORTTERY.endpoint}?gameNo=${map.gameNo}&provinceId=0&pageSize=${n}&isVerify=1&pageNo=1`;
  const j = await httpJson(url, SOURCES.SPORTTERY.referer);
  if (!j.success || j.errorCode !== '0' || !j.value) throw new Error(j.errorMessage || '体彩接口返回异常');
  const v = j.value;
  const seen = new Set(), out = [];
  // list 项字段比 lastPoolDraw 更全（含销售额/公告 PDF/限额说明），优先采用
  for (const r of [...(v.list || []), v.lastPoolDraw]) {
    if (!r || !r.lotteryDrawNum || seen.has(r.lotteryDrawNum)) continue;
    seen.add(r.lotteryDrawNum);
    out.push(parseSporttery(gameCode, r));
  }
  return out;
}

/** 体彩不支持按期号过滤：拉近 100 期后定位 */
export async function fetchSportteryByPeriod(gameCode, period) {
  const list = await fetchSportteryRecent(gameCode, 100);
  return list.find(d => d.period === String(period)) || null;
}

/** 统一入口：按彩种+期号抓取官方结果 */
export async function fetchByPeriod(gameCode, period) {
  const map = GAME_SOURCE[gameCode];
  if (!map) throw new Error('该彩种未配置联网数据源');
  return map.source === 'CWL'
    ? fetchCwlByPeriod(gameCode, period)
    : fetchSportteryByPeriod(gameCode, period);
}

/** 统一入口：批量抓最近 N 期官方结果 */
export async function fetchRecent(gameCode, count) {
  const map = GAME_SOURCE[gameCode];
  if (!map) throw new Error('该彩种未配置联网数据源');
  return map.source === 'CWL'
    ? fetchCwlRecent(gameCode, count)
    : fetchSportteryRecent(gameCode, count);
}

/** 数据源连通性轻量检测（各拉 1 期） */
export async function checkSource(sourceId) {
  const src = SOURCES[sourceId];
  if (!src) throw new Error('未知数据源');
  const game = src.covers[0];
  const t0 = Date.now();
  try {
    const list = await fetchRecent(game, 1);
    return { id: src.id, name: src.name, ok: true, sample: list[0]?.period || '', elapsedMs: Date.now() - t0 };
  } catch (e) {
    return { id: src.id, name: src.name, ok: false, message: e.message, elapsedMs: Date.now() - t0 };
  }
}
