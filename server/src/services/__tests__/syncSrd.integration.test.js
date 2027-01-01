// sync-srd de verdad contra una API local (#181): la API retiró
// `rule-sections` y anida esas entradas en `rules`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { SRD_CATEGORY_KEYS } from '../srdShape.js';
import { startTestServer, registerUser, apiFetch } from './helpers/liveServer.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// Como la API real: 404 en toda categoría que no publica.
async function startFakeApi(catalog) {
  const api = http.createServer((req, res) => {
    const [, , , category, index] = req.url.split('/');
    const entries = catalog[category];
    const body = index
      ? entries?.find((entry) => entry.index === index)
      : entries && { results: entries.map((entry) => ({ index: entry.index, name: entry.name, url: `/api/2014/${category}/${entry.index}` })) };
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body ?? {}));
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  return api;
}

test('sync-srd termina bien sin rule-sections y reindexa aunque falle una descarga', { timeout: 30000 }, async () => {
  const catalog = Object.fromEntries(SRD_CATEGORY_KEYS.map((category) => [category, []]));
  catalog.rules = [
    { index: 'combat', name: 'Combat', children: [{ index: 'cover', name: 'Cover' }] },
    { index: 'cover', name: 'Cover', desc: 'Walls and trees.', parent: { index: 'combat', name: 'Combat' }, children: [] },
  ];
  const fire = { damage_type: { index: 'fire', name: 'Fire' }, damage_at_slot_level: { 3: '8d6' } };
  catalog.spells = [{ index: 'fireball', name: 'Fireball', level: 3, damage: [fire] }, { index: 'light', name: 'Light', level: 0, damage: [] }];
  const api = await startFakeApi(catalog);
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const sync = () => new Promise((resolve) => {
      execFile(process.execPath, ['scripts/sync-srd.js'], {
        cwd: serverDir,
        env: { ...process.env, TRIDND_DATA_DIR: server.dataDir, TRIDND_SRD_API: `http://127.0.0.1:${api.address().port}` },
      }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
    });
    const cookie = await registerUser(server.baseUrl, { username: 'noa', displayName: 'Noa' });
    const get = (url) => apiFetch(server.baseUrl, cookie, 'GET', url);
    const search = async (q) => (await get(`/api/srd/buscar?q=${q}`)).body.results.map(({ category, index }) => `${category}/${index}`);
    const retired = () => db.prepare("SELECT idx FROM srd_entries WHERE category = 'rule-sections'").pluck().all();

    // Base sincronizada antes del cambio de la API. `perdida` no tiene
    // equivalente en `rules`, así que su texto no se borra.
    const insert = db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('rule-sections', ?, ?, '{}')");
    insert.run('cover', 'Cover');
    insert.run('perdida', 'Perdida');

    const first = await sync();
    assert.equal(first.code, 0, first.output);
    const { body: status } = await get('/api/srd/status');
    assert.equal(status.syncError, null);
    assert.ok(status.lastSync);
    assert.deepEqual(retired(), ['perdida']);
    assert.deepEqual(await search('trees'), ['rules/cover']);

    // El daño llega como lista y se guarda con la forma que lee la mesa.
    const damageOf = (idx) => JSON.parse(db.prepare("SELECT data FROM srd_entries WHERE category = 'spells' AND idx = ?").pluck().get(idx)).damage;
    assert.deepEqual(damageOf('fireball'), fire);
    assert.equal(damageOf('light'), undefined);

    const { body: combat } = await get('/api/srd/rules/combat');
    assert.deepEqual(combat.meta.sections, ['cover']);
    const { body: oldLink } = await get('/api/srd/rule-sections/cover');
    assert.equal(oldLink.category, 'rules', 'un enlace antiguo del chat abre la regla actual');
    assert.equal(oldLink.data.desc, 'Walls and trees.');

    // Falla otra categoría: se avisa, pero lo descargado ya se puede buscar.
    // El número de entradas no cambia, así que el arranque no lo arreglaría.
    catalog.rules[1].desc = 'Low parapets.';
    delete catalog.traits;
    const second = await sync();
    assert.equal(second.code, 1, second.output);
    assert.match((await get('/api/srd/status')).body.syncError, /1 descargas fallidas/);
    assert.deepEqual(await search('parapets'), ['rules/cover']);
    assert.deepEqual(await search('trees'), []);
  } finally {
    db.close();
    await server.stop();
    await new Promise((resolve) => api.close(resolve));
  }
});
