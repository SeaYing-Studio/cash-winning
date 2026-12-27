# 彩票号码查询匹配工具 · 正式版

个人彩民用的中奖号码查询匹配小工具：录入我买的号码 → 与同期开奖号比对 → 看中没中、中多少、历次结果如何。**不兑奖、不涉及资金。**

## 技术栈

- **前端**：Vue 3 + Vite（`web/`），**按 `../prototype/` 的 PC 原型 1:1 生成**（10 个页面、默认喜庆浅粉风且可切换 8 套风格/自定义色盘、号码球折行/实心半透明规则一致），非简化版
- **后端**：Node.js + Express（`server/`）
- **共享规则引擎**：`shared/engine.js`（彩种规则/匹配/解码/期号推算）+ `shared/lucky.js`（走势图计算/幸运号码算法）+ `shared/themes.js`（界面风格预设与配色派生），ES 模块，前后端同源只维护一份
- **联网抓取**：`server/src/fetch/`（官网数据源适配 + 新浪走势页适配 + 编排服务）
- **数据库**：本地 Oracle 11g，用户 `lotto/lotto`，9 张表（`../db/01~04`，启动时幂等自愈）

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
├── shared/lucky.js           走势图计算 + 幸运号码规则引擎（前后端同源）
├── shared/themes.js          界面风格预设 + CSS 变量派生 + 自定义色盘（前后端同源）
├── server/
│   ├── src/config.js         配置
│   ├── src/db/oracle.js      连接池 + 隔离初始化
│   ├── src/db/dao.js         9 张表的数据访问（含幂等结构自愈）
│   ├── src/db/test-connection.js  连接自测
│   ├── src/routes/api.js     REST API
│   ├── src/fetch/sources.js  官网数据源适配器（URL/Referer/解析/号码校验）
│   ├── src/fetch/sina.js     新浪走势图页面适配（第三方转载，历史补齐）
│   ├── src/fetch/service.js  抓取编排（限流/重试/入库/日志）
│   └── src/index.js          入口
└── web/
    ├── src/App.vue           10 个页面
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
| POST     | `/api/query`                      | 查询匹配（留痕）；可传 `period` 指定比对期号 |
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
| POST     | `/api/fetch/sina`                 | 从新浪走势页补齐近 N 期历史（第三方转载） |
| GET      | `/api/trend?game=&limit=`         | 基本走势图计算（本机开奖数据） |
| GET      | `/api/lucky`                      | 幸运数字 / 规则 / 生成留痕汇总 |
| POST/DELETE | `/api/lucky/numbers`           | 新增 / 删除幸运数字 |
| POST     | `/api/lucky/rules`                | 整组保存自定义随机规则 |
| POST     | `/api/lucky/generate`             | 按彩种+规则+幸运数字生成多组号码 |
| GET      | `/api/lucky/gens?limit=`          | 生成留痕 |

## 联网抓取官方开奖结果

「开奖数据」页顶部工具条提供三个手动操作：**获取本期开奖结果**、**同步最近 N 期**、**检测数据源**；抓取到的官方号码会写入 Oracle 并自动回填下方号码球，同时把该期开奖日期与中奖结果通报写入 `T_DRAW.NOTICE_JSON`，展示在「开奖日期与中奖结果通报」卡片中。「设置与备份」页可查看数据源状态与每次抓取日志。

| 数据源 | 覆盖彩种 | 接口（实测 2026-12-23） |
| --- | --- | --- |
| 中国福彩网 `CWL` | 双色球 `ssq`、福彩3D `fc3d`(官方名 `3d`) | `www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice`，需 `Referer: https://www.cwl.gov.cn/`，支持按期号精确查 |
| 中国体彩网 `SPORTTERY` | 大乐透 `dlt`(gameNo=85)、排列三 `pl3`(gameNo=35) | `webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry`，需 `Referer: https://www.sporttery.cn/`；不支持按期号过滤，按期抓取在最近 100 期中定位 |

- **官方期号格式**：双色球/福彩3D 为 7 位（`2026145`）；大乐透/排列三为 5 位（`26146`）。期号推算已按此对齐。
- **入库字段**：`T_DRAW.SOURCE`、`DRAW_DATE`、`FETCHED_AT`、`PRIZE_AMOUNTS`、`NOTICE_JSON`（V0.8 官方中奖结果通报）；抓取动作写入 `T_FETCH_LOG`。
- **结构升级**：`../db/03_upgrade_fetch.sql`、`../db/05_upgrade_notice.sql`（均幂等）；后端启动时 `ensureFetchSchema()` 会自动补齐，换机器无需手工执行。
- **可靠性**：请求串行（间隔 ≥300ms）、超时 12s、失败重试 1 次、号码按彩种规则校验、官方未发布该期明确提示、本地已有数据不受失败影响。
- **合规**：上述为官网前端内部 JSON 接口，**非开放 API**，无 SLA/版本承诺；仅限个人本机、用户手动触发的低频查询，不后台定时抓取、不批量归档。结果仅供参考，以官方公布为准。

