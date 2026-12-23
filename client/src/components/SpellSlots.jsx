const KIND_LABEL = { pacto: ' de pacto', arcano: ' de arcano místico' };

/** Rombos por nivel: llenos los que quedan, huecos los gastados. */
export default function SpellSlots({ slots, onAdjust = null, busy = false }) {
  if (!slots?.length) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {slots.map(({ level, total, used, kind }) => {
        const label = `Nivel ${level}: quedan ${total - used} de ${total} espacios${KIND_LABEL[kind] ?? ''}`;
        return (
          <span key={level} className="flex items-center gap-1 text-xs text-violet-200">
            <span className="flex items-center gap-1" role="img" aria-label={label} title={label}>
              N{level}
              {Array.from({ length: total }, (_, i) => (
                <i key={i} className={`size-2 rotate-45 border border-violet-300 ${i < total - used ? 'bg-violet-300' : ''}`} />
              ))}
            </span>
            {onAdjust && (
              <>
                <button type="button" disabled={busy || used >= total} onClick={() => onAdjust(level, used + 1)}
                  aria-label={`Gastar un espacio de nivel ${level}`}
                  className="ml-1 size-8 rounded-sm border border-violet-300/40 hover:bg-violet-300/10 disabled:opacity-30">−</button>
                <button type="button" disabled={busy || used <= 0} onClick={() => onAdjust(level, used - 1)}
                  aria-label={`Devolver un espacio de nivel ${level}`}
                  className="size-8 rounded-sm border border-violet-300/40 hover:bg-violet-300/10 disabled:opacity-30">+</button>
              </>
            )}
          </span>
        );
      })}
    </div>
  );
}
