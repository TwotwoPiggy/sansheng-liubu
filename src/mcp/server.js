import fs from 'fs';
import readline from 'readline';
import { createCoreTools } from '../tools/registry.js';

const PROTOCOL_VERSION = '2024-11-05';
const PKG_VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')).version || '0.0.0';

/**
 * 创建协议无关的原生 stdio MCP Server（直接消费单一工具事实源，零依赖 DSH）
 */
export function createMcpServer(options = {}) {
  const defaultCwd = options.cwd || process.cwd();
  const tools = createCoreTools(options.config || {});
  const toolMap = new Map(tools.map(t => [t.name, t]));
  const version = PKG_VERSION;

  async function handleRequest(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const { id, method, params = {} } = msg;

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'sansheng-liubu', version },
        },
      };
    }

    if (method === 'notifications/initialized' || method === 'ping') {
      return id !== undefined ? { jsonrpc: '2.0', id, result: {} } : null;
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: tools.map(t => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: {
              readOnlyHint: Boolean(t.readOnly),
              destructiveHint: t.riskLevel === 'high',
            },
          })),
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const tool = toolMap.get(toolName);
      if (!tool) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `未知工具: ${toolName}` },
        };
      }

      try {
        const result = await tool.execute(toolArgs, { cwd: toolArgs.cwd || defaultCwd });
        const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text }],
            isError: false,
          },
        };
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }],
            isError: true,
          },
        };
      }
    }

    if (id !== undefined) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `不支持的方法: ${method}` },
      };
    }
    return null;
  }

  return {
    tools,
    handleRequest,
    handleMessage: handleRequest,
  };
}

/**
 * 启动标准 stdio JSON-RPC MCP Server
 */
export function startMcpServer(options = {}) {
  const server = createMcpServer(options);
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      return;
    }

    const resp = await server.handleRequest(parsed);
    if (resp) {
      output.write(`${JSON.stringify(resp)}\n`);
    }
  });

  return server;
}
