import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { initOracle, closePool } from './db/oracle.js';
import api from './routes/api.js';
import { initFetch } from './fetch/service.js';

async function main() {
  await initOracle();
  await initFetch();   // 幂等：补齐抓取所需列与日志表

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', api);

  // 生产模式：托管前端构建产物（若已 build）
  if (fs.existsSync(config.webDist)) {
    app.use(express.static(config.webDist));
    app.get('*', (req, res) => res.sendFile(path.join(config.webDist, 'index.html')));
    console.log('[web] 已托管前端构建产物:', config.webDist);
  } else {
    app.get('/', (req, res) => res.send(
      '<h2>彩票号码查询匹配工具 · 服务已启动</h2>' +
      '<p>前端尚未构建。开发模式请访问 Vite（默认 http://localhost:5173），或执行 npm run build。</p>' +
      '<p><a href="/api/meta">查看 API 元数据</a></p>'
    ));
    console.log('[web] 前端未构建，仅提供 API');
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(`[server] 运行中: http://${config.host}:${config.port}`);
  });

  const shutdown = async () => {
    console.log('\n[server] 正在关闭...');
    server.close(async () => { await closePool(); process.exit(0); });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(e => { console.error('[server] 启动失败:', e); process.exit(1); });
