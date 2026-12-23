/**
 * 联网抓取 · 编排服务
 * 职责：限流/重试 → 调适配器 → 号码校验 → 写 T_DRAW → 写 T_FETCH_LOG
 * 约束：只由用户在界面上手动触发，不注册定时器、不后台批量归档。
 */
import * as dao from '../db/dao.js';
import {
  SOURCES, GAME_SOURCE, PERIOD_HINT, validateNumbers,
  fetchByPeriod, fetchRecent as fetchRecentRemote, checkSource
} from './sources.js';
import { fetchSinaHistory as fetchSinaRemote, SINA_TREND, sinaTrendUrl } from './sina.js';

const MIN_GAP_MS = 300;      // 串行最小间隔，避免对官网造成压力
const TIMEOUT_HINT = '（官网接口超时或网络不可达，请检查网络后重试）';
let lastAt = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function throttle() {
  const gap = Date.now() - lastAt;
  if (gap < MIN_GAP_MS) await sleep(MIN_GAP_MS - gap);
  lastAt = Date.now();
}

async function withRetry(fn) {
  let lastErr;
  for (let i = 0; i < 2; i++) {
    await throttle();
    try { return await fn(); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function log(entry) {
  try { await dao.insertFetchLog(entry); } catch (e) { console.error('[fetch] 写日志失败:', e.message); }
}

export async function initFetch() {
  await dao.ensureFetchSchema();
}

export function sourceMeta() {
  return {
    sources: Object.values(SOURCES).map(s => ({
      id: s.id, name: s.name, home: s.home, covers: s.covers, endpoint: s.endpoint, note: s.note
    })),
    gameSource: GAME_SOURCE,
    periodHint: PERIOD_HINT,
    sinaTrend: Object.fromEntries(Object.keys(SINA_TREND).map(k => [k, sinaTrendUrl(k)])),
    compliance: '官网前端内部 JSON 接口，非开放 API，无 SLA/版本承诺；仅限个人本机、用户手动触发的低频查询，禁止后台定时抓取与批量归档。结果仅供参考，以官方公布为准。'
  };
}

/** 抓取单个彩种的单期官方开奖结果，并入库（同彩种同期覆盖为官方结果） */
export async function fetchPeriod(gameCode, period) {
  const t0 = Date.now();
  const map = GAME_SOURCE[gameCode];
  const p = String(period || '').trim();
  if (!map) return { ok: false, message: '该彩种未配置联网数据源' };
  if (!/^[0-9]{5,8}$/.test(p)) return { ok: false, message: `期号格式不正确：${PERIOD_HINT[gameCode] || '应为数字期号'}` };

  try {
    const remote = await withRetry(() => fetchByPeriod(gameCode, p));
    const elapsedMs = Date.now() - t0;
    if (!remote) {
      const msg = map.source === 'SPORTTERY'
        ? `官方最近 100 期内未找到期号 ${p}（体彩接口不支持按期号过滤）。${PERIOD_HINT[gameCode]}`
        : `官方未查到期号 ${p} 的开奖数据，可能尚未开奖或期号有误。${PERIOD_HINT[gameCode]}`;
      await log({ gameCode, period: p, source: map.source, action: 'period', status: 'empty', message: msg, elapsedMs });
      return { ok: false, message: msg };
    }
    const v = validateNumbers(gameCode, remote.numbers);
    if (!v.ok) {
      await log({ gameCode, period: p, source: map.source, action: 'period', status: 'failed', message: '号码校验未通过：' + v.reason, elapsedMs });
      return { ok: false, message: '官方返回号码校验未通过：' + v.reason };
    }
    const saved = await dao.upsertFetchedDraw(remote);
    const hasNotice = !!(remote.notice && (remote.notice.drawDate || (remote.notice.prizeLevels || []).length));
    const msg = `已从${SOURCES[map.source].name}获取第 ${p} 期开奖号码并入库` + (hasNotice ? '（含开奖日期与中奖结果通报）' : '');
    await log({ gameCode, period: p, source: map.source, action: 'period', status: 'success', message: msg, countNo: 1, elapsedMs });
    return { ok: true, message: msg, draw: { ...saved, numbers: remote.numbers } };
  } catch (e) {
    const elapsedMs = Date.now() - t0;
    const msg = '抓取失败：' + e.message + ' ' + TIMEOUT_HINT;
    await log({ gameCode, period: p, source: map.source, action: 'period', status: 'failed', message: msg, elapsedMs });
    return { ok: false, message: msg };
  }
}

/** 批量同步最近 N 期官方开奖结果（用户手动触发，单次上限 100 期） */
export async function fetchRecent(gameCode, count) {
  const t0 = Date.now();
  const map = GAME_SOURCE[gameCode];
  const n = Math.max(1, Math.min(100, Number(count) || 10));
  if (!map) return { ok: false, message: '该彩种未配置联网数据源' };

  try {
    const list = await withRetry(() => fetchRecentRemote(gameCode, n));
    const items = [], skipped = [];
    for (const d of list) {
      const v = validateNumbers(gameCode, d.numbers);
      if (!v.ok) { skipped.push(`${d.period}: ${v.reason}`); continue; }
      items.push(await dao.upsertFetchedDraw(d));
    }
    const elapsedMs = Date.now() - t0;
    const msg = `已从${SOURCES[map.source].name}同步最近 ${items.length} 期开奖结果（含开奖日期与中奖结果通报）` + (skipped.length ? `，跳过 ${skipped.length} 条异常数据` : '');
    await log({ gameCode, source: map.source, action: 'recent', status: items.length ? 'success' : 'empty', message: msg, countNo: items.length, elapsedMs });
    return { ok: true, message: msg, saved: items.length, skipped, periods: items.map(x => x.period), items };
  } catch (e) {
    const msg = '批量同步失败：' + e.message + ' ' + TIMEOUT_HINT;
    await log({ gameCode, source: map.source, action: 'recent', status: 'failed', message: msg, elapsedMs: Date.now() - t0 });
    return { ok: false, message: msg };
  }
}

/** 数据源连通性检测 */
export async function checkSources() {
  const out = [];
  for (const id of Object.keys(SOURCES)) out.push(await checkSource(id));
  await log({
    source: 'ALL', action: 'check', status: out.every(x => x.ok) ? 'success' : 'failed',
    message: out.map(x => `${x.name}:${x.ok ? '可用' : '不可用'}`).join('；'),
    elapsedMs: out.reduce((s, x) => s + x.elapsedMs, 0)
  });
  return out;
}

export async function fetchLogs(limit) { return dao.listFetchLogs(limit); }

/**
 * 从新浪彩票「基本走势图」页面补齐近 N 期历史（第三方转载，非官方源）
 * 只新增本地缺失的期号：已存在的记录（含手工录入）一律不覆盖，官方源结果始终优先。
 */
export async function fetchSinaHistory(gameCode, count) {
  const t0 = Date.now();
  if (!SINA_TREND[gameCode]) return { ok: false, message: '该彩种未配置新浪走势图页面' };
  const n = Math.max(1, Math.min(100, Number(count) || 50));
  try {
    const list = await withRetry(() => fetchSinaRemote(gameCode, n));
    const items = [], skipped = [], exists = [];
    for (const d of list) {
      if (await dao.getDraw(gameCode, d.period)) { exists.push(d.period); continue; }
      const v = validateNumbers(gameCode, d.numbers);
      if (!v.ok) { skipped.push(`${d.period}: ${v.reason}`); continue; }
      items.push(await dao.upsertFetchedDraw(d));
    }
    const elapsedMs = Date.now() - t0;
    const msg = `已从新浪走势图页面补齐 ${items.length} 期历史开奖数据（第三方转载，仅供走势观察）` +
      (exists.length ? `，本地已有 ${exists.length} 期跳过` : '') +
      (skipped.length ? `，${skipped.length} 条号码校验未通过` : '');
    await log({ gameCode, source: 'SINA', action: 'sina', status: items.length ? 'success' : 'empty', message: msg, countNo: items.length, elapsedMs });
    return { ok: true, message: msg, saved: items.length, exists, skipped, periods: items.map(x => x.period), items };
  } catch (e) {
    const msg = '新浪走势图页面补齐失败：' + e.message + ' ' + TIMEOUT_HINT;
    await log({ gameCode, source: 'SINA', action: 'sina', status: 'failed', message: msg, elapsedMs: Date.now() - t0 });
    return { ok: false, message: msg };
  }
}
