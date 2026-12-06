import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'node:http';
import {
  SubagentAdapter,
  Shangshu,
  Menxia,
  Zhongshu,
  IM_MAX_WORDS,
  countImWords,
  createBizContext,
  auditDiffBizAnchors,
  recallById,
  renderUATChannelSummary,
  parseUATBlocks,
} from '../src/index.js';

describe('SuperAgent 原生渐进桥接测试套件 [REQ-02]', () => {
  let tmpDir;
  let mockServer;
  let daemonUrl;
  let ticketsStore;
  let capturedHeaders;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-sa-bridge-'));
    ticketsStore = new Map();
    capturedHeaders = [];

    mockServer = http.createServer((req, res) => {
      capturedHeaders.push(req.headers);
      if (req.headers['x-orchestrator-request'] !== '1') {
        res.writeHead(403, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden: missing x-orchestrator-request header' }));
        return;
      }

      if (req.method === 'GET' && req.url === '/api/workspaces') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          workspaces: [{ id: 'demo', path: tmpDir, default: true }],
          default_workspace: tmpDir,
        }));
        return;
      }

      let bodyStr = '';
      req.on('data', chunk => { bodyStr += chunk; });
      req.on('end', () => {
        const body = bodyStr ? JSON.parse(bodyStr) : {};

        if (req.method === 'POST' && req.url === '/api/rpc' && body.method === 'intake_external') {
          const p = body.params || {};
          const ticketId = `tkt_${ticketsStore.size + 1}`;
          const ticketObj = {
            id: ticketId,
            title: p.title,
            mandate: p.text,
            runnerMode: p.runner_mode || 'headless',
            stage: { stage: 'working' },
            latest_report: { state: 'progress', summary: 'Worker coding in isolated worktree' },
            stopped: false,
            ended: false,
          };
          ticketsStore.set(ticketId, ticketObj);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({
            ok: true,
            result: {
              trigger: { id: 'trg_01' },
              ticket: { id: ticketId, title: p.title },
            },
          }));
          return;
        }

        if (req.method === 'GET' && req.url?.startsWith('/api/tickets/')) {
          const id = decodeURIComponent(req.url.slice('/api/tickets/'.length));
          const t = ticketsStore.get(id);
          if (!t) {
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: 'Unknown ticket' }));
            return;
          }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(t));
          return;
        }

        if (req.method === 'POST' && req.url?.endsWith('/stop')) {
          const id = decodeURIComponent(req.url.slice('/api/tickets/'.length, -'/stop'.length));
          const t = ticketsStore.get(id);
          if (t) {
            t.stopped = true;
            t.ended = true;
            t.latest_report = { state: 'stopped', summary: body.reason || 'Stopped' };
          }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ stopped: true }));
          return;
        }

        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found' }));
      });
    });

    await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
    const port = mockServer.address().port;
    daemonUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    if (mockServer) {
      await new Promise(resolve => mockServer.close(() => resolve()));
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  it('1. SuperAgent Daemon 在线时自动派发隔离 Worktree Ticket，注入 <=300 Token @biz 微切片并联动回写状态 [UAT-03]', async () => {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'pricing.js'), '// @biz BIZ-20261205-01 [RULE-03]: VIP 阶梯折扣豁免\nexport const calc = () => 1;\n', 'utf-8');

    createBizContext(tmpDir, {
      id: 'BIZ-20261205-01',
      title: 'VIP 定价豁免',
      why: '大客户合同锁价',
      specialLogic: 'RULE-03: 严禁对 VIP 叠加满减扣减',
      reqs: ['REQ-02'],
      rules: ['RULE-03'],
      files: ['src/pricing.js'],
      syncToYongle: false,
    });

    const shangshu = new Shangshu(tmpDir);
    shangshu.createTaskSlice({
      id: 'TASK-01',
      title: '优化 VIP 定价校验',
      boundReqs: ['REQ-02'],
      rules: ['RULE-03'],
    });

    const adapter = new SubagentAdapter({}, { cwd: tmpDir, daemonUrl });
    const startRes = await adapter.startJobAsync({
      id: 'TASK-01',
      title: '优化 VIP 定价校验',
      files: ['src/pricing.js'],
      description: '校验 VIP 阶梯价边界',
      testCmd: 'npm test',
    }, { runnerMode: 'headless' });

    assert.strictEqual(startRes.started, true);
    assert.strictEqual(startRes.backend, 'superagent');
    assert.strictEqual(startRes.ticketId, 'tkt_1');
    assert.ok(capturedHeaders.every(h => h['x-orchestrator-request'] === '1'));

    const storedTicket = ticketsStore.get('tkt_1');
    assert.ok(storedTicket.mandate.includes('Active @biz Guardrails'));
    assert.ok(storedTicket.mandate.includes('BIZ-20261205-01'));
    assert.ok(storedTicket.mandate.includes('Do NOT directly mutate the parent workspace `.sansheng/TASK.md`'));

    // 查询运行中状态
    const runningStatus = await adapter.getJobStatusAsync(startRes.jobId);
    assert.strictEqual(runningStatus.status, 'running');
    assert.ok(runningStatus.logTail.includes('Worker coding in isolated worktree'));

    // 模拟远端 Ticket 完成交付，查询时应自动回写分片记录但保留人工 UAT 未勾选
    storedTicket.latest_report = { state: 'ready', summary: 'All unit tests passed in worktree' };
    storedTicket.stage = { stage: 'person', action: 'review' };

    const doneStatus = await adapter.getJobStatusAsync(startRes.jobId);
    assert.strictEqual(doneStatus.status, 'completed');
    const shardContent = fs.readFileSync(shangshu.getTaskPath('TASK-01'), 'utf-8');
    assert.ok(shardContent.includes('SuperAgent Ticket: `tkt_1`'));
    assert.ok(shardContent.includes('- [ ] `[UAT-01]`'));

    // 再测一个运行中工单的 stop 终止联动
    const startRes2 = await adapter.startJobAsync({ id: 'TASK-02', title: '长耗时分析' });
    assert.strictEqual(startRes2.ticketId, 'tkt_2');
    const stopRes = await adapter.stopJobAsync(startRes2.jobId);
    assert.strictEqual(stopRes.stopped, true);
    assert.strictEqual(ticketsStore.get('tkt_2').stopped, true);
  });

  it('2. 无 SuperAgent Daemon 或连接超时时 0 报错无感回退本地 .sansheng/jobs 子进程 [UAT-04]', async () => {
    const deadUrl = 'http://127.0.0.1:1'; // 未监听端口
    const adapter = new SubagentAdapter({}, { cwd: tmpDir, daemonUrl: deadUrl, driver: 'auto' });

    const startRes = await adapter.startJobAsync({
      id: 'TASK-FALLBACK',
      title: '离线回退验证',
      testCmd: `"${process.execPath}" -e "console.log('LOCAL_FALLBACK_OK');"`,
    }, { probeTimeoutMs: 200 });

    assert.strictEqual(startRes.started, true);
    assert.strictEqual(startRes.backend, 'local');

    let status = await adapter.getJobStatusAsync(startRes.jobId);
    const deadline = Date.now() + 5000;
    while (status.status === 'running' && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 60));
      status = await adapter.getJobStatusAsync(startRes.jobId);
    }
    assert.strictEqual(status.status, 'completed');
    assert.ok(status.logTail.includes('LOCAL_FALLBACK_OK'));
  });

  it('3. BIZ 与 Recall 支持双向 SuperAgent 引用指针 (thread/ticket/trigger) 与边界分页 [UAT-07, UAT-08]', () => {
    createBizContext(tmpDir, {
      id: 'BIZ-20261205-02',
      title: '跨信道澄清决策',
      why: '由飞书群聊 thread/feishu:oc_demo_chat 触发并关联工单',
      superagentRefs: ['thread/feishu:oc_demo_chat', 'ticket/tkt_88', 'trigger/trg_88'],
      reqs: ['REQ-04'],
      syncToYongle: false,
    });

    const recalled = recallById('BIZ-20261205-02', { cwd: tmpDir });
    assert.strictEqual(recalled.found, true);
    assert.ok(recalled.related.some(r => r.id === 'thread/feishu:oc_demo_chat' && r.type === 'SUPERAGENT'));
    assert.ok(recalled.related.some(r => r.id === 'ticket/tkt_88' && r.summary.includes('superagent_read("ticket/tkt_88")')));

    const notFound = recallById('BIZ-20990101-99', { cwd: tmpDir });
    assert.strictEqual(notFound.found, false);

    // 验证超长档案分页截断
    createBizContext(tmpDir, {
      id: 'BIZ-20261205-03',
      title: '超长档案分页测试',
      why: '长文本段落 '.repeat(400),
      syncToYongle: false,
    });
    const paged = recallById('BIZ-20261205-03', { cwd: tmpDir, offset: 0, limit: 300 });
    assert.strictEqual(paged.truncated, true);
    assert.strictEqual(paged.content.length, 300);
    assert.strictEqual(paged.nextOffset, 300);
  });

  it('4. Zhongshu 与 UAT 支持多信道自适应渲染，且多题溢出严格遵守 Intl.Segmenter <=100 词硬上限 [UAT-09, UAT-10]', () => {
    const zhongshu = new Zhongshu();
    const twoQuestions = [
      { id: 1, title: '跨仓改造边界', coordinate: 'bridges.ts', quote: '原生结合', dilemma: '单仓还是双仓', options: ['(Recommended) 双仓松耦合', '仅改单仓'] },
      { id: 2, title: '工兵路由策略', coordinate: 'subagent-adapter.js', quote: 'startJob', dilemma: '自动还是手动', options: ['(Recommended) 自动探测', '显式配置'] },
    ];

    const ideOut = zhongshu.renderChannelQuestions(twoQuestions, { channel: 'ide', cwd: tmpDir });
    assert.strictEqual(ideOut.channel, 'ide');
    assert.ok(ideOut.text.includes('📍 需求坐标'));

    const imOut = zhongshu.renderChannelQuestions(twoQuestions, { channel: 'im-compact', cwd: tmpDir, alignId: 'ALIGN-TEST01' });
    assert.strictEqual(imOut.channel, 'im-compact');
    assert.ok(imOut.wordCount <= IM_MAX_WORDS);
    assert.ok(imOut.text.includes('Q1'));
    assert.ok(fs.existsSync(path.join(tmpDir, '.sansheng', 'align', 'ALIGN-TEST01.md')));

    // 验证 Spill 落盘的 ALIGN-TEST01 可直接通过 recallById 链式召回
    const alignRecalled = recallById('ALIGN-TEST01', { cwd: tmpDir });
    assert.strictEqual(alignRecalled.found, true);
    assert.ok(alignRecalled.content.includes('跨仓改造边界'));

    // 构造 12 道长题压力压测，严格断言 <= 100 词
    const manyQuestions = Array.from({ length: 12 }, (_, idx) => ({
      id: idx + 1,
      title: `复杂分布式事务与多租户缓存一致性边界确认项第${idx + 1}号`,
      coordinate: `src/module${idx}.js`,
      quote: '高并发读写场景下需要保障最终一致性与低延迟体验',
      dilemma: '采用本地事务表轮询投递还是分布式两阶段锁机制',
      options: ['(Recommended) 本地消息表异步幂等投递方案', '强一致分布式读写锁方案', '延迟双删最终一致方案'],
    }));

    const overflowOut = zhongshu.renderChannelQuestions(manyQuestions, { channel: 'im-compact', cwd: tmpDir, alignId: 'ALIGN-OVERFLOW' });
    assert.ok(overflowOut.wordCount <= IM_MAX_WORDS, `Expected <= 100 words, got ${overflowOut.wordCount}`);
    assert.strictEqual(countImWords(overflowOut.text), overflowOut.wordCount);
    assert.ok(overflowOut.omittedCount > 0);
    assert.ok(overflowOut.text.includes('ALIGN-OVERFLOW'));

    // 验证 UAT im-compact 短卡同样 <= 100 词
    const uatBlocks = parseUATBlocks(`- [ ] \`[UAT-01]\` (溯源: REQ-05 / AC-1) 【飞书百词卡片验收】\n  - **PRD预期对照**：消息精炼清晰且不超百词红线\n- [ ] \`[UAT-02]\` (溯源: REQ-05 / AC-2) 【多条折叠验收】\n  - **PRD预期对照**：自动提示剩余待验项`);
    const uatCompact = renderUATChannelSummary(uatBlocks, { channel: 'im-compact', cwd: tmpDir });
    assert.ok(uatCompact.wordCount <= IM_MAX_WORDS);
    assert.ok(uatCompact.text.includes('UAT-01'));
  });

  it('5. 门下省 auditDiffBizAnchors 与 auditPreDispatch 精准拦截无授权删改 @biz/@why 并放行 supersedes 豁免 [REQ-03, UAT-05, UAT-06]', () => {
    createBizContext(tmpDir, {
      id: 'BIZ-20261205-10',
      title: '核心风控红线',
      why: '严禁跳过幂等校验',
      reqs: ['REQ-03'],
      syncToYongle: false,
    });

    const violationDiff = [
      'diff --git a/src/order.js b/src/order.js',
      '--- a/src/order.js',
      '+++ b/src/order.js',
      '@@ -1,3 +1,2 @@',
      '-// @biz BIZ-20261205-10 [RULE-01]: 严禁跳过幂等校验',
      ' export function submitOrder() { return true; }',
    ].join('\n');

    const badAudit = auditDiffBizAnchors(tmpDir, violationDiff);
    assert.strictEqual(badAudit.passed, false);
    assert.strictEqual(badAudit.violations.length, 1);
    assert.strictEqual(badAudit.violations[0].bizId, 'BIZ-20261205-10');
    assert.strictEqual(badAudit.violations[0].severity, 'high');

    // 保留原 @biz 标记的重排不误报
    const safeDiff = [
      'diff --git a/src/order.js b/src/order.js',
      '--- a/src/order.js',
      '+++ b/src/order.js',
      '@@ -1,2 +1,3 @@',
      '-// @biz BIZ-20261205-10 [RULE-01]: 严禁跳过幂等校验',
      '+// @biz BIZ-20261205-10 [RULE-01]: 严禁跳过幂等校验（重排）',
      ' export function submitOrder() { return true; }',
    ].join('\n');
    const safeAudit = auditDiffBizAnchors(tmpDir, safeDiff);
    assert.strictEqual(safeAudit.passed, true);

    // 存在 supersedes 替代档案时自动豁免旧锚点删除
    createBizContext(tmpDir, {
      id: 'BIZ-20261206-01',
      title: '风控规则新口径',
      why: '替代旧口径',
      supersedes: ['BIZ-20261205-10'],
      syncToYongle: false,
    });
    const supersededAudit = auditDiffBizAnchors(tmpDir, violationDiff);
    assert.strictEqual(supersededAudit.passed, true);

    // 验证 Menxia.auditPreDispatch 联合派单前校验
    const menxia = new Menxia();
    const blockedPre = menxia.auditPreDispatch({
      reqs: ['REQ-01', 'REQ-02'],
      tasks: [{ id: 'TASK-01', boundReqs: ['REQ-01'] }],
      cwd: tmpDir,
    });
    assert.strictEqual(blockedPre.passed, false);
    assert.ok(blockedPre.blockingReasons.some(r => r.includes('REQ-02')));

    const passedPre = menxia.auditPreDispatch({
      reqs: ['REQ-01', 'REQ-02'],
      tasks: [{ id: 'TASK-01', boundReqs: ['REQ-01', 'REQ-02'] }],
      cwd: tmpDir,
      diffText: safeDiff,
    });
    assert.strictEqual(passedPre.passed, true);
  });
});
