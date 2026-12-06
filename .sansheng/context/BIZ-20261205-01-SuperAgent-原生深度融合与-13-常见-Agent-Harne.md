---
id: BIZ-20261205-01
title: SuperAgent 原生深度融合与 13+ 常见 Agent Harness 双模兼容引擎
status: active
createdAt: 2026-12-05
updatedAt: 2026-12-06
externalRef: ""
reqs:
  - REQ-01
  - REQ-02
  - REQ-03
  - REQ-04
  - REQ-05
  - REQ-06
rules: [RULE-01, RULE-02, RULE-03, RULE-04]
supersedes: []
supersededBy: []
relatedBiz: []
files:
  - src/mcp/server.js
  - src/tools/subagent-adapter.js
  - src/core/menxia.js
  - src/core/recall.js
  - src/core/zhongshu.js
  - src/tools/vscode-injector.js
  - SKILL.md
  - bin/cli.js
  - bin/mcp.js
  - src/core/biz-context.js
  - src/core/uat-runner.js
  - src/dsh/compat.js
  - src/dsh/index.js
  - src/dsh/tools/archive-tool.js
  - src/dsh/tools/audit-plan-tool.js
  - src/dsh/tools/biz-tool.js
  - src/dsh/tools/dispatch-worker-tool.js
  - src/dsh/tools/map-tool.js
  - src/dsh/tools/recall-tool.js
  - src/dsh/tools/status-tool.js
  - src/dsh/tools/sync-rules-tool.js
  - src/dsh/tools/uat-tool.js
  - src/dsh/tools/update-tool.js
  - src/dsh/tools/why-tool.js
  - src/index.js
  - src/templates/agents/sansheng.agent.md
  - src/templates/agents/shangshu.agent.md
  - test/mcp-cli.spec.mjs
  - test/vscode-copilot.spec.mjs
  - src/tools/superagent-client.js
  - test/superagent-bridge.spec.mjs
symbols: []
commits: [20cbfae]
yongleSynced: false
---

# [BIZ-20261205-01] SuperAgent 原生深度融合与 13+ 常见 Agent Harness 双模兼容引擎

## 业务背景 (Why)
- 打通 sansheng-liubu 与 universal-superagent 在角色裁剪、隔离 Worktree 工兵调度、门下省三阶段确定性门禁、双向 Chain-of-Recall 与 IM <=100 词交互上的结构性断层，同时 100% 保持对 13+ 常见 Agent Harness 的零依赖独立运行能力。

## 关键决策与取舍 (Decisions)
- Q1 拍板双仓松耦合升级（sansheng 保持 0 依赖独立发包 + universal-superagent 补齐 Stage 预检与 sansheng/<id> 投影）
- Q2 拍板 SubagentAdapter 自动渐进路由（探测环境变量/Daemon 存活走 Ticket，未就绪无感回退本地 jobs）
- Q3 拍板门下省分级守门（派单前 REQ 漏项硬封驳；Worker review 阶段检测到无授权删改生效 @biz/@why 直接 0-Token 自动 rework）
- Q4 拍板落实 REQ-01~REQ-06 全链路内核与多信道闭环

## 特殊逻辑与边界红线 (Special Logic)
- RULE-01 零硬依赖与跨端兼容：严禁引入外部运行时 npm 依赖或直接 import @superagent/*
- RULE-02 Router 非阻塞守卫：router 角色严禁暴露写源码或 >5s 阻塞同步工兵
- RULE-03 刚性预算护栏：@biz 切片 <=300 Token，IM 紧凑卡经 Intl.Segmenter 校验 <=100 词
- RULE-04 Worktree 写入隔离：禁止隔离 Worker 跨目录裸写主工作区 .sansheng/TASK.md
