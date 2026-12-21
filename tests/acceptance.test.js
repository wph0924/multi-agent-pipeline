const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('../backend/server');
const { createStore, initialize } = require('../backend/store');

const root = path.resolve(__dirname, '..');
const stages = ['idea', 'script', 'production', 'review', 'ready_to_publish'];
let temp;
let server;
let base;
let dataFile;

test.before(async () => {
  temp = await fs.mkdtemp(path.join(os.tmpdir(), 'task-013-'));
  dataFile = path.join(temp, 'projects.json');
  await initialize(dataFile);
  server = createServer(createStore(dataFile));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
  if (temp) await fs.rm(temp, { recursive: true, force: true });
});

async function request(route, options) {
  if (options?.headers?.body !== undefined) {
    options = { ...options, body: options.headers.body, headers: { 'content-type': options.headers['content-type'] } };
  }
  return fetch(`${base}${route}`, options);
}
function json(body) { return { 'content-type': 'application/json', body: JSON.stringify(body) }; }
async function expectError(response, status, code) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') || '', /^application\/json; charset=utf-8$/);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['error']);
  assert.deepEqual(Object.keys(body.error).sort(), ['code', 'message']);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
}

test('API project lifecycle, stage/progress/edit, persistence and delete', async () => {
  let response = await request('/api/v1/projects');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [], total: 0, page: 1, page_size: 100 });

  response = await request('/api/v1/projects', { method: 'POST', headers: json({ title: '  测试项目  ', notes: ' 初始备注 ' }) });
  assert.equal(response.status, 201);
  let item = await response.json();
  assert.deepEqual(Object.keys(item).sort(), ['created_at', 'id', 'notes', 'progress', 'stage', 'title', 'updated_at']);
  assert.match(item.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(item.title, '测试项目'); assert.equal(item.stage, 'idea'); assert.equal(item.progress, 0); assert.equal(item.notes, '初始备注');
  for (const key of ['created_at', 'updated_at']) assert.match(item[key], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.equal(item.created_at, item.updated_at);

  await expectError(await request(`/api/v1/projects/${item.id}`, { method: 'PATCH', headers: json({ stage: 'script', progress: 101 }) }), 400, 'INVALID_PROGRESS');
  const unchanged = await (await request('/api/v1/projects')).json();
  assert.equal(unchanged.items[0].stage, 'idea');
  assert.equal(unchanged.items[0].progress, 0);

  response = await request('/api/v1/projects?page=1&page_size=10');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [item], total: 1, page: 1, page_size: 10 });

  for (const stage of stages) {
    response = await request(`/api/v1/projects/${item.id}`, { method: 'PATCH', headers: json({ stage }) });
    assert.equal(response.status, 200); item = await response.json(); assert.equal(item.stage, stage);
  }
  response = await request(`/api/v1/projects/${item.id}`, { method: 'PATCH', headers: json({ progress: 0 }) });
  assert.equal(response.status, 200); item = await response.json(); assert.equal(item.progress, 0);
  response = await request(`/api/v1/projects/${item.id}`, { method: 'PATCH', headers: json({ progress: 100 }) });
  assert.equal(response.status, 200); item = await response.json(); assert.equal(item.progress, 100);
  const originalId = item.id, createdAt = item.created_at;
  response = await request(`/api/v1/projects/${item.id}`, { method: 'PATCH', headers: json({ title: '编辑后', notes: ' 新备注 ' }) });
  assert.equal(response.status, 200); item = await response.json();
  assert.equal(item.title, '编辑后'); assert.equal(item.notes, '新备注'); assert.equal(item.id, originalId); assert.equal(item.created_at, createdAt);
  assert.match(item.updated_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);

  const persisted = JSON.parse(await fs.readFile(dataFile, 'utf8'));
  assert.deepEqual(persisted, [item]);
  const restartedStore = createStore(dataFile);
  assert.deepEqual(await restartedStore.list(), [item]);
  response = await request(`/api/v1/projects/${item.id}`, { method: 'DELETE' });
  assert.equal(response.status, 204); assert.equal(await response.text(), '');
  assert.deepEqual(await restartedStore.list(), []);
});

