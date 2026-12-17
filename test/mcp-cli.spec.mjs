import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createMcpServer, Shangshu } from '../src/index.js';

const CLI_PATH = path.resolve('bin/cli.js');

describe('原生 MCP Server 与 CLI 端到端测试套件', () => {
  it('1. createMcpServer 支持 initialize 与 tools/list（同源暴露 5 个核心工具）', async () => {
    const server = createMcpServer({ cwd: process.cwd() });

    const initResp = await server.handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.strictEqual(initResp.result.serverInfo.name, 'sansheng-liubu');

    const listResp = await server.handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const names = listResp.result.tools.map(t => t.name);
    assert.strictEqual(names.length, 5);
    assert.deepStrictEqual(names.sort(), [
      'sansheng_archive',
      'sansheng_audit_plan',
      'sansheng_recall',
      'sansheng_task_status',
      'sansheng_uat_gate',
    ]);
  });

  it('2. MCP tools/call 可执行 sansheng_task_status 与 sansheng_recall', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-mcp-'));
    try {
      const shangshu = new Shangshu(tmpDir);
      shangshu.createTaskSlice({ id: 'TASK-01', title: '结算模块', boundReqs: ['REQ-01'] });

      const server = createMcpServer({ cwd: tmpDir });
      const statusResp = await server.handleRequest({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'sansheng_task_status', arguments: {} },
      });
      const statusData = JSON.parse(statusResp.result.content[0].text);
      assert.strictEqual(statusData.active, true);
      assert.strictEqual(statusData.sharded, true);

      const recallResp = await server.handleRequest({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'sansheng_recall', arguments: { id: 'TASK-01' } },
      });
      const recallData = JSON.parse(recallResp.result.content[0].text);
      assert.strictEqual(recallData.found, true);
      assert.ok(recallData.content.includes('结算模块'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('3. CLI 支持 sansheng recall --json', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-cli-'));
    try {
      const shangshu = new Shangshu(tmpDir);
      shangshu.createTaskSlice({ id: 'TASK-02', title: 'CLI 验证任务' });

      const out = execFileSync(process.execPath, [CLI_PATH, 'recall', 'TASK-02', '--json'], {
        cwd: tmpDir,
        encoding: 'utf-8',
      });
      const parsed = JSON.parse(out);
      assert.strictEqual(parsed.found, true);
      assert.strictEqual(parsed.id, 'TASK-02');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
