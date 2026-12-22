-- ============================================================
-- 彩票号码查询匹配小工具 · 步骤1：创建专用用户与表空间
-- 执行身份：system / sys（具有 DBA 权限的账号）
-- 本机环境：Oracle 11g，SID=ORACLE，localhost:1521
-- 说明：新建独立用户 LOTTO，不碰现有业务数据
-- ============================================================

-- 1. 创建表空间（数据文件放在 Oracle 默认目录，可按实际调整路径）
CREATE TABLESPACE LOTTO_TBS
  DATAFILE 'D:\app\yiw\oradata\oracle\LOTTO01.DBF'
  SIZE 100M
  AUTOEXTEND ON NEXT 50M MAXSIZE 2G
  EXTENT MANAGEMENT LOCAL
  SEGMENT SPACE MANAGEMENT AUTO;

-- 2. 创建用户（请自行修改密码）
CREATE USER LOTTO IDENTIFIED BY lotto123
  DEFAULT TABLESPACE LOTTO_TBS
  TEMPORARY TABLESPACE TEMP
  QUOTA UNLIMITED ON LOTTO_TBS;

-- 3. 授予必要权限
GRANT CONNECT, RESOURCE TO LOTTO;
GRANT CREATE VIEW TO LOTTO;
GRANT CREATE SEQUENCE TO LOTTO;

-- 4. 验证
-- 用 LOTTO/lotto123 登录后执行：SELECT * FROM user_tables;
-- 此时应为空，再执行 02_schema.sql 建表。
