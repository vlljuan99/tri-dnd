// Enlaces de invitación a una mesa: /unirse/<código>

export const isInvitation = (path) => typeof path === 'string' && /^\/unirse\/[A-Za-z0-9]{1,12}\/?$/.test(path);

export const inviteUrl = (code, origin = window.location.origin) => `${origin}/unirse/${code}`;
