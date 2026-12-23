/**
 * 联网抓取 · 新浪彩票「基本走势图」页面（第三方转载，非官方源）
 *
 * 合规与定位：
 *  - 用户提供的参考页面 https://lotto.sina.cn/viewlt/trend?lottoType=ssq&actionType=chzs&type=50
 *    实测（2026-12-23）返回 HTML，其中有一段 display:none 的 SEO 文本，内嵌近 100 期开奖结果：
 *    <div class="issue"><span class="issue-no">期号</span><span class="time">开奖时间</span>
 *      <span class="red-ball">前区/数字</span>…<span class="blue-ball">后区</span></div>
 *  - 这是新浪页面的公开静态内容，不是官方开奖接口，也没有开放 API 承诺。
 *    本工具仅由用户在界面手动触发、个人本机低频抓取，用于补齐走势图所需的历史期数；
 *    **官方结果仍以中国福彩网 / 中国体彩网抓取为准**，新浪来源在 T_DRAW.SOURCE 明确标注，
 *    且不会覆盖已存在的官方源记录。
 *  - 不做后台定时抓取、不批量归档、不对外提供数据服务。
 */
import { GAMES } from '../../../shared/engine.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** 本工具彩种 → 新浪走势图 lottoType（实测页面内「基本走势」链接确认） */
export const SINA_TREND = {
  ssq:  { lottoType: 'ssq', name: '双色球基本走势图' },
  fc3d: { lottoType: '3d',  name: '福彩3D基本走势图' },
  dlt:  { lottoType: 'dlt', name: '大乐透综合走势图' },
  pl3:  { lottoType: 'p3',  name: '排列三基本走势图' }
};

export function sinaTrendUrl(gameCode) {
  const m = SINA_TREND[gameCode];
  return m ? `https://lotto.sina.cn/viewlt/trend?lottoType=${m.lottoType}&actionType=chzs&type=50` : null;
}

async function httpText(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': UA, Referer: 'https://lotto.sina.cn/', Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally { clearTimeout(timer); }
}

const spanVals = (block, cls) =>
  [...block.matchAll(new RegExp('<span class="' + cls + '">([^<]*)</span>', 'g'))].map(m => m[1].trim());

/** 解析页面 SEO 区块 → 统一开奖模型（近 100 期，最新在前） */
export function parseSinaHtml(gameCode, html) {
  const g = GAMES[gameCode];
  if (!g) throw new Error('未知彩种');
  const blocks = [...String(html).matchAll(/<div class="issue">([\s\S]*?)<\/div>/g)].map(m => m[1]);
  const out = [];
  for (const b of blocks) {
    const period = (b.match(/<span class="issue-no">([^<]*)<\/span>/) || [])[1]?.trim();
    const time = (b.match(/<span class="time">([^<]*)<\/span>/) || [])[1]?.trim();
    if (!period) continue;
    const front = spanVals(b, 'red-ball').map(Number).filter(Number.isInteger);
    const back = spanVals(b, 'blue-ball').map(Number).filter(Number.isInteger);
    out.push({
      gameCode, period,
      numbers: { front, back },
      drawDate: (time || '').slice(0, 10) || null,
      source: 'SINA(转载)',
      prizeAmounts: null
    });
  }
  return out;
}

/** 抓取近 count 期（页面固定内嵌 100 期，本地再截断） */
export async function fetchSinaHistory(gameCode, count = 50) {
  const url = sinaTrendUrl(gameCode);
  if (!url) throw new Error('该彩种未配置新浪走势图页面');
  const n = Math.max(1, Math.min(100, Number(count) || 50));
  const html = await httpText(url);
  const list = parseSinaHtml(gameCode, html);
  if (!list.length) throw new Error('新浪走势图页面未解析到开奖数据（页面结构可能已变更）');
  return list.slice(0, n);
}
