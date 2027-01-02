// Avisos de turno, vibración y audio en segundo plano (issue #89 / MESA6).
// Verifica en Chromium real: máximo un aviso por cambio de turno, restauración
// del título al volver a la pestaña, permisos denegados, navegador sin
// vibración y que silenciar evita audio y vibración.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  E2E_DATA_DIR,
  createSkirmish,
  joinCampaign,
  openDmSocket,
  registerInContext,
  sessionCookie,
  uniqueUser,
} from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

function insertarHeroe(db, { username, campaignId, name }) {
  return Number(
    db
      .prepare(
        `INSERT INTO characters (user_id, campaign_id, name, level, class_index, hp_max, hp_current, ac, status, kind, abilities)
         SELECT id, ?, ?, 3, 'fighter', 24, 24, 16, 'complete', 'pj', '{"str":16,"dex":14,"con":14}'
         FROM users WHERE username = ?`
      )
      .run(campaignId, name, username).lastInsertRowid
  );
}

/** Prepara un combate en el que el enemigo actúa primero y la jugadora después. */
async function montarTurnoAjeno(dmContext, playerContext, db, prefix) {
  await registerInContext(dmContext, { username: uniqueUser(`dm-${prefix}`), displayName: 'DM MESA6' });
  const pjUser = uniqueUser(`pj-${prefix}`);
  await registerInContext(playerContext, { username: pjUser, displayName: 'Jugadora MESA6' });

  const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
  await joinCampaign(playerContext, inviteCode);
  const heroId = insertarHeroe(db, { username: pjUser, campaignId, name: 'Nera' });
  await playerContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`);

  const dmSocket = await openDmSocket(await sessionCookie(dmContext), campaignId);
  const added = await dmSocket.timeout(5000).emitWithAck('combat:add', {
    campaignId,
    kind: 'enemigo',
    name: 'Centinela',
    initiative: 25,
    hpCurrent: 12,
    hpMax: 12,
    ac: 13,
  });
  expect(added.ok).toBe(true);

  const heroCombatantId = db
    .prepare('SELECT id FROM combatants WHERE campaign_id = ? AND character_id = ?')
    .get(campaignId, heroId).id;
  const setInit = await dmSocket.timeout(5000).emitWithAck('combat:set-initiative', {
    campaignId,
    combatantId: heroCombatantId,
    initiative: 5,
  });
  expect(setInit.ok).toBe(true);

  const started = await dmSocket.timeout(5000).emitWithAck('combat:start', { campaignId, rerollAll: false });
  expect(started.ok).toBe(true);

  return { campaignId, dmSocket, heroCombatantId };
}

test('un cambio de turno en segundo plano emite como máximo un aviso, vibra una vez y al volver restaura el título', async ({
  browser,
}) => {
  const opciones = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dmContext = await browser.newContext(opciones);
  const playerContext = await browser.newContext(opciones);
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let dmSocket;
  try {
    await playerContext.addInitScript(() => {
      window.__mesa6 = { notifications: [], vibrations: [], hidden: false, audioStarts: 0 };
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => window.__mesa6.hidden,
      });
      window.__setHidden = (next) => {
        window.__mesa6.hidden = Boolean(next);
        document.dispatchEvent(new Event('visibilitychange'));
      };
      class SpyNotification {
        static permission = 'granted';
        static requestPermission() {
          return Promise.resolve('granted');
        }
        constructor(title, options) {
          this.record = { title, options, closed: false };
          window.__mesa6.notifications.push(this.record);
        }
        close() {
          this.record.closed = true;
        }
      }
      window.Notification = SpyNotification;
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        value: (pattern) => {
          window.__mesa6.vibrations.push(pattern);
          return true;
        },
      });
      const OrigAudio = window.AudioContext || window.webkitAudioContext;
      if (OrigAudio) {
        const origCreateOsc = OrigAudio.prototype.createOscillator;
        OrigAudio.prototype.createOscillator = function (...args) {
          const osc = origCreateOsc.apply(this, args);
          const origStart = osc.start;
          osc.start = function (...sArgs) {
            window.__mesa6.audioStarts += 1;
            return origStart.apply(this, sArgs);
          };
          return osc;
        };
      }
      window.localStorage.setItem('tri-dnd:aviso-turno', '1');
      window.localStorage.setItem('tri-dnd:sfx', JSON.stringify({ volume: 0.7, muted: false }));
    });

    const setup = await montarTurnoAjeno(dmContext, playerContext, db, 'ok');
    dmSocket = setup.dmSocket;
    const { campaignId } = setup;

    const page = await playerContext.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`/campanas/${campaignId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.hud-order [aria-current="true"]')).toHaveAccessibleName(/^Centinela/, {
      timeout: 30_000,
    });
    // Un gesto real desbloquea el AudioContext del navegador.
    await page.locator('header').first().click();
    const originalTitle = await page.title();
    expect(originalTitle).not.toContain('¡Tu turno!');

    // La jugadora pasa la pestaña a segundo plano y el DM avanza al turno de Nera.
    await page.evaluate(() => window.__setHidden(true));
    const audioBefore = await page.evaluate(() => window.__mesa6.audioStarts);
    const next = await dmSocket.timeout(5000).emitWithAck('combat:next', { campaignId });
    expect(next.ok).toBe(true);

    await expect(page.locator('.hud-order [aria-current="true"]')).toHaveAccessibleName(/^Nera/, { timeout: 15_000 });
    await expect.poll(() => page.title()).toBe('⚔ ¡Tu turno! · TriDnD');

    // Acciones durante el mismo turno (chat) no deben repetir el aviso ni la vibración.
    const sent = await dmSocket.timeout(5000).emitWithAck('chat:send', { campaignId, text: 'Sigue siendo tu turno' });
    expect(sent.ok).toBe(true);
    await page.waitForTimeout(400);

    const duringTurn = await page.evaluate(() => window.__mesa6);
    expect(duringTurn.notifications).toHaveLength(1);
    expect(duringTurn.notifications[0].title).toBe('¡Tu turno!');
    expect(duringTurn.notifications[0].options.tag).toBe('tridnd-turno');
    expect(duringTurn.notifications[0].closed).toBe(false);
    expect(duringTurn.vibrations).toEqual([[90, 60, 90]]);
    expect(duringTurn.audioStarts).toBeGreaterThan(audioBefore);

    // Al volver a la pestaña se restaura el título original y se cierra la notificación.
    await page.evaluate(() => window.__setHidden(false));
    await expect.poll(() => page.title()).toBe(originalTitle);
    const afterReturn = await page.evaluate(() => window.__mesa6);
    expect(afterReturn.notifications[0].closed).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    dmSocket?.close();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});

