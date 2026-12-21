const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { createStore, initialize, resolveDataFile } = require('./store');

const ROOT = path.resolve(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');
const STAGES = new Set(['idea', 'script', 'production', 'review', 'ready_to_publish']);
const MAX_BODY = 65536;
const errors = {
  INVALID_JSON: [400, '请求体必须是合法的 JSON 对象'], INVALID_PARAM: [400, '请求参数无效'],
  INVALID_TITLE: [400, 'title 不能为空且长度不能超过 100 个字符'], INVALID_STAGE: [400, 'stage 必须是合法的阶段枚举值'],
  INVALID_PROGRESS: [400, 'progress 必须为 0 到 100 之间的整数'], INVALID_NOTES: [400, 'notes 必须为字符串且长度不能超过 2000 个字符'],
  FORBIDDEN: [403, '禁止访问该路径'], PROJECT_NOT_FOUND: [404, '未找到指定项目'], NOT_FOUND: [404, '请求的资源不存在'],
  METHOD_NOT_ALLOWED: [405, '不支持该请求方法'], PAYLOAD_TOO_LARGE: [413, '请求体超过大小限制（64 KB）'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Content-Type 必须为 application/json'], INTERNAL_ERROR: [500, '服务器内部错误，请稍后重试'],
};
class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...(body === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}
function fail(res, code, headers) { const [status, message] = errors[code]; send(res, status, { error: { code, message } }, headers); }
function parseBody(req) {
  return new Promise((resolve, reject) => {
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return reject(new ApiError('UNSUPPORTED_MEDIA_TYPE'));
    let size = 0; const chunks = []; let tooLarge = false;
    req.on('data', chunk => { size += chunk.length; if (size > MAX_BODY) { tooLarge = true; reject(new ApiError('PAYLOAD_TOO_LARGE')); } else chunks.push(chunk); });
    req.on('end', () => {
      if (tooLarge) return;
      try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); resolve(value); }
      catch { reject(new ApiError('INVALID_JSON')); }
    });
    req.on('error', reject);
  });
}
function validateFields(body, creating) {
  const out = {};
  if (creating || Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 100) throw new ApiError('INVALID_TITLE');
    out.title = body.title.trim();
  }
  for (const key of ['stage', 'progress', 'notes']) if (Object.hasOwn(body, key)) {
    const value = body[key];
    if (key === 'stage') { if (typeof value !== 'string' || !STAGES.has(value)) throw new ApiError('INVALID_STAGE'); out.stage = value; }
    if (key === 'progress') { if (!Number.isInteger(value) || value < 0 || value > 100) throw new ApiError('INVALID_PROGRESS'); out.progress = value; }
    if (key === 'notes') { if (typeof value !== 'string' || value.trim().length > 2000) throw new ApiError('INVALID_NOTES'); out.notes = value.trim(); }
  }
  if (!creating && !Object.keys(out).length) throw new ApiError('INVALID_PARAM');
  return out;
}
function decodeId(encoded) { try { return decodeURIComponent(encoded); } catch { throw new ApiError('INVALID_PARAM'); } }
function methodError(res, allow) { fail(res, 'METHOD_NOT_ALLOWED', { Allow: allow }); }
function contentTypeFor(file) {
  return ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon' })[path.extname(file).toLowerCase()] || 'application/octet-stream';
}
async function staticFile(req, res, rawPath) {
  let decoded;
  try { decoded = decodeURIComponent(rawPath); } catch { throw new ApiError('INVALID_PARAM'); }
  if (rawPath.includes('\0') || decoded.includes('\0') || /(?:^|[/\\])\.\.(?:[/\\]|$)/.test(rawPath) || /(?:^|[/\\])\.\.(?:[/\\]|$)/.test(decoded)) throw new ApiError('FORBIDDEN');
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const target = path.resolve(FRONTEND, rel);
  if (target !== FRONTEND && !target.startsWith(FRONTEND + path.sep)) throw new ApiError('FORBIDDEN');
  let real;
  try { real = await fs.realpath(target); } catch (e) { if (e.code === 'ENOENT') throw new ApiError('NOT_FOUND'); throw e; }
  const realRoot = await fs.realpath(FRONTEND).catch(() => FRONTEND);
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new ApiError('FORBIDDEN');
  const stat = await fs.stat(real); if (!stat.isFile()) throw new ApiError('NOT_FOUND');
  res.writeHead(200, { 'Content-Type': contentTypeFor(real), 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  res.end(await fs.readFile(real));
}
function createServer(store) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'); const pathname = url.pathname;
      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/v1/health') {
          if (req.method !== 'GET') return methodError(res, 'GET');
          return send(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
        }
        if (pathname === '/api/v1/projects') {
          if (req.method === 'GET') {
            const p = url.searchParams.get('page') ?? '1', s = url.searchParams.get('page_size') ?? '100';
            if (!/^[1-9]\d*$/.test(p) || !/^[1-9]\d*$/.test(s) || Number(s) > 200) throw new ApiError('INVALID_PARAM');
            const stage = url.searchParams.get('stage');
            if (stage !== null && stage !== 'all' && !STAGES.has(stage)) throw new ApiError('INVALID_PARAM');
            const page = Number(p), pageSize = Number(s);
            const all = await store.list();
            const filtered = stage === null || stage === 'all' ? all : all.filter(item => item.stage === stage);
            filtered.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
            return send(res, 200, { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, page_size: pageSize });
          }
          if (req.method === 'POST') {
            const body = await parseBody(req), fields = validateFields(body, true), now = new Date().toISOString();
            const item = { id: crypto.randomUUID(), title: fields.title, stage: fields.stage ?? 'idea', progress: fields.progress ?? 0, notes: fields.notes ?? '', created_at: now, updated_at: now };
            await store.create(item); return send(res, 201, item);
          }
          return methodError(res, 'GET, POST');
        }
        const match = pathname.match(/^\/api\/v1\/projects\/([^/]+)$/);
        if (match) {
          const id = decodeId(match[1]);
          if (req.method === 'PATCH') {
            const body = await parseBody(req), changes = validateFields(body, false), item = await store.update(id, changes);
            if (!item) throw new ApiError('PROJECT_NOT_FOUND'); return send(res, 200, item);
          }
          if (req.method === 'DELETE') { if (!await store.remove(id)) throw new ApiError('PROJECT_NOT_FOUND'); return send(res, 204); }
          return methodError(res, 'PATCH, DELETE');
        }
        throw new ApiError('NOT_FOUND');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return methodError(res, 'GET, HEAD');
      await staticFile(req, res, pathname);
    } catch (error) {
      if (error instanceof ApiError) return fail(res, error.code);
      console.error('Request failed:', error && error.message ? error.message : 'unknown error');
      if (!res.headersSent) fail(res, 'INTERNAL_ERROR'); else res.destroy();
    }
  });
}

async function main() {
  const portText = process.env.PORT ?? '3000';
  if (!/^[1-9]\d*$/.test(portText) || Number(portText) > 65535) throw new Error('Invalid PORT');
  const file = resolveDataFile(ROOT); await initialize(file);
  const server = createServer(createStore(file));
  server.listen(Number(portText), process.env.HOST || '0.0.0.0', () => console.log(`HTTP service listening on ${server.address().address}:${server.address().port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
}

if (require.main === module) main().catch(error => { console.error('Startup failed:', error.message); process.exitCode = 1; });
module.exports = { createServer, validateFields };
