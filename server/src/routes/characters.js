import { Router, raw as expressRaw } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { validFavorites, validMiniature, tableMiniature } from '../services/miniature.js';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import { AVATAR_UPLOADS_DIR } from '../config.js';
import { extensionForMimeType } from '../utils/uploads.js';
import { generateAvatarImage } from '../services/avatarImageGeneration.js';
import { notifyCampaignLevel, notifyCampaignMap, notifyCampaignMembers, notifyCharacter, notifyCombat, notifyCombatVisual, postSystemMessage } from '../services/liveMap.js';
import { concentrationConflict } from '../services/concentration.js';
import { replaceConcentration, resetDeathSaves, startDeathSaves, trySpendEquip } from '../services/turnEconomy.js';
import { DEATH_STATES } from '../services/combatLifecycle.js';
import { computeArmorClass, equipmentChange, validateInventory } from '../rules/equipment.js';
import { registerFavoriteRoutes } from './characterFavorites.js';
import { wearingUnproficientArmor } from '../rules/proficiency.js';
import { lastCast, spellDataForCharacter, spellFacts, spellRoll } from '../services/characterSpells.js';
import { adjustSlots, castNarration, chooseSlot, rememberCast, slotState, spendSlot } from '../services/spellSlots.js';
import { combatProficienciesForClass } from '../services/classProficiencies.js';
import {
  canLevelUp, grantedLevelFor, hitDieForClass, levelBlock, levelHistory, levelUpCharacter, levelUpPreview, levelUpState, rollLevelHitPoints, saveLevelDraft,
} from '../services/leveling.js';
import {
  correctionOptions, correctionsFor, previewCorrection, proposeCorrection, resolveCorrection, withdrawCorrection,
} from '../services/levelCorrections.js';
import { progressionFor, saveProgressionPlan } from '../services/levelPlans.js';
import { constitutionModifier, startingHitPoints } from '../rules/leveling.js';
import { classLevel } from '../services/classProgression.js';
import { spellChoiceLimits } from '../rules/spellChoices.js';
import { chosenStyles } from '../rules/fightingStyles.js';
import { fightingStyleError } from '../services/fightingStyles.js';
import { originProficiencyError } from '../services/originProficiencies.js';
import { healingSpellIndexes } from '../services/healing.js';
import { resourcesFor } from '../services/classResources.js';
import { rageActive, rageBonus } from '../services/rage.js';
import { rollInspiration, useClassResource } from '../services/useClassResource.js';
import { unarmedStrike, wearsArmor } from '../rules/classFeatures.js';
import { restStateFor, spendHitDice } from '../services/rest.js';
import { ownPresentation, presentationChanged, publicPresentation, redactSheet, savePresentation } from '../services/presentation.js';
import { introductionState, shareIntroduction } from '../services/heroIntroduction.js';

export const charactersRouter = Router();
charactersRouter.use(requireAuth);

// Campos JSON del personaje: se guardan como texto y se sirven parseados
const JSON_FIELDS = [
  'subclass',
  'abilities',
  'save_proficiencies',
  'skill_proficiencies',
  'weapon_proficiencies',
  'armor_proficiencies',
  'inventory',
  'spells',
  'other_proficiencies',
  'wizard_data',
  'custom_sections',
  'miniature',
];
const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const DM_CATEGORIES = new Set(['enemigo', 'jefe', 'pnj']);

function spellResources(row) {
  // Los puntos de hechicería y la Recuperación arcana dependen de los espacios.
  return { spell_slots: slotState(row), last_cast: lastCast(row), class_resources: resourcesFor(row) };
}

// La mesa tiene que saber qué conjuros curan sin pedir uno a uno el compendio.
function withHealing(spells) {
  if (!spells.known?.length) return spells;
  const healing = healingSpellIndexes();
  return { ...spells, known: spells.known.map((spell) =>
    String(spell.index).startsWith('custom:') ? spell : { ...spell, heals: healing.has(spell.index) }) };
}

function serialize(row, viewerId) {
  const { miniature_favorites, ...fields } = row;
  const c = { ...fields, visual: tableMiniature(row) };
  if (viewerId === row.user_id) {
    // El listado ya carga los conjuntos de todos los personajes en una sola consulta.
    const sets = miniature_favorites === undefined
      ? db.prepare('SELECT sets FROM miniature_favorites WHERE character_id = ?').get(row.id)?.sets
      : miniature_favorites;
    c.miniature_favorites = JSON.parse(sets ?? '[]');
  }
  for (const f of JSON_FIELDS) c[f] = JSON.parse(row[f]);
  if (c.kind === 'pj') c.spells = withHealing(c.spells);
  // Calculado: null significa que esta ficha lanza sin límite de espacios.
  Object.assign(c, spellResources(row));
  c.unarmed = unarmedStrike({
    classIndex: row.class_index, level: row.level, abilities: c.abilities, armored: wearsArmor(c.inventory),
  });
  // Con furia: ventaja en Fuerza y daño extra, que la ficha y la mesa suman solas.
  c.raging = rageActive(row);
  c.rage_bonus = rageBonus(row);
  if (c.unarmed.flat != null) c.unarmed.flat += c.rage_bonus;
  return viewerId === row.user_id ? c : redactSheet(c, row, viewerId);
}

