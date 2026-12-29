import { useCallback, useRef, useState } from 'react';
import { api } from '../../../api.js';

// Cambios del Atlas. Van en fila, porque el autoguardado puede coincidir con
// otra acción, y cada respuesta trae el mundo entero, que reutiliza el Taller.
// `touches` son los otros recursos del Taller que ese cambio deja anticuados.
export function useAtlas(campaignId, progress) {
  const { updateResource, refreshResource } = progress;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const queueRef = useRef(Promise.resolve());
  const loudRef = useRef(0);
  const base = `/campaigns/${campaignId}/mundo`;

  const run = useCallback(
    (action, { touches = [], quiet = false } = {}) => {
      if (!quiet) {
        loudRef.current += 1;
        setBusy(true);
      }
      const job = queueRef.current.then(async () => {
        setError('');
        try {
          const result = await action();
          if (result?.world) updateResource('world', result.world);
          await Promise.all(touches.map((resource) => refreshResource(resource)));
          return result;
        } catch (cause) {
          setError(cause.message);
          throw cause;
        } finally {
          if (!quiet) {
            loudRef.current -= 1;
            if (loudRef.current === 0) setBusy(false);
          }
        }
      });
      queueRef.current = job.catch(() => {});
      return job;
    },
    [refreshResource, updateResource]
  );

  const send = (method, route, body, options) => run(() => api(`${base}${route}`, { method, body }), options);
  const all = { touches: ['maps', 'eventos'] };

  return {
    busy,
    error,
    createPlace: (body) => send('POST', '/ubicaciones', body, all),
    savePlace: (id, body, renamed) =>
      send('PATCH', `/ubicaciones/${id}`, body, { quiet: true, touches: renamed ? all.touches : [] }),
    placePin: (id, point) => send('PATCH', `/ubicaciones/${id}`, point, { quiet: true }),
    setContent: (id, body) => send('POST', `/ubicaciones/${id}/contenido`, body, all),
    movePlace: (id, mapId) => send('POST', `/ubicaciones/${id}/mover`, { mapId }, all),
    deletePlace: (id) => send('DELETE', `/ubicaciones/${id}`, undefined, all),

    createRoute: (body) => send('POST', '/rutas', body, { touches: ['eventos'] }),
    saveRoute: (id, body) => send('PATCH', `/rutas/${id}`, body, { quiet: true }),
    deleteRoute: (id) => send('DELETE', `/rutas/${id}`, undefined, { touches: ['eventos'] }),

    renameMap: (id, name) => send('PATCH', `/mapas/${id}`, { name }),
    deleteMap: (id) => send('DELETE', `/mapas/${id}`, undefined, all),
    deleteBoard: (id) => run(() => api(`/campaigns/${campaignId}/mapas/${id}`, { method: 'DELETE' }), all),
    uploadImage: (id, file) =>
      run(async () => {
        const response = await fetch(`/api${base}/mapas/${id}/imagen`, {
          method: 'PATCH',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
          credentials: 'same-origin',
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No se pudo subir la imagen');
        return data;
      }),
    generateImage: (id, body) => send('POST', `/mapas/${id}/imagen/generar`, body),
    setBackdrop: (id, fondo) => send('PUT', `/mapas/${id}/fondo`, { fondo }),
    removeImage: (id) => send('DELETE', `/mapas/${id}/imagen`),
    saveTemplate: (id) => api(`${base}/mapas/${id}/guardar-plantilla`, { method: 'POST', body: {} }),
    applyTemplate: (id, templateId) => send('POST', `/mapas/${id}/aplicar-plantilla`, { templateId }, all),
    placeTemplate: (locationId, templateId) => send('POST', '/mapas/desde-plantilla', { templateId, locationId }, all),
  };
}
