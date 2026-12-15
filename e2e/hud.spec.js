import { test, expect } from '@playwright/test';
import { createSkirmish, openDmSocket, registerInContext, sessionCookie, uniqueUser } from './helpers.js';

test('el DM juega un turno desde la barra móvil y recibe el bloqueo de la segunda acción', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('hud') });
  const { id: campaignId } = await createSkirmish(context);
  const socket = await openDmSocket(await sessionCookie(context), campaignId);
  try {
    let combatantId;
    socket.on('combat:state', ({ combatants }) => {
      combatantId = combatants.find((actor) => actor.name === 'Centinela')?.id;
    });
    const added = await socket.timeout(5000).emitWithAck('combat:add', {
      campaignId, kind: 'enemigo', name: 'Centinela', initiative: 19, hpCurrent: 4, hpMax: 12, ac: 13,
    });
    expect(added.ok).toBe(true);
    const started = await socket.timeout(5000).emitWithAck('combat:start', { campaignId, rerollAll: false });
    expect(started.ok).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/campanas/${campaignId}`);
    const hud = page.locator('.tactical-hud');
    await expect(hud).toHaveAttribute('data-vital', 'herido');
    await expect(hud).toContainText('Centinela');
    const healed = await socket.timeout(5000).emitWithAck('combat:update', {
      campaignId, combatantId, hpCurrent: 9, hpTemp: 3,
    });
    expect(healed.ok).toBe(true);
    await expect(hud).toHaveAttribute('data-vital', 'normal');
    await expect(hud).toContainText('9/12 PG +3');
    const dodge = hud.getByRole('button', { name: 'Esquivar' });
    await expect(dodge).toBeInViewport();
    await expect(dodge).toBeEnabled();
    await page.keyboard.press('5');
    await expect(dodge).toBeDisabled();
    await page.keyboard.press('6');
    await expect(hud.getByRole('alert')).toContainText('Ya has usado tu acción');
    await hud.getByRole('button', { name: 'Terminar turno' }).click();
    await expect(hud).toContainText('Ronda 2');
    await expect(dodge).toBeEnabled();
  } finally {
    socket.disconnect();
  }
});
