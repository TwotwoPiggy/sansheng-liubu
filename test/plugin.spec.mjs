import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as plugin from '../src/index.js';

describe('DeepSeek Harness (DSH) / Cordis 极薄适配层测试套件', () => {
  it('1. 遵守 DSH 核心四要素具名导出规范 (严禁 export default)', () => {
    assert.strictEqual(plugin.name, 'sansheng-liubu');
    assert.deepStrictEqual(plugin.inject, ['tools', 'approval']);
    assert.ok(plugin.Config);
    assert.strictEqual(typeof plugin.apply, 'function');
    assert.strictEqual('default' in plugin, false);
  });

  it('2. apply 向 ctx.tools 映射注册全部 5 个核心工具并携带权限元数据', () => {
    const registered = new Map();
    const mockCtx = {
      tools: { register: (t) => registered.set(t.name, t) },
      approval: { request: async () => true },
      on: () => {},
      logger: { info: () => {} },
    };

    plugin.apply(mockCtx, {});
    assert.strictEqual(registered.size, 5);

    const statusTool = registered.get('sansheng_task_status');
    assert.strictEqual(statusTool.permissionTier, 'read-only');
    assert.strictEqual(statusTool.riskLevel, 'low');

    const archiveTool = registered.get('sansheng_archive');
    assert.strictEqual(archiveTool.permissionTier, 'workspace-write');
    assert.strictEqual(archiveTool.riskLevel, 'high');
  });

  it('3. 高危工具 (sansheng_archive) 在审批拒绝时安全取消', async () => {
    const registered = new Map();
    let approvalCalled = false;
    const mockCtx = {
      tools: { register: (t) => registered.set(t.name, t) },
      approval: {
        request: async () => {
          approvalCalled = true;
          return false;
        },
      },
      on: () => {},
    };

    plugin.apply(mockCtx, {});
    const archiveTool = registered.get('sansheng_archive');
    const res = await archiveTool.execute({});
    assert.strictEqual(approvalCalled, true);
    assert.strictEqual(res.cancelled, true);
  });
});
