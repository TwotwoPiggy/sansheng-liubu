# 📦 [TASK-02] 渐进式 SuperAgent 客户端与六部工兵 Ticket 桥接驱动

- **绑定需求**: `[REQ-02]`
- **关联铁律**: `[RULE-01]` `[RULE-02]` `[RULE-03]` `[RULE-04]`
- **耦合等级**: 🔴 强联动（衔接三省分片任务与 SuperAgent Daemon 隔离 Worktree）
- **目标文件**: `src/tools/superagent-client.js`, `src/tools/subagent-adapter.js`, `src/dsh/tools/dispatch-worker-tool.js`, `src/index.js`, `test/superagent-bridge.spec.mjs`

## 🛠️ 微切片实现契约
1. 新建零外部依赖的 `src/tools/superagent-client.js`：嗅探 `SUPERAGENT_*` 环境变量与本机 Daemon（`127.0.0.1:3088`，携带 `x-orchestrator-request: '1'` 头与短超时保护），封装 `probeDaemon`、`dispatchTaskAsTicket`、`getTicketStatus`、`stopTicket` 与 `buildSuperAgentMandate`（注入 `files`、`REQ`、`RULE`、`<=300` Token `@biz` 红线及禁止跨目录裸写主 `TASK.md` 守则）。
2. 升级 `SubagentAdapter` 支持 `driver: 'auto' | 'superagent' | 'local'`（默认 `'auto'`）及 `runnerMode` 透传：Daemon 存活时自动派发隔离 Worktree `Ticket`，查询终态时幂等回写主工作区 `.sansheng/` 分片完成态；Daemon 未就绪或超时时 0 报错无感回退本地 `.sansheng/jobs/`。

## 🎯 专属 UAT 验收项
- [x] `[UAT-03]` (溯源: REQ-02 / AC-1) 【SuperAgent 在线自动派发隔离 Ticket 与状态同步】
  - **前置与数据**：启动本地 Mock/真实 SuperAgent HTTP Daemon 端点并准备带 `@biz` 关联文件的 `TASK-01`
  - **操作步骤**：调用 `SubagentAdapter.startJob` -> `getJobStatus` -> `stopJob`
  - **PRD预期对照**：携带 `x-orchestrator-request: 1` 成功创建 Ticket 且 Mandate 含 `<=300` Token `@biz` 微切片；状态查询与终止正常联动并幂等回写分片状态
- [x] `[UAT-04]` (溯源: REQ-02 / AC-2) 【无 SuperAgent 环境零报错无感回退】
  - **前置与数据**：关闭 SuperAgent Daemon 且清空 `SUPERAGENT_*` 环境变量（模拟普通 Cursor/Claude Harness）
  - **操作步骤**：调用 `sansheng_dispatch_worker(action="start")` 启动任务并查询状态
  - **PRD预期对照**：毫秒级超时探测后 0 报错自动降级至本地 `.sansheng/jobs/` 子进程模式，全流程无外部 npm 依赖崩溃
