import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../../api.js';
import ConfirmationDialog from '../../../components/ConfirmationDialog.jsx';
import { mapActivationContext } from '../../../lib/confirmations.js';
import { useRoom } from '../../../store/socket.js';

// «Llevar a la mesa»: cambia el tablero que ve el grupo y pregunta antes si hay
// alguien mirando. «Empezar aquí» (requestStart) hace lo mismo con un lugar del
// mundo: el grupo aparece en él con su tablero. `run` envuelve la petición y refresca los tableros.
export function useBoardActivation({ progress, run, busy }) {
  const campaignId = Number(useParams().id);
  const [request, setRequest] = useState(null);
  const roomCampaignId = useRoom((state) => state.campaignId);
  const roomIsLive = useRoom((state) => state.isLive);
  const online = useRoom((state) => state.online);

  async function perform({ board, place }) {
    const result = await run(() =>
      place
        ? api(`/campaigns/${campaignId}/mundo/inicio`, { method: 'POST', body: { locationId: place.id } })
        : api(`/campaigns/${campaignId}/mapas/${board.id}/activar`, { method: 'POST' })
    );
    if (result) setRequest(null);
  }

  function requestChange(target) {
    const inRoom = roomCampaignId === campaignId;
    const context = mapActivationContext({
      isLive: inRoom ? roomIsLive : Boolean(progress.campaign?.isLive),
      online: inRoom ? online : [],
      dmUserId: progress.campaign?.dmUserId,
    });
    if (context.requiresConfirmation) setRequest({ ...target, ...context });
    else perform(target);
  }

  const watching = request?.playerCount === 1;
  const activationDialog = (
    <ConfirmationDialog
      open={Boolean(request)}
      tone="warning"
      title={request?.place ? `Empezar en «${request.place.name}»` : `Llevar «${request?.board.name ?? ''}» a la mesa`}
      description={
        !request
          ? ''
          : request.isLive
            ? `La sesión está en vivo y ${request.playerCount} ${watching ? 'jugador conectado verá' : 'jugadores conectados verán'} el cambio inmediatamente.`
            : `La sesión está cerrada, pero hay ${request.playerCount} ${watching ? 'jugador conectado' : 'jugadores conectados'}. El cambio también se enviará a su mesa.`
      }
      detail={
        request?.place
          ? `El grupo pasará a estar en «${request.place.name}», sin viaje ni eventos.`
          : request
          ? `El tablero activo cambiará de «${progress.maps?.find((map) => map.isActive)?.name ?? 'sin mapa'}» a «${request.board.name}».`
          : null
      }
      confirmLabel={request?.place ? 'Mover al grupo ahora' : 'Cambiar tablero ahora'}
      busy={busy}
      onCancel={() => setRequest(null)}
      onConfirm={() => perform(request)}
    />
  );
  return {
    requestActivation: (board) => requestChange({ board }),
    requestStart: (place) => requestChange({ place }),
    activationDialog,
  };
}
