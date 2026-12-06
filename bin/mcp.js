#!/usr/bin/env node

import path from 'path';
import { startMcpServer } from '../src/mcp/server.js';

const cliArgs = process.argv.slice(2);
function readArg(flag) {
  const eq = cliArgs.find(a => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  const idx = cliArgs.indexOf(flag);
  return idx > -1 && cliArgs[idx + 1] ? cliArgs[idx + 1] : undefined;
}
const rawCwd = readArg('--cwd');
const explicitCwd = rawCwd ? path.resolve(rawCwd) : process.cwd();
const role = readArg('--role');

try {
  startMcpServer({ cwd: explicitCwd, ...(role ? { role } : {}) });
} catch (err) {
  process.stderr.write(`[sansheng-mcp] ${err.message}\n`);
  process.exit(1);
}
