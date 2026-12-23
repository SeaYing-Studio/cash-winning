/**
 * 共享规则引擎 —— 前后端同源
 * 从 prototype/js/engine.js 抽取，纯计算逻辑，无 DOM / 无存储依赖。
 * 后端 Node 与前端 Vue 均 import 此文件，规则只维护一份。
 */

export const GAMES = {
  ssq: { name: '双色球', front: { label: '红球', n: 6, min: 1, max: 33, cls: 'red' }, back: { label: '蓝球', n: 1, min: 1, max: 16, cls: 'blue' },
    levels: [
      { name: '一等奖', c: '6+1', amt: '浮动' },
      { name: '二等奖', c: '6+0', amt: '浮动' },
      { name: '三等奖', c: '5+1', amt: 3000 },
      { name: '四等奖', c: '5+0 / 4+1', amt: 200 },
      { name: '五等奖', c: '4+0 / 3+1', amt: 10 },
      { name: '六等奖', c: '2+1 / 1+1 / 0+1', amt: 5 }
    ] },
  dlt: { name: '超级大乐透', front: { label: '前区', n: 5, min: 1, max: 35, cls: 'red' }, back: { label: '后区', n: 2, min: 1, max: 12, cls: 'blue' },
    levels: [
      { name: '一等奖', c: '5+2', amt: '浮动' },
      { name: '二等奖', c: '5+1', amt: '浮动' },
      { name: '三等奖', c: '5+0', amt: 10000 },
      { name: '四等奖', c: '4+2', amt: 3000 },
      { name: '五等奖', c: '4+1', amt: 150 },
      { name: '六等奖', c: '3+2', amt: 100 },
      { name: '七等奖', c: '4+0', amt: 100 },
      { name: '八等奖', c: '3+1 / 2+2', amt: 15 },
      { name: '九等奖', c: '3+0 / 2+1 / 1+2 / 0+2', amt: 5 }
    ] },
  fc3d: { name: '福彩3D', front: { label: '号码', n: 3, min: 0, max: 9, cls: 'digit' }, back: null,
    levels: [{ name: '直选', c: '位置全对', amt: 1040 }, { name: '组选三', c: '两位相同', amt: 346 }, { name: '组选六', c: '三位不同', amt: 173 }] },
  pl3: { name: '排列三', front: { label: '号码', n: 3, min: 0, max: 9, cls: 'digit' }, back: null,
    levels: [{ name: '直选', c: '位置全对', amt: 1040 }, { name: '组选三', c: '两位相同', amt: 346 }, { name: '组选六', c: '三位不同', amt: 173 }] }
};

/** 命中组合 → 奖级映射（顺序敏感：先匹配到即返回） */
export const CONDITIONS = {
  ssq: [['6+1', 6, 1, '一等奖', '浮动'], ['6+0', 6, 0, '二等奖', '浮动'], ['5+1', 5, 1, '三等奖', 3000], ['5+0', 5, 0, '四等奖', 200], ['4+1', 4, 1, '四等奖', 200], ['4+0', 4, 0, '五等奖', 10], ['3+1', 3, 1, '五等奖', 10], ['2+1', 2, 1, '六等奖', 5], ['1+1', 1, 1, '六等奖', 5], ['0+1', 0, 1, '六等奖', 5]],
  dlt: [['5+2', 5, 2, '一等奖', '浮动'], ['5+1', 5, 1, '二等奖', '浮动'], ['5+0', 5, 0, '三等奖', 10000], ['4+2', 4, 2, '四等奖', 3000], ['4+1', 4, 1, '五等奖', 150], ['3+2', 3, 2, '六等奖', 100], ['4+0', 4, 0, '七等奖', 100], ['3+1', 3, 1, '八等奖', 15], ['2+2', 2, 2, '八等奖', 15], ['3+0', 3, 0, '九等奖', 5], ['2+1', 2, 1, '九等奖', 5], ['1+2', 1, 2, '九等奖', 5], ['0+2', 0, 2, '九等奖', 5]]
};

/**
 * 匹配中奖结果
 * @param {{gameCode:string,numbers:{front:number[],back:number[]}}} ticket
 * @param {{numbers:{front:number[],back:number[]}}} draw
 * @returns {{hit:string,level:string,prize:number|string,hitF:boolean[],hitB:boolean[]}}
 */
export function match(ticket, draw) {
  const g = GAMES[ticket.gameCode];
  if (!g) return { hit: '未知彩种', level: '未中奖', prize: 0, hitF: [], hitB: [] };
  const f = ticket.numbers.front || [], b = ticket.numbers.back || [];
  const df = draw.numbers.front || [], db = draw.numbers.back || [];

  if (ticket.gameCode === 'fc3d' || ticket.gameCode === 'pl3') {
    let hit = '', lv = '', prize = 0;
    if (f.length === 3 && f.every((x, i) => x === df[i])) {
      hit = '位置全对'; lv = '直选'; prize = 1040;
    } else {
      const a = [...f].sort((x, y) => x - y).join(',');
      const c = [...df].sort((x, y) => x - y).join(',');
      if (a === c) {
        const uniq = new Set(f).size;
        if (uniq === 2) { hit = '两位相同·集合匹配'; lv = '组选三'; prize = 346; }
        else if (uniq === 3) { hit = '三位不同·集合匹配'; lv = '组选六'; prize = 173; }
        else hit = '未中奖';
      } else hit = '未中奖';
    }
    return { hit, level: lv || '未中奖', prize, hitF: f.map((x, i) => x === df[i]), hitB: [] };
  }

  const fh = f.filter(x => df.includes(x)).length;
  const bh = b.filter(x => db.includes(x)).length;
  let lv = '未中奖', prize = 0;
  for (const [, nf, nb, name, amt] of (CONDITIONS[ticket.gameCode] || [])) {
    if (fh === nf && bh === nb) { lv = name; prize = amt; break; }
  }
  return {
    hit: `${g.front.label} ${fh}/${g.front.n} · ${g.back.label} ${bh}/${g.back.n}`,
    level: lv, prize,
    hitF: f.map(x => df.includes(x)),
    hitB: b.map(x => db.includes(x))
  };
}

