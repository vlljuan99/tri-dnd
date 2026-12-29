import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../../api.js';
import ConfirmationDialog from '../../../components/ConfirmationDialog.jsx';
import { mapActivationContext } from '../../../lib/confirmations.js';
import { useRoom } from '../../../store/socket.js';

// «Llevar a la mesa»: cambia el tablero que ve el grupo y pregunta antes si hay
// alguien mirando. `run` envuelve la petición y refresca los tableros.
export function useBoardActivation({ progress, run, busy }) {
  const campaignId = Number(useParams().id);
  const [request, setRequest] = useState(null);
  const roomCampaignId = useRoom((state) => state.campaignId);
  const roomIsLive = useRoom((state) => state.isLive);
  const online = useRoom((state) => state.online);

  async function activate(board) {
    const result = await run(() => api(`/campaigns/${campaignId}/mapas/${board.id}/activar`, { method: 'POST' }));
    if (result?.map) setRequest(null);
  }

  function requestActivation(board) {
    const inRoom = roomCampaignId === campaignId;
    const context = mapActivationContext({
      isLive: inRoom ? roomIsLive : Boolean(progress.campaign?.isLive),
      online: inRoom ? online : [],
      dmUserId: progress.campaign?.dmUserId,
    });
    if (context.requiresConfirmation) setRequest({ board, ...context });
    else activate(board);
  }

  const watching = request?.playerCount === 1;
  const activationDialog = (
    <ConfirmationDialog
      open={Boolean(request)}
      tone="warning"
      title={`Llevar «${request?.board.name ?? ''}» a la mesa`}
      description={
        !request
          ? ''
          : request.isLive
            ? `La sesión está en vivo y ${request.playerCount} ${watching ? 'jugador conectado verá' : 'jugadores conectados verán'} el cambio inmediatamente.`
            : `La sesión está cerrada, pero hay ${request.playerCount} ${watching ? 'jugador conectado' : 'jugadores conectados'}. El cambio de tablero también se enviará a su mesa.`
      }
      detail={
        request
          ? `El tablero activo cambiará de «${progress.maps?.find((map) => map.isActive)?.name ?? 'sin mapa'}» a «${request.board.name}».`
          : null
      }
      confirmLabel="Cambiar tablero ahora"
      busy={busy}
      onCancel={() => setRequest(null)}
      onConfirm={() => activate(request.board)}
    />
  );
  return { requestActivation, activationDialog };
}
