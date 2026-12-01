import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* A phone can ignore a download the page starts by itself after waiting on the server, and a screen that
   closes at once looks as if nothing happened. */
const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
const between = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a) + a.length));

test('a zip always starts from a real tap', () => {
  const handle = between('  function handle(info){', '  function poll(){');
  assert.doesNotMatch(handle, /return ready\(info\)/, 'never started by the page itself');
  assert.match(handle, /\$\("progGo"\)\.onclick = function\(\)\{ ready\(info\); \};/);
});

test('after the tap the screen stays, says the download started, and closing it cancels nothing', () => {
  const ready = between('  function ready(info){', '  function handle(info){');
  assert.match(ready, /startLink\(/);
  assert.match(ready, /progStarted\(\)/);
  const started = between('function progStarted(){', '\n}');
  assert.match(started, /Download started/);
  assert.doesNotMatch(started, /DELETE/);
});

test('a video download button shows it is working', () => {
  assert.match(between('function drawDownloads(){', 'function shown(){'), /Starting\\u2026/);
});
