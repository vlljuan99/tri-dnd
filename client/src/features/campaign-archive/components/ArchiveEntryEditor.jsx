import SaveStatus from '../../../components/SaveStatus.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';
import { useDialog } from '../../../hooks/useDialog.jsx';
import ArchiveBlockCard from './ArchiveBlockCard.jsx';
import ArchiveIconPicker from './ArchiveIconPicker.jsx';
import { entryBody, entryDraftFrom, entrySnapshot } from '../lib/drafts.js';
import { inferArchiveIcon } from '../lib/archiveIcons.js';

const inputClass =
  'w-full rounded-sm border border-bone/20 bg-night-950 px-3 py-2 text-bone placeholder:text-bone/30 focus:border-gold focus:outline-none disabled:opacity-50';

const BLOCK_TYPES = [
  { type: 'texto', label: 'Texto', glyph: '¶' },
  { type: 'imagen', label: 'Imagen', glyph: '▧' },
  { type: 'video', label: 'Vídeo', glyph: '▶' },
  { type: 'enlace', label: 'Enlace', glyph: '↗' },
  { type: 'musica', label: 'Música', glyph: '♫' },
];

// El padre monta un editor por entrada (`key`): al cambiar de una a otra, el
// desmontaje guarda lo que quedara pendiente de la anterior.
export default function ArchiveEntryEditor(props) {
  if (!props.entry) {
    return (
      <section className="flex min-h-[18rem] items-center justify-center bg-night-950/20 p-6 text-center lg:min-h-0">
        <div className="max-w-sm">
          <p className="font-display text-xl text-gold/70">Elige una entrada</p>
          <p className="mt-2 text-sm text-bone/45">
            Selecciona una entrada de la lista o crea una nueva para empezar a construir la narrativa.
          </p>
        </div>
      </section>
    );
  }
  return <EntryEditor {...props} />;
}