function getOwned(req, res) {
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
  if (!row) {
    res.status(404).json({ error: 'Personaje no encontrado' });
    return null;
  }
  if (row.user_id !== req.user.id) {
    res.status(403).json({ error: 'Este personaje no es tuyo' });
    return null;
  }
  return row;
}

const belongsTo = (campaignId, userId) =>
  Number.isInteger(campaignId) &&
  // Un ensayo solo tiene sus copias: una ficha de verdad se borraría con él
  Boolean(
    db
      .prepare(
        `SELECT 1 FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id
          WHERE m.campaign_id = ? AND m.user_id = ? AND c.rehearsal_of IS NULL`
      )
      .get(campaignId, userId)
  );

// Solo quien dirige la mesa corrige espacios a mano. En solitario no hay DM.
function slotAdjuster(row, userId) {
  return row.kind === 'pj' && row.campaign_id && db
    .prepare('SELECT 1 FROM campaigns WHERE id = ? AND dm_user_id = ? AND solo_mode = 0')
    .get(row.campaign_id, userId);
}

charactersRouter.get('/', (req, res) => {
  const rows = db
    .prepare(`SELECT c.*, f.sets AS miniature_favorites FROM characters c
      LEFT JOIN miniature_favorites f ON f.character_id = c.id
      WHERE c.user_id = ? AND c.rehearsal = 0 ORDER BY c.updated_at DESC`)
    .all(req.user.id);
  res.json({ characters: rows.map(row => serialize(row, req.user.id)) });
});

charactersRouter.post('/', (req, res) => {
  const { name, kind, dm_category: dmCategory, campaign_id: campaignId = null } = req.body ?? {};
  const trimmed = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  const isBoss = kind === 'boss';
  const cleanDmCategory = isBoss && DM_CATEGORIES.has(dmCategory) ? dmCategory : isBoss ? 'jefe' : null;
  // Quien crea su personaje desde una mesa ya lo tiene asignado a ella
  if (campaignId !== null && !belongsTo(campaignId, req.user.id)) {
    return res.status(400).json({ error: 'No perteneces a esa campaña' });
  }
  // Todo PJ nuevo nace como borrador: el cliente debe llevarlo al asistente
  // guiado en vez de abrir la ficha completa vacía. Un jefe/boss no pasa por
  // el asistente (no elige clase/raza del SRD) — nace "completo" y el DM
  // rellena su ficha directamente (stats, avatar, notas).
  const info = db
    .prepare('INSERT INTO characters (user_id, name, status, kind, dm_category, campaign_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      req.user.id,
      trimmed || (cleanDmCategory === 'enemigo' ? 'Nuevo enemigo' : cleanDmCategory === 'pnj' ? 'Nuevo PNJ' : isBoss ? 'Nuevo jefe' : 'Nuevo personaje'),
      isBoss ? 'complete' : 'draft',
      isBoss ? 'boss' : 'pj',
      cleanDmCategory,
      campaignId
    );
  if (campaignId !== null) notifyCampaignMembers(campaignId);
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ character: serialize(row, req.user.id) });
});

// Lectura: cualquier usuario autenticado (las fichas de compañeros se ven en solo lectura)
charactersRouter.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Personaje no encontrado' });
  // Las fichas de enemigos/PNJ contienen CA, PG y notas privadas del DM. A
  // diferencia de un PJ compañero, nunca se sirven a otro usuario.
  if (row.kind === 'boss' && row.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Personaje no encontrado' });
  }
  // La ficha viaja con su estado de nivel (Fase D): hasta dónde ha concedido
  // la campaña, qué ganaría al subir y qué subidas lleva. Solo su dueño lo
  // necesita — a un compañero no le hace falta el detalle.
  const own = row.user_id === req.user.id;
  res.json({
    character: serialize(row, req.user.id),
    editable: own,
    canAdjustSlots: Boolean(slotAdjuster(row, req.user.id)),
    leveling: own && row.kind === 'pj'
      ? {
          grantedLevel: grantedLevelFor(row),
          canLevelUp: canLevelUp(row),
          preview: levelUpPreview(row),
          history: levelHistory(row.id),
        }
      : null,
    // Estado de descanso (Fase F): dados de golpe disponibles y su dado.
    rest: own && row.kind === 'pj' ? restStateFor(row) : null,
  });
});

// Preguntas de interpretación y qué comparte el personaje (issues #61 y #82).
// Solo para su dueño: los demás reciben lo elegido en la ficha y en la hoja de grupo.
charactersRouter.get('/:id/presentacion', (req, res) => {
  const row = ownedPj(req, res);
  if (row) res.json(ownPresentation(row));
});

charactersRouter.put('/:id/presentacion', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const before = publicPresentation(row);
  const { error } = savePresentation(row, req.body);
  if (error) return res.status(400).json({ error });
  if (row.campaign_id && presentationChanged(before, publicPresentation(row))) notifyCampaignMembers(row.campaign_id);
  res.json(ownPresentation(row));
});

// Presentar al héroe en el registro de su campaña (issue #67). El contenido lo
// compone el servidor: lo que mande el cliente no se lee.
charactersRouter.get('/:id/presentacion/mesa', (req, res) => {
  const row = ownedPj(req, res);
  if (row) res.json(introductionState(row));
});

