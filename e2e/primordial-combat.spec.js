import { test, expect } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

test('el duelo permite apuntar a una zona visible sin revelar PG', async ({ context, page }) => {
  const username = uniqueUser('cazador');
  await registerInContext(context, { username });
  // Solo en la SQLite temporal de Playwright, sin compendio.
  const db = new Database(path.join(os.tmpdir(), 'tridnd-e2e-data', 'tri-dnd.db'), { fileMustExist: true });
  try {
    const characterId = Number(db.prepare(`INSERT INTO characters (user_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
      SELECT id,'Elara',9,72,72,16,'complete','pj','{}' FROM users WHERE username=?`).run(username).lastInsertRowid);
    const response = await context.request.post('/api/campaigns', {
      data: { campaignType: 'escaramuza', presetId: 'primordial', characterId },
    });
    expect(response.status()).toBe(201);
    const { campaign } = await response.json();
    db.prepare(`UPDATE game_tables SET combat_turn_id=(SELECT id FROM combatants WHERE character_id=?)
      WHERE campaign_id=?`).run(characterId, campaign.id);
    await page.goto('/campanas/' + campaign.id);
    await page.getByRole('button', { name: /Apuntar al Primordial/ }).click();
    const group = page.getByRole('group', { name: /Apuntar/ });
    await expect(group.getByRole('button')).toHaveCount(9);
    await expect(group).not.toContainText('PG');
    const wing = group.getByRole('button', { name: /Ala izquierda/ });
    await wing.click();
    await expect(wing).toHaveAttribute('aria-pressed', 'true');
    await expect(group).toContainText('Anula aleteo');
  } finally {
    db.close();
  }
});