function EntryEditor({
  entry,
  sections,
  busy,
  privateImageUrl,
  onSaveEntry,
  onDeleteEntry,
  onCreateBlock,
  onSaveBlock,
  onDeleteBlock,
  onMoveBlock,
  onUploadImage,
  registerGuard,
  referenceEntries = [],
  onNavigateReference,
}) {
  const { draft, change, status } = useAutosave({
    source: entryDraftFrom(entry),
    snapshot: entrySnapshot,
    validate: (value) => (value.title.trim() ? '' : 'la entrada necesita un título'),
    save: (value) => onSaveEntry(entry, entryBody(value)),
    registerGuard,
  });
  const { ask, dialog } = useDialog();
  const { title, summary, parentId, visibility, icon } = draft;
  const set = (key, value) => change({ [key]: value });
  const blocks = [...(entry.blocks ?? [])].sort((a, b) => a.position - b.position || a.id - b.id);

  async function removeEntry() {
    const accepted = await ask({
      title: `Borrar «${entry.title}»`,
      description: 'Se borrará la entrada con todos sus bloques.',
      confirmLabel: 'Borrar entrada',
    });
    if (!accepted) return;
    onDeleteEntry();
  }

  async function removeBlock(block) {
    const accepted = await ask({
      title: 'Borrar este bloque',
      description: 'Se perderá su contenido.',
      confirmLabel: 'Borrar bloque',
    });
    if (!accepted) return;
    onDeleteBlock(block.id);
  }

  return (
    <section className="h-full min-h-0 min-w-0 overflow-y-auto overflow-x-hidden bg-night-950/20">
      {dialog}
      <div className="mx-auto min-w-0 max-w-3xl space-y-5 p-4 sm:p-5">
        <div className="min-w-0 rounded-md border border-gold/15 bg-night-900/70 p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[0.65rem] uppercase tracking-widest text-bone/45">Icono del artículo</span>
              <ArchiveIconPicker
                value={icon}
                automaticIcon={inferArchiveIcon('entrada', title)}
                disabled={busy}
                label={`Icono de ${title || 'la entrada'}`}
                onChange={(nextIcon) => set('icon', nextIcon)}
              />
            </div>
            <label className="block">
              <span className="mb-1 block text-[0.65rem] uppercase tracking-widest text-bone/45">Título</span>
              <input
                value={title}
                maxLength={120}
                onChange={(event) => set('title', event.target.value)}
                placeholder="Título de la entrada"
                className={`${inputClass} font-display text-xl text-gold`}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[0.65rem] uppercase tracking-widest text-bone/45">Sección</span>
              <select value={parentId} onChange={(event) => set('parentId', event.target.value)} className={`${inputClass} text-sm`}>
                <option value="">Sin sección</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>{section.optionLabel ?? section.title}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 block">
            <span className="mb-1 block text-[0.65rem] uppercase tracking-widest text-bone/45">Resumen</span>
            <textarea
              rows={3}
              value={summary}
              maxLength={2000}
              onChange={(event) => set('summary', event.target.value)}
              placeholder="Una frase para reconocer rápidamente esta pieza de lore…"
              className={`${inputClass} resize-y text-sm`}
            />
          </label>
          <fieldset className="mt-3 rounded-sm border border-bone/10 bg-night-950/35 p-3">
            <legend className="px-1 text-[0.65rem] uppercase tracking-widest text-bone/45">Visibilidad del artículo</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => set('visibility', 'private')}
                aria-pressed={visibility === 'private'}
                className={`rounded-sm border px-3 py-2 text-left transition-colors ${
                  visibility === 'private'
                    ? 'border-gold/55 bg-gold/10 text-gold'
                    : 'border-bone/15 text-bone/55 hover:border-bone/30 hover:text-bone'
                }`}
              >
                <span className="block text-sm font-medium">Privado</span>
                <span className="mt-0.5 block text-xs opacity-70">Solo lo ve el DM.</span>
              </button>
              <button
                type="button"
                onClick={() => set('visibility', 'players')}
                aria-pressed={visibility === 'players'}
                className={`rounded-sm border px-3 py-2 text-left transition-colors ${
                  visibility === 'players'
                    ? 'border-sage/60 bg-sage/10 text-sage'
                    : 'border-bone/15 text-bone/55 hover:border-bone/30 hover:text-bone'
                }`}
              >
                <span className="block text-sm font-medium">Publicado para jugadores</span>
                <span className="mt-0.5 block text-xs opacity-70">El grupo podrá leer el artículo y sus recursos.</span>
              </button>
            </div>
          </fieldset>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-bone/10 pt-3">
            <div className="mr-auto"><SaveStatus status={status} /></div>
            <button
              type="button"
              onClick={removeEntry}
              disabled={busy}
              className="rounded-sm border border-blood/35 px-3 py-1.5 text-xs text-blood hover:bg-blood/10 disabled:opacity-40"
            >
              Borrar entrada
            </button>
          </div>
        </div>

        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="mr-auto">
              <h2 className="font-display text-lg tracking-wide text-gold">Contenido</h2>
              <p className="text-xs text-bone/40">Combina y ordena bloques para construir esta entrada.</p>
            </div>
            {BLOCK_TYPES.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => onCreateBlock({ type: item.type, content: '', url: '', caption: '', altText: '' })}
                disabled={busy}
                className="rounded-sm border border-gold/25 px-2.5 py-1.5 text-xs text-gold/80 hover:border-gold hover:bg-gold/10 disabled:opacity-40"
              >
                <span aria-hidden="true" className="mr-1 text-gold/55">{item.glyph}</span>
                {item.label}
              </button>
            ))}
          </div>

          {blocks.length === 0 ? (
            <div className="rounded-md border border-dashed border-bone/15 p-8 text-center">
              <p className="font-display text-bone/60">Entrada vacía</p>
              <p className="mt-1 text-sm text-bone/35">Añade texto, imágenes, vídeo, enlaces o música con los botones superiores.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {blocks.map((block, index) => (
                <ArchiveBlockCard
                  key={block.id}
                  block={block}
                  index={index}
                  total={blocks.length}
                  busy={busy}
                  privateImageUrl={block.imageUrl || privateImageUrl(block.id)}
                  onSave={(body) => onSaveBlock(block.id, body)}
                  registerGuard={registerGuard}
                  onDelete={() => removeBlock(block)}
                  onMove={(direction) => onMoveBlock(block.id, { direction })}
                  onUpload={(file) => onUploadImage(block.id, file)}
                  referenceEntries={referenceEntries}
                  currentEntryId={entry.id}
                  onNavigateReference={onNavigateReference}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
