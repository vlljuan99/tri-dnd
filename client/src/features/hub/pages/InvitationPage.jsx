import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../api.js';
import { startingLevelText } from '../../../lib/startingLevel.js';

// Destino del enlace de invitación. Enseña a qué mesa se entra antes de unirse:
// abrir un enlace no debe apuntar a nadie a nada por sí solo.
export default function InvitationPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [invitation, setInvitation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setInvitation(null);
    setError('');
    api(`/campaigns/invitacion/${encodeURIComponent(code)}`)
      .then((response) => { if (!cancelled) setInvitation(response.invitation); })
      .catch((cause) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [code]);

  async function join() {
    setBusy(true);
    setError('');
    try {
      const { campaign } = await api('/campaigns/join', { method: 'POST', body: { code } });
      navigate(`/campanas/${campaign.id}`, { replace: true });
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }

  if (invitation?.joined) return <Navigate to={`/campanas/${invitation.campaignId}`} replace />;

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <section className="rounded-md border border-ink/15 bg-parchment-100/45 p-6">
        {invitation && (
          <>
            <p className="text-sm text-ink/70">{invitation.dmName} te invita a jugar</p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-ink">{invitation.name}</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink/75">
              Al unirte podrás crear tu personaje para esta mesa o traer uno que ya tengas.{' '}
              {startingLevelText(invitation.startingLevel)}
            </p>
            <button
              type="button"
              onClick={join}
              disabled={busy}
              className="mt-5 rounded-sm bg-ember px-5 py-2.5 font-display tracking-wide text-parchment-100 hover:bg-ember/90 disabled:opacity-50"
            >
              {busy ? 'Uniéndote…' : 'Unirme a la mesa'}
            </button>
          </>
        )}
        {!invitation && !error && <p className="text-ink/70">Buscando la mesa…</p>}
        {error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}
        <Link to="/campanas" className="mt-5 block text-sm text-ink/70 underline">Ir a mis campañas</Link>
      </section>
    </div>
  );
}