charactersRouter.post('/:id/presentacion/mesa', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const { error } = shareIntroduction(row);
  if (error) return res.status(409).json({ error });
  res.json(introductionState(row));
});

// Gastar dados de golpe para curarse (Fase F). Es la mitad del descanso corto
// que decide cada jugador: el servidor comprueba cuántos quedan, cuánto cura
// cada uno y que no se pase de los PG máximos.
charactersRouter.post('/:id/dados-de-golpe', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  const result = spendHitDice(row.id, req.body?.rolls);
  if (!result.ok) return res.status(400).json({ error: result.error });

  const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id);
  if (updated.campaign_id) {
    notifyCampaignMap(updated.campaign_id);
    notifyCombat(updated.campaign_id);
  }
  res.json({ character: serialize(updated, req.user.id), healed: result.healed, hitDice: result.hitDice });
});

// Alcance, duración, ritual y concentración de lo que sabe la ficha, para
// filtrar el libro. La ficha guarda solo lo necesario para tirar.
charactersRouter.get('/:id/conjuros', (req, res) => {
  const row = getOwned(req, res);
  if (row) res.json({ spells: spellFacts(row) });
});

// Lanzar desde la ficha: el servidor gasta el espacio y devuelve los dados ya
// escalados a ese nivel. La tirada la hace después quien lanza.
charactersRouter.post('/:id/lanzar', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  if (wearingUnproficientArmor({
    kind: row.kind, inventory: JSON.parse(row.inventory || '[]'), armor_proficiencies: JSON.parse(row.armor_proficiencies || '[]'),
  })) {
    return res.status(400).json({ error: 'Llevas armadura sin competencia: no puedes lanzar conjuros mientras la lleves.' });
  }
  const spell = spellDataForCharacter(row, req.body?.spellIndex);
  if (spell.error) return res.status(400).json({ error: spell.error });
  const data = { ...spell.data, name: spell.known.name ?? spell.data.name };
  const slot = chooseSlot(row, Number(data.level) || 0, req.body?.slotLevel);
  if (slot.error) return res.status(400).json({ error: slot.error });
  const caster = data.concentration && row.campaign_id
    ? db.prepare('SELECT * FROM combatants WHERE campaign_id = ? AND character_id = ?').get(row.campaign_id, row.id) : null;
  const conflict = concentrationConflict(caster, data, req.body?.replaceConcentration);
  if (conflict) return res.status(409).json(conflict);

  const remaining = spendSlot(row.id, slot.level);
  // Un conjuro de ataque queda abierto: su daño se tira después.
  if (slot.level) rememberCast(row.id, data.attack_type ? { spellIndex: req.body.spellIndex, slotLevel: slot.level } : null);
  if (row.campaign_id && slot.level > 0) {
    postSystemMessage(row.campaign_id, castNarration(row.name, data, slot.level, remaining), { hidden: row.kind === 'boss', userId: req.user.id });
    notifyCharacter(row.campaign_id, row.id);
  }
  if (caster) {
    replaceConcentration(row.campaign_id, caster.id, data.name);
    notifyCombat(row.campaign_id);
  }
  res.json({
    slotLevel: slot.level,
    remaining,
    resources: spellResources(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id)),
    roll: spellRoll(data, row, slot.level),
  });
});

// Usar un recurso de clase desde la ficha, para jugar sin tablero.
charactersRouter.post('/:id/recursos', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  const { resource, amount, option, level, slots } = req.body ?? {};
  // Estos los resuelve la app también sin tablero; el resto solo se descuenta.
  const resolved = ['segundo-aliento', 'recuperacion-arcana'].includes(resource) || (resource === 'hechiceria' && option);
  const result = resource === 'inspiracion-recibida' ? rollInspiration(req.user.id, row.id)
    : useClassResource(req.user.id, {
        characterId: row.id, resource, amount, level, slots, option: resolved ? option ?? null : 'narrado',
      });
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json({ ...result, character: serialize(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id), req.user.id) });
});

// Corrección manual del DM, siempre con aviso en la mesa.
charactersRouter.put('/:id/espacios', (req, res) => {
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Personaje no encontrado' });
  if (!slotAdjuster(row, req.user.id)) return res.status(403).json({ error: 'Solo el DM ajusta los espacios de conjuro' });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 120) : '';
  if (!reason) return res.status(400).json({ error: 'Escribe el motivo del ajuste' });
  const result = adjustSlots(row, req.body?.level, req.body?.used);
  if (result.error) return res.status(400).json({ error: result.error });
  const author = db.prepare('SELECT display_name FROM users WHERE id = ?').get(req.user.id).display_name;
  postSystemMessage(row.campaign_id, `${author} ajusta los espacios de ${row.name}: nivel ${result.level}, de ${result.total - result.before} a ${result.total - result.used} de ${result.total}. Motivo: ${reason}`, { userId: req.user.id });
  notifyCharacter(row.campaign_id, row.id);
  res.json({ resources: spellResources(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id)) });
});

// --- Subida de nivel (épica #21) ------------------------------------------
// El borrador, el dado y la confirmación son del dueño de la ficha. El DM solo
// ve si queda pendiente, y decide las correcciones.

const reply = (res, result, status = 400) => (result.error
  ? res.status(result.stale ? 409 : status).json({ error: result.error }) : res.json(result));

