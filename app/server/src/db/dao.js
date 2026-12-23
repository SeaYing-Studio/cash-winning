import { randomUUID } from 'node:crypto';
import { query, execute } from './oracle.js';
import { DEFAULT_RULES, LUCKY_MIN, LUCKY_MAX } from '../../../shared/lucky.js';

const lower = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
const rows = rs => rs.map(lower);

/** 号码数组 → 库里的 VARCHAR2 串（两位补零，空格分隔） */
const toStr = nums => (nums || []).map(n => String(n).padStart(2, '0')).join(' ');
/** 库里的串 → 号码数组 */
const toNums = s => String(s || '').trim().split(/\s+/).filter(Boolean).map(Number);
/** DATE → "yyyy-mm-dd HH:MM:SS" 本机时间字符串
 *  Oracle DATE 无时区：本机实测 DBTIMEZONE=+00:00 / SESSIONTIMEZONE=+08:00，
 *  SYSDATE 为 UTC。用 toISOString() 会显示 UTC（比北京时间早 8 小时），
 *  故改用本地 getter，让留痕时间与用户系统时钟一致。 */
const pad2 = x => String(x).padStart(2, '0');
const toISO = d => {
  if (!d) return null;
  const t = new Date(d);
  return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}:${pad2(t.getSeconds())}`;
};

/** T_DRAW.NOTICE_JSON ↔ 结构化「中奖结果通报」；VARCHAR2(4000)，超长只保留文本摘要 */
const parseNotice = s => {
  if (!s) return null;
  try { const o = JSON.parse(String(s)); return o && typeof o === 'object' ? o : null; }
  catch { return null; }
};
const noticeToStr = n => {
  if (!n) return null;
  let s = JSON.stringify(n);
  if (s.length > 3800) s = JSON.stringify({ ...n, prizeLevels: (n.prizeLevels || []).slice(0, 6), note: String(n.note || '').slice(0, 200) });
  // 极端情况下再退到只留摘要字段，保证入库的始终是合法 JSON
  if (s.length > 3800) s = JSON.stringify({
    drawDate: n.drawDate || '', weekday: n.weekday || '', sales: n.sales || '', poolBalance: n.poolBalance || '',
    prizeLevels: [], note: String(n.note || '').slice(0, 200), noticeUrl: n.noticeUrl || '',
    noticeLabel: n.noticeLabel || '', source: n.source || ''
  });
  return s.slice(0, 3800);
};

/* ---------- T_TICKET 历次录入 ---------- */
export async function listTickets() {
  const rs = rows(await query('SELECT * FROM T_TICKET ORDER BY CREATED_AT DESC'));
  return rs.map(r => ({
    id: r.id, gameCode: r.game_code, period: r.period,
    numbers: { front: toNums(r.numbers_front), back: toNums(r.numbers_back) },
    amount: r.amount, inputType: r.input_type,
    barcodeRaw: r.barcode_raw, scanDecode: r.scan_decode, note: r.note,
    createdAt: toISO(r.created_at)
  }));
}

export async function insertTicket(t) {
  await execute(
    `INSERT INTO T_TICKET (ID,GAME_CODE,PERIOD,NUMBERS_FRONT,NUMBERS_BACK,AMOUNT,INPUT_TYPE,BARCODE_RAW,SCAN_DECODE,NOTE,CREATED_AT)
     VALUES (:id,:gameCode,:period,:front,:back,:amount,:inputType,:barcodeRaw,:scanDecode,:note,SYSDATE)`,
    {
      id: t.id, gameCode: t.gameCode, period: t.period,
      front: toStr(t.numbers?.front), back: toStr(t.numbers?.back),
      amount: t.amount ?? 0, inputType: t.inputType || '手动',
      barcodeRaw: t.barcodeRaw || null, scanDecode: t.scanDecode || null, note: t.note || null
    }
  );
  return t;
}

export async function deleteTicket(id) {
  await execute('DELETE FROM T_QUERY WHERE TICKET_ID = :id', { id });
  await execute('DELETE FROM T_TICKET WHERE ID = :id', { id });
}

/* ---------- T_DRAW 开奖结果 ---------- */
export async function listDraws() {
  const rs = rows(await query('SELECT * FROM T_DRAW ORDER BY CREATED_AT DESC'));
  return rs.map(r => ({
    id: r.id, gameCode: r.game_code, period: r.period,
    numbers: { front: toNums(r.numbers_front), back: toNums(r.numbers_back) },
    prizeAmounts: r.prize_amounts, createdAt: toISO(r.created_at),
    source: r.source || null, drawDate: r.draw_date || null, fetchedAt: toISO(r.fetched_at),
    notice: parseNotice(r.notice_json)
  }));
}

export async function getDraw(gameCode, period) {
  const rs = rows(await query('SELECT * FROM T_DRAW WHERE GAME_CODE=:g AND PERIOD=:p', { g: gameCode, p: period }));
  if (!rs.length) return null;
  const r = rs[0];
  return {
    id: r.id, gameCode: r.game_code, period: r.period,
    numbers: { front: toNums(r.numbers_front), back: toNums(r.numbers_back) },
    prizeAmounts: r.prize_amounts, createdAt: toISO(r.created_at),
    source: r.source || null, drawDate: r.draw_date || null, fetchedAt: toISO(r.fetched_at),
    notice: parseNotice(r.notice_json)
  };
}

/** 手工录入/编辑：不改 SOURCE 与 FETCHED_AT（保留抓取来源） */
export async function upsertDraw(d) {
  const exist = await getDraw(d.gameCode, d.period);
  if (exist) {
    await execute(
      'UPDATE T_DRAW SET NUMBERS_FRONT=:front, NUMBERS_BACK=:back, PRIZE_AMOUNTS=:pa, CREATED_AT=SYSDATE WHERE GAME_CODE=:g AND PERIOD=:p',
      { front: toStr(d.numbers?.front), back: toStr(d.numbers?.back), pa: d.prizeAmounts || null, g: d.gameCode, p: d.period }
    );
  } else {
    await execute(
      'INSERT INTO T_DRAW (ID,GAME_CODE,PERIOD,NUMBERS_FRONT,NUMBERS_BACK,PRIZE_AMOUNTS,SOURCE,NOTICE_JSON,CREATED_AT) VALUES (:id,:g,:p,:front,:back,:pa,:source,:noticeJson,SYSDATE)',
      { id: d.id, g: d.gameCode, p: d.period, front: toStr(d.numbers?.front), back: toStr(d.numbers?.back), pa: d.prizeAmounts || null, source: d.source || '手工录入', noticeJson: noticeToStr(d.notice) }
    );
  }
  return d;
}

/** 联网抓取入库：写入来源、官方开奖日期、抓取时间与该期中奖结果通报；同彩种同期覆盖为官方结果 */
export async function upsertFetchedDraw(d) {
  const exist = await getDraw(d.gameCode, d.period);
  const nj = noticeToStr(d.notice);
  if (exist) {
    // 第三方转载（新浪走势页）只补号码、不带通报：不覆盖已有的官方通报
    const noticeSet = nj ? 'NOTICE_JSON=:noticeJson, ' : '';
    const bind = {
      front: toStr(d.numbers?.front), back: toStr(d.numbers?.back), pa: d.prizeAmounts || null,
      source: d.source, drawDate: d.drawDate || null, g: d.gameCode, p: d.period
    };
    if (nj) bind.noticeJson = nj;
    await execute(
      `UPDATE T_DRAW SET NUMBERS_FRONT=:front, NUMBERS_BACK=:back, PRIZE_AMOUNTS=:pa,
       SOURCE=:source, DRAW_DATE=:drawDate, ${noticeSet}FETCHED_AT=SYSDATE, CREATED_AT=SYSDATE
       WHERE GAME_CODE=:g AND PERIOD=:p`, bind
    );
    return { ...d, id: exist.id };
  }
  const id = d.id || randomUUID().replace(/-/g, '');
  await execute(
    `INSERT INTO T_DRAW (ID,GAME_CODE,PERIOD,NUMBERS_FRONT,NUMBERS_BACK,PRIZE_AMOUNTS,SOURCE,DRAW_DATE,NOTICE_JSON,FETCHED_AT,CREATED_AT)
     VALUES (:id,:g,:p,:front,:back,:pa,:source,:drawDate,:noticeJson,SYSDATE,SYSDATE)`,
    {
      id, g: d.gameCode, p: d.period, front: toStr(d.numbers?.front), back: toStr(d.numbers?.back),
      pa: d.prizeAmounts || null, source: d.source, drawDate: d.drawDate || null, noticeJson: nj
    }
  );
  return { ...d, id };
}

export async function deleteDraw(id) {
  await execute('DELETE FROM T_DRAW WHERE ID = :id', { id });
}

/* ---------- T_QUERY 查询结果 ---------- */
export async function listQueries() {
  const rs = rows(await query('SELECT * FROM T_QUERY ORDER BY QUERIED_AT DESC'));
  return rs.map(r => ({
    id: r.id, ticketId: r.ticket_id, gameCode: r.game_code, period: r.period,
    drawNumbers: { front: toNums(r.draw_front), back: toNums(r.draw_back) },
    hit: r.hit_detail, level: r.prize_level, prize: r.prize_amount,
    queriedAt: toISO(r.queried_at)
  }));
}

export async function insertQuery(q) {
  await execute(
    `INSERT INTO T_QUERY (ID,TICKET_ID,GAME_CODE,PERIOD,DRAW_FRONT,DRAW_BACK,HIT_DETAIL,PRIZE_LEVEL,PRIZE_AMOUNT,QUERIED_AT)
     VALUES (:id,:ticketId,:gameCode,:period,:drawFront,:drawBack,:hitDetail,:prizeLevel,:prizeAmount,SYSDATE)`,
    {
      id: q.id, ticketId: q.ticketId, gameCode: q.gameCode, period: q.period,
      drawFront: toStr(q.drawNumbers?.front), drawBack: toStr(q.drawNumbers?.back),
      hitDetail: q.hit, prizeLevel: q.level, prizeAmount: String(q.prize ?? 0)
    }
  );
  return q;
}

/* ---------- T_SCAN 扫码记录 ---------- */
export async function listScans() {
  const rs = rows(await query('SELECT * FROM T_SCAN ORDER BY SCANNED_AT DESC'));
  return rs.map(r => ({
    id: r.id, rawCode: r.raw_code, codeType: r.code_type,
    decodedType: r.decoded_type, decodedText: r.decoded_text,
    ticketId: r.ticket_id, scannedAt: toISO(r.scanned_at)
  }));
}

export async function insertScan(s) {
  await execute(
    `INSERT INTO T_SCAN (ID,RAW_CODE,CODE_TYPE,DECODED_TYPE,DECODED_TEXT,TICKET_ID,SCANNED_AT)
     VALUES (:id,:rawCode,:codeType,:decodedType,:decodedText,:ticketId,SYSDATE)`,
    {
      id: s.id, rawCode: s.rawCode, codeType: s.codeType, decodedType: s.decodedType,
      decodedText: s.decodedText, ticketId: s.ticketId || null
    }
  );
  return s;
}

/* ---------- T_RULE 奖级规则 ---------- */
export async function listRules() {
  const rs = rows(await query('SELECT * FROM T_RULE ORDER BY GAME_CODE, SORT_NO'));
  return rs.map(r => ({
    gameCode: r.game_code, levelName: r.level_name,
    conditionExpr: r.condition_expr, fixedAmount: r.fixed_amount, sortNo: r.sort_no
  }));
}

/* ---------- 备份：清空与导入（设置与备份页用） ---------- */
export async function clearAll() {
  // 顺序：先删子表再删主表，避免外键/残留
  await execute('DELETE FROM T_QUERY');
  await execute('DELETE FROM T_SCAN');
  await execute('DELETE FROM T_TICKET');
  await execute('DELETE FROM T_DRAW');
  await execute('DELETE FROM T_FETCH_LOG');
  await execute('DELETE FROM T_LUCKY_GEN');
  await execute('DELETE FROM T_LUCKY');
  await execute('DELETE FROM T_LUCKY_RULE');
}

export async function importData(data) {
  if (!data || typeof data !== 'object') throw new Error('备份格式不正确');
  for (const k of ['tickets', 'draws', 'queries', 'scans']) {
    if (data[k] && !Array.isArray(data[k])) throw new Error(k + ' 应为数组');
  }
  const uid = () => randomUUID().replace(/-/g, '');
  await clearAll();
  for (const t of data.tickets || []) await insertTicket({ ...t, id: t.id || uid() });
  for (const d of data.draws || []) await upsertDraw({ ...d, id: d.id || uid() });
  for (const q of data.queries || []) await insertQuery({ ...q, id: q.id || uid() });
  for (const s of data.scans || []) await insertScan({ ...s, id: s.id || uid() });
  // 旧备份可能含 0 或 >40 的数字，超出新范围则跳过而非让整份备份导入失败
  for (const l of data.lucky || []) {
    const n = Number(l.val);
    if (Number.isInteger(n) && n >= LUCKY_MIN && n <= LUCKY_MAX) await insertLucky(n, l.note, l.id);
  }
  if (Array.isArray(data.luckyRules) && data.luckyRules.length) await saveLuckyRules(data.luckyRules);
  return {
    tickets: (data.tickets || []).length, draws: (data.draws || []).length,
    queries: (data.queries || []).length, scans: (data.scans || []).length,
    lucky: (data.lucky || []).length
  };
}

/* ---------- 联网抓取：结构自愈 + 日志 ---------- */
/** 幂等：已执行过 03_upgrade_fetch.sql 则什么都不做，方便换机器直接跑 */
export async function ensureFetchSchema() {
  const cols = rows(await query("SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME='T_DRAW'"));
  const has = new Set(cols.map(c => String(c.column_name || c.COLUMN_NAME).toUpperCase()));
  const alters = [
    ['SOURCE', 'ALTER TABLE T_DRAW ADD (SOURCE VARCHAR2(40))'],
    ['DRAW_DATE', 'ALTER TABLE T_DRAW ADD (DRAW_DATE VARCHAR2(20))'],
    ['FETCHED_AT', 'ALTER TABLE T_DRAW ADD (FETCHED_AT DATE)'],
    ['NOTICE_JSON', 'ALTER TABLE T_DRAW ADD (NOTICE_JSON VARCHAR2(4000))']
  ];
  for (const [name, sql] of alters) if (!has.has(name)) await execute(sql);

  const tabs = rows(await query('SELECT TABLE_NAME FROM USER_TABLES'));
  if (!tabs.some(t => String(t.table_name || t.TABLE_NAME).toUpperCase() === 'T_FETCH_LOG')) {
    await execute(`CREATE TABLE T_FETCH_LOG (
      ID VARCHAR2(32) PRIMARY KEY, GAME_CODE VARCHAR2(20) NOT NULL, PERIOD VARCHAR2(20),
      SOURCE VARCHAR2(40), ACTION VARCHAR2(30), STATUS VARCHAR2(20), MESSAGE VARCHAR2(500),
      COUNT_NO NUMBER(6), ELAPSED_MS NUMBER(10), CREATED_AT DATE DEFAULT SYSDATE NOT NULL)`);
    await execute('CREATE INDEX IDX_FETCH_LOG_TIME ON T_FETCH_LOG(CREATED_AT DESC)');
  }
  await ensureLuckySchema();
}

/** 幂等：基本走势图 / 幸运号码所需三张表，换机器直接启动即可自愈 */
export async function ensureLuckySchema() {
  const tabs = rows(await query('SELECT TABLE_NAME FROM USER_TABLES'));
  const has = n => tabs.some(t => String(t.table_name || t.TABLE_NAME).toUpperCase() === n);
  if (!has('T_LUCKY')) {
    await execute(`CREATE TABLE T_LUCKY (
      ID VARCHAR2(32) PRIMARY KEY, VAL NUMBER(4) NOT NULL, NOTE VARCHAR2(200), CREATED_AT DATE DEFAULT SYSDATE NOT NULL)`);
    await execute('CREATE INDEX IDX_LUCKY_VAL ON T_LUCKY(VAL)');
  }
  if (!has('T_LUCKY_RULE')) {
    await execute(`CREATE TABLE T_LUCKY_RULE (
      ID VARCHAR2(32) PRIMARY KEY, RULE_KEY VARCHAR2(30) NOT NULL, NAME VARCHAR2(60) NOT NULL,
      RULE_TYPE VARCHAR2(10) NOT NULL, RULE_VALUE VARCHAR2(60), WEIGHT NUMBER(4,1) DEFAULT 1,
      ENABLED NUMBER(1) DEFAULT 1, SORT_NO NUMBER(4), CREATED_AT DATE DEFAULT SYSDATE)`);
  }
  if (!has('T_LUCKY_GEN')) {
    await execute(`CREATE TABLE T_LUCKY_GEN (
      ID VARCHAR2(32) PRIMARY KEY, GAME_CODE VARCHAR2(20) NOT NULL, PERIOD VARCHAR2(20),
      COUNT_NO NUMBER(4), FACTORS VARCHAR2(500), GROUPS_JSON VARCHAR2(2000),
      SEED NUMBER(12), CREATED_AT DATE DEFAULT SYSDATE NOT NULL)`);
    await execute('CREATE INDEX IDX_LUCKY_GEN_TIME ON T_LUCKY_GEN(CREATED_AT DESC)');
  }
  await migrateLuckyRules();
}

/** V0.7 幂等迁移：倍数取整、「纪念日尾数」→「本次种子数」，并补齐 seed 项 */
async function migrateLuckyRules() {
  await execute('UPDATE T_LUCKY_RULE SET WEIGHT=ROUND(WEIGHT) WHERE WEIGHT <> ROUND(WEIGHT)');
  await execute("UPDATE T_LUCKY_RULE SET RULE_KEY='seed', NAME='本次种子数' WHERE NAME='纪念日尾数'");
  const total = rows(await query('SELECT COUNT(*) AS C FROM T_LUCKY_RULE'))[0]?.c || 0;
  if (!Number(total)) return;   // 空表由 listLuckyRules 返回内置默认规则
  const seed = rows(await query("SELECT COUNT(*) AS C FROM T_LUCKY_RULE WHERE RULE_KEY='seed'"))[0]?.c || 0;
  if (!Number(seed)) {
    await execute(`INSERT INTO T_LUCKY_RULE (ID,RULE_KEY,NAME,RULE_TYPE,RULE_VALUE,WEIGHT,ENABLED,SORT_NO,CREATED_AT)
      VALUES (RAWTOHEX(SYS_GUID()),'seed','本次种子数','manual','1',1,1,99,SYSDATE)`);
  }
}

export async function insertFetchLog(l) {
  await execute(
    `INSERT INTO T_FETCH_LOG (ID,GAME_CODE,PERIOD,SOURCE,ACTION,STATUS,MESSAGE,COUNT_NO,ELAPSED_MS,CREATED_AT)
     VALUES (:id,:gameCode,:period,:source,:action,:status,:message,:countNo,:elapsedMs,SYSDATE)`,
    {
      id: l.id || randomUUID().replace(/-/g, ''),
      gameCode: l.gameCode || 'ALL', period: l.period || null, source: l.source || null,
      action: l.action || 'period', status: l.status || 'success',
      message: String(l.message || '').slice(0, 480) || null,
      countNo: l.countNo || 0, elapsedMs: l.elapsedMs || 0
    }
  );
}

export async function listFetchLogs(limit = 50) {
  const n = Math.max(1, Math.min(200, Number(limit) || 50));
  const rs = rows(await query(
    `SELECT * FROM (SELECT * FROM T_FETCH_LOG ORDER BY CREATED_AT DESC, ID DESC) WHERE ROWNUM <= :n`, { n }
  ));
  return rs.map(r => ({
    id: r.id, gameCode: r.game_code, period: r.period, source: r.source,
    action: r.action, status: r.status, message: r.message,
    countNo: r.count_no, elapsedMs: r.elapsed_ms, createdAt: toISO(r.created_at)
  }));
}

/* ---------- T_LUCKY / T_LUCKY_RULE / T_LUCKY_GEN 幸运号码 ---------- */
export async function listLucky() {
  const rs = rows(await query('SELECT * FROM T_LUCKY ORDER BY VAL, CREATED_AT'));
  return rs.map(r => ({ id: r.id, val: Number(r.val), note: r.note, createdAt: toISO(r.created_at) }));
}
export async function insertLucky(val, note = null, id = null) {
  const num = Number(val);
  if (!Number.isInteger(num) || num < LUCKY_MIN || num > LUCKY_MAX) throw new Error(`幸运数字应为 ${LUCKY_MIN}–${LUCKY_MAX} 的整数`);
  const dup = rows(await query('SELECT ID, VAL, NOTE FROM T_LUCKY WHERE VAL=:val', { val: num }));
  if (dup.length) return { id: dup[0].id, val: num, note: dup[0].note };  // 幂等：同一数字只入库一次
  const key = id || randomUUID().replace(/-/g, '');
  await execute('INSERT INTO T_LUCKY (ID,VAL,NOTE,CREATED_AT) VALUES (:id,:val,:note,SYSDATE)',
    { id: key, val: num, note: note || null });
  return { id: key, val: num, note: note || null };
}
export async function deleteLucky(id) { await execute('DELETE FROM T_LUCKY WHERE ID=:id', { id }); }

/** 规则表为空时返回内置默认规则（首次使用无需预置数据） */
export async function listLuckyRules() {
  const rs = rows(await query('SELECT * FROM T_LUCKY_RULE ORDER BY SORT_NO, CREATED_AT'));
  if (!rs.length) return DEFAULT_RULES.map((r, i) => ({ ...r, id: 'builtin-' + i, sortNo: i }));
  return rs.map(r => ({
    id: r.id, key: r.rule_key, name: r.name, type: r.rule_type,
    value: r.rule_value == null ? '' : String(r.rule_value),
    weight: Number(r.weight), enabled: Number(r.enabled) === 1, sortNo: r.sort_no
  }));
}
/** 整组覆盖保存（前端可自定义增删、启停、整数倍数） */
export async function saveLuckyRules(rules) {
  if (!Array.isArray(rules)) throw new Error('规则应为数组');
  const list = rules.slice(0, 30).map((r, i) => ({
    id: randomUUID().replace(/-/g, ''),
    key: String(r.key || 'custom' + i).slice(0, 30),
    name: String(r.name || '自定义规则').slice(0, 60),
    type: r.type === 'auto' ? 'auto' : 'manual',
    value: String(r.value == null ? '' : r.value).slice(0, 60),
    weight: Math.max(0, Math.min(10, Math.round(Number(r.weight) || 0))),
    enabled: r.enabled === false ? 0 : 1,
    sortNo: i
  }));
  await execute('DELETE FROM T_LUCKY_RULE');
  for (const r of list) {
    await execute(
      `INSERT INTO T_LUCKY_RULE (ID,RULE_KEY,NAME,RULE_TYPE,RULE_VALUE,WEIGHT,ENABLED,SORT_NO,CREATED_AT)
       VALUES (:id,:key,:name,:type,:value,:weight,:enabled,:sortNo,SYSDATE)`, r
    );
  }
  return listLuckyRules();
}

export async function insertLuckyGen(g) {
  const id = g.id || randomUUID().replace(/-/g, '');
  await execute(
    `INSERT INTO T_LUCKY_GEN (ID,GAME_CODE,PERIOD,COUNT_NO,FACTORS,GROUPS_JSON,SEED,CREATED_AT)
     VALUES (:id,:gameCode,:period,:countNo,:factors,:groupsJson,:seed,SYSDATE)`,
    {
      id, gameCode: g.gameCode, period: g.period || null, countNo: g.countNo || 0,
      factors: String(g.factors || '').slice(0, 480), groupsJson: String(g.groupsJson || '').slice(0, 1900), seed: g.seed || 0
    }
  );
  return id;
}
export async function listLuckyGens(limit = 20) {
  const n = Math.max(1, Math.min(100, Number(limit) || 20));
  const rs = rows(await query('SELECT * FROM (SELECT * FROM T_LUCKY_GEN ORDER BY CREATED_AT DESC, ID DESC) WHERE ROWNUM <= :n', { n }));
  return rs.map(r => ({
    id: r.id, gameCode: r.game_code, period: r.period, countNo: r.count_no,
    factors: r.factors, groupsJson: r.groups_json, seed: r.seed, createdAt: toISO(r.created_at)
  }));
}
