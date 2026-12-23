# 彩票号码查询匹配工具 · 正式版

个人彩民用的中奖号码查询匹配小工具：录入我买的号码 → 与同期开奖号比对 → 看中没中、中多少、历次结果如何。**不兑奖、不涉及资金。**

## 技术栈

- **前端**：Vue 3 + Vite（`web/`），**按 `../prototype/` 的 PC 原型 1:1 生成**（8 个页面、浅粉喜庆风、号码球折行/实心半透明规则一致），非简化版
- **后端**：Node.js + Express（`server/`）
- **共享规则引擎**：`shared/engine.js`（ES 模块，前后端同源，彩种规则/匹配/解码/期号推算只维护一份）
- **联网抓取**：`server/src/fetch/`（数据源适配 + 编排服务），从福彩/体彩官网获取彩种对应期号的正式开奖号码
- **数据库**：本地 Oracle 11g，用户 `lotto/lotto`，6 张表（`../db/01~03`）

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
│   ├── src/fetch/sources.js  官网数据源适配器（URL/Referer/解析/号码校验）
│   ├── src/fetch/service.js  抓取编排（限流/重试/入库/日志）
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
| GET      | `/api/fetch/sources`              | 数据源元数据与合规说明 |
| POST     | `/api/fetch/period`               | 按彩种+期号抓取官方开奖结果并入库 |
| POST     | `/api/fetch/recent`               | 批量同步最近 N 期（上限 100） |
| POST     | `/api/fetch/check`                | 数据源连通性检测 |
| GET      | `/api/fetch/logs?limit=`          | 抓取日志 |

## 联网抓取官方开奖结果

「开奖数据」页顶部工具条提供三个手动操作：**获取本期开奖结果**、**同步最近 N 期**、**检测数据源**；抓取到的官方号码会写入 Oracle 并自动回填下方号码球。「设置与备份」页可查看数据源状态与每次抓取日志。

| 数据源 | 覆盖彩种 | 接口（实测 2026-12-23） |
| --- | --- | --- |
| 中国福彩网 `CWL` | 双色球 `ssq`、福彩3D `fc3d`(官方名 `3d`) | `www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice`，需 `Referer: https://www.cwl.gov.cn/`，支持按期号精确查 |
| 中国体彩网 `SPORTTERY` | 大乐透 `dlt`(gameNo=85)、排列三 `pl3`(gameNo=35) | `webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry`，需 `Referer: https://www.sporttery.cn/`；不支持按期号过滤，按期抓取在最近 100 期中定位 |

- **官方期号格式**：双色球/福彩3D 为 7 位（`2026145`）；大乐透/排列三为 5 位（`26146`）。期号推算已按此对齐。
- **入库字段**：`T_DRAW.SOURCE`、`DRAW_DATE`、`FETCHED_AT`、`PRIZE_AMOUNTS`；抓取动作写入 `T_FETCH_LOG`。
- **结构升级**：`../db/03_upgrade_fetch.sql`（幂等）；后端启动时 `ensureFetchSchema()` 会自动补齐，换机器无需手工执行。
- **可靠性**：请求串行（间隔 ≥300ms）、超时 12s、失败重试 1 次、号码按彩种规则校验、官方未发布该期明确提示、本地已有数据不受失败影响。
- **合规**：上述为官网前端内部 JSON 接口，**非开放 API**，无 SLA/版本承诺；仅限个人本机、用户手动触发的低频查询，不后台定时抓取、不批量归档。结果仅供参考，以官方公布为准。

## 验证

```bash
cd app/server && npm run test:db   # Oracle 连接自测
```