function ownedPj(req, res) {
  const row = getOwned(req, res);
  if (row && row.kind !== 'pj') {
    res.status(400).json({ error: 'Las fichas del DM llevan el nivel a mano, no por milestone' });
    return null;
  }
  return row;
}

charactersRouter.get('/:id/subida', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const blocked = levelBlock(row);
  if (blocked) return res.status(400).json({ error: blocked });
  res.json({ state: levelUpState(row) });
});

charactersRouter.put('/:id/subida', (req, res) => {
  const row = ownedPj(req, res);
  if (row) reply(res, saveLevelDraft(row.id, req.body));
});

charactersRouter.post('/:id/subida/dado', (req, res) => {
  const row = ownedPj(req, res);
  if (row) reply(res, rollLevelHitPoints(row.id, req.body?.toLevel));
});

charactersRouter.post('/:id/subir-nivel', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const result = levelUpCharacter(row.id, { toLevel: req.body?.toLevel });
  if (!result.ok) return reply(res, result);

  const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id);
  // La mesa ve el cambio sin recargar: PG nuevos en las barras, nivel nuevo en
  // el tracker y un pendiente menos para el DM.
  announceSheet(updated);
  postSystemMessage(updated.campaign_id, `${updated.name} sube a nivel ${updated.level}.`);
  res.json({ character: serialize(updated, req.user.id), gained: result.gained, history: levelHistory(row.id) });
});

function announceSheet(row) {
  notifyCampaignMap(row.campaign_id);
  notifyCombat(row.campaign_id);
  notifyCharacter(row.campaign_id, row.id);
  notifyCampaignLevel(row.campaign_id, grantedLevelFor(row));
}

charactersRouter.get('/:id/subidas/:levelup', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const options = correctionOptions(row, Number(req.params.levelup));
  if (!options) return res.status(404).json({ error: 'Esa subida no está en tu historial' });
  res.json(options);
});

charactersRouter.get('/:id/correcciones', (req, res) => {
  const row = ownedPj(req, res);
  if (row) res.json({ corrections: correctionsFor(row) });
});

charactersRouter.post('/:id/correcciones', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  if (req.body?.preview) return reply(res, previewCorrection(row, req.body));
  const result = proposeCorrection(row, req.body ?? {});
  if (result.error) return reply(res, result);
  notifyCampaignLevel(row.campaign_id, grantedLevelFor(row));
  res.status(201).json({ corrections: correctionsFor(row) });
});

charactersRouter.delete('/:id/correcciones/:correction', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  if (!withdrawCorrection(row.id, Number(req.params.correction))) return res.status(409).json({ error: 'Esa corrección ya está resuelta' });
  notifyCampaignLevel(row.campaign_id, grantedLevelFor(row));
  res.json({ corrections: correctionsFor(row) });
});

charactersRouter.post('/:id/correcciones/:correction/resolver', (req, res) => {
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
  const correction = row && db.prepare('SELECT id, levelup_id FROM level_corrections WHERE id = ? AND character_id = ?').get(req.params.correction, row.id);
  if (!correction) return res.status(404).json({ error: 'Corrección no encontrada' });
  if (db.prepare('SELECT dm_user_id FROM campaigns WHERE id = ?').get(row.campaign_id)?.dm_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Solo el DM decide las correcciones' });
  }
  if (typeof req.body?.approve !== 'boolean') return res.status(400).json({ error: 'Indica si la apruebas' });
  const result = resolveCorrection(correction.id, { approve: req.body.approve, userId: req.user.id });
  if (result.error) return res.status(409).json({ error: result.error });
  announceSheet(row);
  if (req.body.approve) postSystemMessage(row.campaign_id, `${row.name} corrige una subida de nivel con el visto bueno del DM.`);
  res.json({ ok: true });
});

charactersRouter.get('/:id/progresion', (req, res) => {
  const row = ownedPj(req, res);
  if (row) res.json(progressionFor(row));
});

charactersRouter.put('/:id/progresion', (req, res) => {
  const row = ownedPj(req, res);
  if (!row) return;
  const error = saveProgressionPlan(row, req.body ?? {});
  if (error) return res.status(400).json({ error });
  res.json(progressionFor(row));
});

// Subida de una foto propia como icono del personaje. Se envía como binario
// crudo (no JSON) para no limitar el body-parser global de la API.
charactersRouter.patch(
  '/:id/avatar',
  expressRaw({ type: () => true, limit: '8mb' }),
  (req, res) => {
    const row = getOwned(req, res);
    if (!row) return;

    const contentType = req.headers['content-type'] || '';
    if (!contentType.startsWith('image/')) {
      return res.status(400).json({ error: 'El archivo debe ser una imagen' });
    }
    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      return res.status(400).json({ error: 'No se recibió ninguna imagen' });
    }

    const filename = `character-${row.id}-${Date.now()}${extensionForMimeType(contentType)}`;
    fs.writeFileSync(path.join(AVATAR_UPLOADS_DIR, filename), buffer);
    const avatarUrl = `/uploads/avatars/${filename}`;

    db.prepare("UPDATE characters SET avatar_path = ?, updated_at = datetime('now') WHERE id = ?").run(
      avatarUrl,
      row.id
    );
    res.json({ character: serialize(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id), req.user.id) });
  }
);

