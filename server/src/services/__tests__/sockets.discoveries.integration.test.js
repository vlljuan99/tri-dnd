import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  apiFetch,
  connectSocket,
  emitAck,
  joinRoom,
  registerUser,
  startTestServer,
  waitForEvent,
} from './helpers/liveServer.js';

// Regresión de la issue #88 ([MESA5]):
// 1. Cerrar y volver no duplica el descubrimiento de criaturas, jefes ni el botín.
// 2. Un jugador sin visión no recibe nombre, imagen, sonido ni evento (ni en
//    `mesa:descubrimiento`, ni en `jefe:presentacion`, ni en `/bestiario`, ni
//    en `/mapa-activo`, ni en chat al revelar nombres ocultos).
// 3. Los controles existentes de nombres ocultos (`visibleName` / `combat:revelar-nombre`)
//    nunca anticipan nombre real, especie ni imagen del monstruo.

const GOBLIN_SRD = {
  index: 'goblin',
  name: 'Goblin',
  size: 'Small',
  type: 'humanoid',
  alignment: 'neutral evil',
  image: 'https://example.test/goblin.png',
};

const DRAGON_SRD = {
  index: 'young-red-dragon',
  name: 'Young Red Dragon',
  size: 'Large',
  type: 'dragon',
  alignment: 'chaotic evil',
  image: 'https://example.test/red-dragon.png',
};

const LONGSWORD_SRD = {
  index: 'longsword',
  name: 'Longsword',
  equipment_category: { index: 'weapon' },
  weapon_category: 'Martial',
  weapon_range: 'Melee',
  damage: { damage_dice: '1d8', damage_type: { index: 'slashing' } },
  two_handed_damage: { damage_dice: '1d10', damage_type: { index: 'slashing' } },
  properties: [{ index: 'versatile' }],
  range: { normal: 5 },
};

async function createIndividualVisionCampaign(server, prefix) {
  const dmCookie = await registerUser(server.baseUrl, { username: `${prefix}-dm`, displayName: 'DM' });
  const viewerCookie = await registerUser(server.baseUrl, { username: `${prefix}-veedor`, displayName: 'Veedor' });
  const blindCookie = await registerUser(server.baseUrl, { username: `${prefix}-ciego`, displayName: 'Ciego' });

  const created = await apiFetch(server.baseUrl, dmCookie, 'POST', '/api/campaigns', {
    campaignType: 'escaramuza',
    name: `Mesa ${prefix}`,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const campaignId = created.body.campaign.id;
  const inviteCode = created.body.campaign.inviteCode;

  await apiFetch(server.baseUrl, viewerCookie, 'POST', '/api/campaigns/join', { code: inviteCode });
  await apiFetch(server.baseUrl, blindCookie, 'POST', '/api/campaigns/join', { code: inviteCode });

  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dmId = db.prepare('SELECT id FROM users WHERE username = ?').get(`${prefix}-dm`).id;
    const viewerId = db.prepare('SELECT id FROM users WHERE username = ?').get(`${prefix}-veedor`).id;
    const blindId = db.prepare('SELECT id FROM users WHERE username = ?').get(`${prefix}-ciego`).id;
    const mapId = db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId).active_map_id;
    const floorId = db.prepare('SELECT id FROM map_floors WHERE map_id = ? ORDER BY position, id LIMIT 1').get(mapId).id;

    // Visión individual con radio corto (4 casillas) y dos salas separadas.
    db.prepare("UPDATE maps SET vision_mode = 'individual', vision_radius = 4 WHERE id = ?").run(mapId);
    const roomA = Number(
      db
        .prepare('INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, ?, 50, 50, 6, 6, 1)')
        .run(floorId, 'Sala del encuentro').lastInsertRowid
    );
    const roomB = Number(
      db
        .prepare('INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, ?, 80, 50, 6, 6, 1)')
        .run(floorId, 'Sala lejana').lastInsertRowid
    );

    const viewerCharId = Number(
      db
        .prepare(
          `INSERT INTO characters (user_id, campaign_id, name, level, hp_max, hp_current, ac, status, kind)
           VALUES (?, ?, 'Veedor', 2, 16, 16, 14, 'complete', 'pj')`
        )
        .run(viewerId, campaignId).lastInsertRowid
    );
    const blindCharId = Number(
      db
        .prepare(
          `INSERT INTO characters (user_id, campaign_id, name, level, hp_max, hp_current, ac, status, kind)
           VALUES (?, ?, 'Ciego', 2, 16, 16, 14, 'complete', 'pj')`
        )
        .run(blindId, campaignId).lastInsertRowid
    );
    db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 51, 51)').run(
      mapId,
      viewerCharId,
      roomA
    );
    db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 81, 51)').run(
      mapId,
      blindCharId,
      roomB
    );

    return {
      campaignId,
      mapId,
      floorId,
      roomA,
      roomB,
      dmId,
      viewerId,
      blindId,
      viewerCharId,
      blindCharId,
      dmCookie,
      viewerCookie,
      blindCookie,
    };
  } finally {
    db.close();
  }
}