## V0.6 基本走势图与幸运号码

**基本走势图**（`分析与设置 → 基本走势图`）：按彩种展示近 30/50/100 期号码分布矩阵、逐期遗漏、相邻期连线与号码统计（出现次数/平均遗漏/最大遗漏/当前遗漏）。走势由 `GET /api/trend` 基于本机 `T_DRAW` 计算，浏览器不直连第三方；「同步官方最近 N 期」复用官网抓取，「从新浪补齐近 100 期」解析新浪走势图页面内嵌的近 100 期开奖数据（`ssq/3d/dlt/p3` 映射已实测），只新增本地缺失期号、来源标 `SINA(转载)`，**官方源结果始终优先、不被第三方转载覆盖**。「在新浪打开原图」为外链对照。

**我的幸运号码**（`我的彩票 → 幸运号码`，V0.7 调整）：**以点选为主**——1–40 的 10 列网格覆盖各彩种号码范围，支持两位数与多选，点「保存所选」批量入库；**输入为辅**——支持英文/中文逗号、分号、顿号、空格分隔（如 `3,12 8；25`）一次添加多个。DAO 校验 1–40 且同数字幂等。默认规则 6 项：今天的日期、农历、星期（`auto`，系统 ICU 中国历自动取值）、天气、心情、**本次种子数**（`manual`，手填整数，改动即改变本次随机种子）；可自定义增删、启停，末列为**整数倍 0–10**（非小数权重）。点「随机生成」按候选池 ∩ 彩种号码范围筛选 → 规则因子 FNV 哈希种子化随机（`mulberry32`）→ 候选号码加权优先抽样 → 叠加系统随机源，一次生成 1–10 组符合彩种规则的号码（V0.9）；每组可「存为一张票」（`INPUT_TYPE='幸运生成'`），每次生成写 `T_LUCKY_GEN` 留痕。

`db/04_upgrade_lucky.sql`（幂等）新增 `T_LUCKY` / `T_LUCKY_RULE` / `T_LUCKY_GEN`；后端启动 `ensureFetchSchema()` 自动补齐，换机器无需手工执行。

## V0.7 界面整体风格切换

「设置与备份 → 界面风格」提供 8 套主流设计风格备选：**喜庆浅粉（默认）、中式朱红、莫兰迪灰粉、克莱因蓝、薄荷青绿、奶油赤陶、极简石墨、暗夜深色**，点击色卡即切换整套配色；另有自定义色盘（主色 / 页面底色 / 卡片表面色），拖动即时预览整站效果，点「应用自定义」保存，卡片底色偏暗时自动按深色风格派生文字与边框。

- 实现在 `shared/themes.js`：预设只给 4 个核心色，其余 40+ 语义变量（`--surface` 系列、`--btn-border`、`--on-*` 等）由 `cssVars()` 混合派生；CSS 中原硬编码表面色已全部变量化。**号码球红/蓝/橙属业务语义，不随主题改变**。
- 风格偏好存浏览器 `localStorage`（`lotto_theme_v1`），不写入 Oracle、不随备份导出；支持 `?theme=<id>` 直达指定风格（如 `http://127.0.0.1:8787/?theme=dark#system`），便于分享与核对设计稿；「恢复默认」清除内联变量回到 `:root` 默认喜庆浅粉。

**免责**：走势图与随机生成仅用于观察历史形态与娱乐性选号，**不能预测未来开奖、不提高中奖概率**，结果以官方公布为准。

## V0.8 开奖日期与中奖结果通报

两个官网接口在返回开奖号码时已一并返回该期通报数据，`server/src/fetch/sources.js` 的 `noticeModel()` 把它抹平为统一结构：

```js
notice = { drawDate, weekday, sales, poolBalance,
           prizeLevels: [{ level, count, amount, total }],
           note, noticeUrl, noticeLabel, source }
```

