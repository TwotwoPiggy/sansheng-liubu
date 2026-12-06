import fs from 'fs';
import path from 'path';

/**
 * 中书省 (Zhongshu) - 掌管起草与需求对齐 (ALIGN 阶段)
 * 职责: 需求原子化提取 [REQ-xx]、微引用锚定质询、提炼边界铁律 [RULE-xx] 与多信道自适应渲染
 */

const imWordSegmenter = new Intl.Segmenter('zh', { granularity: 'word' });
export const IM_MAX_WORDS = 100;

/**
 * 与 universal-superagent 完全同构的 IM 词数计算器 (Intl.Segmenter 'zh' word-like)
 */
export function countImWords(text = '') {
  let count = 0;
  for (const seg of imWordSegmenter.segment(String(text || ''))) {
    if (seg.isWordLike) count++;
  }
  return count;
}

/**
 * 将文本安全裁剪至不超过 maxWords 个词，确保飞书/IM 信道绝不触发 >100 词拒发异常
 */
export function fitImWords(text = '', maxWords = IM_MAX_WORDS) {
  const trimmed = String(text || '').trim();
  if (countImWords(trimmed) <= maxWords) return trimmed;
  const budget = Math.max(1, maxWords);
  let count = 0;
  let endIdx = 0;
  for (const seg of imWordSegmenter.segment(trimmed)) {
    if (seg.isWordLike) {
      if (count + 1 > budget) break;
      count++;
    }
    endIdx = seg.index + seg.segment.length;
  }
  return `${trimmed.slice(0, endIdx).trimEnd()}…`;
}

export class Zhongshu {
  /**
   * 生成四要素锚定质询结构 (SPEC §2)
   */
  formatQuestion(params = {}) {
    const {
      id = 1,
      title = '需求待确认项',
      coordinate = '未指定坐标',
      quote = '（无具体引用）',
      dilemma = '存在技术/业务选型分歧',
      options = []
    } = (params || {});

    const safeOptions = Array.isArray(options) ? options : [];
    const formattedOptions = safeOptions.length > 0
      ? safeOptions.map((opt, idx) => {
          const rawOpt = typeof opt === 'string' ? { text: opt } : (opt || {});
          const label = getOptionLabel(idx);
          const isRec = rawOpt.recommended ? ' (推荐)' : '';
          return `  - **[选项 ${label}${isRec}]** ${rawOpt.text || '未定义选项描述'}`;
        }).join('\n')
      : '  - **[选项 A (推荐)]** 采用默认标准方案\n  - **[选项 B]** 自定义扩展方案';

    return `#### ❓ 问题 ${id}：【${title}】
* **📍 需求坐标**：\`${coordinate}\`
* **📝 原文微引用**：“${quote}”
* **🔍 疑点/两难**：${dilemma}
* **💡 决策选项**：
${formattedOptions}`;
  }

  /**
   * 提炼边界铁律清单 (SPEC §2)
   */
  formatInvariants(rules = []) {
    const safeRules = Array.isArray(rules) ? rules : [];
    if (safeRules.length === 0) {
      return `### ⚠️ 核心业务边界与铁律 (Invariants & Rules)\n- **[RULE-01 基础铁律]**：系统所有外部输入必须进行严格校验与类型防御。`;
    }

    const list = safeRules.map((r, i) => {
      const title = r?.title || `铁律-${i + 1}`;
      const content = r?.content || r?.text || (typeof r === 'string' ? r : '未定义规则内容');
      return `- **[RULE-${String(i + 1).padStart(2, '0')} ${title}]**：${content}`;
    }).join('\n');

    return `### ⚠️ 核心业务边界与铁律 (Invariants & Rules)\n${list}`;
  }

  /**
   * 生成标准原子需求清单规范模板 (SPEC §2, §9)
   * 必须包含 [REQ-xx] 离散编号，并强制挂载 Given-When-Then 形式的验收准则 (AC)
   */
  formatRequirements(reqs = []) {
    const safeReqs = Array.isArray(reqs) ? reqs : [];
    if (safeReqs.length === 0) {
      return `### 📋 原子需求清单 (Atomic Requirements & AC)\n- **[REQ-01 核心业务功能]**\n  - **AC-1 (正常流)**: 满足基础业务输入与预期输出\n  - **AC-2 (边界/异常流)**: 异常超限参数或边界场景下给出友好拦截与提示`;
    }

    const list = safeReqs.map((r, i) => {
      const id = r?.id || `REQ-${String(i + 1).padStart(2, '0')}`;
      const title = r?.title || (typeof r === 'string' ? r : `需求项 ${id}`);
      const acs = Array.isArray(r?.acs) && r.acs.length > 0
        ? r.acs
        : (r?.ac ? [r.ac] : ['正常流满足预期业务流转', '边界流及异常输入受到合规防御拦截']);
      
      const acList = acs.map((acText, acIdx) => `  - **AC-${acIdx + 1}**: ${acText}`).join('\n');
      return `- **[${id} ${title}]**\n${acList}`;
    }).join('\n');

    return `### 📋 原子需求清单 (Atomic Requirements & AC)\n${list}`;
  }

