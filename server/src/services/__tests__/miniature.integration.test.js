import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';
import { tableMiniature, validFavorites, validMiniature } from '../miniature.js';
import { starterShirts, hairstyles } from '../../../../shared/miniatureLooks.mjs';

test('la mesa y los favoritos conservan cada conjunto inicial sin aceptar variantes desconocidas',()=>{
  for (const chest of Object.keys(starterShirts)) for (const hair of Object.keys(hairstyles)) {
    const paint={chest,hair,cloth:'pine'};
    assert.ok(validFavorites([{name:'Viaje',paint}]));
    assert.deepEqual(tableMiniature({miniature:JSON.stringify(paint)}).paint,paint);
  }
  assert.equal(validMiniature({chest:'unknown'}),false);
  assert.equal(validMiniature({hair:'constructor'}),false);
});

test('la mesa solo recibe formas visibles y un grimorio requiere inventario y elección expresa', () => {
  const project = (inventory, miniature={}) => tableMiniature({
    inventory:JSON.stringify(inventory), miniature:JSON.stringify(miniature),
  });
  const book={ name:'Secreto', srdIndex:'spellbook', slot:null, qty:1 };
  const gear=[
    { slot:'mano-principal', srdIndex:'scimitar', weapon:{}, name:'Privada' },
    { slot:'armadura', srdIndex:'chain-mail', armor:{ category:'Heavy' } },
    { slot:'escudo', armor:{ category:'Shield' } },
  ];
  assert.deepEqual(project(gear),project([...gear,book]));
  assert.deepEqual(project(gear,{ book:'show' }),project(gear));
  const visible=project([...gear,book],{ book:'show', carry:'stowed', head:'plume', shieldDye:'silver', shieldStyle:'kite' });
  assert.equal(visible.armorStyle,'mesh');
  assert.equal(visible.primary,'curved');
  assert.equal(visible.secondary,'shield');
  assert.equal(visible.paint.book,'show');
  assert.doesNotMatch(JSON.stringify(visible),/Secreto|Privada|scimitar|chain-mail|spellbook|qty|srdIndex/);
});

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
    const miniature = {
      hair: 'swept', cloth: 'pine', height: 'tall', base: 'slate', physique:'athletic',
      face:'heart', eyes:'almond', eyeColor:'emerald', nose:'snub',
      age:'elder', expression:'smirk', scar:'cheek', tattoo:'moon', freckles:'dense', warpaint:'eyes', ink:'sea',
      crown:'laurel', earrings:'drop', patch:'left', necklace:'amulet', gem:'ruby', pack:'expedition', pouches:'mixed',
      mantle:'plumes', motif:'blades', memento:'lute',
      chest:'scales', shoulders:'layered', collar:'ruff', cloak:'side',
      cuffs:'wraps', belt:'sash', skirt:'tails', boots:'folded',
      chestDye:'silver', shouldersDye:'gold', collarDye:'ivory', cloakDye:'wine',
      cuffsDye:'coal', beltDye:'pine', skirtDye:'indigo', bootsDye:'chestnut',
      head:'visor', carry:'stowed', shieldStyle:'tower', shieldDye:'indigo', quiver:'hide',
    };
    const update = (cookie, paint) => apiFetch(server.baseUrl, cookie, 'PUT', url, { miniature: paint });
    assert.ok([403,404].includes((await update(guest,miniature)).status));
    for (const invalid of [null, [], { height: 'gigante' }, { race: 'dwarf' }, { armor: 'Heavy' }]) {
      assert.equal((await update(owner,invalid)).status,400);
    }
    assert.equal((await update(owner,miniature)).status,200);
    for (const key of Object.keys(miniature)) {
      assert.equal((await update(owner,{ ...miniature, [key]:'desconocido' })).status,400,key);
    }
    const hero = (await apiFetch(server.baseUrl,owner,'GET',url)).body.character;
    assert.deepEqual(hero.miniature,miniature);
    assert.deepEqual([hero.hp_current,hero.ac,hero.race_index],[before.hp_current,before.ac,before.race_index]);
    async function readToken() {
      const board = (await apiFetch(server.baseUrl,owner,'GET','/api/campaigns/' + created.body.campaign.id + '/mapa-activo')).body.map;
      return board.characterTokens.find(t=>t.characterId===id);
    }
    assert.deepEqual(before.miniature_favorites,[]);
    const favorites = [{name:'Bosque privado',paint:{base:'temple',rim:'silver'}},{name:'Forja',paint:{base:'lava'}}];
    const saveSets = (cookie,sets) => apiFetch(server.baseUrl,cookie,'PUT',url,{miniature_favorites:sets});
    assert.equal((await saveSets(guest,favorites)).status,403);
    assert.deepEqual((await saveSets(owner,favorites)).body.character.miniature_favorites,favorites);
    for (const invalid of [null,{},[{}],Array(7).fill(favorites[0]),[{name:' ',paint:{}}],
      [{name:'Trampa',paint:{inventory:[]}}],[{name:'Trampa',paint:{},ac:20}]]) {
      assert.equal((await saveSets(owner,invalid)).status,400);
    }
    const invalid = await apiFetch(server.baseUrl,owner,'PUT',url,{miniature:{},miniature_favorites:[null]});
    assert.equal(invalid.status,400);
    const own = (await apiFetch(server.baseUrl,owner,'GET',url)).body.character;
    assert.deepEqual(own.miniature_favorites,favorites);
    assert.deepEqual(own.miniature,miniature);
    assert.equal((await apiFetch(server.baseUrl,guest,'GET',url)).status,404,'un ajeno no abre la ficha');
    db.prepare("INSERT INTO campaign_members (campaign_id,user_id) SELECT ?, id FROM users WHERE username='visitante'").run(created.body.campaign.id);
    const seen = (await apiFetch(server.baseUrl,guest,'GET',url)).body.character;
    assert.deepEqual(seen.miniature,miniature);
    assert.equal(seen.miniature_favorites,undefined);
    assert.doesNotMatch(JSON.stringify(seen),/Mapa oculto/);
    const token = await readToken();
    assert.doesNotMatch(JSON.stringify(token),/Bosque privado|miniature_favorites/);
    assert.deepEqual(token.miniature,{ paint: miniature, style:'wizard', race:'elf', primary:'staff', secondary:null, armor:null });
    assert.doesNotMatch(JSON.stringify(token),/Secreto|oculto|inventory|quarterstaff/);
    const inventory=[
      {id:'coraza',name:'Peto secreto',slot:'armadura',qty:1,srdIndex:'half-plate-armor',armor:{category:'Medium',base:15,dexBonus:true,maxBonus:2}},
      {id:'hoja',name:'Hoja secreta',slot:'mano-principal',qty:1,srdIndex:'rapier',weapon:{damageDice:'1d8',properties:[]}},
      {id:'libro',name:'Notas privadas',slot:null,qty:1,srdIndex:'spellbook'},
    ];
    // Vestirse en pleno turno tiene su coste (ver characterFavorites): aquí se mira la figura.
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(created.body.campaign.id);
    const equip = items => apiFetch(server.baseUrl,owner,'PUT',url,{inventory:items});
    assert.equal((await equip(inventory)).status,200);
    const equipped = (await readToken()).miniature;
    assert.deepEqual(equipped,{paint:miniature,style:'wizard',race:'elf',primary:'duelist',secondary:null,armor:'Medium',armorStyle:'halfSuit'});
    assert.equal((await update(owner,{...miniature,book:'show'})).status,200);
    assert.equal((await readToken()).miniature.paint.book,'show');
    // Un arma local sin modelo propio sigue equipada. Pintarla no consume el turno.
    const custom=[{...inventory[1],srdIndex:'arma-local',name:'Hoja sin modelo'}];
    assert.equal((await equip(custom)).status,200);
    assert.equal((await readToken()).miniature.primary,'sword');
    db.prepare('UPDATE game_tables SET combat_active=1 WHERE campaign_id=?').run(created.body.campaign.id);
    const actions=()=>db.prepare('SELECT action_used,bonus_used,attacks_left FROM combatants WHERE character_id=?').get(id);
    const equippedAc=(await apiFetch(server.baseUrl,owner,'GET',url)).body.character.ac;
    const previous=actions();
    assert.ok(previous);
    assert.equal((await update(owner,{...miniature,carry:'hand'})).status,200);
    assert.deepEqual(actions(),previous);
    const refreshed=(await apiFetch(server.baseUrl,owner,'GET',url)).body.character;
    assert.equal(refreshed.inventory.length,1);
    assert.equal(refreshed.inventory[0].slot,'mano-principal');
    assert.equal(refreshed.ac,equippedAc);
    assert.equal((await update(owner,miniature)).status,200);
    assert.equal((await equip([])).status,200);
    assert.deepEqual((await readToken()).miniature,{paint:miniature,style:'wizard',race:'elf',primary:null,secondary:null,armor:null});
  } finally {
    db.close();
    await server.stop();
  }
});
