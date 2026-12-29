import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// API_PORT permite levantar una segunda copia sin chocar con la habitual
const API = `http://localhost:${Number(process.env.API_PORT) || 4000}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Cada copia de la app con su caché: dos a la vez chocan al renombrarla y Vite se cae
  cacheDir: process.env.API_PORT ? `node_modules/.vite-${process.env.PORT}` : undefined,
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/three/')) return 'vendor-three';
          if (id.includes('/@react-three/fiber/')) return 'vendor-r3f';
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/react-router-dom/') ||
            id.includes('/zustand/') ||
            id.includes('/framer-motion/') ||
            id.includes('/socket.io-client/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    // PORT la asignan herramientas de preview para no chocar con otro dev server
    port: Number(process.env.PORT) || 5173,
    proxy: {
      '/api': API,
      '/uploads': API,
      '/socket.io': { target: API, ws: true },
    },
  },
});