  /**
   * 从 Markdown 文本中提取解析结构化原子需求清单 (SPEC §9)
   */
  parseRequirementsFromMarkdown(markdown = '') {
    if (!markdown || typeof markdown !== 'string') return [];
    const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const reqs = [];
    let currentReq = null;

    for (const line of lines) {
      // 匹配行首或列表项中的 [REQ-xx] 标签，如 `- **[REQ-01 订单导出]**` 或 `* [REQ-02] ...`
      const match = line.match(/(?:^|\s*[-*]\s*(?:\*\*)?)\[?(REQ-\d+)\]?(?:\s+([^\]*]+))?/i);
      if (match) {
        if (currentReq) {
          reqs.push(currentReq);
        }
        currentReq = {
          id: match[1].toUpperCase(),
          title: (match[2] || '').trim() || match[1].toUpperCase(),
          acs: [],
          lines: [line]
        };
      } else if (currentReq) {
        // 匹配验收标准 AC-x，如 `- **AC-1 (正常流)**: ...`
        const acMatch = line.match(/[-*]\s*(?:\*\*)?AC-\d+.*?[：:](.*)/i);
        if (acMatch) {
          currentReq.acs.push(acMatch[1].trim());
        }
        currentReq.lines.push(line);
      }
    }

    if (currentReq) {
      reqs.push(currentReq);
    }

    return reqs;
  }

  /**
   * 多信道自适应渲染质询集：IDE 输出完整四要素，IM 信道执行 Spill 落盘并生成 <=100 词 Q1:/Q2: 澄清短卡
   */
  renderChannelQuestions(questions = [], options = {}) {
    const safeQuestions = Array.isArray(questions) ? questions : [];
    const rawChannel = String(options.channel || process.env.SUPERAGENT_CHANNEL || 'ide').trim().toLowerCase();
    const isImCompact = rawChannel === 'im-compact' || rawChannel === 'feishu' || rawChannel === 'im';

    const fullMarkdown = safeQuestions
      .map((q, idx) => this.formatQuestion({ ...q, id: q?.id ?? idx + 1 }))
      .join('\n\n');

    if (!isImCompact) {
      return {
        channel: 'ide',
        text: fullMarkdown,
        wordCount: countImWords(fullMarkdown),
        spilledId: null,
        spilledPath: null,
      };
    }

    // @biz BIZ-20261205-01 [RULE-03]: IM 信道将完整四要素 Spill 落盘，对外硬限 <= 100 词以兼容 SuperAgent checkedImText
    let spilledId = options.alignId
      ? String(options.alignId).trim().toUpperCase()
      : `ALIGN-${Date.now().toString(36).toUpperCase()}`;
    let spilledPath = null;

    if (options.cwd) {
      const alignDir = path.join(options.cwd, '.sansheng', 'align');
      fs.mkdirSync(alignDir, { recursive: true });
      const absPath = path.join(alignDir, `${spilledId}.md`);
      fs.writeFileSync(absPath, `# [${spilledId}] 中书省锚定质询详单\n\n${fullMarkdown}\n`, 'utf-8');
      spilledPath = path.relative(options.cwd, absPath).replace(/\\/g, '/');
    }

    const maxWords = Math.min(IM_MAX_WORDS, Math.max(20, options.maxWords ?? IM_MAX_WORDS));
    const pointerSuffix = `详单: ${spilledId}`;
    const suffixWords = countImWords(pointerSuffix) + 8; // 预留折叠提示余量
    const bodyBudget = Math.max(10, maxWords - suffixWords);

    const lines = [];
    let included = 0;

    for (let i = 0; i < safeQuestions.length; i++) {
      const q = safeQuestions[i] || {};
      const qNum = q.id ?? i + 1;
      const shortTitle = String(q.title || '待拍板').trim().slice(0, 18);
      const opts = (Array.isArray(q.options) ? q.options : []).slice(0, 3).map((opt, oIdx) => {
        const rawText = typeof opt === 'string' ? opt : (opt?.text || '');
        const cleanOpt = rawText.replace(/^\(Recommended\)\s*/i, '').trim().slice(0, 12);
        const recMark = (typeof opt === 'object' && opt?.recommended) || /^\(Recommended\)/i.test(rawText) ? '*' : '';
        return `${getOptionLabel(oIdx)}${recMark}:${cleanOpt}`;
      }).join(' ');

      const candidateLine = `Q${qNum} ${shortTitle}${opts ? ` [${opts}]` : ''}`;
      const nextBlock = [...lines, candidateLine].join('\n');
      if (lines.length > 0 && countImWords(nextBlock) > bodyBudget) {
        break;
      }
      lines.push(candidateLine);
      included++;
    }

    const omitted = safeQuestions.length - included;
    const footer = omitted > 0
      ? `(+${omitted}题见 ${spilledId}，回复如 Q1:A)`
      : `(${pointerSuffix}，回复如 Q1:A)`;

    const rawCompact = `${lines.join('\n')}\n${footer}`.trim();
    const fitted = fitImWords(rawCompact, maxWords);

    return {
      channel: 'im-compact',
      text: fitted,
      wordCount: countImWords(fitted),
      includedCount: included,
      omittedCount: Math.max(0, omitted),
      spilledId,
      spilledPath,
    };
  }
}

/**
 * 计算选项字母编号（支持超出 26 个选项后的多字母如 A..Z, AA..AZ）
 */
function getOptionLabel(idx) {
  if (idx < 26) {
    return String.fromCharCode(65 + idx);
  }
  const first = String.fromCharCode(65 + Math.floor(idx / 26) - 1);
  const second = String.fromCharCode(65 + (idx % 26));
  return `${first}${second}`;
}