charactersRouter.delete('/:id/avatar', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  db.prepare("UPDATE characters SET avatar_path = NULL, updated_at = datetime('now') WHERE id = ?").run(row.id);
  res.json({ character: serialize(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id), req.user.id) });
});

charactersRouter.post('/:id/avatar/generar', async (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;

  const { prompt, provider } = req.body ?? {};
  const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 400) : '';
  if (!cleanPrompt) return res.status(400).json({ error: 'Describe el aspecto de tu personaje' });

  try {
    const generated = await generateAvatarImage(provider, cleanPrompt);
    const filename = `character-${row.id}-${Date.now()}.png`;
    fs.writeFileSync(path.join(AVATAR_UPLOADS_DIR, filename), generated.buffer);
    const avatarUrl = `/uploads/avatars/${filename}`;

    db.prepare("UPDATE characters SET avatar_path = ?, updated_at = datetime('now') WHERE id = ?").run(
      avatarUrl,
      row.id
    );
    res.json({ character: serialize(db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id), req.user.id) });
  } catch (error) {
    res.status(502).json({ error: error.message || 'No se pudo generar el icono' });
  }
});

const UPDATABLE = {
  miniature: validMiniature,
  name: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 60,
  class_index: (v) => v === null || typeof v === 'string',
  race_index: (v) => v === null || typeof v === 'string',
  campaign_id: (v) => v === null || Number.isInteger(v),
  level: (v) => Number.isInteger(v) && v >= 1 && v <= 20,
  hp_max: (v) => Number.isInteger(v) && v >= 0 && v <= 999,
  hp_current: (v) => Number.isInteger(v) && v >= 0 && v <= 999,
  hp_temp: (v) => Number.isInteger(v) && v >= 0 && v <= 999,
  // Para un PJ, la CA la calcula el servidor a partir del inventario
  // (ac_override fuerza un valor manual); solo las fichas del DM (jefe,
  // enemigo, PNJ) siguen escribiendo `ac` directamente, ver el PUT abajo.
  ac: (v) => Number.isInteger(v) && v >= 0 && v <= 40,
  ac_override: (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 40),
  speed: (v) => Number.isInteger(v) && v >= 0 && v <= 300,
  darkvision: (v) => Number.isInteger(v) && v >= 0 && v <= 30,
  abilities: (v) =>
    v && typeof v === 'object' && ABILITY_KEYS.every((k) => Number.isInteger(v[k]) && v[k] >= 1 && v[k] <= 30),
  save_proficiencies: (v) => Array.isArray(v) && v.every((s) => ABILITY_KEYS.includes(s)),
  skill_proficiencies: (v) => Array.isArray(v) && v.every((s) => typeof s === 'string'),
  // Competencia real de armas/armaduras (Fase B): tokens del compendio
  // ("simple-weapons", "dagger", "light-armor", "all-armor"...), resueltos
  // por el asistente desde la clase y guardados aquí para que el servidor
  // valide el ataque sin volver a consultar el SRD.
  weapon_proficiencies: (v) => Array.isArray(v) && v.every((s) => typeof s === 'string') && JSON.stringify(v).length < 5000,
  armor_proficiencies: (v) => Array.isArray(v) && v.every((s) => typeof s === 'string') && JSON.stringify(v).length < 2000,
  other_proficiencies: (v) => Array.isArray(v) && v.every((s) => typeof s === 'string') && JSON.stringify(v).length < 5000,
  inventory: (v) => validateInventory(v),
  spells: (v) => v && typeof v === 'object' && JSON.stringify(v).length < 50000,
  features: (v) => typeof v === 'string' && v.length <= 20000,
  notes: (v) => typeof v === 'string' && v.length <= 20000,
  // Secciones dinámicas de la ficha (Fase 21): bloques que el jugador crea y
  // nombra a su gusto. Cada bloque: id, title, type ('texto'|'lista'|'srd') y
  // content (string / array de strings / array de {index,name,category}).
  custom_sections: (v) =>
    Array.isArray(v) &&
    v.length <= 40 &&
    v.every(
      (s) =>
        s &&
        typeof s === 'object' &&
        typeof s.id === 'string' &&
        typeof s.title === 'string' &&
        s.title.length <= 120 &&
        ['texto', 'lista', 'srd'].includes(s.type)
    ) &&
    JSON.stringify(v).length < 60000,
  background: (v) => typeof v === 'string' && v.length <= 2000,
  alignment: (v) => typeof v === 'string' && v.length <= 100,
  pronouns: (v) => typeof v === 'string' && v.length <= 100,
  avatar_path: (v) => v === null || (typeof v === 'string' && v.length <= 300),
  status: (v) => v === 'draft' || v === 'complete',
  wizard_step: (v) => Number.isInteger(v) && v >= 0 && v <= 10,
  wizard_data: (v) => v && typeof v === 'object' && JSON.stringify(v).length < 20000,
  dm_category: (v) => DM_CATEGORIES.has(v),
};

