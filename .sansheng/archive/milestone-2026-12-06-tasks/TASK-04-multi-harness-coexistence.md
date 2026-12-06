# 📦 [TASK-04] 13+ 常见 Agent Harness 与 SuperAgent 多端配置无损共存

- **绑定需求**: `[REQ-06]`
- **关联铁律**: `[RULE-01]` `[RULE-02]`
- **耦合等级**: 🟢 独立适配层（面向 IDE / CLI 配置注入与技能模板）
- **目标文件**: `src/tools/vscode-injector.js`, `bin/cli.js`, `SKILL.md`, `src/templates/agents/sansheng.agent.md`, `src/templates/agents/shangshu.agent.md`, `test/vscode-copilot.spec.mjs`

## 🛠️ 微切片实现契约
1. `vscode-injector.js` 与 `sansheng copilot setup` 支持 `--mcp-role auto|all|router|worker|split`（`auto` 模式下检测到 `.vscode/mcp.json` 含 `superagent-worker` 或 `.github/agents/superagent-router.agent.md` 时自动写入 `sansheng` (`--role router`) 与 `sansheng-worker` (`--role worker`)，绝不覆盖已有 `superagent` 配置；普通工作区保持单 `sansheng`）。
2. 更新 `SKILL.md` 与内置 Agent 模板说明双模协同规则，保持 `skill-injector.js` 对 13+ 常见 Harness、软链接保护与非法 JSONC 防御 100% 兼容。

## 🎯 专属 UAT 验收项
- [x] `[UAT-11]` (溯源: REQ-06 / AC-1) 【SuperAgent Split 工作区与普通 Harness 双模注入共存】
  - **前置与数据**：分别准备已安装 `superagent` Split 模式的模拟工作区与纯普通 Copilot/Antigravity 目录
  - **操作步骤**：运行 `injectVSCodeEnhancements` 与 `syncGlobalSkills`
  - **PRD预期对照**：SuperAgent 工作区自动并存 `superagent` 与角色分离的 `sansheng`/`sansheng-worker`；普通目录保持单 `sansheng` 且 13+ 运行时技能同步无损
- [x] `[UAT-12]` (溯源: REQ-06 / AC-2) 【符号链接目录与损坏 JSONC 安全防御】
  - **前置与数据**：在目标工作区构造软链接技能目录与语法损坏的 `.vscode/mcp.json`
  - **操作步骤**：执行配置注入与全局技能同步
  - **PRD预期对照**：软链接完好保留不被覆盖为普通文件，损坏 JSONC 安全阻断告警且不抹除用户原文件
