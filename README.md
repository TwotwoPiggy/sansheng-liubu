# 🏛️ 三省六部 (sansheng-liubu)

**极简、零运行时依赖的跨环境 AI 研发工作流引擎**（原生支持 stdio MCP、CLI 与 DeepSeek Harness / Cordis 插件）。

---

## 🤖 Agent 安装 / 更新执行指南 (Agent Guide)

> **给 AI Agent 的确定性操作手册**：本项目刻意不内置冗余的 `install` / `update` 自更新与多宿主注入器脚本；当用户要求「安装 / 接入 / 更新 / 卸载 sansheng-liubu」时，由 Agent 按以下 3 步直接执行即可，无需猜测。

### 1. 判断环境与宿主目标

- **环境要求**：Node.js `>= 18.0.0`（可先执行 `node -v` 确认）。
- **单一 Skill 事实源**：包根目录的 `SKILL.md`（目标文件名固定为 `<skillsDir>/sansheng-liubu/SKILL.md`）。
- **主流宿主路径映射**（按用户当前 IDE / Agent 选择对应目录，同步前若目标为软链接请跳过保留）：

| 宿主 / AI 运行时 | 全局 Skills 目录 | MCP 配置文件（可选） |
| :--- | :--- | :--- |
| **Antigravity** | `~/.gemini/antigravity/skills/sansheng-liubu/SKILL.md` | `~/.gemini/antigravity/mcp_config.json` |
| **VS Code Copilot** | `~/.copilot/skills/sansheng-liubu/SKILL.md` | `~/.copilot/mcp-config.json`（或工作区 `.vscode/mcp.json`） |
| **Claude Code** | `~/.claude/skills/sansheng-liubu/SKILL.md` | `.mcp.json` / `~/.claude.json` |
| **Cursor** | `~/.cursor/skills/sansheng-liubu/SKILL.md` | `.cursor/mcp.json` / `~/.cursor/mcp.json` |
| **Codex** | `~/.codex/skills/sansheng-liubu/SKILL.md` | — |
| **Windsurf** | `~/.codeium/windsurf/skills/sansheng-liubu/SKILL.md` | `~/.codeium/windsurf/mcp_config.json` |
| **OpenCode** | `~/.config/opencode/skills/sansheng-liubu/SKILL.md` | — |
| **Trae / Qoder / `.agents`** | `~/.trae/skills/`、`~/.qoder/skills/`、`~/.agents/skills/` | — |

### 2. 执行安装、更新或卸载

#### 场景 A：常规用户（NPM 全局安装，推荐）

```bash
# 1. 安装或升级全局 CLI
npm install -g sansheng-liubu@latest

# 2. 定位全局包内的 SKILL.md 路径
node -e "console.log(require('path').join(require('child_process').execSync('npm root -g').toString().trim(), 'sansheng-liubu', 'SKILL.md'))"
```

将上述输出的 `SKILL.md` 复制到步骤 1 对应的宿主目录（如 `~/.gemini/antigravity/skills/sansheng-liubu/SKILL.md`）。若需在当前项目启用 `.sansheng/` 工作区配置，再执行 `sansheng init`。

#### 场景 B：从 GitHub 源码安装 / 本地开发

```bash
# 首次克隆（国内网络可加 -c http.proxy=http://127.0.0.1:10808）
git clone https://github.com/TwotwoPiggy/sansheng-liubu.git
cd sansheng-liubu
npm link
```

随后将仓库根目录 `./SKILL.md` 复制（或软链接）到目标宿主的 `skills/sansheng-liubu/SKILL.md`。

#### 场景 C：更新到最新版

- **NPM 安装用户**：执行 `npm install -g sansheng-liubu@latest`，再重新复制最新的 `SKILL.md` 覆盖目标宿主目录（保留软链接）。
- **源码仓用户**：在源码目录执行 `git pull`，若宿主使用的是硬拷贝则同步覆盖 `SKILL.md`（若为软链接则自动生效）。