async function waitSentinel(dmSocket, campaignId, sockets, label) {
  const waits = sockets.map((s) =>
    waitForEvent(s, 'chat:new', (msg) => msg.type === 'chat' && msg.body === label, 5000)
  );
  await emitAck(dmSocket, 'chat:send', { campaignId, text: label });
  await Promise.all(waits);
}

test('primeras criaturas y jefes solo llegan con visión y no se duplican al cerrar y volver', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  try {
    const ctx = await createIndividualVisionCampaign(server, 'vis');
    const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let goblin1Id;
    let goblin2Id;
    let bossId;
    try {
      db.prepare(
        "INSERT OR REPLACE INTO srd_entries (category, idx, name_en, name_es, data) VALUES ('monsters', 'goblin', 'Goblin', 'Goblin', ?)"
      ).run(JSON.stringify(GOBLIN_SRD));
      goblin1Id = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, monster_index, x, y, hidden, loot)
             VALUES (?, 'enemigo', 'Goblin', 'goblin', 53, 51, 1, '[]')`
          )
          .run(ctx.roomA).lastInsertRowid
      );
      goblin2Id = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, monster_index, x, y, hidden, loot)
             VALUES (?, 'enemigo', 'Goblin', 'goblin', 53, 52, 1, '[]')`
          )
          .run(ctx.roomA).lastInsertRowid
      );
      bossId = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, x, y, hidden, boss_intro, boss_title, loot)
             VALUES (?, 'enemigo', 'Señor de la cripta', 54, 51, 1, 1, 'Guardián olvidado', '[]')`
          )
          .run(ctx.roomA).lastInsertRowid
      );
    } finally {
      db.close();
    }

    const dm = await connectSocket(server, ctx.dmCookie);
    const viewer = await connectSocket(server, ctx.viewerCookie);
    const blind = await connectSocket(server, ctx.blindCookie);
    await joinRoom(dm, ctx.campaignId);
    await joinRoom(viewer, ctx.campaignId);
    await joinRoom(blind, ctx.campaignId);

    const viewerEvents = [];
    const blindEvents = [];
    viewer.onAny((event, payload) => viewerEvents.push({ event, payload }));
    blind.onAny((event, payload) => blindEvents.push({ event, payload }));

    // Destapar dos goblins de la misma especie: el veedor recibe un solo descubrimiento.
    const gotGoblin = waitForEvent(
      viewer,
      'mesa:descubrimiento',
      (d) => d.kind === 'criatura' && d.name === 'Goblin'
    );
    await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${goblin1Id}`, {
      hidden: false,
    });
    await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${goblin2Id}`, {
      hidden: false,
    });
    const goblinDiscovery = await gotGoblin;
    assert.equal(goblinDiscovery.subtitle, 'Pequeña · humanoide');
    assert.equal(goblinDiscovery.imageUrl, 'https://example.test/goblin.png');

    // Destapar el jefe: solo el veedor recibe jefe:presentacion (y sin tarjeta genérica duplicada).
    const gotBoss = waitForEvent(viewer, 'jefe:presentacion');
    await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${bossId}`, {
      hidden: false,
    });
    const boss = await gotBoss;
    assert.equal(boss.name, 'Señor de la cripta');
    assert.equal(boss.title, 'Guardián olvidado');

    await waitSentinel(dm, ctx.campaignId, [viewer, blind], 'CENTINELA-1');

    assert.equal(
      viewerEvents.filter((e) => e.event === 'mesa:descubrimiento' && e.payload?.kind === 'criatura').length,
      1,
      'dos copias de la misma especie y el jefe presentado no duplican la tarjeta de criatura'
    );
    assert.equal(viewerEvents.filter((e) => e.event === 'jefe:presentacion').length, 1);

    // El jugador sin visión no recibe evento, nombre, imagen ni bestiario.
    assert.equal(blindEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);
    assert.equal(blindEvents.filter((e) => e.event === 'jefe:presentacion').length, 0);
    assert.equal(blindEvents.filter((e) => e.event === 'bestiario:actualizado').length, 0);
    const blindBestiary = await apiFetch(server.baseUrl, ctx.blindCookie, 'GET', `/api/campaigns/${ctx.campaignId}/bestiario`);
    const viewerBestiary = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/campaigns/${ctx.campaignId}/bestiario`);
    assert.equal(blindBestiary.body.creatures.length, 0, 'sin visión el bestiario no filtra criaturas');
    assert.ok(viewerBestiary.body.creatures.some((c) => c.name === 'Goblin'));
    const blindDump = JSON.stringify({ blindEvents, blindBestiary: blindBestiary.body });
    assert.doesNotMatch(blindDump, /Goblin|goblin\.png|Señor de la cripta|Guardián olvidado/);

    // Cerrar y volver: reconectar con socket nuevo y refrescar mapa no duplica nada.
    viewer.close();
    const viewerAgain = await connectSocket(server, ctx.viewerCookie);
    const reconnectEvents = [];
    viewerAgain.onAny((event, payload) => reconnectEvents.push({ event, payload }));
    await joinRoom(viewerAgain, ctx.campaignId);
    await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${goblin1Id}`, {
      hidden: false,
    });
    await waitSentinel(dm, ctx.campaignId, [viewerAgain], 'CENTINELA-2');
    assert.equal(reconnectEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);
    assert.equal(reconnectEvents.filter((e) => e.event === 'jefe:presentacion').length, 0);

    // Cuando el segundo jugador entra por fin en visión, descubre una vez (y al volver tampoco repite).
    const blindSeesGoblin = waitForEvent(blind, 'mesa:descubrimiento', (d) => d.name === 'Goblin');
    const blindSeesBoss = waitForEvent(blind, 'jefe:presentacion', (b) => b.name === 'Señor de la cripta');
    await apiFetch(server.baseUrl, ctx.dmCookie, 'POST', `/api/campaigns/${ctx.campaignId}/mapa-activo/personajes/${ctx.blindCharId}/mover`, {
      x: 52,
      y: 51,
    });
    await Promise.all([blindSeesGoblin, blindSeesBoss]);
    blind.close();
    const blindAgain = await connectSocket(server, ctx.blindCookie);
    const blindReconnectEvents = [];
    blindAgain.onAny((event, payload) => blindReconnectEvents.push({ event, payload }));
    await joinRoom(blindAgain, ctx.campaignId);
    await waitSentinel(dm, ctx.campaignId, [blindAgain], 'CENTINELA-3');
    assert.equal(blindReconnectEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);
    assert.equal(blindReconnectEvents.filter((e) => e.event === 'jefe:presentacion').length, 0);
  } finally {
    await server.stop();
  }
});

