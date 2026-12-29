import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../../api.js';
import { useDialog } from '../../../hooks/useDialog.jsx';

// Franja del ensayo: recuerda que la mesa es una copia y es la salida.
export default function RehearsalNotice({ campaign }) {
  const navigate = useNavigate();
  const { ask, dialog } = useDialog();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const workshop = `/campanas/${campaign.rehearsalOf}/taller`;

  async function leave() {
    const accepted = await ask({
      title: 'Salir del ensayo',
      eyebrow: null,
      description: 'Se borra esta copia con todo lo que has probado. Tu campaña sigue como la dejaste en el Taller.',
      confirmLabel: 'Salir y borrar el ensayo',
      cancelLabel: 'Seguir ensayando',
      tone: 'warning',
    });
    if (!accepted) return;
    setBusy(true);
    setError('');
    try {
      await api(`/campaigns/${campaign.rehearsalOf}/ensayo`, { method: 'DELETE' });
      navigate(workshop);
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }

  return (
    <section aria-label="Ensayo" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-gold/40 bg-[#33230f] px-4 py-2 text-sm text-bone">
      {dialog}
      <p className="min-w-0 basis-60 grow">
        <strong className="font-display text-gold">Ensayo.</strong> Juegas en una copia: para corregir algo, cámbialo en el Taller.
        {error && <span role="alert" className="ml-2 text-red-300">{error}</span>}
      </p>
      <span className="flex items-center gap-3">
        <Link to={workshop} className="text-gold underline underline-offset-4">Ir al Taller</Link>
        <button type="button" onClick={leave} disabled={busy} className="min-h-9 rounded-sm bg-gold px-4 py-1.5 font-display text-night-950 hover:bg-gold/90 disabled:opacity-50">
          {busy ? 'Saliendo…' : 'Salir del ensayo'}
        </button>
      </span>
    </section>
  );
}