#### 场景 D：卸载清理

```bash
npm uninstall -g sansheng-liubu
```

然后删除目标宿主下的 `skills/sansheng-liubu/` 目录，并从宿主 MCP 配置文件中移除 `sansheng-liubu` 条目（如有）。

#### 可选：接入原生 stdio MCP Server（仅暴露 5 个核心工具）

- **Antigravity / Cursor / Claude / Copilot 全局**（`mcpServers`）：
```json
{
  "mcpServers": {
    "sansheng-liubu": {
      "command": "npx",
      "args": ["-y", "sansheng-liubu", "mcp"]
    }
  }
}
```
- **VS Code 工作区**（`.vscode/mcp.json`）：`"servers": { "sansheng-liubu": { "type": "stdio", "command": "npx", "args": ["-y", "sansheng-liubu", "mcp"] } }`
- **纯 Skill 模式**：若仅需工作流约束且不强依赖 MCP 工具，**只同步 `SKILL.md` 即可工作**，无需配置 MCP。

### 3. 验证与生效提示

```bash
sansheng --version   # 确认 CLI 可用与版本号
sansheng status      # 在目标项目快速验证
```

- 安装或更新完成后，**提示用户重启 Agent 或在 VS Code 执行 `Developer: Reload Window`**，以加载最新的 `/sansheng-liubu` Skill 与 MCP 工具。

---

## 核心理念：专注研发流程本身

- **Lite / Full 双模分流**：小改动走 Lite 极速流（简明确认 → 编码 → 单测），跨模块复杂需求走 Full 全门禁（中书 ALIGN → 门下 PLAN → 尚书 RUN → UAT → 归档）。
- **零重复造轮子**：代码拓扑交给 `zhifangsi` / `lsp`，避坑经验交给 `yongle-dadian`，后台子代理交给宿主原生能力，本引擎专注把“需求不漏、门禁不虚、交付可控”做到极致。
- **单一工具事实源 + 依赖反转**：5 个核心工具定义在 [src/tools/registry.js](./src/tools/registry.js)，原生 MCP Server 与 ~40 行的极薄 DSH 适配层均直接映射，零侵入、零重复。

## 核心命令与工具（5 合 1）

| CLI 命令 | MCP / DSH 工具 | 说明 |
| :--- | :--- | :--- |
| `sansheng init` | — | 初始化当前工作区的 `.sansheng/config.json` 与 `ROADMAP.md` |
| `sansheng status` | `sansheng_task_status` | 查看活跃 `TASK.md` 与任务分片进度 |
| `sansheng audit-plan` | `sansheng_audit_plan` | 门下省 100% 需求覆盖率反向审计 |
| `sansheng uat` | `sansheng_uat_gate` | 交互式 UAT 验收清单管理与自愈 |
| `sansheng recall <id>` | `sansheng_recall` | 按 ID（`TASK-xx` / `REQ-xx` / `UAT-xx` / `ARCHIVE`）分页召回 |
| `sansheng archive` | `sansheng_archive` | 归档任务板、更新 ROADMAP 并清理临时文件 |
| `sansheng mcp [--cwd <dir>]` | — | 启动原生 stdio MCP Server |

## 架构目录

```text
bin/
  cli.js               # 极简 CLI 入口
  mcp.js               # stdio MCP 快捷入口
src/
  core/
    zhongshu.js        # 中书省：需求原子化 [REQ-xx] 与四要素质询
    menxia.js          # 门下省：100% 覆盖率审计与封驳
    shangshu.js        # 尚书省：任务分片、微切片与两级归档
    uat-runner.js      # 四要素 UAT 解析与交互式验收
    recall.js          # TASK/REQ/UAT/ARCHIVE 按需分页召回
  tools/
    registry.js        # 5 个核心工具单一事实源（协议无关）
  mcp/server.js        # 零依赖原生 stdio MCP Server
  dsh/index.js         # 极薄 Cordis / DSH 插件适配层（~40 行）
```

## 开源协议

MIT
