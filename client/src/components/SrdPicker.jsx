import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from './level-up/Modal.jsx';
import './sheet/interior.css';

/**
 * Modal de búsqueda sobre el compendio SRD sincronizado.
 * `filters` se añade a la query (p. ej. { cat: 'weapon' } o { class: 'wizard' }).
 */
export default function SrdPicker({ title, category, filters = {}, onPick, onClose, renderMeta }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const search = useRef(null);
  useEffect(() => { search.current?.focus(); }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ ...(q ? { q } : {}), ...filters });
        const { results } = await api(`/srd/${category}?${params}`);
        setResults(results);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category, JSON.stringify(filters)]);

  return (
    <Modal label={title} className="interior-modal" onClose={onClose} dismissable>
      <div className="flex min-h-0 flex-1 flex-col p-4 text-bone">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg tracking-wide text-gold">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="interior-close">
            ✕
          </button>
        </div>
        <input
          ref={search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar…"
          aria-label="Buscar en el compendio"
          className="mb-3 w-full rounded-sm border border-bone/20 bg-night-950 px-3 py-2 text-bone placeholder:text-bone/40 focus:border-gold focus:outline-none"
        />
        <div className="min-h-32 flex-1 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-bone/50">Buscando…</p>
          ) : results.length === 0 ? (
            <p className="py-6 text-center text-bone/50">Sin resultados</p>
          ) : (
            <ul className="divide-y divide-bone/10">
              {results.map((entry) => (
                <li key={entry.index}>
                  <button
                    onClick={() => onPick(entry)}
                    className="flex w-full items-baseline justify-between gap-3 px-2 py-2 text-left transition-colors hover:bg-gold/10"
                  >
                    <span>
                      {entry.name}
                      {!entry.translated && (
                        <span className="ml-2 rounded-sm border border-bone/20 px-1 text-xs text-bone/40" title="Traducción pendiente">
                          EN
                        </span>
                      )}
                    </span>
                    {renderMeta && (
                      <span className="shrink-0 font-mono text-xs text-bone/50">{renderMeta(entry)}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
