-- ============================================================
-- 彩票号码查询匹配小工具 · 步骤4：基本走势图 + 幸运号码所需结构
-- 执行身份：LOTTO（先执行 01_create_user.sql、02_schema.sql、03_upgrade_fetch.sql）
-- 连接：sqlplus LOTTO/lotto123@localhost:1521/ORACLE
-- 可重复执行：判断表是否存在，已存在则跳过
-- 正式版启动时 dao.ensureFetchSchema() 会做同样的幂等自愈，换机器无需手工执行
-- ============================================================

-- 1. 我的幸运数字池（全局，生成时按彩种号码范围筛选）
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM USER_TABLES WHERE TABLE_NAME='T_LUCKY';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'CREATE TABLE T_LUCKY (
      ID          VARCHAR2(32)  PRIMARY KEY,
      VAL         NUMBER(4)     NOT NULL,
      NOTE        VARCHAR2(200),
      CREATED_AT  DATE DEFAULT SYSDATE NOT NULL
    )';
    EXECUTE IMMEDIATE 'CREATE INDEX IDX_LUCKY_VAL ON T_LUCKY(VAL)';
  END IF;
END;
/
COMMENT ON TABLE  T_LUCKY IS '我的幸运数字：自定义录入的数字池';
COMMENT ON COLUMN T_LUCKY.VAL IS '数字值 1–40（覆盖各彩种号码范围），生成时按彩种范围筛选为候选池';

-- 2. 随机生成规则（可自定义增删、启停、整数倍数）
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM USER_TABLES WHERE TABLE_NAME='T_LUCKY_RULE';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'CREATE TABLE T_LUCKY_RULE (
      ID          VARCHAR2(32)  PRIMARY KEY,
      RULE_KEY    VARCHAR2(30)  NOT NULL,
      NAME        VARCHAR2(60)  NOT NULL,
      RULE_TYPE   VARCHAR2(10)  NOT NULL,
      RULE_VALUE  VARCHAR2(60),
      WEIGHT      NUMBER(4,1)   DEFAULT 1,
      ENABLED     NUMBER(1)     DEFAULT 1,
      SORT_NO     NUMBER(4),
      CREATED_AT  DATE DEFAULT SYSDATE
    )';
  END IF;
END;
/
COMMENT ON TABLE  T_LUCKY_RULE IS '随机生成规则：auto 系统自动取值 / manual 操作者填写';
COMMENT ON COLUMN T_LUCKY_RULE.RULE_TYPE IS 'auto=今天的日期/农历/星期等自动因子；manual=天气/心情/自定义项';

-- 3. 随机生成留痕（每次生成多组号码都记录因子与结果摘要）
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM USER_TABLES WHERE TABLE_NAME='T_LUCKY_GEN';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'CREATE TABLE T_LUCKY_GEN (
      ID           VARCHAR2(32)  PRIMARY KEY,
      GAME_CODE    VARCHAR2(20)  NOT NULL,
      PERIOD       VARCHAR2(20),
      COUNT_NO     NUMBER(4),
      FACTORS      VARCHAR2(500),
      GROUPS_JSON  VARCHAR2(2000),
      SEED         NUMBER(12),
      CREATED_AT   DATE DEFAULT SYSDATE NOT NULL
    )';
    EXECUTE IMMEDIATE 'CREATE INDEX IDX_LUCKY_GEN_TIME ON T_LUCKY_GEN(CREATED_AT DESC)';
  END IF;
END;
/
COMMENT ON TABLE  T_LUCKY_GEN IS '随机生成留痕：规则因子、种子与生成的多组号码';

-- 4. V0.7 规则迁移：早期演示的「纪念日尾数」→「本次种子数」，并补齐 seed 项
UPDATE T_LUCKY_RULE SET RULE_KEY='seed', NAME='本次种子数' WHERE NAME='纪念日尾数';
INSERT INTO T_LUCKY_RULE (ID,RULE_KEY,NAME,RULE_TYPE,RULE_VALUE,WEIGHT,ENABLED,SORT_NO,CREATED_AT)
SELECT RAWTOHEX(SYS_GUID()),'seed','本次种子数','manual','1',1,1,99,SYSDATE FROM DUAL
WHERE (SELECT COUNT(*) FROM T_LUCKY_RULE) > 0
  AND (SELECT COUNT(*) FROM T_LUCKY_RULE WHERE RULE_KEY='seed') = 0;
COMMIT;
