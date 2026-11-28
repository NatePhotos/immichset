import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'test' ? [] : walk(p)) : [p]; });

test('deploy.sh copies every file the website and the admin panel run on', () => {
  const sh = readFileSync(join(ROOT, 'deploy.sh'), 'utf8');
  const m = sh.match(/^FILES=\(([\s\S]*?)\)$/m);
  assert.ok(m, 'FILES=( … ) not found');
  const listed = new Set(m[1].split(/\s+/).filter(Boolean));
  const need = [...walk(join(ROOT, 'site')), ...readdirSync(join(ROOT, 'web')).map(f => join(ROOT, 'web', f))]
    .map(p => relative(ROOT, p)).filter(p => /\.(mjs|js|css|html)$/.test(p));
  assert.deepEqual(need.filter(p => !listed.has(p)), []);
  assert.deepEqual([...listed].filter(p => !existsSync(join(ROOT, p))), [], 'listed files that do not exist');
});

test('deploy.sh copies the new website: its modules, the page code it renders with, and the built bundle', () => {
  const sh = readFileSync(join(ROOT, 'deploy.sh'), 'utf8');
  const listed = new Set(sh.match(/^FILES=\(([\s\S]*?)\)$/m)[1].split(/\s+/).filter(Boolean));
  const need = [
    ...readdirSync(join(ROOT, 'newsite')).filter(f => f.endsWith('.mjs')).map(f => `newsite/${f}`),
    ...walk(join(ROOT, 'prototype', 'src')).map(p => relative(ROOT, p)).filter(p => p.endsWith('.js') && p !== 'prototype/src/main.js'),
    'prototype/settings/index.html', 'prototype/settings/settings.js', 'prototype/settings/settings.css',
  ];
  assert.deepEqual(need.filter(p => !listed.has(p)), []);
  assert.match(sh, /^FILES\+=\(\$\(find newsite\/bundle -type f \| sort\)\)$/m, 'the bundle is listed from its folder');
});

test('the Docker image carries the new website and its page code, but not the rest of the prototype', () => {
  const df = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
  assert.match(df, /^COPY newsite \.\/newsite$/m);
  assert.match(df, /^COPY prototype\/src \.\/prototype\/src$/m);
  assert.match(df, /^COPY prototype\/settings \.\/prototype\/settings$/m);
  const ign = readFileSync(join(ROOT, '.dockerignore'), 'utf8');
  assert.match(ign, /^prototype\/\*$/m);
  assert.match(ign, /^!prototype\/src$/m);
  assert.match(ign, /^!prototype\/settings$/m);
});
