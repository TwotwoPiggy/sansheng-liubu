import fs from 'fs';
import path from 'path';
import http from 'node:http';
import https from 'node:https';
import { getFileBizBrief } from '../core/biz-context.js';
import { Shangshu } from '../core/shangshu.js';

export const DEFAULT_SUPERAGENT_DAEMON_URL = 'http://127.0.0.1:3088';
const MAX_BIZ_SLICE_CHARS = 1200; // ~300 Tokens 硬上限

function normalizeComparablePath(p = '') {
  if (!p) return '';
  const resolved = path.resolve(String(p));
  const unified = resolved.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? unified.toLowerCase() : unified;
}

function isWorkspaceManaged(cwd, workspacesPayload = {}) {
  const target = normalizeComparablePath(cwd);
  if (!target) return false;

  const candidates = [];
  if (Array.isArray(workspacesPayload.workspaces)) {
    for (const item of workspacesPayload.workspaces) {
      if (item?.path) candidates.push(item.path);
    }
  }
  if (workspacesPayload.default_workspace) {
    candidates.push(workspacesPayload.default_workspace);
  }

  return candidates.some(ws => {
    const base = normalizeComparablePath(ws);
    return base && (target === base || target.startsWith(`${base}/`));
  });
}

/**
 * 嗅探当前进程环境变量中的 SuperAgent 上下文
 */
export function detectSuperAgentEnv(env = process.env) {
  const daemonUrl = String(env.SUPERAGENT_DAEMON_URL || '').trim();
  const ticketId = String(env.SUPERAGENT_TICKET_ID || '').trim();
  const role = String(env.SUPERAGENT_ROLE || '').trim().toLowerCase();
  const channel = String(env.SUPERAGENT_CHANNEL || '').trim().toLowerCase();
  const byomToken = String(env.SUPERAGENT_BYOM_TOKEN || '').trim();

  const hasExplicitEnv = Boolean(daemonUrl || ticketId || role || channel);
  return {
    active: hasExplicitEnv,
    daemonUrl: daemonUrl || DEFAULT_SUPERAGENT_DAEMON_URL,
    explicitDaemonUrl: Boolean(daemonUrl),
    ticketId,
    role,
    channel,
    byomToken,
  };
}

/**
 * 零依赖向 SuperAgent Daemon 发送 JSON HTTP 请求
 */
