import readline from 'readline';
import { registerSanshengTools } from '../dsh/index.js';
import { guardSanshengToolCall, normalizeSanshengRole } from '../dsh/compat.js';
import { getLocalVersion } from '../core/updater.js';

/**
 * 将 DSH 工具的 parameters 定义转换为标准 MCP JSON Schema (inputSchema)
 * 同时兼容扁平字段映射与标准 JSON Schema ({ type: 'object', properties: ... })
 */
function toJsonSchema(parameters = {}) {
  const properties = {};
  const required = [];

  const isStandardJsonSchema = Boolean(
    parameters
    && parameters.type === 'object'
    && parameters.properties
    && typeof parameters.properties === 'object'
    && !Array.isArray(parameters.properties)
  );

  const sourceEntries = isStandardJsonSchema
    ? Object.entries(parameters.properties)
    : Object.entries(parameters || {});

  if (isStandardJsonSchema && Array.isArray(parameters.required)) {
    for (const reqKey of parameters.required) {
      if (typeof reqKey === 'string' && !required.includes(reqKey)) {
        required.push(reqKey);
      }
    }
  }

  for (const [key, def] of sourceEntries) {
    if (!def || typeof def !== 'object') continue;
    const type = def.type === 'array' ? 'array' : (def.type || 'string');
    const prop = {
      type,
      description: def.description || '',
    };
    if (type === 'array') {
      prop.items = def.items || { type: 'string' };
    } else if (def.items) {
      prop.items = def.items;
    }
    if (def.enum) prop.enum = def.enum;
    if (def.default !== undefined) prop.default = def.default;
    properties[key] = prop;

    if (def.required === true && !required.includes(key)) {
      required.push(key);
    }
  }

  // 允许全局挂载 MCP / 多根工作区客户端按需透传目标项目 cwd
  if (!properties.cwd) {
    properties.cwd = {
      type: 'string',
      description: '可选：目标工作区根目录绝对路径（未提供时默认当前工作目录）',
    };
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

/**
 * 创建同源复用 DSH 工具集的轻量级 MCP Server 实例 (零第三方依赖)
 * @param {object} [config]
 */
export function createMcpServer(config = {}) {
  const activeRole = normalizeSanshengRole(config.role || process.env.SANSHENG_ROLE || process.env.SUPERAGENT_ROLE || 'all');
  const allTools = [];
  const registeredTools = [];
  const logger = {
    info: () => {},
    warn: () => {},
    debug: () => {},
    error: () => {},
  };

  registerSanshengTools({ tools: { register: (t) => allTools.push(t) }, logger }, { ...config, role: 'all' });
  registerSanshengTools({ tools: { register: (t) => registeredTools.push(t) }, logger }, { ...config, role: activeRole });

  const allToolMap = new Map(allTools.map(t => [t.name, t]));
  const toolMap = new Map(registeredTools.map(t => [t.name, t]));

  /**
   * 处理单条 JSON-RPC 2.0 请求，返回响应对象 (通知类消息返回 null)
   */
  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    const { id, method, params = {} } = msg;

    // 通知类消息（无 id）无需回包
    if (id === undefined || id === null) {
      return null;
    }

    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: params.protocolVersion || '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: {
              name: activeRole === 'all' ? 'sansheng-liubu' : `sansheng-liubu (${activeRole})`,
              version: getLocalVersion(),
              role: activeRole,
            },
          },
        };
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: registeredTools.map(t => ({
              name: t.name,
              description: t.description || '',
              inputSchema: toJsonSchema(t.parameters),
              ...(t.annotations ? { annotations: t.annotations } : {}),
            })),
          },
        };
      }

      if (method === 'tools/call') {
        const toolName = params.name;
        const toolArgs = params.arguments || {};
        const knownTool = allToolMap.get(toolName);
        if (!knownTool) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `未知工具: ${toolName}` },
          };
        }

        const blockedReason = guardSanshengToolCall(activeRole, knownTool, toolArgs);
        if (blockedReason) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: `❌ ${blockedReason}` }],
              isError: true,
            },
          };
        }

        const tool = toolMap.get(toolName) || knownTool;
        const result = await tool.execute(toolArgs);
        let content;
        if (tool.output && typeof tool.output.render === 'function') {
          content = tool.output.render(toolArgs, result);
        } else {
          content = [{ type: 'text', text: JSON.stringify(result, null, 2) }];
        }

        return {
          jsonrpc: '2.0',
          id,
          result: {
            content,
            structuredContent: result,
            isError: false,
          },
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: `❌ 工具执行失败: ${err.message}` }],
          isError: true,
        },
      };
    }
  }

  return {
    role: activeRole,
    tools: registeredTools,
    handleMessage,
  };
}

/**
 * 启动 stdio 模式 MCP Server (供 Antigravity / VS Code / Claude 等接入)
 */
export function startMcpServer(config = {}) {
  const server = createMcpServer(config);
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (err) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` },
      }) + '\n');
      return;
    }

    const reply = await server.handleMessage(msg);
    if (reply) {
      process.stdout.write(JSON.stringify(reply) + '\n');
    }
  });

  return server;
}
