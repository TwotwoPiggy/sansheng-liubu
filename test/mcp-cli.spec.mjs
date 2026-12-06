import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createMcpServer, Shangshu } from '../src/index.js';

const cliPath = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

describe('DSH + Antigravity 双模兼容测试套件 (MCP Server & CLI)', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-mcp-cli-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  it('1. createMcpServer 支持标准 MCP initialize 与 tools/list (同源暴露全部 11 个工具)', async () => {
    const server = createMcpServer({ cwd: tmpDir });

    const initRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05' },
    });
    assert.strictEqual(initRes.result.serverInfo.name, 'sansheng-liubu');
    assert.ok(initRes.result.capabilities.tools);

    const listRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    const names = listRes.result.tools.map(t => t.name);
    assert.strictEqual(names.length, 11);
    assert.ok(names.includes('sansheng_recall'));
    assert.ok(names.includes('sansheng_dispatch_worker'));
    assert.ok(names.includes('sansheng_update'));
    assert.ok(names.includes('sansheng_why'));
    assert.ok(names.includes('sansheng_biz'));

    const recallTool = listRes.result.tools.find(t => t.name === 'sansheng_recall');
    assert.strictEqual(recallTool.inputSchema.type, 'object');
    assert.ok(recallTool.inputSchema.required.includes('id'));
    assert.strictEqual(recallTool.annotations.readOnlyHint, true);
    assert.strictEqual(recallTool.annotations.destructiveHint, false);
  });

  it('1b. createMcpServer 支持 --role router|worker 分层裁剪与越权/阻塞守卫 [REQ-01]', async () => {
    const routerServer = createMcpServer({ cwd: tmpDir, role: 'router' });
    const workerServer = createMcpServer({ cwd: tmpDir, role: 'worker' });

    const routerTools = (await routerServer.handleMessage({ jsonrpc: '2.0', id: 10, method: 'tools/list' })).result.tools.map(t => t.name);
    const workerTools = (await workerServer.handleMessage({ jsonrpc: '2.0', id: 11, method: 'tools/list' })).result.tools.map(t => t.name);

    assert.strictEqual(routerTools.length, 9);
    assert.ok(routerTools.includes('sansheng_dispatch_worker'));
    assert.ok(!routerTools.includes('sansheng_update'));
    assert.ok(!routerTools.includes('sansheng_sync_rules'));

    assert.deepStrictEqual(workerTools.sort(), [
      'sansheng_biz',
      'sansheng_codebase_map',
      'sansheng_recall',
      'sansheng_why',
    ]);

    // 非法 role 立即阻断
    assert.throws(() => createMcpServer({ cwd: tmpDir, role: 'invalid-role' }), /无效的 sansheng 角色/);

    // Router 禁止调用阻塞式 sync 工兵
    const syncBlocked = await routerServer.handleMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'sansheng_dispatch_worker', arguments: { action: 'sync', taskTitle: 'block test' } },
    });
    assert.strictEqual(syncBlocked.result.isError, true);
    assert.match(syncBlocked.result.content[0].text, /Router 角色严禁调用阻塞式/);

    // Worker 禁止调用 Router 级看板/验收工具及新建顶层 BIZ
    const workerCrossCall = await workerServer.handleMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'sansheng_uat_gate', arguments: { action: 'list' } },
    });
    assert.strictEqual(workerCrossCall.result.isError, true);
    assert.match(workerCrossCall.result.content[0].text, /禁止调用 "router" 级工具/);

    const workerBizCreate = await workerServer.handleMessage({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'sansheng_biz', arguments: { action: 'create', title: 'unauth' } },
    });
    assert.strictEqual(workerBizCreate.result.isError, true);
    assert.match(workerBizCreate.result.content[0].text, /禁止调用 sansheng_biz\(action="create"\)/);
  });

  it('2. createMcpServer tools/call 可直接执行 sansheng_recall 与 sansheng_task_status', async () => {
    const shangshu = new Shangshu(tmpDir);
    shangshu.createTaskSlice({
      id: 'TASK-01',
      title: 'MCP 兼容验证',
      boundReqs: ['REQ-01'],
    }, {
      reqs: [{ id: 'REQ-01', title: '支持 Antigravity MCP', acs: ['暴露全部工具'] }],
    });

    const server = createMcpServer({ cwd: tmpDir });
    const callRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'sansheng_recall',
        arguments: { id: 'TASK-01' },
      },
    });

    assert.strictEqual(callRes.result.isError, false);
    assert.strictEqual(callRes.result.structuredContent.found, true);
    assert.ok(callRes.result.content[0].text.includes('MCP 兼容验证'));
  });

  it('3. CLI 支持 sansheng recall --json 与 sansheng worker status --json', () => {
    const shangshu = new Shangshu(tmpDir);
    shangshu.createTaskSlice({
      id: 'TASK-02',
      title: 'CLI 链式召回验证',
      boundReqs: ['REQ-02'],
    });

    const recallStdout = execFileSync(process.execPath, [cliPath, 'recall', 'TASK-02', '--json'], {
      cwd: tmpDir,
      encoding: 'utf-8',
      windowsHide: true,
    });
    const recallJson = JSON.parse(recallStdout);
    assert.strictEqual(recallJson.found, true);
    assert.strictEqual(recallJson.id, 'TASK-02');

    const workerStdout = execFileSync(process.execPath, [cliPath, 'worker', 'status', '--json'], {
      cwd: tmpDir,
      encoding: 'utf-8',
      windowsHide: true,
    });
    const workerJson = JSON.parse(workerStdout);
    assert.ok(Array.isArray(workerJson));
  });

  it('4. createMcpServer tools/call 支持 sansheng_update (sync-skills) 与 CLI --json 输出', async () => {
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-home-'));
    try {
      fs.mkdirSync(path.join(fakeHome, '.gemini', 'antigravity'), { recursive: true });

      const server = createMcpServer({ cwd: tmpDir, homeDir: fakeHome });
      const callRes = await server.handleMessage({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'sansheng_update',
          arguments: { action: 'sync-skills', skipWorkspace: true },
        },
      });

      assert.strictEqual(callRes.result.isError, false);
      assert.strictEqual(callRes.result.structuredContent.success, true);
      assert.ok(callRes.result.structuredContent.skillsResult.detectedRuntimes.includes('antigravity'));
      assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'antigravity', 'skills', 'sansheng-update', 'SKILL.md')));

      const updateStdout = execFileSync(
        process.execPath,
        [cliPath, 'update', '--skip-npm', '--skip-skills', '--skip-workspace', '--json'],
        { cwd: tmpDir, encoding: 'utf-8', windowsHide: true }
      );
      const parsed = JSON.parse(updateStdout);
      assert.strictEqual(parsed.success, true);
      assert.strictEqual(parsed.pkgResult.status, 'skipped');
    } finally {
      try { fs.rmSync(fakeHome, { recursive: true, force: true }); } catch (_) {}
    }
  });
});