// Requisitos mínimos para marcar un personaje como completo: identidad y
// elecciones esenciales ya hechas. No repite el motor de reglas del asistente,
// solo evita guardar un "completo" a medias por un error de cliente.
function startingSpellsError(character) {
  const parse = (value) => (typeof value === 'string' ? JSON.parse(value || '{}') : value ?? {});
  const known = (parse(character.spells).known ?? []).filter((spell) => !String(spell.index).startsWith('custom:'));
  const levelRow = classLevel(character.class_index, character.level);
  if (!known.length || !levelRow) return null;
  const limits = spellChoiceLimits({
    classIndex: character.class_index,
    level: character.level,
    abilities: parse(character.abilities),
    levelRow,
  });
  if (!limits) return 'Tu clase no lanza conjuros a este nivel';
  const definition = db.prepare("SELECT name_es, name_en, data FROM srd_entries WHERE category = 'spells' AND idx = ?");
  const counts = { trucos: 0, conjuros: 0 };
  const chosen = new Map();
  for (const { index } of known) {
    const entry = definition.get(index);
    if (!entry) return 'Hay un conjuro que no está en el compendio';
    const { level, classes } = JSON.parse(entry.data);
    const name = entry.name_es || entry.name_en;
    if (!classes?.some((option) => option.index === character.class_index)) return `${name} no está en la lista de tu clase`;
    if (chosen.has(index)) return `${name} está elegido dos veces`;
    chosen.set(index, level);
    if (level > limits.maxLevel) return `${name} es de un nivel que todavía no alcanzas`;
    counts[level ? 'conjuros' : 'trucos'] += 1;
  }
  if (counts.trucos > limits.cantrips) return `Tu clase elige ${limits.cantrips} trucos a este nivel`;
  if (counts.conjuros > limits.spells) return `Tu clase elige ${limits.spells} conjuros a este nivel`;
  if (limits.mode === 'libro') {
    const prepared = new Set((parse(character.spells).prepared ?? []).filter((index) => chosen.get(index) > 0));
    if (prepared.size > limits.prepared) return `Puedes preparar ${limits.prepared} conjuros a este nivel`;
  }
  return null;
}

function canComplete(row, updates) {
  const merged = { ...row, ...updates };
  return (
    typeof merged.name === 'string' &&
    merged.name.trim().length > 0 &&
    typeof merged.class_index === 'string' &&
    merged.class_index &&
    typeof merged.race_index === 'string' &&
    merged.race_index &&
    Number.isInteger(merged.level) &&
    merged.level >= 1
  );
}

