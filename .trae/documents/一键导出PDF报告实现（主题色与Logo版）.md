# 输出规范
- 单个 PDF 文件（A4 纵向），包含：
  - 封面：Logo（左侧）、标题“行李运营测试分析报告”、生成时间与数据源文件名；主题色：#F29540
  - 筛选条件：效率窗口/偏移、选中设备（效率与识别率）、类型开关（综合/光学/RFID）
  - 效率统计：连续 1/3/5 分钟最大小时处理量摘要、时间序列简表（time/windowCount/windowPerHour）、折线图（含最大窗口高亮）
  - 识别率统计：设备表（reader/type/total/combinedRate/opticalRate/rfidRate，百分比两位小数）、分组柱状图（综合→RFID→光学）
- 页眉：主题色细线、标题与日期；页脚：页码

# 技术实现（前端方案A）
## 依赖
- 在前端引入：
  - jspdf（生成 PDF）
  - svg2pdf.js（将 SVG 图表直接渲染为 PDF 矢量）

## 后端辅助（Logo读取）
- 因 Logo 位于本地路径 `/d:/trae_project/Analysis_Tool/.trae/logo.png`，不在静态目录，新增只读接口：
  - `GET /api/logo?path=...`：后端读取图片并返回二进制（`Content-Type: image/png`），供前端加载
  - 安全限制：仅允许 png/jpg，并限制最大大小

## 前端导出逻辑
- 新增“导出PDF”按钮（效率区和识别率区下方合并一个全局按钮）：
  1) 收集当前状态：effData、effWindow/effOffset、selectedCombos（效率设备）、scanData、selectedScanReaders（识别率设备）、类型开关
  2) 加载 Logo：调用 `/api/logo?path=/d:/trae_project/Analysis_Tool/.trae/logo.png`，并使用 jsPDF 的 `addImage` 插入封面；Logo 加载失败时以主题色标题替代
  3) 文本写入：标题、生成时间、数据源文件名；分隔线使用主题色 #F29540
  4) 表格渲染：
     - 效率简表：截断或分页（每页最多 ~40 行），列宽自适应
     - 识别率表：按当前筛选设备，百分比两位小数
  5) SVG 图表渲染：
     - 从 `chartRef.current` 和 `scanChartRef.current` 读取 SVG，使用 `svg2pdf` 渲染到 PDF 指定坐标与宽度；避免跨页
  6) 分页控制：超出页面高度时自动 `doc.addPage()`；每页添加页眉/页脚
  7) 触发下载：文件名 `analysis_report_<yyyyMMdd_HHmmss>.pdf`

## 样式与布局（关键参数）
- 页面边距：左右 20mm，上 18mm，下 18mm（适配 A4）
- 标题与分隔：主题色 #F29540 作为标题文字与分隔线颜色
- 图表尺寸：宽度 ~170mm，高度按比例缩放（效率折线图约 80mm，高亮区域保留）
- 文本字号：标题 16pt，小标题 12pt，正文 10pt，表头加粗

# 交互与可用性
- 按钮仅在已计算有数据时可用；否则提示“请先计算再导出”
- 导出仅一份 PDF，无 CSV/SVG 文件产生

# 验证计划
- 用你现有的两份 Excel：执行计算后点击“导出PDF”，检查：
  - Logo 与主题色是否正常、封面信息正确
  - 效率表与折线图是否与页面一致（高亮最大窗口）
  - 识别率表与分组柱状图是否与页面一致（两位小数、综合→RFID→光学）
  - 分页合理、页眉页脚正确

# 影响说明
- 增加前端依赖与一个后端只读接口；不改动现有功能与接口逻辑

# 确认请求
- 确认按上述方案实施；Logo 路径固定为 `/d:/trae_project/Analysis_Tool/.trae/logo.png`，主题色 #F29540。如需调整封面文案或添加二级标题，请给出文案，我将直接实现并自测后交付。