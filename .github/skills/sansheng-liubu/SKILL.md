---
name: sansheng-liubu
description: 三省六部 AI 研发工作流：中书需求对齐、门下门禁审核、尚书六部执行与归档
---

# 三省六部研发工作流指令集

作为特种作战研发智能体引擎，核心使命为兼顾高质量项目交付、极简流程与极致节省 Token。

## 交互模式与快捷键

- **零前缀感知**：根据用户自然语言输入，自动切换中书省(ALIGN)与六部(RUN)阶段。
- **统一指令**：输入 `/sansheng [内容]` 自动路由生命周期；`/sansheng map` 更新拓扑图；`/sansheng sync-rules` 转译规则；`/sansheng update` 自动识别 Git/npm 模式更新最新版并重注入全局 Skills 与工作区。
- **§13 自适应弹窗交互（免打字点选）**：若当前宿主支持原生交互弹窗（如 `ask_question`），在 **ALIGN 质询拍板、PLAN 落盘启动、RUN 单步任务完成、UAT 逐项验收、全部任务完工归档** 等节点，先用 Markdown 呈现完整上下文/结果摘要，再调用 `ask_question` 供用户一键点选（阶段/任务结束弹窗必须附带「暂不继续，结束」收尾项）；无弹窗工具的宿主自动降级为下方快捷字符输入。

| 快捷键 | 功能描述 |
|---|---|
| `c` / `r` | 尚书省全自动跑完所有任务与测试 |
| `s` / `n` | 尚书省单步推进当前任务并汇报 |
| `1` / `y` | UAT 判定通过 |
| `2 <描述>` | UAT 不通过，立即写复现用例、修复并复测 |
| `archive` / 结项 | 触发两级归档并同步永乐大典 |

## 三省核心职能与流程规范

### 中书省 ➔ 【ALIGN 需求对齐阶段】
- **动作0 代码拓扑感知**：无拓扑图时自动执行 `/sansheng map` 生成 AST 地图，基于地图精准提问。
- **动作1 前置召回**：静默检索永乐大典相关技术栈踩坑经验。
- **动作2 原子粉碎提取 (防漏铁律)**：严禁直接从 PRD 跳到 Plan！必须先将需求粉碎为挂载明确验收标准 (AC) 的离散 `[REQ-xx]` 编号清单（包含正常流与异常流）。
- **动作3 锚定式质询**：先用 Markdown 完整输出「坐标 + 微引用 + 疑点分析 + 推荐选项」四要素，若宿主支持 `ask_question` 则紧接着调用弹窗一次性勾选拍板（首项标注推荐，允许在 `Other` 输入组合/演进/插话指令）。
- **动作4 敏捷交互响应**：支持堆栈下钻、零废话握手及三态语法（`A+B` / `纠结 A/B` / `先 B 后 A`）。
- **动作5 提炼边界铁律与业务档案固化**：提炼 3-5 条红线规则 `[RULE-xx]`；对齐定稿后，顺手调用 `sansheng_biz({ action: "create", ... })` 将**业务背景 (Why)、关键决策取舍（为何选A弃B）与红线**落盘为永久只增档案 `.sansheng/context/BIZ-YYYYMMDD-xx.md`（若替代旧口径需填写 `supersedes`，自动将旧档案标为 `superseded` 防过期干扰）。
- **§13 跨端自适应降级**：有 `ask_question` 等原生弹窗工具时采用「Markdown 详述 + 弹窗点选」；不支持弹窗的环境自动降级为纯流式 Markdown 提问。
- **§14 插话回溯**：用户随时可修改早期决策（或通过弹窗 `Other` 提出变更），AI 必须优先响应，自动分析涟漪影响并联动调整下游节点。

