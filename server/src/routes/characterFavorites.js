// Equipar y favoritos de la ficha. Todo es del dueño: nadie más los lee.
import { db } from '../db.js';
import {
  changeEquipment, favoritesFor, removeLoadout, saveActions, saveLoadout,
} from '../services/characterFavorites.js';
import { notifyCampaignMap, notifyCharacter, notifyCombat } from '../services/liveMap.js';

export function registerFavoriteRoutes(router, { getOwned, serialize }) {
  const reply = (res, row, result = {}) => (result.error
    ? res.status(400).json({ error: result.error })
    : res.json({ favorites: favoritesFor(row.id) }));

  router.get('/:id/favoritos', (req, res) => {
    const row = getOwned(req, res);
    if (row) reply(res, row);
  });

  router.post('/:id/favoritos/equipo', (req, res) => {
    const row = getOwned(req, res);
    if (row) reply(res, row, saveLoadout(row, req.body?.name));
  });

  router.delete('/:id/favoritos/equipo/:favorite', (req, res) => {
    const row = getOwned(req, res);
    if (!row) return;
    removeLoadout(row.id, req.params.favorite);
    reply(res, row);
  });

  router.put('/:id/favoritos/acciones', (req, res) => {
    const row = getOwned(req, res);
    if (row) reply(res, row, saveActions(row.id, req.body?.actions));
  });

  // `preview` responde 200 aunque no se pueda: el aviso es parte de la respuesta.
  router.post('/:id/equipo', (req, res) => {
    const row = getOwned(req, res);
    if (!row) return;
    const { itemId, slot, favoriteId, preview } = req.body ?? {};
    const result = changeEquipment(row.id, { itemId, slot: slot ?? null, favoriteId, preview: preview === true });
    if (preview === true) return res.json(result);
    if (result.error) return res.status(409).json({ error: result.error });
    if (row.campaign_id) {
      notifyCampaignMap(row.campaign_id);
      notifyCombat(row.campaign_id);
      notifyCharacter(row.campaign_id, row.id);
    }
    const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(row.id);
    res.json({ ...result, character: serialize(updated, req.user.id) });
  });
}
