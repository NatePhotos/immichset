/* A stand-in Dropbox for the upload tests and for a look in a browser. It answers the few calls the app and
   the admin page make, allows web pages to call it, and records everything asked of it. */
import { createServer } from 'node:http';

export async function fakeDropbox() {
  const st = { calls: [], sessions: new Map(), files: new Map(), down: false, short: false, next: 1, content: new Map() };
  const srv = createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': req.headers.origin || '*', 'access-control-allow-headers': 'authorization,content-type,dropbox-api-arg', 'access-control-allow-methods': 'GET,POST' };
    if (req.method === 'OPTIONS') { res.writeHead(200, cors); return res.end(); }
    const file = req.url.match(/^\/dl\/([^?]+)/);
    if (file) {                                      /* a temporary link; `st.short` cuts every answer off early */
      let data = st.content.get(decodeURIComponent(file[1]));
      if (!data) { res.writeHead(404); return res.end(); }
      const from = Number(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] || 0);
      data = data.subarray(from);
      if (st.short) data = data.subarray(0, Math.max(0, data.length - 3));
      res.writeHead(req.headers.range ? 206 : 200, { 'content-type': 'application/octet-stream' });
      return res.end(data);
    }
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), route = new URL(req.url, 'http://x').pathname;
    const arg = req.headers['dropbox-api-arg'] ? JSON.parse(req.headers['dropbox-api-arg']) : null;
    const j = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(o)); };
    const form = route === '/oauth2/token' ? Object.fromEntries(new URLSearchParams(body.toString())) : null;
    const json = !form && !arg && body.length ? JSON.parse(body.toString()) : null;
    st.calls.push({ route, arg, form, json, bytes: arg ? body.length : 0, auth: req.headers.authorization || '' });
    if (st.down) return j(500, { error_summary: 'down' });
    if (form) return j(200, { access_token: form.scope ? 'narrow-token' : 'full-token', expires_in: 14400 });
    const bad = (error, where) => j(409, { error_summary: error['.tag'], error: where ? { '.tag': where, [where]: error } : error });
    if (route === '/2/files/upload_session/start') { const id = `session-${st.next++}`; st.sessions.set(id, body.length); st.content.set(id, body); return j(200, { session_id: id }); }
    if (route === '/2/files/upload') {
      const key = `id:direct-${st.next++}`;
      const meta = { id: key, size: body.length, path_display: arg.path, path_lower: arg.path.toLowerCase() };
      st.files.set(meta.path_lower, meta); st.content.set(key, body);
      return j(200, meta);
    }
    if (route === '/2/files/upload_session/append_v2' || route === '/2/files/upload_session/finish') {
      const finishing = route.endsWith('finish'), { session_id: id, offset } = arg.cursor;
      if (!st.sessions.has(id)) return bad({ '.tag': 'not_found' }, finishing ? 'lookup_failed' : null);
      const have = st.sessions.get(id);
      if (offset !== have) return bad({ '.tag': 'incorrect_offset', correct_offset: have }, finishing ? 'lookup_failed' : null);
      st.sessions.set(id, have + body.length);
      st.content.set(id, Buffer.concat([st.content.get(id), body]));
      if (!finishing) return j(200, {});
      st.sessions.delete(id);
      const meta = { id: `id:${id}`, size: have + body.length, path_display: arg.commit.path, path_lower: arg.commit.path.toLowerCase(), content_hash: 'h' };
      st.files.set(meta.path_lower, meta); st.content.set(meta.id, st.content.get(id));
      return j(200, meta);
    }
    if (route === '/2/files/get_temporary_link') {
      const meta = st.files.get(String(json.path).toLowerCase());
      return meta ? j(200, { link: `http://127.0.0.1:${srv.address().port}/dl/${encodeURIComponent(meta.id)}`, metadata: meta }) : j(409, { error_summary: 'path/not_found/' });
    }
    return j(200, {});
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, st, close: () => { srv.closeAllConnections(); srv.close(); } };
}