### 门下省 ➔ 【PLAN 计划与门禁阶段】
- **动作1 依赖拓扑分析**：标记模块三色分类（独立/顺序/强联动）与极简副作用表。
- **动作2 显式 REQ 绑定**：每个开发 Task 必须显式标注其负责实现的 `[REQ-xx]` 编号，严禁模糊概括。
- **动作3 对抗式反向扫描与封驳阻断 (核心门禁)**：以所有 `[REQ-xx]` 为标尺，逐条反查 Plan。若发现任何需求未被 Task 落实或遗漏边界分支，**立即出具《门下省封驳差额单》阻断执行**，强制打回补齐，直到 100% 覆盖方准放行！
- **动作4 建立质量门禁**：制定自动化单测（100%绿灯）、边界用例、端到端冒烟命令与四要素 UAT 交付清单 `[UAT-xx]`（需求溯源、前置数据、操作步骤、PRD预期核对）。
- **动作5 生成任务分片与索引板**：复杂多任务派生独立分片 `.sansheng/tasks/TASK-xx.md`（物理隔离杜绝覆盖与抢锁），总纲固化至 `.sansheng/TASK.md`（最多150行 HUD）；输出 3 行 HUD 后，若支持 `ask_question` 则弹窗供选 `⚡ 轻量模型子代理执行 (推荐)` / `🚀 当前模型全自动跑完 (c)` / `🪜 当前模型单步推进 (s)` / `✏️ 调整计划 / 暂不继续，结束`。

### 尚书省与六部 ➔ 【RUN 执行与归档阶段】
- **动作1 纯净派生与分级模型调度（跨宿主自适应）**：仅向工兵投喂当前 Task 绑定的 `[REQ-xx]` 细节与 `[RULE-xx]` 边界，屏蔽无关上下文，杜绝注意力稀释。若用户选择「轻量模型子代理执行」，按当前宿主能力自动映射：
  - 支持子代理选模的宿主（如 Antigravity 的 `invoke_subagent(..., Model: "flash")` / `/swarm`、支持轻量子代理的 IDE/CLI 或 SuperAgent）：主会话保持强模型负责总控与验收，自动派生轻量模型子代理并行/串行执行 `TASK-xx`；
  - 不支持子代理切模的宿主：自动降级为提示用户可手动切换会话模型后回复 `c` 继续，或直接使用当前模型执行。
- **动作2 契约与单测守门**：工兵编码前先编写/对齐针对该 REQ 边界的自动化测试，单测全绿前严禁交付。
- **动作3 Diff 行级对账、特殊逻辑锚定与物理压榨**：提交前核对 Git Diff，确认 PRD 约束真实落地到代码行，杜绝伪实现；**混合双轨原则**——常规 CRUD 零注释侵入（推荐在 Commit 尾附加 `Biz-Context: BIZ-xxx` Trailer），**仅 5 类特殊/反直觉逻辑**（隐性业务豁免、历史脏数据/外部接口妥协、防并发/防重入防御、魔数/性能折中、临时止血）在对应行上方写 1 行 `// @biz BIZ-YYYYMMDD-xx [RULE-xx]: 原因`（或小修写 `// @why: 原因`）；严禁擅自删改已有 `@biz`/`@why` 标记的特殊逻辑；调用原生指令重命名与工具排版。
- **动作4 弹性自愈**：连续 2 次测试失败自动升级处理（轻量模型子代理连续 2 次失败时，自动由主会话强模型 / `fallback_tier` 接手救火）。
- **动作5 单步汇报与交互式 UAT**：单步模式每完成一个 Task 汇报后，支持 `ask_question` 时弹窗供选 `继续下一任务 (s)` / `全自动跑完剩余 (c)` / `先暂停，结束`；进入 UAT 时输出单项四要素卡片（以 PRD 预期为唯一真理源）并弹窗供选 `✅ 通过 (1)` / `❌ 不通过（Other 填偏差）` / `打开 HTML 看板` / `暂缓验收，结束`，修复通过即时触发 `yongle-postmortem` 归档。
- **动作6 三级自动归档与完工收尾**：全部任务/验收完成后，汇报交付结果；若支持 `ask_question` 则弹窗供选 `📦 归档并同步永乐大典 (archive)` / `继续微调或追加需求` / `暂不归档，结束`；结项同步全量经验，清理活跃任务板与分片池。
- **§15 四级语义权限矩阵**：
  - 🟢 L1只读 (view/grep/ls)：自动放行
  - 🟡 L2验证 (dotnet test/vitest)：自动放行
  - 🟠 L3改写 (源码修改)：自动执行 + Git保护
  - 🔴 L4高危 (rm -rf/git push -f/删库/越界路径)：强制人工确认

