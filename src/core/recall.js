import fs from 'fs';
import path from 'path';
import { Shangshu } from './shangshu.js';

const DEFAULT_LIMIT = 2000;
const MAX_LIMIT = 12000;

function readTextSafe(filePath) {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null;
  } catch {
    return null;
  }
}

function toRel(cwd, absPath) {
  if (!absPath) return null;
  return path.relative(cwd, absPath).replace(/\\/g, '/');
}

function paginateText(text, offset = 0, limit = DEFAULT_LIMIT) {
  const safeText = String(text || '');
  const safeOffset = Math.max(0, Number.isFinite(Number(offset)) ? Number(offset) : 0);
  const safeLimit = Math.min(MAX_LIMIT, Math.max(100, Number.isFinite(Number(limit)) ? Number(limit) : DEFAULT_LIMIT));
  const totalChars = safeText.length;
  const slice = safeText.slice(safeOffset, safeOffset + safeLimit);
  const nextOffset = safeOffset + slice.length < totalChars ? safeOffset + slice.length : null;
  return {
    content: slice,
    offset: safeOffset,
    limit: safeLimit,
    totalChars,
    truncated: nextOffset !== null,
    nextOffset,
  };
}

/**
 * 从文本中提取可继续链式召回的关联对象 ID (TASK / REQ / UAT)
 */
export function extractRelatedRefs(text = '', excludeId = '') {
  const refs = new Map();
  const exclude = String(excludeId || '').trim().toUpperCase();
  const patterns = [
    { type: 'TASK', regex: /\b(TASK-\d+)\b/gi },
    { type: 'REQ', regex: /\b(REQ-\d+)\b/gi },
    { type: 'UAT', regex: /\b(UAT-\d+)\b/gi },
  ];

  for (const { type, regex } of patterns) {
    let m;
    while ((m = regex.exec(String(text || ''))) !== null) {
      const id = m[1].toUpperCase();
      if (id !== exclude && !refs.has(id)) {
        refs.set(id, { id, type });
      }
    }
  }
  return [...refs.values()];
}

function findBlockById(markdown, idRegex) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const startIdx = lines.findIndex(line => idRegex.test(line));
  if (startIdx === -1) return null;

  const collected = [lines[startIdx]];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*-\s*\[\s*[ xX]?\s*\]/.test(line) || /^#{1,4}\s+/.test(line)) {
      break;
    }
    if (/^\s*[-*]\s*(?:\*\*)?\[?(REQ|UAT)-\d+\]?/i.test(line)) {
      break;
    }
    collected.push(line);
  }
  return collected.join('\n').trim();
}

function collectSearchableMarkdownFiles(cwd) {
  const shangshu = new Shangshu(cwd);
  const files = [];
  if (fs.existsSync(shangshu.taskPath)) files.push(shangshu.taskPath);
  if (fs.existsSync(shangshu.tasksDir)) {
    try {
      for (const f of fs.readdirSync(shangshu.tasksDir).filter(x => x.endsWith('.md')).sort()) {
        files.push(path.join(shangshu.tasksDir, f));
      }
    } catch {}
  }
  return files;
}

function resolveArchiveTarget(cwd, rawId) {
  const archiveDir = path.join(cwd, '.sansheng', 'archive');
  if (!fs.existsSync(archiveDir)) return null;

  const cleaned = String(rawId || '').replace(/^archive[:/\\]?/i, '').trim();
  const entries = fs.readdirSync(archiveDir).filter(f => !f.startsWith('.')).sort().reverse();
  if (entries.length === 0) return null;

  if (!cleaned) {
    const listText = entries.map(e => `- ${e}`).join('\n');
    return { kind: 'ARCHIVE', id: 'ARCHIVE', sourcePath: archiveDir, fullText: `# 历史归档清单 (.sansheng/archive)\n\n${listText}` };
  }

  // @why: 拦截目录穿越路径，确保归档读取严格限制在 .sansheng/archive 内
  const safeBase = path.basename(cleaned);
  const matched = entries.find(e => e === safeBase || e.toLowerCase().includes(safeBase.toLowerCase()));
  if (!matched) return null;

  const fullPath = path.join(archiveDir, matched);
  const stat = fs.statSync(fullPath);
  if (stat.isDirectory()) {
    const subFiles = fs.readdirSync(fullPath).filter(f => f.endsWith('.md')).sort();
    return {
      kind: 'ARCHIVE',
      id: `ARCHIVE:${matched}`,
      sourcePath: fullPath,
      fullText: `# 归档目录 ${matched}\n\n${subFiles.map(f => `- ${f}`).join('\n')}`,
    };
  }

  return {
    kind: 'ARCHIVE',
    id: `ARCHIVE:${matched}`,
    sourcePath: fullPath,
    fullText: readTextSafe(fullPath) || '',
  };
}

/**
 * 按 ID 按需分页召回工作流上下文 (TASK-xx / REQ-xx / UAT-xx / ARCHIVE)
 */
export function recallById(cwd = process.cwd(), id = '', options = {}) {
  const rawId = String(id || '').trim();
  if (!rawId) {
    return { found: false, id: '', error: '请提供要召回的对象 ID（如 TASK-01、REQ-01、UAT-01 或 ARCHIVE）。' };
  }

  const upper = rawId.toUpperCase();
  const shangshu = new Shangshu(cwd);
  let target = null;

  if (/^TASK-\d+/i.test(upper)) {
    const shardPath = shangshu.getTaskPath(upper);
    if (shardPath && fs.existsSync(shardPath)) {
      target = { kind: 'TASK', id: upper, sourcePath: shardPath, fullText: readTextSafe(shardPath) || '' };
    } else if (fs.existsSync(shangshu.taskPath)) {
      const md = readTextSafe(shangshu.taskPath) || '';
      const escaped = upper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const block = findBlockById(md, new RegExp(`\\b${escaped}\\b`, 'i'));
      if (block) {
        target = { kind: 'TASK', id: upper, sourcePath: shangshu.taskPath, fullText: block };
      }
    }
  } else if (/^(REQ|UAT)-\d+$/i.test(upper)) {
    const kind = upper.startsWith('REQ-') ? 'REQ' : 'UAT';
    const escaped = upper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\s|\\[|\`|\\*\\*)${escaped}(?:\\]|\\b)`, 'i');
    for (const file of collectSearchableMarkdownFiles(cwd)) {
      const md = readTextSafe(file);
      if (!md) continue;
      const block = findBlockById(md, regex);
      if (block) {
        target = { kind, id: upper, sourcePath: file, fullText: block };
        break;
      }
    }
  } else if (/^ARCHIVE(?::|\/|$)/i.test(rawId)) {
    target = resolveArchiveTarget(cwd, rawId);
  }

  if (!target) {
    return {
      found: false,
      id: rawId,
      error: `未在工作区找到目标对象: ${rawId}（支持 TASK-xx / REQ-xx / UAT-xx / ARCHIVE）。`,
    };
  }

  const page = paginateText(target.fullText, options.offset, options.limit);
  return {
    found: true,
    kind: target.kind,
    id: target.id,
    sourcePath: toRel(cwd, target.sourcePath),
    ...page,
    relatedRefs: extractRelatedRefs(target.fullText, target.id),
  };
}
