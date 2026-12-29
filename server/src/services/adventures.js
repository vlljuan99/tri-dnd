// Aventuras incluidas para empezar una campaña con algo jugable. Viven en
// código y se copian enteras a la campaña: mundo, tablero, PNJ y eventos nacen
// nuevos cada vez, así que editarlas en una mesa no cambia la siguiente.
//
// Todo el contenido es original de TriDnD. Los fondos son los del repositorio
// (client/public/fondos/README.md) y las criaturas, del SRD 5.1.
import { db } from '../db.js';
import { insertEvent } from './events.js';
import { discoverGroupPlace, placeGroup } from './atlas.js';
import { replaceWorldMapFromTemplate } from './templates.js';

const FARERA = {
  name: 'Nerea Salgado',
  level: 1,
  hp: 9,
  ac: 10,
  notes:
    'Farera de Salmuera desde hace veinte años. Seca, observadora y sin paciencia para los héroes. Sabe que Bruno trabaja para alguien: oyó el nombre de «la Viuda Gris», pero no lo dirá hasta que la linterna vuelva a arder.',
};

function lighthouseBoard(fareraId) {
  return {
    name: 'El faro de Salmuera',
    gridSize: 1,
    visionMode: 'sala',
    visionRadius: 6,
    wallColor: '#8b8274',
    terrainStyle: 'construido',
    wallLightEvery: 4,
    weather: 'lluvia',
    timeOfDay: 'noche',
    weatherIntensity: 0.5,
    floors: [
      {
        name: 'Planta baja',
        position: 0,
        rooms: [
          {
            name: 'Embarcadero',
            floorMaterial: 'roca',
            x: 0,
            y: 0,
            width: 12,
            height: 8,
            revealed: true,
            notes:
              'El grupo llega aquí. La lluvia tapa el ruido y la puerta del almacén está atrancada por dentro. La maroma es la alarma de los raqueros: si salta, los del almacén ya no estarán desprevenidos.',
            obstacleCells: [[3, 1], [4, 1], [8, 4], [5, 5]],
            spawnCells: [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4]],
            terrainCells: [[6, 3, 2], [6, 4, 2], [7, 3, 2]],
            fluidCells: Array.from({ length: 24 }, (_, index) => [index % 12, 6 + Math.floor(index / 12), 'agua']),
            lightCells: [[10, 1]],
            tokens: [
              {
                kind: 'trampa', name: 'Maroma con campanillas', x: 9, y: 3, hidden: true, perceptionDc: 12, dc: 11, skill: 'acrobatics',
                successConsequence: 'Pasas por encima sin que suene una sola campanilla.',
                failureConsequence: 'Las campanillas repican y dentro se apagan las voces.',
                consequenceScope: 'party',
              },
              {
                kind: 'objeto', name: 'Bote de los raqueros', x: 4, y: 4,
                loot: [
                  { name: 'Farol con la pantalla pintada de rojo', source: 'text', qty: 1, chance: 100 },
                  { name: 'Cuerda de cáñamo (15 m)', source: 'text', qty: 1, chance: 100 },
                ],
              },
            ],
          },
          {
            name: 'Almacén del faro',
            floorMaterial: 'madera',
            x: 12,
            y: 0,
            width: 8,
            height: 8,
            notes:
              'Tres raqueros reparten lo robado entre barriles de aceite. No quieren morir por Bruno: si caen dos, el último se rinde y cuenta que la farera está arriba.',
            obstacleCells: [[2, 1], [3, 1], [5, 5], [6, 5]],
            lightCells: [[1, 6], [6, 1]],
            tokens: [
              { kind: 'enemigo', name: 'Raquero', monsterIndex: 'bandit', x: 3, y: 3 },
              { kind: 'enemigo', name: 'Raquero', monsterIndex: 'bandit', x: 5, y: 2 },
              { kind: 'enemigo', name: 'Raquero', monsterIndex: 'bandit', x: 5, y: 6 },
              {
                kind: 'objeto', name: 'Cofre del botín', x: 1, y: 1,
                loot: [
                  { name: 'Bolsa de 35 po', source: 'text', qty: 1, chance: 100 },
                  { name: 'Poción de curación', source: 'srd', index: 'potion-of-healing', qty: 1, chance: 100 },
                ],
              },
            ],
          },
        ],
      },
      {
        name: 'La linterna',
        position: 1,
        rooms: [
          {
            name: 'Cámara de la linterna',
            floorMaterial: 'losa',
            x: 12,
            y: 0,
            width: 8,
            height: 8,
            notes:
              'Bruno mueve el farol rojo para llevar al mercante contra las rocas. Nerea está atada junto a la lente. Encender la linterna cuesta una acción junto a ella: hazlo como mejor cuente la escena.',
            disabledCells: [[0, 0], [7, 0], [0, 7], [7, 7]],
            obstacleCells: [[3, 3], [4, 3], [3, 4], [4, 4]],
            lightCells: [[5, 1]],
            tokens: [
              {
                kind: 'enemigo', name: 'Bruno el Raquero', monsterIndex: 'thug', x: 2, y: 2, visionRadius: 8,
                loot: [{ name: 'Carta firmada por «la Viuda Gris»', source: 'text', qty: 1, chance: 100 }],
              },
              { kind: 'enemigo', name: 'Raquero', monsterIndex: 'bandit', x: 5, y: 5 },
              { kind: 'aliado', name: FARERA.name, characterId: fareraId, x: 2, y: 6 },
            ],
          },
        ],
      },
    ],
    doors: [
      { from: [0, 0], to: [0, 1], fromX: 11, fromY: 3, toX: 12, toY: 3, kind: 'puerta', control: 'jugador', isOpen: false, dc: 12, skill: 'athletics' },
      { from: [0, 1], to: [1, 0], fromX: 18, fromY: 6, toX: 18, toY: 6, kind: 'escalera', control: 'jugador', isOpen: false },
    ],
  };
}

