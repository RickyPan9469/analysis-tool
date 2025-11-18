# 行李系统测试数据分析工具

## 概述
- 单机运行的“效率统计 + 识别率统计”工具，支持选择 Excel 源数据、设备组合筛选、连续窗口效率计算与可视化。
- 前端：React + TypeScript + Vite；后端：Node.js（纯 http）。无 Docker，开箱即用。

## 功能
- 效率统计（EVENTTIME）：
  - 连续窗口：1/3/5 分钟滑动窗口（默认粒度 10s），支持偏移分钟对齐时区（默认连窗为 5 分钟）
  - 设备组合筛选：自动枚举 `AREAID.ZONEID.EQUIPMENTID`，勾选过滤（支持搜索）
  - 可视化：折线图，最高窗口区间高亮；表格默认隐藏
- 识别率统计 v2（光学+RFID 事件聚合）：
  - 事件聚合：按 `AREAID.ZONEID` + `BIRPID` 聚合一次行李通过事件
  - 光学判定：`BAGTAGSCANMETHOD=AUTO_SCAN` 且 `RFIDSCANMETHOD` 为空；成功为 `BAGTAGSCANSTATUS=SUCCESSFUL_READ`
  - RFID 判定：`RFIDSCANMETHOD=AUTO_SCAN` 且 `BAGTAGSCANMETHOD` 为空；成功为 `RFIDSCANSTATUS=SUCCESSFUL_READ`
  - 综合成功：同一事件光学或 RFID 其中任一成功即记为成功；设备类型自动识别 `dual/rfid_only`
  - 设备选择：仅展示成功筛选的有效设备编号（支持搜索与多选）；图例可点击开关“综合/光学/RFID”
- 文件上传：直接选择 `.xlsx`，后端保存到本地并用于计算

## 目录结构
- `frontend/` 前端工程（Vite 项目）
- `backend/` 后端服务
  - `server.js` 本地 http 服务与统计接口
  - `config.json` 基本配置（端口等）
  - `uploads/` 上传的 Excel 文件

## 运行（开发）
- 安装依赖：
  - `cd backend && npm install`
  - `cd ../frontend && npm install`
- 启动：
  - 在 `frontend` 执行 `npm run build`
  - 在仓库根目录执行 `node backend/server.js`
  - 打开 `http://localhost:8080/`

## 使用
- 效率统计：选择效率数据 Excel（例如 `BPI_Deregisterpackage.xlsx`），设置连续窗口与偏移，按需“设备选择”筛选，再点“计算”
- 识别率统计：选择识别率数据 Excel（例如 `BPI_Packagereport.xlsx`），可按需“设备选择”，图例点击控制系列显示，再点“计算”

## 发布说明
- 当前版本不包含打包与便携分发逻辑，建议以源码运行的方式分享与验证

## 接口概览
- `POST /api/upload?filename=...` 上传 Excel 文件
- `GET /api/devices?path=...` 枚举设备组合（area.zone.equipment）
- `GET /api/efficiency?path=...&window=1m|3m|5m&offset=480&combo=...` 连续窗口效率（返回 `windowPerHour`）
- `GET /api/scan-rate-v2?path=...&combo=...` 识别率 v2（返回 reader、type、total、optical/rfid/combined）

## 配置
- `backend/config.json` 示例：
  - `{ "port": 8080 }`

## 备注
- Excel 列名大小写容错：`EVENTTIME/ResultType/Birpid/BAGTAGSCANMETHOD/BAGTAGSCANSTATUS/RFIDSCANMETHOD/RFIDSCANSTATUS/AREAID/ZONEID/EQUIPMENTID`
- 时区：`EVENTTIME` 为 UTC（尾部 `Z`），可用 `offset` 对齐到本地（例如北京时间 `480` 分钟`）
- 主题与配色：折线 `#646cff`，高亮 `#ffd54f`；条形“综合” `#3b82f6`、“RFID” `#10b981`、“光学” `#f59e0b`
