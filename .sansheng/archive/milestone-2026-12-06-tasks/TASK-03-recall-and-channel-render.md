# 📦 [TASK-03] 双向 Chain-of-Recall 贯通与多信道 <=100 词紧凑渲染

- **绑定需求**: `[REQ-04]` `[REQ-05]`
- **关联铁律**: `[RULE-01]` `[RULE-03]`
- **耦合等级**: 🟡 依赖模块（扩展 Recall、BizContext、Zhongshu 与 UatRunner）
- **目标文件**: `src/core/biz-context.js`, `src/core/recall.js`, `src/core/zhongshu.js`, `src/core/uat-runner.js`, `src/dsh/tools/biz-tool.js`, `test/superagent-bridge.spec.mjs`

## 🛠️ 微切片实现契约
1. `biz-context.js` 支持在 `BIZ` Frontmatter 存储与解析 `superagentRefs`（或自动读取 `SUPERAGENT_TICKET_ID` / `originThread` / `originTrigger`）；`recall.js` 的 `extractRelatedRefs` 支持识别 `trigger/<id>`、`thread/<key>`、`ticket/<id>`、`decision/<id>`、`job/<id>` 并输出跨系统召回摘要。
2. 在 `zhongshu.js` 与 `uat-runner.js` 中新增信道自适应渲染器（`im-compact` vs `ide`）：利用 `Intl.Segmenter` 精确计数，将详情 Spill 落盘后生成严格 `<= 100` 词的 `Q1:/Q2:` 或 `[UAT-xx]` 短卡并附带召回指针。

## 🎯 专属 UAT 验收项
- [x] `[UAT-07]` (溯源: REQ-04 / AC-1) 【BIZ 与 Recall 双向跨系统指针召回正常流】
  - **前置与数据**：创建带 `thread/feishu:chat_1` 与 `ticket/tkt_01` 引用的 `BIZ` 档案
  - **操作步骤**：调用 `sansheng_recall` 检索该 `BIZ` 档案与关联 `TASK`
  - **PRD预期对照**：返回正文及结构化 `related` 列表，准确识别 `thread/...` 与 `ticket/...` 指针并提示 `superagent_read` 下一跳路径
- [x] `[UAT-08]` (溯源: REQ-04 / AC-2) 【无效跨系统引用与超长分页截断防御】
  - **前置与数据**：构造超 5000 字符的档案及不存在的对象 ID
  - **操作步骤**：调用 `recallById` 传入无效 ID 及小窗口 `limit: 500`
  - **PRD预期对照**：无效 ID 返回 `found: false` 与清晰提示；超长内容严格按 `limit` 截断并返回准确的 `nextOffset`
- [x] `[UAT-09]` (溯源: REQ-05 / AC-1) 【中书省与 UAT 多信道自适应渲染正常流】
  - **前置与数据**：准备 2 道四要素质询题与 2 条 UAT 验收项
  - **操作步骤**：分别以 `channel: "ide"` 与 `channel: "im-compact"` 渲染输出
  - **PRD预期对照**：`ide` 模式输出完整四要素 Markdown；`im-compact` 模式将详情 Spill 落盘并生成可直接用于飞书澄清的 `Q1:/Q2:` 短卡
- [x] `[UAT-10]` (溯源: REQ-05 / AC-2) 【多题溢出时 <=100 词硬限截断保护】
  - **前置与数据**：构造 10 道长文本质询题并指定 `channel: "im-compact"`
  - **操作步骤**：生成 IM 紧凑回复并通过 `Intl.Segmenter` 统计词数
  - **PRD预期对照**：自动折叠溢出题目并附带 Spill 读取指针，输出总词数严格 `<= 100` 词
