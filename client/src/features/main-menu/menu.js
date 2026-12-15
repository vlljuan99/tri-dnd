import { isDraft } from '../hub/sections.js';

export const destinations = [
  { to: '/campanas', label: 'Campañas', icon: 'map' },
  { to: '/personajes', label: 'Personajes', icon: 'hero' },
  { to: '/compendio', label: 'Compendio', icon: 'book' },
  { to: '/configuracion/sonidos', label: 'Sonido y ritmo', icon: 'sound' },
];

export function tableStatus(table) {
  if (isDraft(table)) return 'Borrador';
  if (table.inCombat) return 'En combate';
  if (table.isLive) return 'En vivo';
  if (table.soloMode) return 'En solitario';
  return table.role === 'dm' ? 'Sesión cerrada' : 'Esperando al DM';
}

export function tablePath(table) {
  return `/campanas/${table.id}${isDraft(table) ? '/taller' : ''}`;
}

// El servidor ya las entrega de más reciente a más antigua. A igualdad
// de estado preferimos la que abrió esta cuenta en este dispositivo.
export function orderTables(tables, lastId) {
  function priority(table) {
    return (table.isLive ? 4 : 0) + (isDraft(table) ? 0 : 2) + Number(table.id === lastId);
  }
  return [...tables].sort((a, b) => priority(b) - priority(a));
}

export function lastTable(userId) {
  try {
    return Number(localStorage.getItem(`tridnd:ultima-mesa:${userId}`));
  } catch {
    return null;
  }
}

export function rememberTable(userId, campaignId) {
  try {
    localStorage.setItem(`tridnd:ultima-mesa:${userId}`, String(campaignId));
  } catch {
    // Con el almacenamiento bloqueado sigue disponible la lista del servidor.
  }
}
