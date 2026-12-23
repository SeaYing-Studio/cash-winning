-- ============================================================
-- 彩票号码查询匹配小工具 · 步骤5：开奖日期与「中奖结果通报」结构升级（V0.8）
-- 执行身份：LOTTO（先执行 01_create_user.sql、02_schema.sql）
-- 连接：sqlplus LOTTO/lotto123@localhost:1521/ORACLE
-- 可重复执行：先判断列是否存在，已存在则跳过
-- 说明：正式版服务启动时 app/server/src/db/dao.js 的 ensureFetchSchema()
--       会自动自愈该列，此脚本供手工维护 / 换机器部署时显式执行。
-- ============================================================

-- 1. T_DRAW 增加官方中奖结果通报 JSON（不改原有列，兼容已有数据）
DECLARE
  n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM USER_TAB_COLUMNS WHERE TABLE_NAME='T_DRAW' AND COLUMN_NAME='NOTICE_JSON';
  IF n = 0 THEN EXECUTE IMMEDIATE 'ALTER TABLE T_DRAW ADD (NOTICE_JSON VARCHAR2(4000))'; END IF;
END;
/
COMMENT ON COLUMN T_DRAW.NOTICE_JSON IS '官方中奖结果通报 JSON：开奖日期/星期/销售额/奖池/各奖级中奖注数与奖金/特别说明/公告链接；手工录入与第三方转载补齐的期次为空';

-- 2. 字段来源说明（供查阅，不影响运行）
-- 福彩 findDrawNotice：date+week、sales、poolmoney、content、prizegrades[].{type,typenum,typemoney}、
--                      detailsLink、prizeSpecialInfo、compLimitInfo
-- 体彩 getHistoryPageListV1.qry：lotteryDrawTime、totalSaleAmount、poolBalanceAfterdraw、
--                      prizeLevelList[].{prizeLevel,stakeCount,stakeAmountFormat,totalPrizeamount}、
--                      overRedLineInfo、drawPdfUrl
-- 统一模型见 app/server/src/fetch/sources.js 的 noticeModel()，前端渲染见「开奖日期与中奖结果通报」卡片。

-- 3. 验证
-- SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME='T_DRAW' ORDER BY COLUMN_ID;
-- SELECT PERIOD, SOURCE, DRAW_DATE, SUBSTR(NOTICE_JSON,1,120) FROM T_DRAW WHERE NOTICE_JSON IS NOT NULL;
