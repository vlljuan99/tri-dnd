import { useEffect, useRef, useState } from 'react';

// Número que se guarda al salir del campo o con Intro, no al teclear: al pasar
// por «1» camino de «12», una sala encogería y perdería lo que queda fuera.
export default function NumberField({ value, min = -Infinity, max = Infinity, onCommit, ...rest }) {
  const [text, setText] = useState(String(value));
  const latest = useRef({});
  latest.current = { text, value, min, max, onCommit };

  useEffect(() => setText(String(value)), [value]);

  const commit = useRef(() => {
    const now = latest.current;
    const next = Math.max(now.min, Math.min(now.max, Number.parseInt(now.text, 10)));
    if (!Number.isInteger(next)) return setText(String(now.value));
    setText(String(next));
    if (next !== now.value) {
      latest.current = { ...now, value: next };
      now.onCommit(next);
    }
    return undefined;
  }).current;

  // Pulsar en el lienzo cierra el panel antes de que el campo pierda el foco
  useEffect(() => () => commit(), [commit]);

  return (
    <input
      {...rest}
      type="number"
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === 'Enter' && commit()}
    />
  );
}
