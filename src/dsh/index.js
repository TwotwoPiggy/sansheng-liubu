import { createCodebaseMapTool } from './tools/map-tool.js';
import { createTaskStatusTool } from './tools/status-tool.js';
import { createUatGateTool } from './tools/uat-tool.js';
import { createArchiveTool } from './tools/archive-tool.js';
import { createSyncRulesTool } from './tools/sync-rules-tool.js';
import { createDispatchWorkerTool } from './tools/dispatch-worker-tool.js';
import { createAuditPlanTool } from './tools/audit-plan-tool.js';
import { createRecallTool } from './tools/recall-tool.js';
import { createUpdateTool } from './tools/update-tool.js';
import { createWhyTool } from './tools/why-tool.js';
import { createBizTool } from './tools/biz-tool.js';
import { guardSanshengToolCall, isToolAllowedForRole, normalizeSanshengRole } from './compat.js';

/**
 * 注册三省六部全量（或按 role 裁剪的）DSH 工具集至 Cordis 上下文
 */
export function registerSanshengTools(ctx, config = {}) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') {
    return [];
  }

  const activeRole = normalizeSanshengRole(config?.role || process.env.SANSHENG_ROLE || process.env.SUPERAGENT_ROLE || 'all');

  const allTools = [
    createCodebaseMapTool(config),
    createTaskStatusTool(config),
    createAuditPlanTool(config),
    createUatGateTool(config),
    createArchiveTool(config),
    createSyncRulesTool(config),
    createDispatchWorkerTool(ctx, config),
    createRecallTool(config),
    createUpdateTool(config),
    createWhyTool(config),
    createBizTool(config),
  ];

  const tools = allTools
    .filter(tool => isToolAllowedForRole(tool, activeRole))
    .map(tool => {
      if (activeRole === 'all') return tool;
      const origExecute = tool.execute;
      return {
        ...tool,
        async execute(args = {}) {
          const blocked = guardSanshengToolCall(activeRole, tool, args);
          if (blocked) throw new Error(blocked);
          const effectiveArgs = (activeRole === 'router' && tool.name === 'sansheng_codebase_map' && args.saveToFile === undefined)
            ? { ...args, saveToFile: false }
            : args;
          return origExecute(effectiveArgs);
        },
      };
    });

  tools.forEach(tool => {
    ctx.tools.register(tool);
  });

  return tools;
}
