import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

test('no CSS keyframes', () => {
  assert.ok(!/@keyframes/i.test(css));
  assert.ok(!/\banimation\s*:/i.test(css));
});

test('transitions only touch colour, transform and opacity', () => {
  const props = [...css.matchAll(/transition:([^;}]+)/g)].flatMap((m) => m[1].split(',').map((p) => p.trim().split(/\s+/)[0]));
  const ok = new Set(['transform', 'opacity', 'color', 'background-color', 'border-color', 'clip-path', 'none']);
  for (const p of props) assert.ok(ok.has(p), 'unexpected transition on ' + p);
});

test('media queries match the breakpoint tokens', async () => {
  const { tokens } = await import('../src/tokens.js');
  assert.ok(css.includes(`max-width:${tokens.bp.tablet}px`));
  assert.ok(css.includes(`max-width:${tokens.bp.phone}px`));
});
