import { createCoreTools } from '../tools/registry.js';

/**
 * DeepSeek Harness (DSH) / Cordis 极薄适配层（依赖反转）
 * - 核心逻辑与 MCP 完全不依赖本文件；本文件仅单向遍历核心工具注册表并映射到 Cordis ctx.tools
 */
export function registerSanshengTools(ctx, config = {}) {
  const tools = createCoreTools(config);
  const registered = [];

  for (const tool of tools) {
    const dshTool = {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
      permissionTier: tool.readOnly ? 'read-only' : 'workspace-write',
      riskLevel: tool.riskLevel,
      async execute(args = {}, execCtx = {}) {
        // 高危操作（如结项归档）接入 Cordis approval 服务确认
        if (tool.riskLevel === 'high' && ctx?.approval?.request) {
          const ok = await ctx.approval.request({
            tool: tool.name,
            reason: `即将执行三省六部高危写操作: ${tool.name}`,
            args,
          });
          if (ok === false) {
            return { cancelled: true, message: `用户已取消执行 ${tool.name}` };
          }
        }
        return tool.execute(args, { cwd: args?.cwd || execCtx?.cwd || ctx?.cwd || process.cwd() });
      },
    };

    if (ctx?.tools?.register) {
      ctx.tools.register(dshTool);
    }
    registered.push(dshTool);
  }

  return registered;
}
