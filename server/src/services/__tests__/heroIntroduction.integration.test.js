// Presentar al héroe en el registro de la mesa (issue #67): lo compone el
// servidor, solo con lo elegido, una vez y nunca con borradores.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

const PRIVATE = ['SECRETO-DEUDA', 'SECRETO-MOTIVO', 'SECRETO-TEMOR', 'Dracónico', 'Herramientas de ladrón', 'stealth', 'Sigilo'];

async function setup(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const cookies = {};
    for (const name of ['dm', 'duena', 'companera', 'extrana']) {
      cookies[name] = await registerUser(server.baseUrl, { username: `${name}-hoja`, displayName: name });
    }
    const as = Object.fromEntries(Object.entries(cookies).map(([name, cookie]) => [name,
      (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body)]));
    const { campaign } = (await as.dm('POST', '/campaigns', { campaignType: 'campana', name: 'Faro', start: 'aventura' })).body;
    for (const name of ['duena', 'companera']) await as[name]('POST', '/campaigns/join', { code: campaign.inviteCode });
    const { character } = (await as.duena('POST', '/characters', { name: 'Lía', campaign_id: campaign.id })).body;
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('races', 'elf', 'Elf', ?)")
      .run(JSON.stringify({ index: 'elf', languages: [{ index: 'common', name: 'Common' }, { index: 'elvish', name: 'Elvish' }] }));
    const saved = await as.duena('PUT', `/characters/${character.id}`, {
      class_index: 'rogue', race_index: 'elf', skill_proficiencies: ['stealth', 'perception'],
      other_proficiencies: ['Herramientas de ladrón', 'Dracónico'],
      wizard_data: { baseAbilities: { str: 10 }, otherProficiencyChoices: { 0: ['thieves-tools', 'Dracónico'] } },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await run({ server, db, cookies, as, campaignId: campaign.id, id: character.id });
  } finally {
    db.close();
    await server.stop();
  }
}

const url = (id) => `/characters/${id}/presentacion`;
const answers = { deudas: 'SECRETO-DEUDA', motivacion: 'SECRETO-MOTIVO', temores: 'SECRETO-TEMOR' };
const without = (value, words) => { const text = JSON.stringify(value); for (const word of words) assert.ok(!text.includes(word), `se ha filtrado ${word}`); };

const mesa = (id) => `/characters/${id}/presentacion/mesa`;
const finish = (as, id) => as.duena('PUT', `/characters/${id}`, { status: 'complete' });
const messages = (db) => db.prepare("SELECT * FROM chat_messages WHERE detail LIKE '%presentacion%'").all();

test('rechaza borradores, personajes ajenos, sin campaña, copias de ensayo y fichas del DM', () => setup(async ({ db, as, id, campaignId }) => {
  await as.duena('PUT', url(id), { answers, shared: { answers: ['temores'] } });
  const draft = await as.duena('POST', mesa(id));
  assert.equal(draft.status, 409);
  assert.match(draft.body.error, /Finaliza/);
  assert.deepEqual((await as.duena('GET', mesa(id))).body, { presentation: null, shared: false, blocked: draft.body.error });

  await finish(as, id);
  for (const viewer of ['dm', 'companera', 'extrana']) {
    for (const method of ['GET', 'POST']) assert.equal((await as[viewer](method, mesa(id))).status, 403, `${viewer} ${method}`);
  }
  assert.equal((await as.duena('POST', mesa(99999))).status, 404);
  const { character: boss } = (await as.dm('POST', '/characters', { name: 'Ogro', kind: 'boss', campaign_id: campaignId })).body;
  assert.equal((await as.dm('POST', mesa(boss.id))).status, 400);

  db.prepare('UPDATE characters SET rehearsal = 1 WHERE id = ?').run(id);
  assert.equal((await as.duena('POST', mesa(id))).status, 409);
  db.prepare('UPDATE characters SET rehearsal = 0, campaign_id = NULL WHERE id = ?').run(id);
  const alone = await as.duena('POST', mesa(id));
  assert.deepEqual([alone.status, alone.body.error], [409, 'Tu personaje no está en ninguna campaña.']);
  assert.equal(messages(db).length, 0);
}));

test('finalizar no publica nada; compartir llega una vez y sin lo privado', () => setup(async ({ server, db, cookies, as, id, campaignId }) => {
  await as.duena('PUT', url(id), { answers, shared: { answers: ['temores'], strengths: ['perception'] } });
  const traffic = [];
  const sockets = {};
  for (const viewer of ['dm', 'companera']) {
    sockets[viewer] = await connectSocket(server, cookies[viewer]);
    sockets[viewer].onAny((...event) => traffic.push(event));
    await joinRoom(sockets[viewer], campaignId);
  }
  await finish(as, id);
  assert.equal((await as.duena('GET', mesa(id))).body.shared, false);
  assert.equal(messages(db).length, 0, 'finalizar no presenta a nadie');

  const arrives = Promise.all(Object.values(sockets).map((socket) => waitForEvent(socket, 'chat:new', ({ detail }) => detail?.presentacion)));
  // Doble pulsación, con un cuerpo que intenta colar contenido propio.
  const sent = await Promise.all([1, 2].map(() => as.duena('POST', mesa(id), { presentation: { name: 'Falsa' }, body: 'SECRETO-DEUDA' })));
  assert.deepEqual(sent.map(({ status, body }) => [status, body.shared]), [[200, true], [200, true]]);
  assert.equal(messages(db).length, 1);
  for (const { detail, body } of await arrives) {
    assert.match(body, /Lía se presenta/);
    assert.deepEqual(detail.presentacion.answers, [{ key: 'temores', question: '¿Qué temes?', answer: 'SECRETO-TEMOR' }]);
    assert.deepEqual(detail.presentacion.strengths, ['Percepción']);
  }
  const owner = await connectSocket(server, cookies.duena);
  await joinRoom(owner, campaignId);
  const last = waitForEvent(sockets.companera, 'chat:new', ({ body }) => body === 'CENTINELA');
  await emitAck(owner, 'chat:send', { campaignId, text: 'CENTINELA' });
  await last;
  assert.equal(traffic.filter(([event, payload]) => event === 'chat:new' && payload.detail?.presentacion).length, 2, 'uno por compañero');
  without(traffic, PRIVATE.filter((word) => word !== 'SECRETO-TEMOR'));
  assert.ok(!JSON.stringify(traffic).includes('Falsa'));
  assert.ok(!messages(db)[0].detail.includes('SECRETO'), 'el mensaje guarda de quién es, no el contenido');
}));

test('lo que se deja de compartir desaparece también del registro', () => setup(async ({ server, cookies, as, id, campaignId }) => {
  await finish(as, id);
  await as.duena('PUT', url(id), { answers, shared: { answers: ['temores'] } });
  await as.duena('POST', mesa(id));
  const history = async () => {
    const socket = await connectSocket(server, cookies.companera);
    const joined = await joinRoom(socket, campaignId);
    socket.close();
    return joined;
  };
  assert.ok(JSON.stringify(await history()).includes('SECRETO-TEMOR'));
  await as.duena('PUT', url(id), { shared: { answers: [] } });
  const after = await history();
  without(after, PRIVATE);
  assert.ok(JSON.stringify(after).includes('Lía se presenta'));

  // Fuera de la campaña no queda ni la tarjeta, aunque comparta de nuevo en otra.
  await as.duena('PUT', `/characters/${id}`, { campaign_id: null });
  await as.duena('PUT', url(id), { shared: { answers: ['temores'] } });
  without(await history(), PRIVATE);
}));
