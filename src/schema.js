/**
 * DeepSeek Harness (dsh) / Cordis 极简配置 Schema (可选依赖 @deepseek-ai/schemastery)
 */

let Schema;
try {
  const mod = await import('@deepseek-ai/schemastery');
  Schema = mod.default || mod;
} catch (_) {
  // @why: 无 schemastery 的独立环境/单测下提供零依赖链式兜底
  function createSchemaNode() {
    const fn = (val) => val;
    fn.default = () => fn;
    fn.description = () => fn;
    fn.min = () => fn;
    fn.max = () => fn;
    return fn;
  }
  Schema = {
    object: () => createSchemaNode(),
    string: () => createSchemaNode(),
    number: () => createSchemaNode(),
    boolean: () => createSchemaNode(),
  };
}

export const Config = Schema.object({
  models: Schema.object({
    architectTier: Schema.string()
      .default('strong')
      .description('中书省对齐与门下省审计使用的主模型层级'),
    workerTier: Schema.string()
      .default('light')
      .description('六部执行派发子代理优先使用的轻量模型层级'),
  }).description('三省六部模型分级策略'),

  escalationMaxRetries: Schema.number()
    .default(2)
    .min(0)
    .max(5)
    .description('子代理连续失败后自动切回主模型接管的重试上限'),
});