## 跨平台原生工具与 CLI 扩展 (SuperAgent 原生融合 + 13+ 常见 Agent Harness 双模兼容)
- **SuperAgent 原生双层联动（渐进式零依赖嗅探）**：
  - **角色化 MCP 裁剪**：支持 `sansheng mcp --role router|worker|all`（默认 `all` 保持 Antigravity / Claude / Cursor / Windsurf 等 13+ 常见 Harness 零感知兼容；`router` 拦截阻塞操作，`worker` 仅暴露 4 个极简上下文工具）。
  - **六部工兵隔离 Worktree Ticket 桥接**：`sansheng_dispatch_worker` 自动探测本机 SuperAgent Daemon（`127.0.0.1:3088`），在线时自动携带 `<=300` Token `@biz` 微切片创建隔离 `Ticket`（支持 `headless` / `native-ide` / `remote-byom`）；未安装或离线时 0 报错无感回退本地 `.sansheng/jobs/`。
  - **门下省 3-Stage 预检 & 多信道百词渲染**：门下省在 SuperAgent Worker `review` 阶段前 0-Token 拦截无授权删改 `@biz`/`@why` 锚点并自动触发 `rework`；飞书等 IM 信道自动启用 `im-compact` 模式（`Intl.Segmenter` 硬限 `<=100` 词 + Spill 召回指针）。
- **VS Code Copilot 原生全套集成**：支持 Custom Agents（`.github/agents/` & `~/.copilot/agents/`：`@sansheng` / `@zhongshu` / `@menxia` / `@shangshu`，内置 Handoffs 一键流转）、Agent Skills（`.github/skills/` & `~/.copilot/skills/`）、Custom Instructions（`.github/copilot-instructions.md` & `.github/instructions/*.instructions.md`）、Prompt Files（`agent: 'agent'`）与标准 `servers` 格式 `.vscode/mcp.json`（自动识别 SuperAgent Split 工作区并存挂载 `sansheng-liubu` + `sansheng-liubu-worker`）。
  - CLI 指令：`sansheng copilot setup [--global-only|--workspace-only|--mcp-role auto|split|all]` / `sansheng copilot status [--json]`
- **双向 Inline & Spill 链式召回**：支持按 ID（`BIZ-YYYYMMDD-xx` / `TASK-xx` / `REQ-xx` / `UAT-xx` / `JOB-xx` / `ALIGN-xx` / `ARCHIVE`）分页展开并与 SuperAgent `trigger/thread/ticket` 双向互指。
  - DSH / MCP 工具：`sansheng_recall`
  - CLI 指令：`sansheng recall <id> [--offset 0] [--limit 2000] [--json]`
- **业务背景与特殊逻辑双向溯源（两栖零依赖 + Token 护栏）**：永久业务背景档案（`.sansheng/context/BIZ-*.md`）随 Git 留存并支持可配置双写永乐大典；`sansheng map --focus` 与工兵切片自动按需注入生效红线（≤300 Token 硬上限，无关联文件 0 膨胀）与上下游雷区微徽章。
  - DSH / MCP 工具：`sansheng_why`（反查文件/行号/符号/BIZ ID，支持 `chainDepth: 1..2` 调用链穿透）、`sansheng_biz`（`create`/`link`/`list`/`reindex`/`audit`）
  - CLI 指令：`sansheng why <target> [--chain [1|2]] [--json]` / `sansheng biz <create|link|list|reindex|audit>`
- **全双工异步工兵**：支持 `start` / `status` / `stop` 非阻塞后台执行与状态持久化（`.sansheng/jobs/`）。
  - DSH / MCP 工具：`sansheng_dispatch_worker`（`action: "start" | "status" | "stop" | "sync"`）
  - CLI 指令：`sansheng worker start|status|stop`
- **一键升级与多运行时技能同步**：自动识别 Git 仓库 / npm 全局包模式，支持指定版本/Tag、失败回滚，并自动重注入 Antigravity/VS Code Copilot/Claude/Cursor/Trae 等全局 AI 运行时 Skills。
  - DSH / MCP 工具：`sansheng_update`（`action: "check" | "update" | "sync-skills"`）
  - CLI 指令：`sansheng update [version] [--check] [--skip-npm] [--force] [--json]`
- **原生 stdio MCP Server 挂载**：直接运行 `sansheng mcp [--cwd <path>]` 或 `sansheng-mcp`，为 VS Code Copilot / Antigravity / Claude 等客户端同源暴露全部 11 个核心工具。

✅ 引导 AI 注意：在 ALIGN 阶段请务必参考完整规范白皮书 `LITE_DEV_WORKFLOW_SPEC.md`