export function requestDaemonJson(baseUrl, method, apiPath, body = undefined, options = {}) {
  const timeoutMs = options.timeoutMs ?? 1500;
  const token = options.token || process.env.SUPERAGENT_BYOM_TOKEN || '';

  return new Promise((resolve, reject) => {
    let urlObj;
    try {
      const normalizedBase = String(baseUrl || DEFAULT_SUPERAGENT_DAEMON_URL).replace(/\/+$/, '');
      urlObj = new URL(apiPath.startsWith('/') ? apiPath : `/${apiPath}`, `${normalizedBase}/`);
    } catch (err) {
      reject(new Error(`无效的 SuperAgent Daemon URL: ${err.message}`));
      return;
    }

    const transport = urlObj.protocol === 'https:' ? https : http;
    const payloadStr = body !== undefined ? JSON.stringify(body) : '';

    // @biz BIZ-20261205-01 [RULE-01]: SuperAgent Daemon sameOriginGuard 强制要求 x-orchestrator-request='1' 与 Loopback Host
    const headers = {
      host: urlObj.host,
      accept: 'application/json',
      'x-orchestrator-request': '1',
      ...(payloadStr ? {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(payloadStr),
      } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };

    const req = transport.request(
      {
        protocol: urlObj.protocol,
        hostname: urlObj.hostname,
        port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
        path: `${urlObj.pathname}${urlObj.search}`,
        method: method.toUpperCase(),
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', chunk => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8').trim();
          let data = {};
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (_) {
              data = { raw: text };
            }
          }
          const status = res.statusCode || 500;
          if (status >= 200 && status < 300) {
            resolve({ ok: true, status, data });
          } else {
            reject(new Error(data?.error || `Daemon HTTP ${status}`));
          }
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`SuperAgent Daemon 请求超时 (${timeoutMs}ms)`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (payloadStr) {
      req.write(payloadStr);
    }
    req.end();
  });
}

/**
 * 探测本机/指定 SuperAgent Daemon 是否存活及是否托管当前工作区
 */
export async function probeSuperAgentDaemon(options = {}) {
  const envInfo = detectSuperAgentEnv(options.env || process.env);
  const daemonUrl = options.daemonUrl || envInfo.daemonUrl || DEFAULT_SUPERAGENT_DAEMON_URL;
  const timeoutMs = options.timeoutMs ?? 500;
  const cwd = options.cwd || process.cwd();
  const requireWorkspaceMatch = Boolean(options.requireWorkspaceMatch);

  try {
    const res = await requestDaemonJson(daemonUrl, 'GET', '/api/workspaces', undefined, {
      timeoutMs,
      token: options.token || envInfo.byomToken,
    });
    const matched = isWorkspaceManaged(cwd, res.data);
    // @biz BIZ-20261205-01 [RULE-01]: 无显式环境变量时仅对 Daemon 已注册工作区自动启用 Ticket 派发，防止临时目录单测误灌生产工单
    const eligible = requireWorkspaceMatch ? matched : true;
    return {
      reachable: true,
      eligible,
      matchedWorkspace: matched,
      daemonUrl,
      workspaces: res.data?.workspaces || [],
    };
  } catch (err) {
    return {
      reachable: false,
      eligible: false,
      matchedWorkspace: false,
      daemonUrl,
      error: err.message,
    };
  }
}

/**
 * 组装投喂给隔离 Worktree Worker 的纯净微切片 Mandate（含 <=300 Token @biz 预算护栏）
 */
export function buildSuperAgentMandate(cwd, task = {}, options = {}) {
  const taskId = String(task.id || 'TASK-AUTO').trim().toUpperCase();
  const title = String(task.title || task.name || '单任务执行').trim();
  const files = Array.isArray(task.files) ? task.files.filter(Boolean) : [];
  const sections = [`# [${taskId}] ${title}`];

  if (files.length > 0) {
    sections.push(`## Target Files\n${files.map(f => `- \`${f}\``).join('\n')}`);
  }

  // 若本地分片文件存在，提取其中的 REQ / RULE 约束摘要
  try {
    const shangshu = new Shangshu(cwd);
    const shardPath = shangshu.getTaskPath(taskId);
    if (shardPath && fs.existsSync(shardPath)) {
      const parsed = shangshu.parseTaskContent(fs.readFileSync(shardPath, 'utf-8'), shardPath, path.basename(shardPath));
      if (parsed.boundReqs.length > 0 || parsed.boundRules.length > 0) {
        const metaLines = [];
        if (parsed.boundReqs.length > 0) metaLines.push(`- Bound Requirements: ${parsed.boundReqs.join(', ')}`);
        if (parsed.boundRules.length > 0) metaLines.push(`- Bound Invariants: ${parsed.boundRules.join(', ')}`);
        sections.push(`## Traceability Contract\n${metaLines.join('\n')}`);
      }
    }
  } catch (_) {}

  if (task.description && String(task.description).trim()) {
    sections.push(`## Task Specification\n${String(task.description).trim()}`);
  }

  // @biz BIZ-20261205-01 [RULE-03]: 按关联文件提取生效 @biz 红线并硬性限制 <= 300 Token (约 1200 字符)，无关联文件 0 膨胀
  if (files.length > 0) {
    const maxChars = options.maxBizChars ?? MAX_BIZ_SLICE_CHARS;
    const briefs = [];
    let usedChars = 0;
    for (const relFile of files) {
      const brief = getFileBizBrief(cwd, relFile, { maxTokens: 150 });
      if (!brief || !brief.trim()) continue;
      const clean = brief.trim();
      if (usedChars + clean.length > maxChars) {
        const remain = maxChars - usedChars;
        if (remain > 60) {
          briefs.push(`${clean.slice(0, remain - 16)}...(预算截断)`);
        }
        break;
      }
      briefs.push(clean);
      usedChars += clean.length + 1;
    }
    if (briefs.length > 0) {
      sections.push(`## Active @biz Guardrails (<=300 Tokens)\n${briefs.join('\n')}`);
    }
  }

  if (task.testCmd && String(task.testCmd).trim()) {
    sections.push(`## Verification Gate Command\n\`${String(task.testCmd).trim()}\``);
  }

  // @biz BIZ-20261205-01 [RULE-04]: 物理隔离 Worktree 内的 Worker 禁止跨目录直接改写主工作区 TASK.md
  sections.push(
    `## Worktree Isolation Guard\nExecute edits and tests strictly inside your assigned isolated worktree. Do NOT directly mutate the parent workspace \`.sansheng/TASK.md\`; report progress and terminal gate status via SuperAgent worker tools.`
  );

  return sections.join('\n\n');
}

/**
 * 将三省六部分片 Task 派发为 SuperAgent 隔离 Worktree Ticket
 */
