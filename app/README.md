# 彩票号码查询匹配工具 · 正式版

个人彩民用的中奖号码查询匹配小工具：录入我买的号码 → 与同期开奖号比对 → 看中没中、中多少、历次结果如何。**不兑奖、不涉及资金。**

## 技术栈

- **前端**：Vue 3 + Vite（`web/`）
- **后端**：Node.js + Express（`server/`）
- **共享规则引擎**：`shared/engine.js`（ES 模块，前后端同源，彩种规则/匹配/解码只维护一份）
- **数据库**：本地 Oracle 11g，用户 `lotto/lotto`，5 张表（见 `../db/`）

## 快速开始

### 方式一：一键启动（推荐）

双击项目根目录的 `启动工具.bat`：自动检查/启动 Oracle 服务 → 启动后端 → 打开浏览器。

- **可重复双击**：脚本会先探测 8787，服务已在运行时直接打开浏览器，不会重复启动造成端口冲突。
- 启动最多等待 15 秒，超时会提示查看项目根目录的 `server.log`。
- 停止时双击 `停止工具.bat`（按端口关闭本工具进程，不影响 Oracle 和其他系统）。

### 方式二：手动启动

```bash
# 1. 后端（新终端）
cd app/server
npm install
npm start
# 访问 http://127.0.0.1:8787

# 2. 前端开发模式（另一个终端，可选）
cd app/web
npm install
npm run dev
# 访问 http://127.0.0.1:5173，API 自动代理到 8787
```

> 正式运行时无需启动前端 dev server——后端已托管 `web/dist` 构建产物。改了前端代码后执行 `cd app/web && npm run build` 重新构建。

## Oracle 驱动隔离说明（重要）

本机 Oracle 是 **32 位 11g**，Node 是 64 位，直接连不上。解决方案：

- 用 `node-oracledb` 的 **thick 模式**（thin 模式仅支持 12.1+）
- 64 位 Instant Client 19c 解压在 `../.runtime/oracle-instantclient/instantclient_19_33/`（163MB，不入库）
- 代码里 `oracledb.initOracleClient({ libDir })` 显式指定，**仅本进程生效**

**对现有系统（如 PB9）零影响**：不动系统 `ORACLE_HOME`/`TNS_ADMIN`、不把 64 位路径加进系统 PATH、不改注册表。32 位进程不会加载 64 位 DLL。回滚只需删除 `.runtime/` 目录。

配置见 `server/src/config.js`，可通过环境变量覆盖：

- `ORA_USER` / `ORA_PWD` / `ORA_CONN`：数据库连接
- `ORA_LIBDIR`：Instant Client 路径
- `PORT`：服务端口（默认 8787）

## 目录结构

```
app/
├── shared/engine.js          共享规则引擎（前后端同源）
├── server/
│   ├── src/config.js         配置
│   ├── src/db/oracle.js      连接池 + 隔离初始化
│   ├── src/db/dao.js         5 张表的数据访问
│   ├── src/db/test-connection.js  连接自测
│   ├── src/routes/api.js     REST API
│   └── src/index.js          入口
└── web/
    ├── src/App.vue           8 个页面
    ├── src/components/Balls.vue  号码球组件
    ├── src/api/index.js      API 客户端
    └── dist/                 构建产物（后端托管）
```

## API 一览

| 方法       | 路径                                | 说明          |
| -------- | --------------------------------- | ----------- |
| GET      | `/api/meta`                       | 彩种与奖级元数据    |
| GET      | `/api/periods?game=&year=&month=` | 按开奖周期推算期号   |
| GET/POST | `/api/tickets`                    | 历次录入        |
| DELETE   | `/api/tickets/:id`                | 删除票（连带查询记录） |
| GET/POST | `/api/draws`                      | 开奖数据        |
| POST     | `/api/query`                      | 查询匹配（留痕）    |
| POST     | `/api/preview`                    | 试算（不留痕）     |
| GET      | `/api/queries`                    | 查询结果        |
| POST     | `/api/decode`                     | 扫码解码        |
| GET/POST | `/api/scans`                      | 识票记录        |
| GET      | `/api/stats`                      | 统计          |

## 验证

```bash
cd app/server && npm run test:db   # Oracle 连接自测
```
