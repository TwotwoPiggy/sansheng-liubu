# 📦 [TASK-05] universal-superagent 原生资源投影与门下省三阶段 Gate 预检联动

- **绑定需求**: `[REQ-03]` `[REQ-04]`
- **关联铁律**: `[RULE-03]` `[RULE-04]`
- **耦合等级**: 🔴 跨仓联动（`sansheng-liubu` 门禁 API + `universal-superagent` 核心桥接与协调器）
- **目标文件**:
  - `sansheng-liubu`: `src/core/menxia.js`, `src/core/biz-context.js`, `src/index.js`
  - `universal-superagent`: `packages/core/src/infra/bridges.ts`, `packages/core/src/projection/resources.ts`, `packages/executor/src/stage-coordinator.ts`, `packages/core/tests/customizations.spec.ts`, `packages/executor/tests/stage-pipeline.spec.ts`

## 🛠️ 微切片实现契约
1. `sansheng-liubu` 新增 `auditDiffBizAnchors`（检测 Diff 中无授权删改的生效 `@biz`/`@why` 锚点，核查 `supersedes` 豁免）与派单前 `Menxia.auditPreDispatch`。
2. `universal-superagent` 升级 `bridges.ts`、`resources.ts` 与 `stage-coordinator.ts`（对未安装 `.sansheng` 的项目保持 0 影响静默跳过）：
   - `superagent_read` 新增 `sansheng/board` 与 `sansheng/<id>` 分页投影（严格限制 Worker 仅能读取自身 Ticket 绑定工作区的 `.sansheng` 对象）；
   - `StageCoordinator` 在 `implement` 阶段按需注入 `<=300` Token `@biz` 红线提示；在进入 `review` 阶段前执行 0-Token `@biz`/`@why` 锚点防删改预检，一旦违规无需调 LLM 直接触发 `rework` 打回 `implement`！

## 🎯 专属 UAT 验收项
- [x] `[UAT-05]` (溯源: REQ-03 / AC-1) 【派单前 REQ 封驳与三阶段门禁正向流转】
  - **前置与数据**：配置含生效 `@biz` 档案的 Worktree 与完整覆盖 `REQ` 的分片计划
  - **操作步骤**：运行派单前 `Menxia` 审计，并在 `StageCoordinator` 中运行合规编码修改（保留原有 `@biz` 锚点）
  - **PRD预期对照**：派单前审计 100% 放行；`implement` 注入 `<=300` Token `@biz` 提示，进入 `review -> verify` 正常通关完成
- [x] `[UAT-06]` (溯源: REQ-03 / AC-2) 【无授权删改生效 @biz/@why 锚点 0-Token 自动打回 rework】
  - **前置与数据**：Worktree 源码含生效 `// @biz BIZ-20261205-01: 核心红线` 注释且无新 `supersedes` 档案
  - **操作步骤**：模拟 Worker 在 `implement` 阶段删掉该 `@biz` 注释并提交 `pass` 进入 `review`
  - **PRD预期对照**：`StageCoordinator` 在调用 Reviewer 模型前 0-Token 捕获违规，自动生成高危 `GateFinding` 并直接将工单状态打回 `implement` (`reworkCount = 1`)