charactersRouter.put('/:id', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;

  const updates = [];
  const values = [];
  const plainUpdates = {};
  for (const [key, validate] of Object.entries(UPDATABLE)) {
    if (!(key in (req.body ?? {}))) continue;
    const value = req.body[key];
    if (!validate(value)) return res.status(400).json({ error: `Valor no válido para "${key}"` });
    if (key === 'dm_category' && row.kind !== 'boss') {
      return res.status(400).json({ error: 'Solo las fichas del DM se pueden clasificar así' });
    }
    if (key === 'ac' && row.kind !== 'boss') {
      return res.status(400).json({
        error: 'La CA de un personaje jugador se calcula sola a partir del equipo; usa "ac_override" para forzarla',
      });
    }
    // Fase D: el nivel de un PJ no lo escribe nadie a mano. Lo fija la
    // campaña como nivel inicial mientras la ficha es un borrador y lo sube
    // el jugador desde «Subir de nivel» cuando el DM lo concede. Solo las
    // fichas del DM (jefe, enemigo, PNJ) lo conservan editable.
    if (key === 'level' && row.kind !== 'boss') {
      return res.status(400).json({
        error: 'El nivel de un personaje jugador lo fija su campaña: súbelo desde «Subir de nivel»',
      });
    }
    if (key === 'campaign_id' && row.rehearsal) {
      return res.status(400).json({ error: 'El personaje de un ensayo no puede cambiar de campaña' });
    }
    if (key === 'campaign_id' && value !== null) {
      if (!belongsTo(value, req.user.id)) return res.status(400).json({ error: 'No perteneces a esa campaña' });
    }
    plainUpdates[key] = value;
    updates.push(`${key} = ?`);
    values.push(JSON_FIELDS.includes(key) ? JSON.stringify(value) : value);
  }
  const favorites = req.body?.miniature_favorites;
  if (favorites !== undefined && !validFavorites(favorites)) {
    return res.status(400).json({ error: 'Conjuntos de miniatura no válidos' });
  }
  if (updates.length === 0 && favorites === undefined) return res.status(400).json({ error: 'Nada que actualizar' });
  if (plainUpdates.status === 'complete' && !canComplete(row, plainUpdates)) {
    return res.status(400).json({
      error: 'Faltan datos obligatorios (nombre, clase, raza o nivel) para completar el personaje',
    });
  }

  // Conjuros de creación: la ficha no puede terminarse con más de los que su
  // clase concede a ese nivel, ni con conjuros ajenos. Los de la biblioteca
  // propia quedan a criterio de la mesa.
  if (plainUpdates.status === 'complete' && row.status !== 'complete' && row.kind !== 'boss') {
    const spellError = startingSpellsError({ ...row, ...plainUpdates });
    if (spellError) return res.status(400).json({ error: spellError });
    const originError = originProficiencyError({ ...row, ...plainUpdates });
    if (originError) return res.status(400).json({ error: originError });
  }

  // Estilo de combate: se valida al terminar la ficha y, ya terminada, cuando
  // cambia. Uno antiguo que dejó de valer no impide guardar lo demás.
  if (row.kind !== 'boss') {
    const next = { ...row, ...plainUpdates };
    const finishing = next.status === 'complete' && row.status !== 'complete';
    const changed = String(chosenStyles(next)) !== String(chosenStyles(row));
    const styleError = finishing || (changed && next.status === 'complete') ? fightingStyleError(next) : null;
    if (styleError) return res.status(400).json({ error: styleError });
  }

  // Competencia de armas/armaduras derivada (Fase B): la concede la clase, no
  // el cliente. El asistente las manda para poder pintarlas mientras rellena
  // la ficha, pero aquí se vuelven a resolver desde el compendio; si no, un
  // PUT a mano bastaría para ser competente con todo. Las fichas del DM
  // (jefe/enemigo/PNJ) no pasan por el asistente y quedan como estén.
  if (row.kind !== 'boss' && ['class_index', 'weapon_proficiencies', 'armor_proficiencies'].some((k) => k in plainUpdates)) {
    const classIndex = 'class_index' in plainUpdates ? plainUpdates.class_index : row.class_index;
    const { weaponProficiencies, armorProficiencies } = combatProficienciesForClass(classIndex);
    for (const [key, value] of [
      ['weapon_proficiencies', weaponProficiencies],
      ['armor_proficiencies', armorProficiencies],
    ]) {
      plainUpdates[key] = value;
      if (!updates.includes(`${key} = ?`)) {
        updates.push(`${key} = ?`);
        values.push(JSON.stringify(value));
      } else {
        values[updates.indexOf(`${key} = ?`)] = JSON.stringify(value);
      }
    }
  }

  // Todo PJ se crea a nivel 1. Si su mesa empieza más arriba, después sube
  // nivel a nivel con las mismas decisiones que quien llegó jugando (issue
  // #71). Un personaje ya terminado llega a otra mesa con el nivel que tenga.
  if (row.kind !== 'boss' && row.status !== 'complete' && 'campaign_id' in plainUpdates) {
    if (row.level !== 1) {
      plainUpdates.level = 1;
      updates.push('level = ?');
      values.push(1);
    }
  }

  // PG iniciales derivados: al terminar la ficha los pone el servidor con la
  // clase, la CON y el nivel definitivos, diga lo que diga la petición. Va
  // después del nivel porque entrar en una campaña puede cambiarlo.
  if (row.kind !== 'boss' && row.status !== 'complete' && plainUpdates.status === 'complete') {
    const merged = { ...row, ...plainUpdates };
    const hpMax = startingHitPoints(
      hitDieForClass(merged.class_index),
      constitutionModifier(plainUpdates.abilities ?? JSON.parse(row.abilities)),
      merged.level
    );
    for (const key of ['hp_max', 'hp_current']) {
      plainUpdates[key] = hpMax;
      if (updates.includes(`${key} = ?`)) values[updates.indexOf(`${key} = ?`)] = hpMax;
      else {
        updates.push(`${key} = ?`);
        values.push(hpMax);
      }
    }
  }

  // Los espacios gastados son del servidor: la ficha guarda el grimorio entero
  // y su copia puede ir por detrás de lo lanzado en la mesa.
  if (row.kind !== 'boss' && plainUpdates.spells) {
    const { slots, slotsUsed, slotsExtra, lastCast: open } = JSON.parse(row.spells || '{}');
    values[updates.indexOf('spells = ?')] = JSON.stringify({ ...plainUpdates.spells, slots, slotsUsed, slotsExtra, lastCast: open });
  }

  // CA derivada (Fase A): cualquier cambio que pueda afectarla se recalcula
  // en el servidor, nunca se confía en lo que mande el cliente.
  if (row.kind !== 'boss' && ['inventory', 'abilities', 'ac_override', 'class_index', 'wizard_data'].some((k) => k in plainUpdates)) {
    const computedAc = computeArmorClass({
      ...row,
      ...plainUpdates,
      abilities: plainUpdates.abilities ?? JSON.parse(row.abilities),
      inventory: plainUpdates.inventory ?? JSON.parse(row.inventory),
      ac_override: 'ac_override' in plainUpdates ? plainUpdates.ac_override : row.ac_override,
    });
    plainUpdates.ac = computedAc;
    updates.push('ac = ?');
    values.push(computedAc);
  }

  // Equipar en pleno combate cuesta lo mismo por aquí que por /equipo.
  if (row.kind === 'pj' && plainUpdates.inventory) {
    const spent = trySpendEquip(row.campaign_id, row.id, equipmentChange(JSON.parse(row.inventory), plainUpdates.inventory));
    if (!spent.ok) return res.status(409).json({ error: spent.error });
  }

  const shownBefore = publicPresentation(row);
  // En el Salón se confirman juntos el aspecto y los conjuntos de esta edición.
  db.transaction(() => {
    if (favorites !== undefined) {
      db.prepare(`INSERT INTO miniature_favorites (character_id, sets) VALUES (?, ?)
        ON CONFLICT(character_id) DO UPDATE SET sets = excluded.sets`).run(row.id, JSON.stringify(favorites));
    }
    updates.push("updated_at = datetime('now')");
    db.prepare(`UPDATE characters SET ${updates.join(', ')} WHERE id = ?`).run(...values, row.id);
  })();
  const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id);

  // La mesa y el Taller ven llegar al personaje sin recargar
  if (updated.campaign_id && (updated.campaign_id !== row.campaign_id || updated.status !== row.status
    || presentationChanged(shownBefore, publicPresentation(updated)))) {
    notifyCampaignMembers(updated.campaign_id);
  }
  // Y lo ven irse: lo que compartía desaparece de la hoja de grupo.
  if (row.campaign_id && updated.campaign_id !== row.campaign_id) notifyCampaignMembers(row.campaign_id);

  if ('hp_current' in plainUpdates && updated.campaign_id) {
    const combatant = db
      .prepare("SELECT id, death_state FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
      .get(updated.campaign_id, updated.id);
    if (combatant) {
      if (updated.hp_current > 0) resetDeathSaves(combatant.id);
      else if (row.hp_current > 0 || combatant.death_state === DEATH_STATES.NORMAL) startDeathSaves(combatant.id);
      notifyCombat(updated.campaign_id);
    }
    if (updated.hp_current > row.hp_current) {
      notifyCombatVisual(updated.campaign_id, {
        type: 'heal',
        characterId: updated.id,
        value: updated.hp_current - row.hp_current,
      });
    }
  }

  // Curarse o cambiar HP/CA desde la ficha refresca las barras del tablero
  if (
    updated.campaign_id &&
    ['campaign_id', 'hp_current', 'hp_max', 'ac', 'name', 'speed', 'darkvision', 'miniature', 'inventory', 'class_index', 'race_index'].some((k) => k in plainUpdates)
  ) {
    notifyCampaignMap(updated.campaign_id);
  }
  // Equiparse una armadura en plena mesa cambia la CA derivada: el chip del
  // HUD la lee del combatiente, así que hay que reenviar también el combate
  // (la resolución del ataque ya usaba la CA viva de la ficha).
  if (updated.campaign_id && updated.ac !== row.ac) {
    notifyCombat(updated.campaign_id);
  }
  // Los PG temporales no mueven el mapa: avisa a las otras pestañas de la ficha.
  if ('hp_temp' in plainUpdates && updated.campaign_id) notifyCharacter(updated.campaign_id, updated.id);
  res.json({ character: serialize(updated, req.user.id) });
});