test('nombres ocultos no filtran identidad ni imagen, y revelar respeta la visión', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  try {
    const ctx = await createIndividualVisionCampaign(server, 'oculto');
    const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let dragonTokenId;
    try {
      db.prepare(
        "INSERT OR REPLACE INTO srd_entries (category, idx, name_en, name_es, data) VALUES ('monsters', 'young-red-dragon', 'Young Red Dragon', 'Dragón rojo joven', ?)"
      ).run(JSON.stringify(DRAGON_SRD));
      db.prepare(
        "INSERT OR REPLACE INTO monster_images (user_id, monster_idx, avatar_path) VALUES (?, 'young-red-dragon', '/uploads/monsters/red-dragon.png')"
      ).run(ctx.dmId);
      dragonTokenId = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, true_name, monster_index, x, y, hidden, loot)
             VALUES (?, 'enemigo', 'Sombra escamosa', 'Dragón rojo joven', 'young-red-dragon', 53, 51, 1, '[]')`
          )
          .run(ctx.roomA).lastInsertRowid
      );
    } finally {
      db.close();
    }

    const dm = await connectSocket(server, ctx.dmCookie);
    const viewer = await connectSocket(server, ctx.viewerCookie);
    const blind = await connectSocket(server, ctx.blindCookie);
    await joinRoom(dm, ctx.campaignId);
    await joinRoom(viewer, ctx.campaignId);
    await joinRoom(blind, ctx.campaignId);

    const viewerEvents = [];
    const blindEvents = [];
    viewer.onAny((event, payload) => viewerEvents.push({ event, payload }));
    blind.onAny((event, payload) => blindEvents.push({ event, payload }));

    const disguised = waitForEvent(viewer, 'mesa:descubrimiento');
    await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${dragonTokenId}`, {
      hidden: false,
    });
    const firstSeen = await disguised;
    assert.equal(firstSeen.name, 'Sombra escamosa');
    assert.equal(firstSeen.subtitle, null, 'con nombre oculto no se adelanta tamaño ni especie');
    assert.equal(firstSeen.imageUrl, null, 'con nombre oculto no se adelanta la imagen del monstruo');

    await waitSentinel(dm, ctx.campaignId, [viewer, blind], 'CENTINELA-OCULTO-1');

    const viewerMap = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/campaigns/${ctx.campaignId}/mapa-activo`);
    const viewerBestiaryBefore = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/campaigns/${ctx.campaignId}/bestiario`);
    const leakedCheck = JSON.stringify({ viewerEvents, viewerMap: viewerMap.body, viewerBestiaryBefore: viewerBestiaryBefore.body });
    assert.doesNotMatch(leakedCheck, /Dragón rojo joven|young-red-dragon|trueName|red-dragon\.png|dragón/i);
    assert.equal(blindEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);

    // El DM usa el control existente de revelar nombre: quien ve descubre al dragón real; quien no ve, nada.
    const revealed = waitForEvent(viewer, 'mesa:descubrimiento', (d) => d.name === 'Dragón rojo joven');
    await emitAck(dm, 'combat:revelar-nombre', { campaignId: ctx.campaignId, tokenId: dragonTokenId });
    const trueSeen = await revealed;
    assert.equal(trueSeen.subtitle, 'Grande · dragón');
    assert.equal(trueSeen.imageUrl, '/uploads/monsters/red-dragon.png');

    await waitSentinel(dm, ctx.campaignId, [viewer, blind], 'CENTINELA-OCULTO-2');

    const blindBestiary = await apiFetch(server.baseUrl, ctx.blindCookie, 'GET', `/api/campaigns/${ctx.campaignId}/bestiario`);
    const blindAfterDump = JSON.stringify({ blindEvents, blindBestiary: blindBestiary.body });
    assert.doesNotMatch(blindAfterDump, /Sombra escamosa|Dragón rojo joven|red-dragon\.png/);
  } finally {
    await server.stop();
  }
});

