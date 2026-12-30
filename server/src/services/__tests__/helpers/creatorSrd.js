// Recorte del SRD 5.1 (2014) sincronizado, con lo que usa el creador: cinco
// clases, cuatro especies y sus rasgos, competencias, idiomas y conjuros.
// Los datos están en creatorSrd.json; lo comparten las pruebas del servidor y las E2E.
import { readFileSync } from 'node:fs';

/** Mete el recorte (`file`) en `db` sin pisar lo que haya. Devuelve cómo retirarlo. */
export function seedCreatorSrd(db, file) {
  const creatorSrd = JSON.parse(readFileSync(file, 'utf8'));
  const entry = db.prepare('INSERT OR IGNORE INTO srd_entries (category, idx, name_en, name_es, data) VALUES (?, ?, ?, ?, ?)');
  const level = db.prepare(`INSERT OR IGNORE INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, cantrips_known, spells_known, spell_slots, class_specific)
    VALUES (@class_index, @level, @prof_bonus, @ability_score_bonuses, @cantrips_known, @spells_known, @spell_slots, @class_specific)`);
  const added = { entries: [], levels: [] };
  db.transaction(() => {
    for (const { category, index, nameEn, nameEs, data } of creatorSrd.entries) {
      if (entry.run(category, index, nameEn, nameEs, JSON.stringify(data)).changes) added.entries.push([category, index]);
    }
    for (const row of creatorSrd.levels) if (level.run(row).changes) added.levels.push([row.class_index, row.level]);
  })();
  return () => db.transaction(() => {
    for (const key of added.entries) db.prepare('DELETE FROM srd_entries WHERE category = ? AND idx = ?').run(...key);
    for (const key of added.levels) db.prepare('DELETE FROM class_levels WHERE class_index = ? AND level = ?').run(...key);
  })();
}