registerFavoriteRoutes(charactersRouter, { getOwned, serialize });

charactersRouter.delete('/:id', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  db.prepare('DELETE FROM characters WHERE id = ?').run(row.id);
  if (row.campaign_id) notifyCampaignMembers(row.campaign_id);
  res.json({ ok: true });
});

// --- Notas privadas del personaje (Fase 8.6) ------------------------------
// Diario de sesión: varias notas con título y fecha de sesión. A diferencia
// de todo lo demás en la app, esto es estrictamente del dueño del
// personaje: getOwned ya rechaza a cualquiera que no sea él, sin excepción
// para el DM (no hay "isDm" en ningún sitio de este bloque).

function serializeNote(row) {
  return {
    id: row.id,
    characterId: row.character_id,
    title: row.title,
    sessionDate: row.session_date,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

charactersRouter.get('/:id/notas', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  const notes = db
    .prepare('SELECT * FROM character_notes WHERE character_id = ? ORDER BY id DESC')
    .all(row.id);
  res.json({ notes: notes.map(serializeNote) });
});

charactersRouter.post('/:id/notas', (req, res) => {
  const row = getOwned(req, res);
  if (!row) return;
  const { title, sessionDate, body } = req.body ?? {};
  const info = db
    .prepare('INSERT INTO character_notes (character_id, title, session_date, body) VALUES (?, ?, ?, ?)')
    .run(
      row.id,
      typeof title === 'string' ? title.trim().slice(0, 120) : '',
      typeof sessionDate === 'string' ? sessionDate.trim().slice(0, 40) : '',
      typeof body === 'string' ? body.slice(0, 20000) : ''
    );
  const note = db.prepare('SELECT * FROM character_notes WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ note: serializeNote(note) });
});

function getOwnedNote(req, res) {
  const character = getOwned(req, res);
  if (!character) return null;
  const note = db
    .prepare('SELECT * FROM character_notes WHERE id = ? AND character_id = ?')
    .get(req.params.noteId, character.id);
  if (!note) {
    res.status(404).json({ error: 'Nota no encontrada' });
    return null;
  }
  return note;
}

charactersRouter.put('/:id/notas/:noteId', (req, res) => {
  const note = getOwnedNote(req, res);
  if (!note) return;
  const { title, sessionDate, body } = req.body ?? {};
  db.prepare(
    `UPDATE character_notes SET title = ?, session_date = ?, body = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    typeof title === 'string' ? title.trim().slice(0, 120) : note.title,
    typeof sessionDate === 'string' ? sessionDate.trim().slice(0, 40) : note.session_date,
    typeof body === 'string' ? body.slice(0, 20000) : note.body,
    note.id
  );
  const updated = db.prepare('SELECT * FROM character_notes WHERE id = ?').get(note.id);
  res.json({ note: serializeNote(updated) });
});

charactersRouter.delete('/:id/notas/:noteId', (req, res) => {
  const note = getOwnedNote(req, res);
  if (!note) return;
  db.prepare('DELETE FROM character_notes WHERE id = ?').run(note.id);
  res.json({ ok: true });
});