test('el botín autorizado de un cofre solo llega con visión y no se duplica al cerrar y volver', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  try {
    const ctx = await createIndividualVisionCampaign(server, 'cofre');
    const allyCookie = await registerUser(server.baseUrl, { username: 'cofre-aliado', displayName: 'Aliado' });
    const inviteCode = (await apiFetch(server.baseUrl, ctx.dmCookie, 'GET', `/api/campaigns/${ctx.campaignId}`)).body.campaign.inviteCode;
    await apiFetch(server.baseUrl, allyCookie, 'POST', '/api/campaigns/join', { code: inviteCode });

    const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let chestId;
    try {
      const allyId = db.prepare("SELECT id FROM users WHERE username = 'cofre-aliado'").get().id;
      const allyCharId = Number(
        db
          .prepare(
            `INSERT INTO characters (user_id, campaign_id, name, level, hp_max, hp_current, ac, status, kind)
             VALUES (?, ?, 'Aliado', 2, 16, 16, 14, 'complete', 'pj')`
          )
          .run(allyId, ctx.campaignId).lastInsertRowid
      );
      db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 53, 51)').run(
        ctx.mapId,
        allyCharId,
        ctx.roomA
      );
      db.prepare(
        "INSERT OR REPLACE INTO srd_entries (category, idx, name_en, name_es, desc_es, data) VALUES ('equipment', 'longsword', 'Longsword', 'Espada larga', NULL, ?)"
      ).run(JSON.stringify(LONGSWORD_SRD));
      chestId = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, x, y, hidden, loot)
             VALUES (?, 'objeto', 'Cofre sellado', 52, 51, 0, ?)`
          )
          .run(ctx.roomA, JSON.stringify([{ name: 'Longsword', source: 'srd', index: 'longsword', qty: 1 }]))
          .lastInsertRowid
      );
    } finally {
      db.close();
    }

    // Antes de abrir: el mapa no adelanta el contenido y quien no ve no puede saquear ni ve el cofre.
    const mapBefore = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/campaigns/${ctx.campaignId}/mapa-activo`);
    const chestBefore = mapBefore.body.map.tokens.find((t) => t.id === chestId);
    assert.equal(chestBefore.hasLoot, true);
    assert.equal('loot' in chestBefore, false);

    const blindLootAttempt = await apiFetch(
      server.baseUrl,
      ctx.blindCookie,
      'POST',
      `/api/campaigns/${ctx.campaignId}/marcadores/${chestId}/saquear`,
      { characterId: ctx.blindCharId }
    );
    assert.equal(blindLootAttempt.status, 404, 'sin visión el cofre no existe');

    const dm = await connectSocket(server, ctx.dmCookie);
    const viewer = await connectSocket(server, ctx.viewerCookie);
    const ally = await connectSocket(server, allyCookie);
    const blind = await connectSocket(server, ctx.blindCookie);
    await joinRoom(dm, ctx.campaignId);
    await joinRoom(viewer, ctx.campaignId);
    await joinRoom(ally, ctx.campaignId);
    await joinRoom(blind, ctx.campaignId);

    const blindEvents = [];
    blind.onAny((event, payload) => blindEvents.push({ event, payload }));

    const viewerLoot = waitForEvent(viewer, 'mesa:descubrimiento', (d) => d.kind === 'botin');
    const allyLoot = waitForEvent(ally, 'mesa:descubrimiento', (d) => d.kind === 'botin');
    const dmLoot = waitForEvent(dm, 'mesa:descubrimiento', (d) => d.kind === 'botin');

    const looted = await apiFetch(
      server.baseUrl,
      ctx.viewerCookie,
      'POST',
      `/api/campaigns/${ctx.campaignId}/marcadores/${chestId}/saquear`,
      { characterId: ctx.viewerCharId }
    );
    assert.equal(looted.status, 200, JSON.stringify(looted.body));
    assert.deepEqual(looted.body.looted, [{ name: 'Espada larga', qty: 1, equipable: true }]);

    const [vPayload, aPayload, dPayload] = await Promise.all([viewerLoot, allyLoot, dmLoot]);
    for (const payload of [vPayload, aPayload, dPayload]) {
      assert.equal(payload.name, 'Cofre sellado');
      assert.equal(payload.recipientName, 'Veedor');
      assert.deepEqual(payload.items, [{ name: 'Espada larga', qty: 1, equipable: true, detail: '1d8 cortante' }]);
    }

    await waitSentinel(dm, ctx.campaignId, [blind], 'CENTINELA-BOTIN');
    assert.equal(blindEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);
    assert.doesNotMatch(JSON.stringify(blindEvents), /Cofre sellado|Espada larga/);

    // Cerrar y volver + reintento: no duplica ni el descubrimiento ni el botín.
    viewer.close();
    const viewerAgain = await connectSocket(server, ctx.viewerCookie);
    const afterReconnect = [];
    viewerAgain.onAny((event, payload) => afterReconnect.push({ event, payload }));
    await joinRoom(viewerAgain, ctx.campaignId);
    for (const cookie of [ctx.viewerCookie, allyCookie, ctx.dmCookie, ctx.blindCookie]) {
      const { body } = await apiFetch(server.baseUrl, cookie, 'GET', `/api/campaigns/${ctx.campaignId}/mapa-activo`);
      assert.ok(!body.map.tokens.some((t) => t.id === chestId));
      assert.deepEqual(body.map.scenery, cookie === ctx.blindCookie ? [] :
        [{ roomId: chestBefore.roomId, col: 2, row: 1, model: 'cofre' }]);
    }
    const secondLoot = await apiFetch(
      server.baseUrl,
      ctx.viewerCookie,
      'POST',
      `/api/campaigns/${ctx.campaignId}/marcadores/${chestId}/saquear`,
      { characterId: ctx.viewerCharId }
    );
    assert.equal(secondLoot.status, 404);
    await waitSentinel(dm, ctx.campaignId, [viewerAgain], 'CENTINELA-BOTIN-2');
    assert.equal(afterReconnect.filter((e) => e.event === 'mesa:descubrimiento').length, 0);

    const sheet = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/characters/${ctx.viewerCharId}`);
    assert.equal(
      sheet.body.character.inventory.filter((item) => item.srdIndex === 'longsword').length,
      1,
      'el objeto no se duplica al cerrar, volver ni reintentar'
    );
  } finally {
    await server.stop();
  }
});

test('el reparto de botín tras combate solo notifica a quien tiene visión o recibe el lote', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  try {
    const ctx = await createIndividualVisionCampaign(server, 'reparto');
    const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let enemyId;
    try {
      enemyId = Number(
        db
          .prepare(
            `INSERT INTO map_tokens (room_id, kind, name, x, y, hidden, loot)
             VALUES (?, 'enemigo', 'Bandido solitario', 52, 51, 0, ?)`
          )
          .run(ctx.roomA, JSON.stringify([{ name: 'Amuleto de ámbar', source: 'text', qty: 1, chance: 100 }]))
          .lastInsertRowid
      );
      const pjCombatantId = Number(
        db
          .prepare(
            `INSERT INTO combatants (campaign_id, character_id, kind, name, initiative, initiative_source)
             VALUES (?, ?, 'pj', 'Veedor', 18, 'manual')`
          )
          .run(ctx.campaignId, ctx.viewerCharId).lastInsertRowid
      );
      db.prepare(
        `INSERT INTO combatants (campaign_id, map_token_id, kind, name, initiative, hp_current, hp_max, ac, initiative_source)
         VALUES (?, ?, 'enemigo', 'Bandido solitario', 10, 1, 10, 10, 'manual')`
      ).run(ctx.campaignId, enemyId);
      db.prepare(
        'UPDATE game_tables SET combat_active = 1, combat_round = 1, combat_turn_id = ? WHERE campaign_id = ?'
      ).run(pjCombatantId, ctx.campaignId);
    } finally {
      db.close();
    }

    const dm = await connectSocket(server, ctx.dmCookie);
    const viewer = await connectSocket(server, ctx.viewerCookie);
    const blind = await connectSocket(server, ctx.blindCookie);
    await joinRoom(dm, ctx.campaignId);
    await joinRoom(viewer, ctx.campaignId);
    await joinRoom(blind, ctx.campaignId);

    const blindEvents = [];
    blind.onAny((event, payload) => blindEvents.push({ event, payload }));

    const params = {
      campaignId: ctx.campaignId,
      characterId: ctx.viewerCharId,
      weaponId: 'desarmado',
      target: { kind: 'marcador', id: enemyId },
    };
    const hit = await emitAck(viewer, 'combate:atacar', {
      ...params,
      roll: { kind: 'attack', total: 18, advantage: 'none' },
    });
    const dmSummaryPromise = waitForEvent(dm, 'combate:resumen');
    await emitAck(viewer, 'combate:danio', {
      ...params,
      attackId: hit.attackId,
      roll: { kind: 'damage', total: 4 },
    });
    const summary = await dmSummaryPromise;
    assert.equal(summary.drops.length, 1);

    const viewerReward = waitForEvent(viewer, 'mesa:descubrimiento', (d) => d.kind === 'botin');
    await emitAck(dm, 'combat:reward', {
      campaignId: ctx.campaignId,
      tokenId: summary.drops[0].id,
      characterId: ctx.viewerCharId,
    });
    const reward = await viewerReward;
    assert.equal(reward.source, 'recompensa');
    assert.equal(reward.recipientName, 'Veedor');
    assert.equal(reward.items[0].name, 'Amuleto de ámbar');

    await waitSentinel(dm, ctx.campaignId, [blind], 'CENTINELA-REPARTO');
    assert.equal(blindEvents.filter((e) => e.event === 'mesa:descubrimiento').length, 0);
    assert.doesNotMatch(JSON.stringify(blindEvents), /Amuleto de ámbar|Botín de/);
  } finally {
    await server.stop();
  }
});

for (const [caso, accion] of [
  ['abrir puerta entre salas reveladas', 'abrir'],
  ['ocultar un enemigo', 'ocultar'],
  ['volver a mostrar un enemigo', 'mostrar'],
]) {
  test(`el combate sigue a la visión: ${caso}`, { timeout: 30000 }, async () => {
    const server = await startTestServer();
    try {
      const ctx = await createIndividualVisionCampaign(server, accion);
      const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
      let doorId, tokenId;
      try {
        const roomC = Number(db.prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Contigua', 56, 50, 6, 6, 1)").run(ctx.floorId).lastInsertRowid);
        db.prepare('UPDATE map_character_tokens SET x = 54 WHERE character_id = ?').run(ctx.viewerCharId);
        doorId = Number(db.prepare("INSERT INTO map_doors (map_id, from_room_id, to_room_id, from_x, from_y, to_x, to_y, is_open) VALUES (?, ?, ?, 55, 51, 56, 51, 0)").run(ctx.mapId, ctx.roomA, roomC).lastInsertRowid);
        const enC = accion === 'abrir';
        tokenId = Number(db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y, hidden, loot) VALUES (?, 'enemigo', 'Orco', ?, 51, ?, '[]')").run(enC ? roomC : ctx.roomA, enC ? 57 : 53, accion === 'mostrar' ? 1 : 0).lastInsertRowid);
        db.prepare("INSERT INTO combatants (campaign_id, kind, name, initiative, hp_current, hp_max, ac, map_token_id) VALUES (?, 'enemigo', 'Orco', 10, 7, 7, 12, ?)").run(ctx.campaignId, tokenId);
      } finally { db.close(); }
      // Mesa ya en marcha: los PJ están en la lista antes de la acción
      for (const c of [ctx.viewerCookie, ctx.blindCookie, ctx.dmCookie]) await apiFetch(server.baseUrl, c, 'GET', `/api/campaigns/${ctx.campaignId}/mapa-activo`);
      const viewer = await connectSocket(server, ctx.viewerCookie);
      let combat = null;
      viewer.on('combat:state', (c) => { combat = c; });
      const joined = await joinRoom(viewer, ctx.campaignId);
      combat = joined?.combat ?? combat;
      const r = accion === 'abrir'
        ? await apiFetch(server.baseUrl, ctx.dmCookie, 'POST', `/api/campaigns/${ctx.campaignId}/puertas/${doorId}/abrir`, {})
        : await apiFetch(server.baseUrl, ctx.dmCookie, 'PATCH', `/api/campaigns/${ctx.campaignId}/mapas/${ctx.mapId}/fichas/${tokenId}`, { hidden: accion === 'ocultar' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      await new Promise((ok) => setTimeout(ok, 700));
      const map = await apiFetch(server.baseUrl, ctx.viewerCookie, 'GET', `/api/campaigns/${ctx.campaignId}/mapa-activo`);
      const enMapa = JSON.stringify(map.body).includes('Orco');
      const enCombate = Boolean(combat?.combatants?.some((c) => c.name === 'Orco'));
      assert.equal(enCombate, enMapa, 'el combate y el tablero deben enseñar lo mismo');
    } finally { await server.stop(); }
  });
}
