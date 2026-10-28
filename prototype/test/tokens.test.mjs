import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokens, cssVars, bezier } from '../src/tokens.js';

test('tokens become CSS variables', () => {
  const css = cssVars(tokens);
  assert.match(css, /^:root\{/);
  assert.ok(css.includes('--color-page:#efede7;'));
  assert.ok(css.includes('--color-rose:#b0475a;'));
  assert.ok(css.includes('--ease-out:cubic-bezier(.16,1,.3,1);'));
  assert.ok(css.includes('--dur-hover:0.35s;'));
  assert.ok(css.includes('--motion-tag-shift:8;'));
  assert.ok(!css.includes('cascade'));
});

test('bezier strings convert for GSAP', () => {
  assert.equal(bezier(tokens.ease.out), '.16,1,.3,1');
  assert.throws(() => bezier('ease'));
});
