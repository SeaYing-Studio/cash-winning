import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { match, decodeCode, periodsForMonth, GAMES } from '../../../shared/engine.js';
import { buildTrend, generateLucky } from '../../../shared/lucky.js';
import * as dao from '../db/dao.js';
import { sourceMeta, fetchPeriod, fetchRecent, checkSources, fetchLogs, fetchSinaHistory } from '../fetch/service.js';

const router = Router();
const ok = (res, data) => res.json({ ok: true, data });
const fail = (res, e) => { console.error('[api]', e); res.status(500).json({ ok: false, error: e.message }); };

/* 元数据 */
router.get('/meta', (req, res) => ok(res, { games: GAMES }));

router.get('/periods', (req, res) => {
  const { game, year, month } = req.query;
  const y = Number(year) || new Date().getFullYear();
  const m = Number(month) - 1;
  if (!game || isNaN(m) || m < 0 || m > 11) return fail(res, new Error('参数错误：需要 game/year/month'));
  ok(res, { periods: periodsForMonth(game, y, m) });
});

/* 历次录入 */
router.get('/tickets', async (req, res) => {
  try { ok(res, await dao.listTickets()); } catch (e) { fail(res, e); }
});
router.post('/tickets', async (req, res) => {
  try {
    const t = { ...req.body, id: randomUUID().replace(/-/g, '') };
    ok(res, await dao.insertTicket(t));
  } catch (e) { fail(res, e); }
});
router.delete('/tickets/:id', async (req, res) => {
  try { await dao.deleteTicket(req.params.id); ok(res, { deleted: true }); } catch (e) { fail(res, e); }
});

/* 开奖数据 */
router.get('/draws', async (req, res) => {
  try { ok(res, await dao.listDraws()); } catch (e) { fail(res, e); }
});
router.get('/draws/:game/:period', async (req, res) => {
  try { ok(res, await dao.getDraw(req.params.game, req.params.period)); } catch (e) { fail(res, e); }
});
router.post('/draws', async (req, res) => {
  try {
    const d = { ...req.body, id: req.body.id || randomUUID().replace(/-/g, '') };
    ok(res, await dao.upsertDraw(d));
  } catch (e) { fail(res, e); }
});
router.delete('/draws/:id', async (req, res) => {
  try { await dao.deleteDraw(req.params.id); ok(res, { deleted: true }); } catch (e) { fail(res, e); }
});

/* 查询匹配：核心链路。period 可选——录入的号码只是常用的一组数据，可与任意一期比对 */
router.post('/query', async (req, res) => {
  try {
    const { ticketId } = req.body;
    const tickets = await dao.listTickets();
    const ticket = tickets.find(t => t.id === ticketId);
    if (!ticket) return fail(res, new Error('找不到这张票'));
    const period = String(req.body.period || ticket.period).trim();
    const draw = await dao.getDraw(ticket.gameCode, period);
    if (!draw) return ok(res, { matched: false, message: '所选期号尚无开奖数据' });
    const m = match(ticket, draw);
    const q = {
      id: randomUUID().replace(/-/g, ''), ticketId: ticket.id,
      gameCode: ticket.gameCode, period,
      drawNumbers: draw.numbers, hit: m.hit, level: m.level, prize: m.prize
    };
    await dao.insertQuery(q);
    ok(res, { matched: true, result: { ...q, hitF: m.hitF, hitB: m.hitB }, ticket, draw });
  } catch (e) { fail(res, e); }
});

/* 仅试算，不留痕（录入页即时预览用） */
router.post('/preview', async (req, res) => {
  try {
    const { gameCode, period, numbers } = req.body;
    const draw = await dao.getDraw(gameCode, period);
    if (!draw) return ok(res, { matched: false });
    const m = match({ gameCode, numbers }, draw);
    ok(res, { matched: true, result: { ...m, drawNumbers: draw.numbers } });
  } catch (e) { fail(res, e); }
});

router.get('/queries', async (req, res) => {
  try { ok(res, await dao.listQueries()); } catch (e) { fail(res, e); }
});

/* 扫码解码 */
router.post('/decode', (req, res) => {
  try { ok(res, decodeCode(req.body.raw)); } catch (e) { fail(res, e); }
});
router.get('/scans', async (req, res) => {
  try { ok(res, await dao.listScans()); } catch (e) { fail(res, e); }
});
router.post('/scans', async (req, res) => {
  try {
    const s = { ...req.body, id: randomUUID().replace(/-/g, '') };
    ok(res, await dao.insertScan(s));
  } catch (e) { fail(res, e); }
});

