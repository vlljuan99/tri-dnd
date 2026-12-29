import { useCallback, useState } from 'react';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';

// Preguntas con `await`, en lugar de window.confirm y window.prompt. Devuelve
// true (o el texto, si se pasa `field`) al aceptar y null al cancelar.
export function useDialog() {
  const [request, setRequest] = useState(null);
  const ask = useCallback((options) => new Promise((resolve) => setRequest({ options, resolve })), []);
  const answer = (value) => {
    request.resolve(value);
    setRequest(null);
  };
  const dialog = (
    <ConfirmationDialog
      open={Boolean(request)}
      {...request?.options}
      onConfirm={(value) => answer(value ?? true)}
      onCancel={() => answer(null)}
    />
  );
  return { ask, dialog };
}
