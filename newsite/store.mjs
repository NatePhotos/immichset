/* The new website's saved content, in the app's own database (so it is in the nightly backups): the page words and
   picks (site), the design (theme), the photo sources (config) and the photo lists (photos). Every save bumps a
   revision number; a save made against an older revision is refused, so two open editors can't overwrite each
   other without noticing. */

export class StaleError extends Error { constructor() { super('stale'); } }
export class InputError extends Error {}

export const DOCS = ['site', 'theme', 'config', 'photos'];

export function createNewSiteStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS newsite_doc (
    key        TEXT PRIMARY KEY,
    json       TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  const getRow = db.prepare('SELECT json FROM newsite_doc WHERE key = ?');
  const put = db.prepare(`INSERT INTO newsite_doc (key, json, updated_at) VALUES (?, ?, ?)
                          ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`);

  /* the content as it was at each publish, keyed by the Cloudflare deployment, so restoring a version brings it back */
  db.exec(`CREATE TABLE IF NOT EXISTS newsite_version (
    deployment_id TEXT PRIMARY KEY,
    created_at    INTEGER NOT NULL,
    json          TEXT NOT NULL
  )`);
  const verPut = db.prepare('INSERT OR REPLACE INTO newsite_version (deployment_id, created_at, json) VALUES (?, ?, ?)');
  const verGet = db.prepare('SELECT json FROM newsite_version WHERE deployment_id = ?');
  const verPrune = db.prepare('DELETE FROM newsite_version WHERE deployment_id NOT IN (SELECT deployment_id FROM newsite_version ORDER BY created_at DESC LIMIT ?)');

  const read = (key, fallback) => { const r = getRow.get(key); return r ? JSON.parse(r.json) : fallback; };
  const meta = () => read('_meta', { rev: 0, importedAt: null, publishedRev: null });

  /** Everything, as the editor and the renderer use it. `empty` until the first import. */
  function state() {
    const m = meta();
    const out = { rev: m.rev, importedAt: m.importedAt, publishedRev: m.publishedRev, empty: !getRow.get('site') };
    for (const k of DOCS) out[k] = read(k, k === 'photos' ? {} : null);
    return out;
  }

  /**
   * Saves some or all documents in one transaction. `expectRev` must match the current revision (pass null to skip
   * the check, as the first import does). Returns the new revision.
   */
  function save(docs, expectRev, extraMeta = {}) {
    const keys = Object.keys(docs).filter((k) => DOCS.includes(k) && docs[k] !== undefined);
    if (!keys.length) throw new InputError('Nothing to save');
    db.exec('BEGIN IMMEDIATE');
    try {
      const m = meta();
      if (expectRev !== null && expectRev !== undefined && Number(expectRev) !== m.rev) throw new StaleError();
      const now = Date.now();
      for (const k of keys) put.run(k, JSON.stringify(docs[k]), now);
      const next = { ...m, ...extraMeta, rev: m.rev + 1 };
      put.run('_meta', JSON.stringify(next), now);
      db.exec('COMMIT');
      return next.rev;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  function setMeta(patch) {
    put.run('_meta', JSON.stringify({ ...meta(), ...patch }), Date.now());
  }

  /** Keeps the published content for a deployment (the most recent `keep` are kept). */
  function saveVersion(deploymentId, docs, keep = 40) {
    verPut.run(String(deploymentId), Date.now(), JSON.stringify(Object.fromEntries(DOCS.map((k) => [k, docs[k]]))));
    verPrune.run(keep);
  }
  const getVersion = (deploymentId) => { const r = verGet.get(String(deploymentId)); return r ? JSON.parse(r.json) : null; };

  return { state, save, setMeta, meta, saveVersion, getVersion };
}
