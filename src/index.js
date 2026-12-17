import { Config } from './schema.js';
import { registerSanshengTools } from './dsh/index.js';

// ==========================================
// 1. DeepSeek Harness (dsh) / Cordis 插件入口四要素
// ==========================================

export const name = 'sansheng-liubu';
export const inject = ['tools', 'approval'];
export { Config };

/**
 * Cordis 插件激活入口（极薄映射，零侵入核心）
 */
export function apply(ctx, config = {}) {
  registerSanshengTools(ctx, config);

  if (ctx && typeof ctx.on === 'function') {
    ctx.on('ready', () => {
      ctx.logger?.info?.(`[${name}] 🏛️ 三省六部工作流插件已激活`);
    });
    ctx.on('dispose', () => {
      ctx.logger?.info?.(`[${name}] 插件正在卸载...`);
    });
  }
}

// ==========================================
// 2. 核心编程式 API 导出
// ==========================================

export { Zhongshu } from './core/zhongshu.js';
export { Menxia } from './core/menxia.js';
export { Shangshu, executeArchive } from './core/shangshu.js';
export {
  runInteractiveUAT,
  parseUATBlocks,
  markUATItemPassed,
  findActiveTaskOrPlanPath,
} from './core/uat-runner.js';
export { recallById, extractRelatedRefs } from './core/recall.js';
export { createCoreTools } from './tools/registry.js';
export { createMcpServer, startMcpServer } from './mcp/server.js';
