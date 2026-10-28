import { esc, url } from '../html.js';

export function render(c, t, { title, note }) {
  return `<main><section class="stub" data-tone="light">
  <p class="label">${esc(note)}</p>
  <h1>${esc(title)}</h1>
  <p class="stub-text">This page is a placeholder. The story page arrives in milestone A3.</p>
  <a class="label u" href="${url('/')}">Back to home</a>
</section></main>`;
}
