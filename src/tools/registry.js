import fs from 'fs';
import path from 'path';
import { Menxia } from '../core/menxia.js';
import { Zhongshu } from '../core/zhongshu.js';
import { Shangshu } from '../core/shangshu.js';
import {
  findActiveTaskOrPlanPath,
  parseUATBlocks,
  markUATItemPassed,
} from '../core/uat-runner.js';
import { recallById } from '../core/recall.js';

/**
 * 三省六部核心工具单一事实源（协议无关）
 * - 原生 MCP Server 与极薄 DSH/Cordis 适配层均直接从此注册表映射，避免重复定义
 */
export function createCoreTools(config = {}) {
  return [
    {
      name: 'sansheng_task_status',
      description: '查看当前工作区三省六部任务看板 (.sansheng/TASK.md) 与分片池进度。',
      readOnly: true,
      riskLevel: 'low',
      inputSchema: {
        type: 'object',
        properties: {
          cwd: { type: 'string', description: '目标工作区根目录（可选）' },
        },
        additionalProperties: false,
      },
      async execute(args = {}, ctx = {}) {
        const cwd = args.cwd || ctx.cwd || process.cwd();
        const shangshu = new Shangshu(cwd);
        const taskPath = findActiveTaskOrPlanPath(cwd);

        if (!taskPath || !fs.existsSync(taskPath)) {
          return {
            active: false,
            message: '当前无活跃 TASK.md，处于中书省 ALIGN（需求对齐）状态。',
          };
        }

        const content = fs.readFileSync(taskPath, 'utf-8');
        const lines = content.split(/\r?\n/);
        const checkboxes = lines.filter(l => /^\s*-\s*\[[ xX]\]/.test(l));
        const done = checkboxes.filter(l => /^\s*-\s*\[[xX]\]/.test(l)).length;
        const sharded = shangshu.isShardedMode();

        return {
          active: true,
          taskPath: path.relative(cwd, taskPath).replace(/\\/g, '/'),
          sharded,
          activeTaskId: sharded ? shangshu.getActiveTaskId() : null,
          tasks: sharded ? shangshu.listTasks() : undefined,
          totalItems: checkboxes.length,
          completedItems: done,
          progress: checkboxes.length > 0 ? `${Math.round((done / checkboxes.length) * 100)}%` : '0%',
        };
      },
    },

    {
      name: 'sansheng_audit_plan',
      description: '门下省门禁：以原子需求 [REQ-xx] 为标尺反向审计 Plan / TASK.md，检查 100% 覆盖率并生成放行或封驳报告。',
      readOnly: true,
      riskLevel: 'low',
      inputSchema: {
        type: 'object',
        properties: {
          cwd: { type: 'string', description: '目标工作区根目录（可选）' },
          taskPath: { type: 'string', description: '显式指定待审计的 TASK.md 路径（可选）' },
          reqs: {
            type: 'array',
            items: { type: 'string' },
            description: '显式传入的原子需求编号列表（如 ["REQ-01", "REQ-02"]），省略时自动从文档提取',
          },
          planMarkdown: { type: 'string', description: '直接传入 Plan Markdown 内容（可选）' },
        },
        additionalProperties: false,
      },
      async execute(args = {}, ctx = {}) {
        const cwd = args.cwd || ctx.cwd || process.cwd();
        const menxia = new Menxia();
        const zhongshu = new Zhongshu();

        let markdown = args.planMarkdown || '';
        let resolvedPath = null;
        if (!markdown) {
          resolvedPath = findActiveTaskOrPlanPath(cwd, args.taskPath);
          if (!resolvedPath || !fs.existsSync(resolvedPath)) {
            return { passed: false, error: '未找到可审计的 TASK.md 或 Plan 内容。' };
          }
          markdown = fs.readFileSync(resolvedPath, 'utf-8');
        }

        const reqs = Array.isArray(args.reqs) && args.reqs.length > 0
          ? args.reqs
          : zhongshu.parseRequirementsFromMarkdown(markdown);

        const audit = menxia.auditPlan(reqs, markdown);
        const uatAudit = menxia.auditUATCoverage(reqs, markdown);

        return {
          passed: audit.passed,
          taskPath: resolvedPath ? path.relative(cwd, resolvedPath).replace(/\\/g, '/') : null,
          planAudit: audit,
          uatAudit,
          rejectionNotice: audit.passed ? '' : menxia.generateRejectionReport(audit),
        };
      },
    },

    {
      name: 'sansheng_uat_gate',
      description: '管理三省六部 UAT 验收清单 [UAT-xx]：列出待验项 (list)、标记通过 (pass) 或记录缺陷 (defect)。',
      readOnly: false,
      riskLevel: 'medium',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'pass', 'defect'],
            description: '操作类型: list | pass | defect',
          },
          uatId: { type: 'string', description: '验收项编号（如 UAT-01）' },
          feedback: { type: 'string', description: '缺陷描述或验收备注' },
          taskPath: { type: 'string', description: '可选任务文件路径或分片 ID' },
          cwd: { type: 'string', description: '目标工作区根目录（可选）' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      async execute(args = {}, ctx = {}) {
        const cwd = args.cwd || ctx.cwd || process.cwd();
        const taskPath = findActiveTaskOrPlanPath(cwd, args.taskPath);
        if (!taskPath || !fs.existsSync(taskPath)) {
          return { success: false, error: '未找到活跃的 TASK.md 或 test-plan.md。' };
        }

        const content = fs.readFileSync(taskPath, 'utf-8');
        const items = parseUATBlocks(content);
        const action = String(args.action || 'list').toLowerCase();

        if (action === 'list') {
          return {
            success: true,
            taskPath: path.relative(cwd, taskPath).replace(/\\/g, '/'),
            total: items.length,
            passed: items.filter(i => i.passed).length,
            pending: items.filter(i => !i.passed),
          };
        }

        const targetId = String(args.uatId || '').trim().toUpperCase();
        const target = items.find(i => i.id.toUpperCase() === targetId)
          || (/^\d+$/.test(targetId) ? items[parseInt(targetId, 10) - 1] : null);

        if (!target) {
          return { success: false, error: `未找到验收项: ${args.uatId}` };
        }

        if (action === 'pass') {
          markUATItemPassed(taskPath, target.rawHeaderLine, { cwd });
          return {
            success: true,
            action: 'pass',
            uatId: target.id,
            message: `已标记 [${target.id}] 验收通过并回写至 ${path.basename(taskPath)}。`,
          };
        }

        return {
          success: true,
          action: 'defect',
          uatId: target.id,
          feedback: args.feedback || '未提供具体偏差描述',
          nextStep: '请先补写复现用例 -> 修复源码 -> 跑通单测 -> 原地复测。',
        };
      },
    },

    {
      name: 'sansheng_recall',
      description: '按 ID (TASK-xx / REQ-xx / UAT-xx / ARCHIVE) 分页召回工作流上下文与关联引用。',
      readOnly: true,
      riskLevel: 'low',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '对象 ID，如 TASK-01、REQ-01、UAT-01 或 ARCHIVE' },
          offset: { type: 'number', description: '分页字符偏移量（默认 0）' },
          limit: { type: 'number', description: '单次返回最大字符数（默认 2000）' },
          cwd: { type: 'string', description: '目标工作区根目录（可选）' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      async execute(args = {}, ctx = {}) {
        const cwd = args.cwd || ctx.cwd || process.cwd();
        return recallById(cwd, args.id, { offset: args.offset, limit: args.limit });
      },
    },

    {
      name: 'sansheng_archive',
      description: '尚书省结项归档：将活跃 TASK.md 与任务分片归档至 .sansheng/archive/，更新 ROADMAP 并清理临时文件。',
      readOnly: false,
      riskLevel: 'high',
      inputSchema: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['milestone', 'phase', 'task'], description: '归档模式: milestone (默认结项) | phase | task' },
          taskId: { type: 'string', description: '当 mode="task" 时指定单个分片 ID（如 TASK-01）' },
          phaseName: { type: 'string', description: '当 mode="phase" 时指定阶段名' },
          cwd: { type: 'string', description: '目标工作区根目录（可选）' },
        },
        additionalProperties: false,
      },
      async execute(args = {}, ctx = {}) {
        const cwd = args.cwd || ctx.cwd || process.cwd();
        const shangshu = new Shangshu(cwd);
        if (args.mode === 'task' && args.taskId) {
          const ok = shangshu.archiveTask(args.taskId);
          return {
            success: ok,
            mode: 'task',
            taskId: args.taskId,
            message: ok ? `已成功归档任务分片 ${args.taskId}` : `未找到分片 ${args.taskId}`,
          };
        }
        if (args.mode === 'phase' || args.phaseName) {
          const archivedPath = shangshu.archivePhase(args.phaseName || 'phase');
          return { success: Boolean(archivedPath), mode: 'phase', archivedPath };
        }
        const res = shangshu.closeMilestone();
        return { success: true, mode: 'milestone', ...res };
      },
    },
  ];
}
