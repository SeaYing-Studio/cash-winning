import { randomUUID } from 'node:crypto';
import { query, execute } from './oracle.js';

const lower = row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
const rows = rs => rs.map(lower);

/** 号码数组 → 库里的 VARCHAR2 串（两位补零，空格分隔） */
const toStr = nums => (nums || []).map(n => String(n).padStart(2, '0')).join(' ');
/** 库里的串 → 号码数组 */
const toNums = s => String(s || '').trim().split(/\s+/).filter(Boolean).map(Number);
/** DATE → ISO 字符串 */
const toISO = d => d ? new Date(d).toISOString().replace('T', ' ').slice(0, 19) : null;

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
    prizeAmounts: r.prize_amounts, createdAt: toISO(r.created_at)
  }));
}

export async function getDraw(gameCode, period) {
  const rs = rows(await query('SELECT * FROM T_DRAW WHERE GAME_CODE=:g AND PERIOD=:p', { g: gameCode, p: period }));
  if (!rs.length) return null;
  const r = rs[0];
  return {
    id: r.id, gameCode: r.game_code, period: r.period,
    numbers: { front: toNums(r.numbers_front), back: toNums(r.numbers_back) },
    prizeAmounts: r.prize_amounts, createdAt: toISO(r.created_at)
  };
}

export async function upsertDraw(d) {
  const exist = await getDraw(d.gameCode, d.period);
  if (exist) {
    await execute(
      'UPDATE T_DRAW SET NUMBERS_FRONT=:front, NUMBERS_BACK=:back, PRIZE_AMOUNTS=:pa, CREATED_AT=SYSDATE WHERE GAME_CODE=:g AND PERIOD=:p',
      { front: toStr(d.numbers?.front), back: toStr(d.numbers?.back), pa: d.prizeAmounts || null, g: d.gameCode, p: d.period }
    );
  } else {
    await execute(
      'INSERT INTO T_DRAW (ID,GAME_CODE,PERIOD,NUMBERS_FRONT,NUMBERS_BACK,PRIZE_AMOUNTS,CREATED_AT) VALUES (:id,:g,:p,:front,:back,:pa,SYSDATE)',
      { id: d.id, g: d.gameCode, p: d.period, front: toStr(d.numbers?.front), back: toStr(d.numbers?.back), pa: d.prizeAmounts || null }
    );
  }
  return d;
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
  return {
    tickets: (data.tickets || []).length, draws: (data.draws || []).length,
    queries: (data.queries || []).length, scans: (data.scans || []).length
  };
}
