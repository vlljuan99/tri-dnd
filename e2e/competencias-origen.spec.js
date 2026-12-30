// Habilidades, idiomas y trasfondo sin duplicados (#59).
import { expect, test } from '@playwright/test';
import { STEP, createDraft, fitsWidth, shot, useCreatorSrd } from './creator-helpers.js';

let remove;
test.beforeAll(() => { remove = useCreatorSrd(); });
test.afterAll(() => remove());

const next = (page) => page.locator('.wizard-actions').getByRole('button', { name: 'Continuar' });

test('semielfa clériga y acólita: elige con teclado, sustituye el duplicado y ve el desglose', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const draft = await createDraft(context, STEP.competencias, { race_index: 'half-elf', class_index: 'cleric', wizard_data: { raceAbilityChoice: ['str', 'con'], raceLanguageChoice: 'orc' } });
  await page.goto(draft.page);
  const race = page.getByRole('group', { name: 'Competencias de tu especie' });
  await expect(race.getByRole('checkbox')).toHaveCount(18);
  await next(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Tu especie te deja elegir 2' })).toBeVisible();
  for (const name of ['Sigilo', 'Percepción']) {
    await race.getByRole('checkbox', { name }).focus();
    await page.keyboard.press('Space');
    await expect(race.getByRole('checkbox', { name })).toBeChecked();
  }
  await expect(race.getByRole('checkbox', { name: 'Arcanos' })).toBeDisabled();

  await page.getByRole('radio', { name: /Acolyte/ }).focus();
  await page.keyboard.press('Space');
  const background = page.getByRole('group', { name: 'Competencias de tu trasfondo' });
  await expect(background.getByText('· incluida')).toHaveCount(2);
  // La clase puede quedarse Perspicacia: el trasfondo ofrece entonces otra.
  const own = page.getByRole('checkbox', { name: /^Perspicacia · la da tu trasfondo/ });
  await own.focus();
  await page.keyboard.press('Space');
  const swap = background.getByLabel(/En lugar de Perspicacia/);
  await expect(swap).toBeVisible();
  await expect(swap.getByRole('option', { name: 'Sigilo' })).toHaveCount(0);
  await swap.selectOption({ label: 'Arcanos' });
  await page.getByRole('checkbox', { name: 'Medicina' }).last().check();
  const first = background.getByLabel('Idioma 1');
  await expect(first.getByRole('option', { name: /Elvish/ })).toHaveCount(0);
  await first.selectOption('dwarvish');
  await expect(background.getByLabel('Idioma 2').getByRole('option', { name: /Dwarvish/ })).toHaveCount(0);
  await background.getByLabel('Idioma 2').selectOption('giant');
  await shot(page, 'origen-creador');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'origen-creador-390');
  await expect.poll(async () => (await draft.read()).wizard_data.background?.extras).toEqual(['dwarvish', 'giant']);
  await page.reload();
  await expect(background.getByLabel(/En lugar de Perspicacia/)).toHaveValue('arcana');
  const saved = await draft.read();
  expect([...saved.skill_proficiencies].sort()).toEqual(['arcana', 'insight', 'medicine', 'perception', 'religion', 'stealth']);

  // Se sale antes de saltar al resumen: al cerrarse, el creador guarda su paso.
  await page.getByRole('button', { name: 'Guardar y salir' }).click();
  await expect(page).not.toHaveURL(/asistente/);
  expect((await draft.put({ wizard_step: STEP.resumen })).ok()).toBe(true);
  await page.goto(draft.page);
  const breakdown = page.getByTestId('desglose-competencias');
  await expect(breakdown.locator('[data-source="especie"]')).toContainText('Sigilo, Percepción');
  await expect(breakdown.locator('[data-source="clase"]')).toContainText('Perspicacia, Medicina');
  await expect(breakdown.locator('[data-source="trasfondo"]')).toContainText('Arcanos, Religión');
  await shot(page, 'origen-resumen-390');

  expect((await draft.put({ status: 'complete' })).ok()).toBe(true);
  await page.goto(`${draft.sheet}?seccion=habilidades`);
  await expect(breakdown.locator('[data-source="trasfondo"]')).toContainText('Arcanos, Religión');
  expect(await fitsWidth(page)).toBe(true);
  await shot(page, 'origen-ficha-390');
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, 'origen-ficha');
});

test('cambiar de especie retira solo lo suyo', async ({ page, context }) => {
  const draft = await createDraft(context, STEP.especie, {
    race_index: 'half-elf', class_index: 'cleric', skill_proficiencies: ['history', 'medicine', 'stealth', 'arcana', 'insight', 'religion'],
    wizard_data: { raceAbilityChoice: ['str', 'con'], raceLanguageChoice: 'orc', raceProficiencyChoice: { 'skill-versatility': ['skill-stealth', 'skill-arcana'] }, background: { index: 'acolyte', fixed: ['insight', 'religion'], skills: ['insight', 'religion'], extras: ['dwarvish', 'giant'] } },
  });
  await page.goto(draft.page);
  await page.getByRole('radio', { name: /^Elfo/ }).or(page.getByRole('button', { name: /^Elfo/ })).first().click();
  const review = page.getByRole('dialog', { name: /¿Cambiar a Elfo/ });
  await expect(review).toContainText('Competencias de tu especie');
  await expect(review).toContainText('Sigilo · Arcanos');
  await review.getByRole('button', { name: 'Aplicar cambio' }).click();
  await expect.poll(async () => (await draft.read()).skill_proficiencies.toSorted()).toEqual(['history', 'insight', 'medicine', 'perception', 'religion']);
  expect((await draft.read()).wizard_data.raceProficiencyChoice).toEqual({});
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => (await draft.read()).wizard_data.raceProficiencyChoice).toEqual({ 'skill-versatility': ['skill-stealth', 'skill-arcana'] });
  expect((await draft.read()).skill_proficiencies.toSorted()).toEqual(['arcana', 'history', 'insight', 'medicine', 'religion', 'stealth']);
});
