const fs = require('node:fs/promises');
const path = require('node:path');

function resolveDataFile(root) {
  if (process.env.DATA_FILE) return path.resolve(process.cwd(), process.env.DATA_FILE);
  return path.resolve(process.env.DATA_DIR || path.join(root, 'data'), 'projects.json');
}

function createStore(file) {
  let queue = Promise.resolve();
  async function read() {
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!Array.isArray(value)) throw new Error('Invalid data file');
    return value;
  }
  function transact(callback) {
    const task = queue.then(async () => {
      const items = await read();
      const result = await callback(items);
      if (result.write) await atomicWrite(items);
      return result.value;
    });
    queue = task.catch(() => {});
    return task;
  }
  async function atomicWrite(items) {
    const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    let handle;
    try {
      handle = await fs.open(tmp, 'wx');
      await handle.writeFile(`${JSON.stringify(items, null, 2)}\n`, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await fs.rename(tmp, file);
    } catch (error) {
      if (handle) await handle.close().catch(() => {});
      await fs.unlink(tmp).catch(() => {});
      throw error;
    }
  }
  return {
    list: () => queue.then(read),
    create: item => transact(items => { items.push(item); return { write: true, value: item }; }),
    update: (id, changes) => transact(items => {
      const index = items.findIndex(item => item.id === id);
      if (index < 0) return { value: null };
      items[index] = { ...items[index], ...changes, updated_at: new Date().toISOString() };
      return { write: true, value: items[index] };
    }),
    remove: id => transact(items => {
      const index = items.findIndex(item => item.id === id);
      if (index < 0) return { value: false };
      items.splice(index, 1);
      return { write: true, value: true };
    }),
  };
}

async function initialize(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('Invalid data file');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, '[]\n', { flag: 'wx' });
    await fs.rename(tmp, file);
  }
}

module.exports = { createStore, initialize, resolveDataFile };
