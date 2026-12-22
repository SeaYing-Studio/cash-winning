import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');

/**
 * 进程级隔离配置：
 * 64 位 Instant Client 只通过 initOracleClient 的 libDir 显式指定，
 * 不写系统 PATH、不设 ORACLE_HOME、不改注册表 —— 与 PB9 的 32 位客户端完全隔离。
 */
export const config = {
  port: Number(process.env.PORT || 8787),
  host: '127.0.0.1',
  oracle: {
    user: process.env.ORA_USER || 'lotto',
    password: process.env.ORA_PWD || 'lotto',
    connectString: process.env.ORA_CONN || 'localhost:1521/oracle',
    libDir: process.env.ORA_LIBDIR || path.join(ROOT, '.runtime', 'oracle-instantclient', 'instantclient_19_33'),
    poolMin: 1,
    poolMax: 4,
    poolIncrement: 1
  },
  // 前端构建产物目录（Vite build 输出）
  webDist: path.join(ROOT, 'app', 'web', 'dist')
};
