import { useRef, useState } from 'react';
import SaveStatus from '../../../components/SaveStatus.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';
import MediaPreview from './MediaPreview.jsx';
import MarkdownEditor from './MarkdownEditor.jsx';
import {
  blockBody,
  blockDraftFrom,
  blockSnapshot,
  urlProblem,
} from '../lib/drafts.js';

const inputClass =
  'w-full rounded-sm border border-bone/20 bg-night-950 px-2.5 py-2 text-sm text-bone placeholder:text-bone/30 focus:border-gold focus:outline-none disabled:opacity-50';
const labelClass = 'block text-[0.65rem] uppercase tracking-[0.16em] text-bone/45';

const TYPE_LABELS = {
  texto: 'Texto',
  imagen: 'Imagen',
  video: 'Vídeo',
  enlace: 'Enlace',
  musica: 'Música',
};

export default function ArchiveBlockCard({
  block,
  index,
  total,
  busy,
  privateImageUrl,
  onSave,
  onDelete,
  onMove,
  onUpload,
  registerGuard,
  referenceEntries = [],
  currentEntryId,
  onNavigateReference,
}) {
  const fileRef = useRef(null);
  const uploadingRef = useRef(false);
  const replacingRef = useRef(false);
  const blockRef = useRef(block);
  blockRef.current = block;
  // Con una imagen subida, la URL no se autoguarda: guardarla borra la subida,
  // y una dirección a medio escribir no puede hacer eso sola.
  const [replacementUrl, setReplacementUrl] = useState('');
  const [replaceError, setReplaceError] = useState('');

  const { draft, change, status, flush } = useAutosave({
    source: blockDraftFrom(block),
    snapshot: blockSnapshot,
    validate: (value) => (block.hasPrivateImage ? '' : urlProblem(value.url)),
    save: (value) => {
      const { url, ...rest } = blockBody(value);
      const keepsUpload = uploadingRef.current || (block.hasPrivateImage && !replacingRef.current);
      return onSave({ type: block.type, ...rest, ...(keepsUpload ? {} : { url }) });
    },
    registerGuard,
  });
  const set = (key, value) => change({ [key]: value });

  async function upload(file) {
    if (!file) return;
    await flush();
    uploadingRef.current = true;
    try {
      const result = await onUpload(file);
      if (result?.block) change({ url: '' });
    } finally {
      uploadingRef.current = false;
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function replaceUpload() {
    const problem = urlProblem(replacementUrl);
    setReplaceError(problem);
    if (problem) return;
    // Pasa por el autoguardado: por su cuenta, lo que se escribiera mientras
    // tanto se guardaría después con la URL vacía y la borraría.
    replacingRef.current = true;
    change({ url: replacementUrl.trim() });
    const saved = await flush();
    replacingRef.current = false;
    // Puede haber fallado solo lo escrito después, con la imagen ya sustituida
    if (saved || !blockRef.current.hasPrivateImage) {
      setReplacementUrl('');
    } else {
      change({ url: '' });
      setReplaceError('No se pudo sustituir la imagen. Vuelve a intentarlo.');
    }
  }

  const previewBlock = { ...block, ...draft };

  return (
    <article className="min-w-0 overflow-hidden rounded-md border border-gold/15 bg-night-900/80 p-3 shadow-sm">
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2 border-b border-bone/10 pb-2">
        <span className="rounded-sm border border-gold/25 bg-gold/5 px-2 py-0.5 font-display text-xs uppercase tracking-widest text-gold/80">
          {TYPE_LABELS[block.type] ?? block.type}
        </span>
        <span className="text-xs text-bone/35">Bloque {index + 1}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onMove('up')}
            disabled={busy || index === 0}
            title="Subir bloque"
            aria-label="Subir bloque"
            className="rounded-sm border border-bone/15 px-2 py-1 text-xs text-bone/60 hover:border-gold hover:text-gold disabled:opacity-25"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onMove('down')}
            disabled={busy || index === total - 1}
            title="Bajar bloque"
            aria-label="Bajar bloque"
            className="rounded-sm border border-bone/15 px-2 py-1 text-xs text-bone/60 hover:border-gold hover:text-gold disabled:opacity-25"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="rounded-sm border border-blood/35 px-2 py-1 text-xs text-blood hover:bg-blood/10 disabled:opacity-40"
          >
            Borrar
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {block.type === 'texto' && (
          <div className="min-w-0 space-y-1">
            <span className={labelClass}>Contenido enriquecido</span>
            <MarkdownEditor
              rows={9}
              value={draft.content ?? ''}
              onChange={(value) => set('content', value)}
              entries={referenceEntries}
              currentEntryId={currentEntryId}
              onNavigateReference={onNavigateReference}
            />
          </div>
        )}

        {block.type === 'imagen' && (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block space-y-1">
                <span className={labelClass}>URL externa de la imagen</span>
                <input
                  type="url"
                  maxLength={2048}
                  value={block.hasPrivateImage ? replacementUrl : draft.url ?? ''}
                  onChange={(event) =>
                    block.hasPrivateImage ? setReplacementUrl(event.target.value) : set('url', event.target.value)
                  }
                  placeholder="https://…"
                  className={inputClass}
                />
              </label>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={(event) => upload(event.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  className="w-full rounded-sm border border-gold/35 px-3 py-2 text-sm text-gold hover:bg-gold/10 disabled:opacity-40"
                >
                  {block.hasPrivateImage ? 'Sustituir subida' : 'Subir imagen privada'}
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className={labelClass}>Pie de imagen</span>
                <input
                  value={draft.caption ?? ''}
                  maxLength={500}
                  onChange={(event) => set('caption', event.target.value)}
                  placeholder="Texto visible bajo la imagen"
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className={labelClass}>Descripción accesible</span>
                <input
                  value={draft.altText ?? ''}
                  maxLength={500}
                  onChange={(event) => set('altText', event.target.value)}
                  placeholder="Describe brevemente lo que aparece"
                  className={inputClass}
                />
              </label>
            </div>
            {block.hasPrivateImage && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-sage">
                <p>La imagen subida es privada. Una URL externa la sustituye y borra la subida.</p>
                {replacementUrl.trim() && (
                  <button
                    type="button"
                    onClick={replaceUpload}
                    disabled={busy}
                    className="rounded-sm border border-ochre/40 px-2 py-1 text-ochre hover:bg-ochre/10 disabled:opacity-40"
                  >
                    Sustituir por esta URL
                  </button>
                )}
                {replaceError && <p className="text-blood">{replaceError}</p>}
              </div>
            )}
          </>
        )}

        {(block.type === 'video' || block.type === 'musica') && (
          <>
            <label className="block space-y-1">
              <span className={labelClass}>{block.type === 'video' ? 'URL del vídeo' : 'URL de la música o audio'}</span>
              <input
                type="url"
                maxLength={2048}
                value={draft.url ?? ''}
                onChange={(event) => set('url', event.target.value)}
                placeholder={block.type === 'video' ? 'YouTube, Vimeo o vídeo directo…' : 'Spotify o archivo de audio directo…'}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Nota o descripción</span>
              <textarea
                rows={2}
                maxLength={50000}
                value={draft.content ?? ''}
                onChange={(event) => set('content', event.target.value)}
                placeholder="Por qué está aquí o cuándo utilizarlo…"
                className={`${inputClass} resize-y`}
              />
            </label>
          </>
        )}

        {block.type === 'enlace' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className={labelClass}>Texto del enlace</span>
              <input
                value={draft.content ?? ''}
                maxLength={50000}
                onChange={(event) => set('content', event.target.value)}
                placeholder="Documento de referencia"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>URL</span>
              <input
                type="url"
                maxLength={2048}
                value={draft.url ?? ''}
                onChange={(event) => set('url', event.target.value)}
                placeholder="https://…"
                className={inputClass}
              />
            </label>
          </div>
        )}

        {block.type !== 'texto' && <MediaPreview block={previewBlock} privateImageUrl={privateImageUrl} />}

        <div className="border-t border-bone/10 pt-2">
          <SaveStatus status={status} />
        </div>
      </div>
    </article>
  );
}