/* 统计 */
router.get('/stats', async (req, res) => {
  try {
    const [tickets, queries] = await Promise.all([dao.listTickets(), dao.listQueries()]);
    const amount = tickets.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const wins = queries.filter(q => q.level && q.level !== '未中奖').length;
    const cash = queries.reduce((s, q) => s + (typeof q.prize === 'number' ? q.prize : 0), 0);
    const byGame = {};
    tickets.forEach(t => { byGame[t.gameCode] = (byGame[t.gameCode] || 0) + 1; });
    ok(res, { tickets: tickets.length, amount, wins, cash, byGame, queries: queries.length });
  } catch (e) { fail(res, e); }
});

router.get('/rules', async (req, res) => {
  try { ok(res, await dao.listRules()); } catch (e) { fail(res, e); }
});

/* 设置与备份：导入会替换全部数据，前端需二次确认 */
router.post('/import', async (req, res) => {
  try { ok(res, await dao.importData(req.body)); } catch (e) { fail(res, e); }
});
router.post('/clear', async (req, res) => {
  try { await dao.clearAll(); ok(res, { cleared: true }); } catch (e) { fail(res, e); }
});

/* ---------- 联网抓取：官方开奖结果 ---------- */
router.get('/fetch/sources', (req, res) => ok(res, sourceMeta()));
router.post('/fetch/check', async (req, res) => {
  try { ok(res, { results: await checkSources() }); } catch (e) { fail(res, e); }
});
router.post('/fetch/period', async (req, res) => {
  try { ok(res, await fetchPeriod(req.body?.gameCode, req.body?.period)); } catch (e) { fail(res, e); }
});
router.post('/fetch/recent', async (req, res) => {
  try { ok(res, await fetchRecent(req.body?.gameCode, req.body?.count)); } catch (e) { fail(res, e); }
});
router.get('/fetch/logs', async (req, res) => {
  try { ok(res, { logs: await fetchLogs(req.query.limit) }); } catch (e) { fail(res, e); }
});
router.post('/fetch/sina', async (req, res) => {
  try { ok(res, await fetchSinaHistory(req.body?.gameCode, req.body?.count)); } catch (e) { fail(res, e); }
});

/* ---------- 基本走势图（本机开奖数据计算，不直连第三方） ---------- */
router.get('/trend', async (req, res) => {
  try {
    ok(res, buildTrend({ gameCode: req.query.game || 'ssq', draws: await dao.listDraws(), limit: Number(req.query.limit) || 30 }));
  } catch (e) { fail(res, e); }
});

/* ---------- 我的幸运号码 ---------- */
router.get('/lucky', async (req, res) => {
  try {
    ok(res, {
      numbers: await dao.listLucky(), rules: await dao.listLuckyRules(),
      gens: await dao.listLuckyGens(Number(req.query.limit) || 10)
    });
  } catch (e) { fail(res, e); }
});
router.post('/lucky/numbers', async (req, res) => {
  try { ok(res, { item: await dao.insertLucky(req.body?.val, req.body?.note) }); } catch (e) { fail(res, e); }
});
router.delete('/lucky/numbers/:id', async (req, res) => {
  try { await dao.deleteLucky(req.params.id); ok(res, { deleted: true }); } catch (e) { fail(res, e); }
});
router.post('/lucky/rules', async (req, res) => {
  try { ok(res, { rules: await dao.saveLuckyRules(req.body?.rules) }); } catch (e) { fail(res, e); }
});
router.post('/lucky/generate', async (req, res) => {
  try {
    const { gameCode, period, count } = req.body || {};
    const [numbers, rules] = await Promise.all([dao.listLucky(), dao.listLuckyRules()]);
    const result = generateLucky({ gameCode, period, count, luckyNumbers: numbers.map(x => x.val), rules });
    await dao.insertLuckyGen({
      gameCode, period, countNo: result.groups.length,
      factors: result.factors.text, seed: result.seed,
      groupsJson: JSON.stringify(result.groups.map(g => ({ front: g.front, back: g.back })))
    });
    ok(res, result);
  } catch (e) { fail(res, e); }
});
router.get('/lucky/gens', async (req, res) => {
  try { ok(res, { gens: await dao.listLuckyGens(req.query.limit) }); } catch (e) { fail(res, e); }
});

export default router;
