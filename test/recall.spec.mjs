import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Shangshu, recallById, extractRelatedRefs } from '../src/index.js';

describe('链式召回测试套件 (Recall)', () => {
  it('1. recallById 支持 TASK / REQ / UAT / ARCHIVE 召回与关联指针提取', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-recall-'));
    try {
      const shangshu = new Shangshu(tmpDir);
      shangshu.createTaskSlice({
        id: 'TASK-01',
        title: '订单导出异步化',
        boundReqs: ['REQ-01'],
        content: `- [ ] [REQ-01] 订单导出异步队列\n  - AC-1: 超过 5000 条自动异步\n- [ ] \`[UAT-01]\` (溯源: REQ-01)\n  - PRD预期对照: 返回任务单号`,
      });

      const taskRes = recallById(tmpDir, 'TASK-01');
      assert.strictEqual(taskRes.found, true);
      assert.strictEqual(taskRes.kind, 'TASK');
      assert.ok(taskRes.content.includes('订单导出异步化'));
      assert.ok(taskRes.relatedRefs.some(r => r.id === 'REQ-01'));

      const reqRes = recallById(tmpDir, 'REQ-01');
      assert.strictEqual(reqRes.found, true);
      assert.strictEqual(reqRes.kind, 'REQ');

      const uatRes = recallById(tmpDir, 'UAT-01');
      assert.strictEqual(uatRes.found, true);
      assert.strictEqual(uatRes.kind, 'UAT');

      shangshu.archiveTask('TASK-01');
      const arcRes = recallById(tmpDir, 'ARCHIVE');
      assert.strictEqual(arcRes.found, true);
      assert.strictEqual(arcRes.kind, 'ARCHIVE');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('2. recallById 支持分页续读与路径穿越防护', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-recall-page-'));
    try {
      const shangshu = new Shangshu(tmpDir);
      shangshu.createTaskSlice({
        id: 'TASK-02',
        title: '超长分片',
        content: 'A'.repeat(600),
      });

      const page1 = recallById(tmpDir, 'TASK-02', { offset: 0, limit: 200 });
      assert.strictEqual(page1.found, true);
      assert.strictEqual(page1.truncated, true);
      assert.strictEqual(page1.nextOffset, 200);

      const bad = recallById(tmpDir, 'ARCHIVE:../../package.json');
      assert.strictEqual(bad.found, false);

      const refs = extractRelatedRefs('关联 TASK-01 与 REQ-02 及 UAT-03', 'TASK-01');
      assert.deepStrictEqual(refs.map(r => r.id), ['REQ-02', 'UAT-03']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
