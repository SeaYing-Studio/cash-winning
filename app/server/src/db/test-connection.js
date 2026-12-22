import { initOracle, query, closePool } from './oracle.js';
import { config } from '../config.js';

async function main() {
  console.log('=== Oracle 连接隔离测试 ===');
  console.log('libDir:', config.oracle.libDir);
  console.log('user:', config.oracle.user, '@', config.oracle.connectString);
  try {
    await initOracle();
    const rows = await query('SELECT table_name FROM user_tables ORDER BY table_name');
    console.log('当前用户可见表:', rows.map(r => r.TABLE_NAME || r.table_name).join(', '));
    const v = await query("SELECT TO_CHAR(SYSDATE,'YYYY-MM-DD HH24:MI:SS') AS NOW FROM DUAL");
    console.log('数据库时间:', v[0].NOW || v[0].now);
    console.log('结论: PASS —— Node 已通过 64 位 thick 模式连上 Oracle');
  } catch (e) {
    console.error('结论: FAIL ——', e.message);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
main();
