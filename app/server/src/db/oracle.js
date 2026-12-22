import oracledb from 'oracledb';
import { config } from '../config.js';

let pool = null;

/**
 * 初始化 64 位 Instant Client —— 仅本进程生效。
 * 关键：libDir 指向隔离目录，不依赖系统 PATH / ORACLE_HOME。
 */
export async function initOracle() {
  if (config.oracle.libDir) {
    try {
      oracledb.initOracleClient({ libDir: config.oracle.libDir });
      console.log('[oracle] thick 模式已初始化，libDir =', config.oracle.libDir);
    } catch (e) {
      // ORA-25000 表示已初始化过（重复调用），可忽略；其余为真实错误
      if (!/ORA-25000|already initialized/i.test(e.message)) throw e;
    }
  }
  pool = await oracledb.createPool({
    user: config.oracle.user,
    password: config.oracle.password,
    connectString: config.oracle.connectString,
    poolMin: config.oracle.poolMin,
    poolMax: config.oracle.poolMax,
    poolIncrement: config.oracle.poolIncrement
  });
  console.log('[oracle] 连接池已建立:', config.oracle.user + '@' + config.oracle.connectString);
  return pool;
}

export async function getConnection() {
  if (!pool) throw new Error('Oracle 连接池尚未初始化');
  return pool.getConnection();
}

export async function closePool() {
  if (pool) { await pool.close(); pool = null; }
}

/** 统一执行查询：返回对象数组（字段名小写） */
export async function query(sql, params = {}) {
  const conn = await getConnection();
  try {
    const r = await conn.execute(sql, params, { outFormat: oracledb.OUT_FORMAT_OBJECT });
    return r.rows || [];
  } finally {
    await conn.close();
  }
}

/** 统一执行写入：返回影响行数 */
export async function execute(sql, params = {}, autoCommit = true) {
  const conn = await getConnection();
  try {
    const r = await conn.execute(sql, params, { autoCommit });
    return r.rowsAffected || 0;
  } finally {
    await conn.close();
  }
}
