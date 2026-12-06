# 📦 [TASK-01] MCP 与 DSH 工具角色分层裁剪、标准注解与 Router 守卫

- **绑定需求**: `[REQ-01]`
- **关联铁律**: `[RULE-01]` `[RULE-02]`
- **耦合等级**: 🟡 顺序枢纽（下游多端配置与桥接的基础契约）
- **目标文件**: `src/dsh/compat.js`, `src/dsh/index.js`, `src/dsh/tools/*.js`, `src/mcp/server.js`, `bin/mcp.js`, `bin/cli.js`, `test/mcp-cli.spec.mjs`

## 🛠️ 微切片实现契约
1. 在 `defineTool` 中规范化 `role` (`'router' | 'worker' | 'shared'`, 默认 `'shared'`) 与 `annotations` (`{ readOnlyHint, destructiveHint }`)。
2. 为 11 个内置工具精确标注角色与注解；在 `router` 角色下调用 `sansheng_dispatch_worker` 时拦截阻塞式 `action: "sync"`，强制走异步 `start/status/stop`。
3. `createMcpServer`、`bin/mcp.js` 与 `sansheng mcp` 支持 `--role all|router|worker`（默认 `all` 保持 13+ 常见 Harness 零感知兼容）；传入未知 role 立即报错阻断，`tools/call` 严格拦截跨角色越权调用。

## 🎯 专属 UAT 验收项
- [x] `[UAT-01]` (溯源: REQ-01 / AC-1) 【MCP 角色分层列表与注解正常流】
  - **前置与数据**：准备 `createMcpServer` 或 `sansheng mcp` 进程，分别传入 `--role all`、`--role router`、`--role worker`
  - **操作步骤**：发送 `tools/list` 请求并检查返回工具清单与 `annotations`
  - **PRD预期对照**：`all` 返回全量 11 个工具；`router` 与 `worker` 按职责精准裁剪且均附带 `readOnlyHint`/`destructiveHint` 标准注解
- [x] `[UAT-02]` (溯源: REQ-01 / AC-2) 【非法角色参数与 Router 越权调用拦截】
  - **前置与数据**：以 `--role invalid` 启动或以 `--role router` 初始化 MCP Server
  - **操作步骤**：1. 传入非法 role；2. 在 `router` 模式下调用 worker 专属工具或 `sansheng_dispatch_worker(action="sync")`
  - **PRD预期对照**：非法 role 明确报错拒绝；`router` 越权或阻塞调用立即返回错误提示，绝不执行重型同步动作
