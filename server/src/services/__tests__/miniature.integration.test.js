import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';

test('la pintura se guarda solo por el dueño y la mesa recibe formas sin inventario ni reglas', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const owner = await registerUser(server.baseUrl, { username: 'artesano' });
    const guest = await registerUser(server.baseUrl, { username: 'visitante' });
    const uid = db.prepare("SELECT id FROM users WHERE username='artesano'").get().id;
    const id = Number(db.prepare(`INSERT INTO characters (user_id,name,race_index,class_index,level,hp_max,hp_current,ac,status,kind,inventory)
      VALUES (?, 'Mara', 'elf','wizard',3,20,19,14,'complete','pj',?)`)
      .run(uid,JSON.stringify([{ name: 'Secreto de Mara', slot: 'mano-principal', weapon: {}, srdIndex: 'quarterstaff' },
        { name: 'Mapa oculto', slot: null }])).lastInsertRowid);
    const created = await apiFetch(server.baseUrl, owner, 'POST', '/api/campaigns', {
      campaignType: 'escaramuza', presetId: 'paso-del-cuervo', characterId: id,
    });
    const url = '/api/characters/' + id;
    const before = (await apiFetch(server.baseUrl,owner,'GET',url)).body.character;
    const miniature = { hair: 'mane', cloth: 'pine', height: 'tall', base: 'slate' };
    const update = (cookie, paint) => apiFetch(server.baseUrl, cookie, 'PUT', url, { miniature: paint });
    assert.ok([403,404].includes((await update(guest,miniature)).status));
    for (const invalid of [null, [], { height: 'gigante' }, { race: 'dwarf' }, { armor: 'Heavy' }]) {
      assert.equal((await update(owner,invalid)).status,400);
    }
    assert.equal((await update(owner,miniature)).status,200);
    const hero = (await apiFetch(server.baseUrl,owner,'GET',url)).body.character;
    assert.deepEqual(hero.miniature,miniature);
    assert.deepEqual([hero.hp_current,hero.ac,hero.race_index],[before.hp_current,before.ac,before.race_index]);
    const board = (await apiFetch(server.baseUrl,owner,'GET','/api/campaigns/' + created.body.campaign.id + '/mapa-activo')).body.map;
    const token = board.characterTokens.find((t) => t.characterId === id);
    assert.deepEqual(token.miniature,{ paint: miniature, style:'wizard', race:'elf', primary:'staff', secondary:null, armor:null });
    assert.doesNotMatch(JSON.stringify(token),/Secreto|oculto|inventory|quarterstaff/);
  } finally {
    db.close();
    await server.stop();
  }
});
