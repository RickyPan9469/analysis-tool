# 需求回顾
- 两类读码器：
  1) 同一设备编号（AREAID.ZONEID）会产生光学与RFID两条读码结果（同一行李同一时刻通过，两个结果的BIRPID相同），任一成功即记为该行李“综合读码成功”；同时分别计算光学读码率与RFID读码率。
  2) 仅产生RFID读码结果的设备（EQUIPMENTID只有一个）。综合读码率=RFID读码率。
- 判定依据：
  - 光学：BAGTAGSCANMETHOD=AUTO_SCAN 且 RFIDSCANMETHOD为空；成功看 BAGTAGSCANSTATUS=SUCCESSFUL_READ
  - RFID：RFIDSCANMETHOD=AUTO_SCAN 且 BAGTAGSCANMETHOD为空；成功看 RFIDSCANSTATUS=SUCCESSFUL_READ
- 可视化：条形图支持多选/单选显示“综合/光学/RFID”三类读码率，不选择则隐藏。

## 关键字段与分组
- 设备编号：`readerId = AREAID.ZONEID`
- 设备类型识别：基于方法字段出现情况（光学/射频），可选地结合 EQUIPMENTID 规则做补充；以事件为准更稳妥
- 同一行李同一通过事件标识：`BIRPID`

## 统计口径
- 统计单位：以“行李通过设备编号的一次事件”为1次（按 readerId + BIRPID 去重），而非按明细行次数
- 对每次事件：
  - opticalSuccess：存在光学事件且状态成功
  - rfidSuccess：存在RFID事件且状态成功
  - combinedSuccess：opticalSuccess || rfidSuccess
- 设备级指标（readerId）：
  - totalPassages：该设备的唯一(BIRPID)事件总数
  - successOptical、successRFID、successCombined
  - rateOptical=successOptical/totalPassages*100
  - rateRFID=successRFID/totalPassages*100
  - rateCombined=successCombined/totalPassages*100
- 设备类型（dual/rfid_only）判定：若该设备在数据集中出现过光学或RFID方法，按出现情况决定；无光学出现则 rfid_only

## 后端实现
- 新增接口：`GET /api/scan-rate-v2?path=...&combo=...`
  - 参数：
    - `path`：Excel 文件路径
    - `combo`：设备组合过滤（area.zone.equipment 或 area.zone；若提供则仅统计这些设备）
  - 读取：首表 `sheet_to_json(defval:null)`
  - 事件聚合：按 `(readerId=AREAID.ZONEID, BIRPID)`聚合，同一事件可能有2行（光学+RFID）或1行（仅RFID）
  - 成功判定：根据方法/状态字段（大小写容错）
  - 输出：
    ```json
    {
      "ok": true,
      "result": [
        {
          "reader": "1001.45",
          "type": "dual" | "rfid_only",
          "total": 123,
          "optical": { "success": 100, "rate": 81.3 },
          "rfid": { "success": 110, "rate": 89.4 },
          "combined": { "success": 118, "rate": 95.9 }
        }
      ]
    }
    ```
- 兼容：保留旧接口 `/api/scan-rate` 不变；前端默认改用 v2
- 性能：用 Map 嵌套（key: readerId -> innerMap: BIRPID -> eventInfo），一次扫描完成；对20万行数据依然可用
- 边界处理：字段缺失时不计该模式成功；若无方法字段但 EQUIPMENTID 可区分，作为辅助手段；无 BIRPID 时可回退到`(readerId, rounded EVENTTIME)`做近似聚合（可选）

## 前端改造
- UI 增加类型筛选：
  - 三个开关：显示综合/显示光学/显示RFID（至少选一；可多选）
  - 与设备选择（“设备选择”面板）联动；当未选任何类型则隐藏图表
- 数据源：改为请求 `/api/scan-rate-v2`，保存返回的三个 rate 字段
- 图表：
  - 条形图支持多系列：每个设备显示所选类型的条（可并排/分组柱）
  - 标签：顶部显示百分比；设备名旋转避免重叠（已实现样式延用）
- 交互：
  - 空态与提示（未选择类型/设备时隐藏图）
  - 导出（可选：当前视图 CSV）

## 验证方案
- 用现有两份 Excel 做回归：
  - Dual 设备示例：同 readerId 不同 EQUIPMENTID 的两条记录，检查 combined 成功与单项成功
  - RFID-only 示例：仅一条 RFID 记录；combined=rfid
- 对账：抽取样本设备，手工核对 BIRPID 分组后成功率

## 兼容与迁移
- 保留旧 `/api/scan-rate` 以兼容现有页面；新前端改用 v2；条形图支持类型多选

## 请求确认
- 是否按以上方案实现后端 `/api/scan-rate-v2` 与前端类型筛选与多系列可视化？确认后我将直接完成代码、验证并提交运行结果。