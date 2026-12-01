import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipStream, zipLength } from '../stream.mjs';

const part = (name, ...chunks) => ({ name, size: chunks.reduce((n, c) => n + c.length, 0), open: async () => (async function* () { yield* chunks; })() });
async function collect(stream) { const out = []; for await (const c of stream) out.push(Buffer.from(c)); return Buffer.concat(out); }

test('the zip opens with the system unzip, holds exactly the files, and is the length foretold', async () => {
  const list = [part('Highlights.mp4', Buffer.from('abc'), Buffer.from('def')), part('Full film (2).mov', Buffer.alloc(70000, 7))];
  const zip = await collect(zipStream(list));
  assert.equal(zip.length, zipLength(list));
  const dir = mkdtempSync(join(tmpdir(), 'zs-'));
  writeFileSync(join(dir, 'a.zip'), zip);
  execFileSync('unzip', ['-tq', join(dir, 'a.zip')]);
  execFileSync('unzip', ['-q', join(dir, 'a.zip'), '-d', join(dir, 'out')]);
  assert.equal(readFileSync(join(dir, 'out', 'Highlights.mp4'), 'utf8'), 'abcdef');
  rmSync(dir, { recursive: true, force: true });
});

test('a source that stops short or runs long ends in an error, before any index is written', async () => {
  for (const size of [10, 2]) {
    const seen = [];
    await assert.rejects(async () => { for await (const c of zipStream([{ name: 'a.mp4', size, open: async () => [Buffer.from('abcd')] }])) seen.push(Buffer.from(c)); });
    assert.equal(Buffer.concat(seen).includes(Buffer.from([0x50, 0x4b, 0x01, 0x02])), false);
  }
});

test('nothing is read from a source until the zip is read that far', async () => {
  let pulled = 0;
  const reader = zipStream([{ name: 'a', size: 300, open: async () => (async function* () { for (let i = 0; i < 3; i++) { pulled++; yield Buffer.alloc(100); } })() }]).getReader();
  await reader.read(); await reader.read();
  assert.ok(pulled <= 1, `read ahead: ${pulled}`);
  await reader.cancel();
});
