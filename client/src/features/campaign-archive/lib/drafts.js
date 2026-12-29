// Borradores editables del Archivo y lo que se envía al guardarlos. El resumen
// (`snapshot`) sale de lo que se envía, para que un espacio final no cuente como
// cambio.

export function entryDraftFrom(entry) {
  return {
    title: entry?.title ?? '',
    summary: entry?.summary ?? '',
    parentId: entry?.parentId ?? '',
    visibility: entry?.visibility === 'players' ? 'players' : 'private',
    icon: entry?.iconAutomatic === false ? entry.icon ?? '' : '',
  };
}

export function blockDraftFrom(block) {
  return {
    content: block?.content ?? '',
    url: block?.url ?? '',
    caption: block?.caption ?? '',
    altText: block?.altText ?? '',
  };
}

export function entryBody(draft) {
  return {
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    parentId: draft.parentId === '' || draft.parentId == null ? null : Number(draft.parentId),
    visibility: draft.visibility,
    icon: draft.icon || null,
  };
}

export const entrySnapshot = (draft) => JSON.stringify(entryBody(draft));

export function blockBody(draft) {
  return {
    content: draft.content ?? '',
    url: (draft.url ?? '').trim(),
    caption: draft.caption ?? '',
    altText: draft.altText ?? '',
  };
}

export const blockSnapshot = (draft) => JSON.stringify(blockBody(draft));

export function urlProblem(url) {
  const clean = (url ?? '').trim();
  return clean && !/^https?:\/\/./i.test(clean) ? 'La URL debe empezar por http:// o https://' : '';
}