export function fmtNums(nums) {
  return (nums || []).map(n => String(n).padStart(2, '0')).join(' ');
}

/** 展示态奖金文本：浮动奖不给具体金额 */
export function prizeText(prize) {
  if (prize === '浮动') return '浮动';
  if (!prize || prize === 0) return '0';
  return '¥' + prize;
}

/**
 * 扫码解码：解出码串并判别类型。
 * 官方未公开编码规范，解码结果只能是票号/序列号/特征码，不是投注号码。
 */
export function decodeCode(raw) {
  const code = String(raw || '').trim();
  if (!code) return { ok: false, msg: '码串为空' };
  let codeType = '未识别', decodedType = '未识别', note = '';
  if (/^[0-9]{40,}$/.test(code)) {
    codeType = '数字长码'; decodedType = '彩票序列号'; note = '体彩二代票序列号特征（长度≥40位数字）';
  } else if (/^[0-9]{18,30}$/.test(code)) {
    codeType = '数字中码'; decodedType = '票号/流水号'; note = '疑似特征码或票号';
  } else if (/^[A-Za-z]{2}\d{15,}$/.test(code)) {
    codeType = '字母+数字'; decodedType = '特征码'; note = '疑似福彩特征码（字母前缀+数字）';
  } else if (/^0[0-9]{13,17}$/.test(code)) {
    codeType = 'GS1/EAN'; decodedType = '物流码'; note = '疑似物流条码，非投注信息';
  } else if (/^[0-9]{8,17}$/.test(code)) {
    codeType = '数字短码'; decodedType = '票号/流水号'; note = '疑似票号或流水号';
  } else if (/[A-Za-z]/.test(code) && /[0-9]/.test(code)) {
    codeType = '混合码'; note = '编码规则未公开，无法判别类型';
  } else {
    note = '编码规则未公开，无法判别类型';
  }
  return { ok: true, code, codeType, decodedType, note, rawLength: code.length };
}

/** 期号推算：按彩种开奖周期生成某月内的期号（推算值，仅供参考）。
 *  期号格式对齐官方：ssq/fc3d 为 4 位年份+3 位期序（2026145），
 *  dlt/pl3 为 2 位年份+3 位期序（26146 / 26342），均为官网接口实测格式。 */
/** 按开奖日推算任意日期区间内的期号（推算值，非官方真实期号）。
 *  from/to 为 Date；用于「本周期号」快捷条与「月份→期号」二级联动。 */
export function periodsInRange(gameCode, from, to) {
  const rules = {
    ssq: { days: [2, 4, 0], fmt: 'full' },
    dlt: { days: [1, 3, 6], fmt: 'short' },
    fc3d: { days: [0, 1, 2, 3, 4, 5, 6], fmt: 'full' },
    pl3: { days: [0, 1, 2, 3, 4, 5, 6], fmt: 'short' }
  };
  const rule = rules[gameCode] || rules.ssq;
  const y = from.getFullYear();
  let seq = 0;
  const d0 = new Date(y, 0, 1);
  while (d0 < from) { if (rule.days.includes(d0.getDay())) seq++; d0.setDate(d0.getDate() + 1); }
  const out = [];
  const d = new Date(from);
  while (d <= to) {
    if (rule.days.includes(d.getDay())) {
      seq++;
      const n = String(seq).padStart(3, '0');
      out.push(rule.fmt === 'short' ? String(d.getFullYear()).slice(2) + n : String(d.getFullYear()) + n);
    }
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function periodsForMonth(gameCode, year, month) {
  const rules = {
    ssq: { days: [2, 4, 0], fmt: 'full' },
    dlt: { days: [1, 3, 6], fmt: 'short' },
    fc3d: { days: [0, 1, 2, 3, 4, 5, 6], fmt: 'full' },
    pl3: { days: [0, 1, 2, 3, 4, 5, 6], fmt: 'short' }
  };
  const rule = rules[gameCode] || rules.ssq;
  let seq = 0;
  const d0 = new Date(year, 0, 1);
  const before = new Date(year, month, 1);
  while (d0 < before) {
    if (rule.days.includes(d0.getDay())) seq++;
    d0.setDate(d0.getDate() + 1);
  }
  const out = [];
  const d = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  while (d <= end) {
    if (rule.days.includes(d.getDay())) {
      seq++;
      const n = String(seq).padStart(3, '0');
      out.push(rule.fmt === 'short' ? String(year).slice(2) + n : String(year) + n);
    }
    d.setDate(d.getDate() + 1);
  }
  return out;
}