| 通报项 | 福彩 `findDrawNotice` | 体彩 `getHistoryPageListV1.qry` |
| --- | --- | --- |
| 开奖日期 | `date` + `week` | `lotteryDrawTime`（星期由日期推算） |
| 销售额 / 奖池 | `sales` / `poolmoney` | `totalSaleAmount` / `poolBalanceAfterdraw` |
| 奖级明细 | `prizegrades[].{type,typenum,typemoney}` | `prizeLevelList[].{prizeLevel,stakeCount,stakeAmountFormat,totalPrizeamount}` |
| 官方说明 / 公告 | `content`、`prizeSpecialInfo`、`detailsLink` | `overRedLineInfo`、`drawPdfUrl` |

- `T_DRAW.NOTICE_JSON VARCHAR2(4000)`（`../db/05_upgrade_notice.sql`，服务启动自愈）；`GET /api/draws` 直接返回 `notice`，备份导出/导入同样包含通报。
- 「开奖数据」页新增通报卡片：开奖日期与星期、销售额、奖池、官方公告外链、奖级明细表（中奖注数 / 单注奖金 / 奖金总额）、官方说明；「已存开奖数据」列表有「通报」一键定位与「含通报」标记。
- 手工录入 / 新浪走势页补齐的期次没有通报，页面明确提示并引导点击「获取本期开奖结果」；第三方补齐只补号码，**不覆盖**已有官方通报。
- 福彩3D 等玩法官网可能不公布分奖级明细（`prizegrades` 为空），页面显示提示并引导查看官方公告原文。

## V0.9 界面与交互细节

四条展示优化，**无新增表、无新增端点**：

- **已存开奖数据分页**：卡片头「每页显示」下拉 5 / 10 / 20 / 50 / 全部，**默认 10 条**，附上一页、页码、下一页；偏好存浏览器 `localStorage`（`lotto_draw_pagesize_v1`），不写入 Oracle、不随备份导出。接口仍返回全量 `draws`，分页只在前端切片。
- **生成留痕双击查看明细**：双击任一行弹出「生成留痕 · 详细保存号码」，展示该次彩种 / 期号 / 组数 / 规则因子 / 种子 / 时间，并以号码球逐组渲染 `T_LUCKY_GEN.GROUPS_JSON` 中保存的全部号码；旧记录无明细时明确提示。生成组数下拉改为 **1–10**，`../shared/lucky.js` 的 `generateLucky()` clamp 上限同步 20→10。
- **编辑开奖数据表单**：「期号（自定义输入）」与「彩种 / 期号来源」同一行，仅手工输入模式显示。
- **基本走势图区域放大**：行高 22→32px、内边距 2px→5px、字号 10→11px、号码球 18→22px，连线与 `trend-wrap` 上下留白同步调整。

## V0.10 期号选填、任意期号比对与走势图辅助选号

**无新增表、无新增端点**；`/api/query` 请求体新增可选 `period`（默认仍为票自身期号）。

- **期号选填与多组录入**：号码录入页期号留空时自动记 `#YYYYMMDD#`（前后加 `#` 以区别真实官方期号）；保存后保留并回填期号、只清空号码，可连续录入同期的多组号码。页下方新增「本次录入记录」卡片，每行带「查询」按钮。备选号码球字号整体加大 2 号（`.ball` 12.5→14.5px 等）。
- **查询小窗口**：历次录入与本次录入记录的「查询」改为弹窗，下拉默认录入的期号（须为已有有效期号），可选该彩种全部历史期号；确认后 `POST /api/query { ticketId, period }` 按目标期号取 `T_DRAW` 比对，`T_QUERY.PERIOD` 记实际比对期号，前端展开详情并提示结果。录入的期号只是一组常用数据的标签，可与任意一期比对，原票不变。
- **基本走势图**：鼠标移动时当前行 / 列 / 单元格同步高亮（`hi-row` / `hi-col` / `hi-cell`，基于主题变量）；新增期号「倒序（新→旧，默认）/ 正序（旧→新）」，正序时重算连号线语义；卡片头新增「随机生成」，按近 N 期出现次数取最高频一组，若第 n 名与第 n+1 名同频次导致候选超出规则数量，则全部并列候选闪烁（`flash`）由操作员点选。候选行插在最近一期下方（正序在末行），显示已选数量、和值 / 奇偶与「保存至历次录入」；数量符合彩种规则才可保存，写入 `T_TICKET`（`INPUT_TYPE='走势推荐'`，期号为 `#日期#` 标识）。

> 随机生成基于历史出现频率，仅供人工选号参考，**不能预测未来开奖、不提高中奖概率**。

## 验证

```bash
cd app/server && npm run test:db   # Oracle 连接自测
```
