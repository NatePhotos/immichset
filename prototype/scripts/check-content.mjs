// Usage: node scripts/check-content.mjs   (validates content/site.json, theme.json and the photo config)
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAll } from '../src/validate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const cfgFile = existsSync(join(root, 'content/photos.config.json')) ? 'content/photos.config.json' : 'content/photos.config.example.json';
const { errors, ok } = validateAll({ site: read('content/site.json'), theme: read('content/theme.json'), config: read(cfgFile) });
if (ok) console.log('content ok');
else {
  for (const [k, v] of Object.entries(errors)) console.error(`${k}: ${v}`);
  process.exit(1);
}
