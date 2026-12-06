/**
 * DSH Tool 定义辅助兼容层 (基于 @deepseek-ai/dsh-tools defineTool)
 */

let dshDefineTool;
try {
  const dshToolsPkg = await import('@deepseek-ai/dsh-tools');
  dshDefineTool = dshToolsPkg.defineTool || dshToolsPkg.default?.defineTool;
} catch (_) {
  // 当在独立环境/单测 Mock 中运行时，提供标准包装
  dshDefineTool = (toolDef) => {
    return {
      ...toolDef,
      __isDshTool: true
    };
  };
}

export const VALID_SANSHENG_ROLES = ['all', 'router', 'worker'];

export function normalizeSanshengRole(rawRole = 'all') {
  const normalized = String(rawRole || 'all').trim().toLowerCase();
  if (!VALID_SANSHENG_ROLES.includes(normalized)) {
    throw new Error(`无效的 sansheng 角色 "${rawRole}"，仅支持: ${VALID_SANSHENG_ROLES.join(' | ')}`);
  }
  return normalized;
}

export function isToolAllowedForRole(tool, role = 'all') {
  const activeRole = normalizeSanshengRole(role);
  if (activeRole === 'all') return true;
  const toolRole = tool?.role || 'shared';
  if (toolRole === 'shared') return true;
  return toolRole === activeRole;
}

export function guardSanshengToolCall(role, tool, args = {}) {
  const activeRole = normalizeSanshengRole(role);
  if (!tool) return `未知工具`;
  if (!isToolAllowedForRole(tool, activeRole)) {
    return `角色守卫阻断：当前会话角色为 "${activeRole}"，禁止调用 "${tool.role || 'ops'}" 级工具 [${tool.name}]`;
  }
  // @biz BIZ-20261205-01 [RULE-02]: SuperAgent Router 严禁执行阻塞式同步工兵，强制走异步 start/status/stop
  if (activeRole === 'router' && tool.name === 'sansheng_dispatch_worker') {
    const action = String(args?.action || 'sync').trim().toLowerCase();
    if (action === 'sync') {
      return '角色守卫阻断：Router 角色严禁调用阻塞式 sansheng_dispatch_worker(action="sync")，请改用 action="start" 异步派发';
    }
  }
  // @biz BIZ-20261205-01 [RULE-04]: 隔离 Worker 仅允许查询/关联已有业务档案，禁止越权新建顶层业务口径
  if (activeRole === 'worker' && tool.name === 'sansheng_biz') {
    const action = String(args?.action || 'list').trim().toLowerCase();
    if (action === 'create') {
      return '角色守卫阻断：Worker 角色禁止调用 sansheng_biz(action="create") 新建顶层业务口径，请由 Router/中书省创建或改用 action="link"';
    }
  }
  return null;
}

export function defineTool(toolDef) {
  // 校验必须具备的 DSH 核心元数据
  if (!toolDef.name) throw new Error('Tool 必须包含 name');
  if (!toolDef.description) throw new Error(`Tool [${toolDef.name}] 必须包含 description`);
  if (!toolDef.permissionTier) throw new Error(`Tool [${toolDef.name}] 必须声明 permissionTier`);
  if (!toolDef.riskLevel) throw new Error(`Tool [${toolDef.name}] 必须声明 riskLevel`);
  if (typeof toolDef.execute !== 'function') throw new Error(`Tool [${toolDef.name}] 必须提供 execute 实现`);

  const isReadOnly = toolDef.permissionTier === 'read-only' || toolDef.permissionTier === 'workspace-read';
  const isDestructive = toolDef.permissionTier === 'dangerous' || toolDef.riskLevel === 'high';
  const normalizedDef = {
    ...toolDef,
    role: toolDef.role || 'shared',
    annotations: {
      readOnlyHint: isReadOnly,
      destructiveHint: isDestructive,
      ...(toolDef.annotations || {}),
    },
  };

  return dshDefineTool(normalizedDef);
}
