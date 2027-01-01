import { defineConfig, devices } from '@playwright/test';
import { APP_URL, E2E_DATA_DIR, WEB_PORT } from './e2e/helpers.js';

// Pruebas E2E de TriDnD. Arrancan la app entera (`npm run dev`: servidor 4000 +
// cliente 5173) y la conducen con un navegador real. A diferencia de las
// pruebas de integración de sockets (server/…/sockets.privacy.integration),
// aquí se verifica el recorrido completo hasta el DOM del jugador.
//
// El servidor de E2E usa una base SQLite temporal (TRIDND_DATA_DIR) para no
// tocar la base local del desarrollador. Está vacía de SRD: sirve para acceso,
// campañas y la mesa en vivo; los flujos que necesiten compendio (asistente de
// personaje) requieren `npm run sync-srd` en esa carpeta antes.
//
// Con E2E_PORT las pruebas usan otra copia de la app (ese puerto para el cliente
// y el siguiente para el servidor) y otra base: dos tandas pueden ir a la vez.
const API_PORT = process.env.E2E_PORT ? WEB_PORT + 1 : 4000;

export default defineConfig({
  testDir: './e2e',
  timeout: process.env.CI ? 90_000 : 30_000,
  // Los equipos de GitHub dibujan el tablero 3D sin tarjeta gráfica
  expect: { timeout: process.env.CI ? 20_000 : 7_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: APP_URL,
    trace: 'on-first-retry',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Descomenta para la matriz móvil (Fase 10, vista presencial):
    // { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      // Sin `node --watch`: un reinicio a mitad de una prueba corta la partida
      command: 'npm start --prefix server',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        PORT: String(API_PORT),
        TRIDND_DATA_DIR: E2E_DATA_DIR,
        JWT_SECRET: 'secreto-solo-para-e2e',
        APP_VERSION: 'e2e',
        GIT_SHA: 'sha-e2e',
      },
    },
    {
      command: 'npm run dev --prefix client -- --strictPort',
      url: APP_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { PORT: String(WEB_PORT), API_PORT: String(API_PORT) },
    },
  ],
});