test('API rejects invalid title, stage, progress, JSON and missing projects with contract errors', async () => {
  for (const body of [{}, { title: '' }, { title: '   ' }]) {
    await expectError(await request('/api/v1/projects', { method: 'POST', headers: json(body) }), 400, 'INVALID_TITLE');
  }
  await expectError(await request('/api/v1/projects', { method: 'POST', headers: json({ title: 'x', stage: 'unknown' }) }), 400, 'INVALID_STAGE');
  for (const progress of [-1, 101, 1.5, '5']) {
    await expectError(await request('/api/v1/projects', { method: 'POST', headers: json({ title: 'x', progress }) }), 400, 'INVALID_PROGRESS');
  }
  await expectError(await request('/api/v1/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' }), 400, 'INVALID_JSON');
  await expectError(await request('/api/v1/projects/missing', { method: 'PATCH', headers: json({ title: 'x' }) }), 404, 'PROJECT_NOT_FOUND');
  await expectError(await request('/api/v1/projects/missing', { method: 'DELETE' }), 404, 'PROJECT_NOT_FOUND');
});

test('stage filtering returns all stages, isolates each stage and handles empty and invalid filters', async () => {
  const created = [];
  for (const stage of stages) {
    const response = await request('/api/v1/projects', { method: 'POST', headers: json({ title: `filter-${stage}`, stage }) });
    assert.equal(response.status, 201);
    created.push(await response.json());
  }

  for (const query of ['', '?stage=all']) {
    const response = await request(`/api/v1/projects${query}`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.items.map(item => item.stage).sort(), [...stages].sort());
    assert.equal(body.total, stages.length);
    assert.equal(body.page, 1);
    assert.equal(body.page_size, 100);
  }

  for (const stage of stages) {
    const response = await request(`/api/v1/projects?stage=${stage}`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 1);
    assert.deepEqual(body.items.map(item => item.stage), [stage]);
    assert.equal(body.page, 1);
    assert.equal(body.page_size, 100);
  }

  let response = await request('/api/v1/projects?stage=review&page=2&page_size=1');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [], total: 1, page: 2, page_size: 1 });
  await expectError(await request('/api/v1/projects?stage=IDEA'), 400, 'INVALID_PARAM');
  await expectError(await request('/api/v1/projects?stage=unknown'), 400, 'INVALID_PARAM');
  assert.equal(created.length, stages.length);
});

test('static root is served and traversal is rejected', async () => {
  const response = await request('/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /^text\/html; charset=utf-8$/);
  assert.match(await response.text(), /短视频制作台/);
  await expectError(await request('/..%2fpackage.json'), 403, 'FORBIDDEN');
});

test('frontend files satisfy syntax, board interaction and safe rendering contracts', async () => {
  const files = [];
  for (const dir of ['backend', 'frontend']) {
    async function walk(folder) {
      for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
      }
    }
    await walk(path.join(root, dir));
  }
  assert.ok(files.length > 0);
  for (const file of files) {
    const result = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--check', file], { cwd: root, stdio: 'pipe' });
      let stderr = ''; child.stderr.setEncoding('utf8'); child.stderr.on('data', chunk => { stderr += chunk; });
      child.on('error', reject); child.on('close', code => resolve({ code, stderr }));
    });
    assert.equal(result.code, 0, `node --check ${path.relative(root, file)} failed:\n${result.stderr}`);
  }
  const app = await fs.readFile(path.join(root, 'frontend/app.js'), 'utf8');
  const html = await fs.readFile(path.join(root, 'frontend/index.html'), 'utf8');
  const css = await fs.readFile(path.join(root, 'frontend/styles.css'), 'utf8');
  const positions = ['选题', '文案/分镜', '生成制作', '待确认', '可发布'].map(label => app.indexOf(`name:'${label}'`));
  assert.ok(positions.every(p => p >= 0)); assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(html, /<select id="stage-filter"[^>]*>[\s\S]*?<option value="all">全部阶段<\/option>/);
  assert.match(app, /stages\.forEach\(s=>\{const o=document\.createElement\('option'\);o\.value=s\.id;o\.textContent=s\.name;filterInput\.append\(o\)\}\)/);
  assert.match(app, /request\(`\/api\/v1\/projects\?stage=\$\{encodeURIComponent\(filterInput\.value\)\}&page=\$\{page\}&page_size=100`\)/);
  assert.match(app, /filterInput\.addEventListener\('change',load\)/);
  for (const fragment of ['dragstart', "addEventListener('drop'", "addEventListener('click'", 'moveProject(', 'progressInput', 'notesInput', 'confirm(', 'deleteProject(', 'textContent', '正在加载项目', '还没有项目', 'showError(']) assert.ok(app.includes(fragment), `missing frontend contract: ${fragment}`);
  assert.match(html, /id="board"/);
  assert.match(css, /@media\(max-width:900px\)[\s\S]*?overflow-x:auto/);
  assert.match(css, /scroll-snap-type:x mandatory/);
});