export async function dispatchTaskToSuperAgent(cwd, task = {}, options = {}) {
  const envInfo = detectSuperAgentEnv(options.env || process.env);
  const daemonUrl = options.daemonUrl || envInfo.daemonUrl || DEFAULT_SUPERAGENT_DAEMON_URL;
  const timeoutMs = options.timeoutMs ?? 3000;
  const taskId = String(task.id || 'TASK-AUTO').trim().toUpperCase();
  const title = `[${taskId}] ${String(task.title || '六部工兵任务').trim()}`;
  const mandate = buildSuperAgentMandate(cwd, { ...task, id: taskId }, options);

  const rpcParams = {
    external_id: `sansheng:${taskId}:${Date.now().toString(36)}`,
    actor_id: 'sansheng-shangshu',
    title,
    text: mandate,
    workspace: path.resolve(cwd),
    auto_accept: true,
    ...(options.runnerMode ? { runner_mode: options.runnerMode } : {}),
    ...(options.harness ? { harness: options.harness } : {}),
    ...(options.nodeId ? { node_id: options.nodeId } : {}),
    meta: {
      origin: 'sansheng-liubu',
      taskId,
      files: Array.isArray(task.files) ? task.files : [],
    },
  };

  const intakeRes = await requestDaemonJson(
    daemonUrl,
    'POST',
    '/api/rpc',
    { method: 'intake_external', params: rpcParams },
    { timeoutMs, token: options.token || envInfo.byomToken }
  );

  const payload = intakeRes.data?.result || intakeRes.data || {};
  let ticket = payload.ticket;
  const triggerId = payload.trigger?.id || payload.trigger?.trigger_id || '';

  if (!ticket && triggerId) {
    const routeRes = await requestDaemonJson(
      daemonUrl,
      'POST',
      '/api/rpc',
      {
        method: 'route',
        params: {
          decisions: [{
            kind: 'accept',
            trigger_id: triggerId,
            title,
            workspace: path.resolve(cwd),
            ...(options.runnerMode ? { runner_mode: options.runnerMode } : {}),
            ...(options.harness ? { harness: options.harness } : {}),
            ...(options.nodeId ? { node_id: options.nodeId } : {}),
          }],
        },
      },
      { timeoutMs, token: options.token || envInfo.byomToken }
    );
    const routeData = routeRes.data?.result || routeRes.data || {};
    ticket = routeData.results?.[0]?.ticket;
  }

  const ticketId = ticket?.id || ticket?.ticket_id || '';
  if (!ticketId) {
    throw new Error('SuperAgent Daemon 未返回有效 ticketId');
  }

  return {
    ok: true,
    daemonUrl,
    ticketId,
    triggerId,
    ticket,
    mandate,
  };
}

/**
 * 查询远端 SuperAgent Ticket 实时状态并映射为三省六部 Job 状态语义
 */
export async function querySuperAgentTicket(daemonUrl, ticketId, options = {}) {
  const res = await requestDaemonJson(
    daemonUrl || DEFAULT_SUPERAGENT_DAEMON_URL,
    'GET',
    `/api/tickets/${encodeURIComponent(ticketId)}`,
    undefined,
    { timeoutMs: options.timeoutMs ?? 1500, token: options.token }
  );

  const t = res.data || {};
  const reportState = t.latest_report?.state || t.report?.state || t.state || '';
  const stageObj = t.stage || {};
  const summary = t.latest_report?.summary || t.report?.summary || t.summary || '';

  let mappedStatus = 'running';
  if (reportState === 'failed' || stageObj.action === 'failed') {
    mappedStatus = 'failed';
  } else if (t.stopped === true || reportState === 'stopped') {
    mappedStatus = 'stopped';
  } else if (reportState === 'ready' || stageObj.action === 'review' || stageObj.action === 'delivery' || (t.ended === true && reportState !== 'failed')) {
    mappedStatus = 'completed';
  }

  return {
    ok: true,
    ticketId,
    status: mappedStatus,
    ticketStage: stageObj.stage || reportState || 'working',
    summary,
    raw: t,
  };
}

/**
 * 主动停止远端 SuperAgent Ticket
 */
export async function stopSuperAgentTicket(daemonUrl, ticketId, reason = 'Stopped by sansheng-liubu Shangshu', options = {}) {
  const res = await requestDaemonJson(
    daemonUrl || DEFAULT_SUPERAGENT_DAEMON_URL,
    'POST',
    `/api/tickets/${encodeURIComponent(ticketId)}/stop`,
    { reason },
    { timeoutMs: options.timeoutMs ?? 1500, token: options.token }
  );
  return {
    ok: Boolean(res.data?.stopped ?? true),
    ticketId,
  };
}

/**
 * 当隔离 Worktree Ticket 达成代码门禁后，幂等回写主工作区 .sansheng 分片记录（保留人工 UAT 勾选权）
 */
export function syncTicketCompletionToSansheng(cwd, taskId, ticketId, summary = '') {
  if (!cwd || !taskId || !ticketId) return false;
  try {
    const shangshu = new Shangshu(cwd);
    const shardPath = shangshu.getTaskPath(taskId);
    if (!shardPath || !fs.existsSync(shardPath)) return false;

    const raw = fs.readFileSync(shardPath, 'utf-8');
    const marker = `SuperAgent Ticket: \`${ticketId}\``;
    if (raw.includes(marker)) return true;

    const noteLine = `\n> ✅ **[六部隔离工单已交付]** ${marker}${summary ? ` — ${String(summary).replace(/\r?\n/g, ' ').slice(0, 160)}` : ''}\n`;
    const parsed = shangshu.parseTaskContent(raw, shardPath, path.basename(shardPath));
    let updated = raw;
    // 若该分片无人工 UAT 项，仅勾选自动化门禁框使纯技术子任务完结；若有人工 UAT 则严格保留待人类签收
    if (parsed.totalUats === 0) {
      updated = updated.replace(/^(\s*-\s*)\[\s*\]/gm, '$1[x]');
    }
    updated = updated.trimEnd() + '\n' + noteLine;
    fs.writeFileSync(shardPath, updated, 'utf-8');
    shangshu.syncTaskIndex();
    return true;
  } catch (_) {
    return false;
  }
}
