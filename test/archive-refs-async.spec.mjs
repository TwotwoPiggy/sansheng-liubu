import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Shangshu } from '../src/core/shangshu.js';

const tmpDirs = [];

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sansheng-refs-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
  }
});

describe('sansheng-liubu archive context Refs tracing & async milestone sync', () => {
  it('extracts BIZ/KI refs, stamps archive headers, and supports reverse lookup via findArchivedRefs', () => {
    const repo = makeTempRepo();
    const shangshu = new Shangshu(repo);
    fs.mkdirSync(path.join(repo, '.sansheng', 'tasks'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.sansheng', 'TASK.md'),
      '# TASK\n遵循 BIZ-20261201-01 业务红线，并参考 KI-NODE-ESM 经验。\n',
      'utf-8'
    );

    const res = shangshu.closeMilestone({
      refs: ['YONGLE-CACHE-01'],
    });

    assert.ok(res.refs.includes('BIZ-20261201-01'));
    assert.ok(res.refs.includes('KI-NODE-ESM'));
    assert.ok(res.refs.includes('YONGLE-CACHE-01'));

    const archivedByBiz = Shangshu.findArchivedRefs(repo, 'BIZ-20261201-01');
    assert.equal(archivedByBiz.length, 1);
    assert.match(archivedByBiz[0].path, /phase-final-/);

    const archivedByKi = Shangshu.findArchivedRefs(repo, 'KI-NODE-ESM');
    assert.equal(archivedByKi.length, 1);
  });
});