const FARO = {
  id: 'faro-de-salmuera',
  name: 'El faro de Salmuera',
  description:
    'Una noche, tres salas y un barco en peligro. Unos raqueros han tomado el faro para hundir a un mercante y quedarse con su carga. Pensada para 3-5 personajes de nivel 1 y una sesión de unas tres horas. Después, la carta de Bruno lleva hasta la Viuda Gris y la Cala del Naufragio.',
  lore:
    'Salmuera vive de su puerto, y su puerto vive del faro. Hace tres noches que la linterna no se enciende.\n\nLa farera no contesta. Desde la playa se ha visto una luz roja moverse donde no debería haber ninguna, y esta noche se espera al mercante «Buena Estrella» con el grano del invierno.\n\nEl concejo ofrece cincuenta monedas de oro a quien suba al faro y devuelva la luz antes de que llegue el barco.',
  objectives: [
    'Averigua por qué el faro lleva tres noches apagado',
    'Encuentra a Nerea, la farera',
    'Enciende la linterna antes de que llegue el «Buena Estrella»',
  ],
  world: (fareraId) => ({
    name: 'Costa de Salmuera',
    imageUrl: '/fondos/costa.svg',
    locations: [
      {
        name: 'Salmuera', x: 58, y: 56, kind: 'lugar',
        lore: 'Redes tendidas, olor a brea y una plaza donde nadie habla de otra cosa. En la taberna La Boya Rota el concejo espera a quien se atreva a subir al faro.',
      },
      {
        name: 'El faro de Salmuera', x: 24, y: 43, kind: 'dungeon', map: lighthouseBoard(fareraId),
        lore: 'La torre se recorta negra contra la lluvia. Hay un bote desconocido amarrado en el embarcadero y ninguna luz en lo alto.',
      },
      {
        name: 'Cala del Naufragio', x: 42, y: 84, kind: 'lugar', hidden: true,
        lore: 'Costillas de barcos asoman con la marea baja. Aquí esconde la Viuda Gris lo que el mar le trae. Un buen comienzo para la segunda sesión.',
      },
    ],
    routes: [{ fromIndex: 0, toIndex: 1, cost: 1, label: 'Senda del acantilado', oneWay: false }],
  }),
  start: 'Salmuera',
  events: [
    {
      name: 'Botín repartido', triggerKind: 'revelar', room: 'Almacén del faro',
      description: 'Los raqueros discuten por el reparto cuando se abre la puerta.',
      effect: 'Un barril rueda por el suelo y la luz de los faroles descubre fardos con el sello del concejo de Salmuera.',
    },
    {
      name: 'El mercante a la vista', triggerKind: 'revelar', room: 'Cámara de la linterna',
      description: 'El «Buena Estrella» ya sigue la luz roja de Bruno.',
      effect: 'Por la cristalera se ve un barco virar hacia las rocas. Queda muy poco tiempo para encender la linterna.',
    },
    {
      name: 'La linterna vuelve a arder', triggerKind: 'manual',
      description: 'Dispáralo cuando el grupo encienda el faro.',
      effect: 'El haz blanco barre la bahía. Abajo, una campana responde: el «Buena Estrella» se aparta de las rocas.',
    },
  ],
};

/** Copia la aventura en una campaña recién creada. Va dentro de su transacción. */
export function seedAdventure(campaignId, userId) {
  const fareraId = Number(
    db
      .prepare(
        `INSERT INTO characters (user_id, name, status, kind, dm_category, campaign_id, level, hp_max, hp_current, ac, notes)
         VALUES (?, ?, 'complete', 'boss', 'pnj', ?, ?, ?, ?, ?, ?)`
      )
      .run(userId, FARERA.name, campaignId, FARERA.level, FARERA.hp, FARERA.hp, FARERA.ac, FARERA.notes).lastInsertRowid
  );

  const rootId = Number(
    db.prepare('INSERT INTO world_maps (campaign_id, name) VALUES (?, ?)').run(campaignId, 'Mundo').lastInsertRowid
  );
  db.prepare('UPDATE campaigns SET description = ?, lore = ?, objectives = ?, root_world_map_id = ? WHERE id = ?').run(
    FARO.description,
    FARO.lore,
    JSON.stringify(FARO.objectives),
    rootId,
    campaignId
  );
  replaceWorldMapFromTemplate(campaignId, userId, rootId, FARO.world(fareraId));

  const roomNamed = db.prepare(
    `SELECT r.id FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id JOIN maps m ON m.id = f.map_id
      WHERE m.campaign_id = ? AND r.name = ?`
  );
  // La sala de llegada se abre ya: es donde aparece el grupo, y no hay enemigos
  db.prepare('UPDATE map_rooms SET revealed = 1 WHERE id = ?').run(roomNamed.get(campaignId, 'Embarcadero').id);

  const link = db.prepare('INSERT INTO event_links (event_id, campaign_id, target_type, target_id) VALUES (?, ?, ?, ?)');
  for (const { room, ...fields } of FARO.events) {
    const event = insertEvent(userId, { ...fields, triggerEvery: null, hidden: 0 });
    link.run(event.id, campaignId, room ? 'sala' : 'campana', room ? roomNamed.get(campaignId, room).id : null);
  }

  const start = db.prepare('SELECT * FROM world_locations WHERE campaign_id = ? AND name = ?').get(campaignId, FARO.start);
  placeGroup(campaignId, start);
  discoverGroupPlace(campaignId);
}