test('con permiso denegado, sin vibración y en silencio no rompe, restaura el título y no emite audio', async ({
  browser,
}) => {
  const opciones = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dmContext = await browser.newContext(opciones);
  const playerContext = await browser.newContext(opciones);
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let dmSocket;
  try {
    await playerContext.addInitScript(() => {
      window.__mesa6 = {
        notifications: 0,
        requestCalls: 0,
        hidden: false,
        audioStarts: 0,
      };
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => window.__mesa6.hidden,
      });
      window.__setHidden = (next) => {
        window.__mesa6.hidden = Boolean(next);
        document.dispatchEvent(new Event('visibilitychange'));
      };
      class DeniedNotification {
        static permission = 'denied';
        static requestPermission() {
          window.__mesa6.requestCalls += 1;
          return Promise.resolve('denied');
        }
        constructor() {
          window.__mesa6.notifications += 1;
        }
      }
      window.Notification = DeniedNotification;
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        value: undefined,
      });
      const OrigAudio = window.AudioContext || window.webkitAudioContext;
      if (OrigAudio) {
        const wrap = (proto, name) => {
          const orig = proto[name];
          if (!orig) return;
          proto[name] = function (...args) {
            const node = orig.apply(this, args);
            const origStart = node.start;
            node.start = function (...sArgs) {
              // Ignorar el buffer de silencio de 1 muestra usado para desbloquear Safari.
              const isUnlockSilence = name === 'createBufferSource' && node.buffer?.length === 1;
              if (!isUnlockSilence) window.__mesa6.audioStarts += 1;
              return origStart.apply(this, sArgs);
            };
            return node;
          };
        };
        wrap(OrigAudio.prototype, 'createOscillator');
        wrap(OrigAudio.prototype, 'createBufferSource');
      }
    });

    const setup = await montarTurnoAjeno(dmContext, playerContext, db, 'sil');
    dmSocket = setup.dmSocket;
    const { campaignId } = setup;

    const page = await playerContext.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // En ajustes de sonido: silenciar todo y probar el aviso con permiso denegado.
    await page.goto('/configuracion/sonidos', { waitUntil: 'domcontentloaded' });
    const muteBox = page.getByRole('checkbox', { name: /Silenciar/i });
    await expect(muteBox).toBeVisible({ timeout: 20_000 });
    await muteBox.check();
    await expect(muteBox).toBeChecked();

    const notifyBox = page.getByRole('checkbox', { name: /Avisarme de mi turno/i });
    await notifyBox.click();
    await expect(notifyBox).not.toBeChecked();
    await expect(page.getByRole('alert')).toContainText('no ha dado permiso');

    // Entrar en la mesa, ocultar la pestaña y recibir el turno.
    await page.goto(`/campanas/${campaignId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.hud-order [aria-current="true"]')).toHaveAccessibleName(/^Centinela/, {
      timeout: 30_000,
    });
    await page.locator('header').first().click();
    const originalTitle = await page.title();

    await page.evaluate(() => {
      window.__mesa6.audioStarts = 0;
      window.__setHidden(true);
    });
    const next = await dmSocket.timeout(5000).emitWithAck('combat:next', { campaignId });
    expect(next.ok).toBe(true);

    await expect(page.locator('.hud-order [aria-current="true"]')).toHaveAccessibleName(/^Nera/, { timeout: 15_000 });
    await expect.poll(() => page.title()).toBe('⚔ ¡Tu turno! · TriDnD');
    await page.waitForTimeout(300);

    // Volver restaura el título y no se emitió notificación ni audio ni errores.
    await page.evaluate(() => window.__setHidden(false));
    await expect.poll(() => page.title()).toBe(originalTitle);

    const state = await page.evaluate(() => window.__mesa6);
    expect(state.notifications).toBe(0);
    expect(state.requestCalls).toBe(0);
    expect(state.audioStarts).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    dmSocket?.close();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
