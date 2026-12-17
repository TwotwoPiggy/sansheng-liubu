import type { Context } from '@deepseek-ai/cordis';
import type { Schema } from '@deepseek-ai/schemastery';

export interface SanshengConfig {
  models?: {
    architectTier?: string;
    workerTier?: string;
  };
  escalationMaxRetries?: number;
}

export declare const name: string;
export declare const inject: readonly ['tools', 'approval'];
export declare const Config: Schema<SanshengConfig>;
export declare function apply(ctx: Context, config?: SanshengConfig): void;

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
