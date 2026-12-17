#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { Zhongshu } from '../src/core/zhongshu.js';
import { Menxia } from '../src/core/menxia.js';
import { executeArchive } from '../src/core/shangshu.js';
import { runInteractiveUAT, findActiveTaskOrPlanPath } from '../src/core/uat-runner.js';
import { recallById } from '../src/core/recall.js';
import { startMcpServer } from '../src/mcp/server.js';

const PKG_VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf-8')).version || '0.0.0';
const args = process.argv.slice(2);
const command = args[0] || 'help';

if (command !== 'mcp' && command !== '--version' && command !== '-v' && !args.includes('--json')) {
  console.log(`🏛️ 【三省六部 (sansheng-liubu)】极简 AI 研发工作流引擎 v${PKG_VERSION}`);
}

function getFlagValue(cliArgs, flag) {
  const eq = cliArgs.find(a => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  const idx = cliArgs.indexOf(flag);
  return idx > -1 && cliArgs[idx + 1] ? cliArgs[idx + 1] : undefined;
}

async function main() {
  switch (command) {
    case 'init':
      initProject();
      break;
    case 'status':
      showStatus();
      break;
    case 'audit':
    case 'audit-plan':
      handleAuditPlan();
      break;
    case 'uat':
      await runInteractiveUAT();
      break;
    case 'recall':
      handleRecall(args.slice(1));
      break;
    case 'archive':
      executeArchive();
      break;
    case '--version':
    case '-v':
      console.log(PKG_VERSION);
      break;
    case 'mcp': {
      const rawCwd = getFlagValue(args.slice(1), '--cwd');
      startMcpServer({ cwd: rawCwd ? path.resolve(rawCwd) : process.cwd() });
      break;
    }
    case 'help':
    case '--help':
    case '-h':
    default:
      showHelp();
      break;
  }
}

function initProject() {
  const cwd = process.cwd();
  const sanshengDir = path.join(cwd, '.sansheng');
  fs.mkdirSync(sanshengDir, { recursive: true });

  const configPath = path.join(sanshengDir, 'config.json');
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        models: { architectTier: 'strong', workerTier: 'light' },
        escalationMaxRetries: 2,
      }, null, 2) + '\n',
      'utf-8'
    );
    console.log(`✅ 已初始化配置文件: .sansheng/config.json`);
  }

  const roadmapPath = path.join(sanshengDir, 'ROADMAP.md');
  if (!fs.existsSync(roadmapPath)) {
    fs.writeFileSync(roadmapPath, `# 项目演进总纲 (ROADMAP)\n\n- [ ] Phase 1: 初始阶段\n`, 'utf-8');
    console.log(`✅ 已初始化总纲文件: .sansheng/ROADMAP.md`);
  }

  console.log(`\n🎉 工作区初始化完成！在对话中直接输入需求或 /sansheng 即可开始。`);
}

function showStatus() {
  const cwd = process.cwd();
  const taskPath = findActiveTaskOrPlanPath(cwd);
  if (!taskPath) {
    console.log(`ℹ️ 当前无活跃 TASK.md，处于中书省 ALIGN（需求对齐）状态。`);
    return;
  }
  const lines = fs.readFileSync(taskPath, 'utf-8').split(/\r?\n/);
  const items = lines.filter(l => /^\s*-\s*\[[ xX]\]/.test(l));
  console.log(`\n📦 当前活跃进度 (${path.relative(cwd, taskPath)}):`);
  items.forEach(t => console.log(`  ${t}`));
}

function handleAuditPlan() {
  const cwd = process.cwd();
  const taskPath = findActiveTaskOrPlanPath(cwd);
  if (!taskPath) {
    console.log(`⚠️ 未找到活跃 TASK.md，无法执行门下省反向审计。`);
    process.exitCode = 1;
    return;
  }
  const md = fs.readFileSync(taskPath, 'utf-8');
  const reqs = new Zhongshu().parseRequirementsFromMarkdown(md);
  const menxia = new Menxia();
  const res = menxia.auditPlan(reqs, md);
  if (res.passed) {
    console.log(`✅ [门下省放行] 需求覆盖率 100% (${res.totalReqs} 项 REQ / ${res.totalTasks} 项 Task)`);
  } else {
    console.log(menxia.generateRejectionReport(res));
    process.exitCode = 1;
  }
}

function handleRecall(cliArgs) {
  const id = cliArgs.find(a => !a.startsWith('-'));
  const offset = Number(getFlagValue(cliArgs, '--offset') || 0);
  const limit = Number(getFlagValue(cliArgs, '--limit') || 2000);
  const asJson = cliArgs.includes('--json');
  const res = recallById(process.cwd(), id, { offset, limit });
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (!res.found) {
    console.log(`⚠️ ${res.error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`\n🔎 [${res.kind}] ${res.id} (${res.sourcePath})`);
  console.log(res.content);
  if (res.truncated) {
    console.log(`\n... 还有更多内容，续读命令: sansheng recall ${res.id} --offset ${res.nextOffset}`);
  }
}

function showHelp() {
  console.log(`
用法:
  sansheng init                 初始化 .sansheng/ 工作区配置与 ROADMAP.md
  sansheng status               查看当前活跃 TASK.md 进度
  sansheng audit-plan           门下省门禁：100% 需求覆盖率反向审计
  sansheng uat                  终端交互式 UAT 验收
  sansheng recall <id>          按 ID 分页召回 (TASK-xx / REQ-xx / UAT-xx / ARCHIVE)
  sansheng archive              归档当前阶段/结项并清理活跃任务板
  sansheng mcp [--cwd <path>]   启动原生 stdio MCP Server（暴露 5 个核心工具）
  sansheng --version            查看当前版本号
`);
}

main().catch((err) => {
  console.error(`❌ 执行失败: ${err.message}`);
  process.exit(1);
});
