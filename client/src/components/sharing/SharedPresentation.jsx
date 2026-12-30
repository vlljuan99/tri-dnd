import './sharing.css';

const TRAITS = [['languages', 'Idiomas'], ['tools', 'Herramientas y otras'], ['strengths', 'Fortalezas']];

/** Lo que otro jugador ha decidido enseñar. `only` limita a 'answers' o 'traits'. */
export default function SharedPresentation({ presentation, only = null }) {
  const answers = only === 'traits' ? [] : presentation?.answers ?? [];
  const traits = only === 'answers' ? [] : TRAITS.filter(([key]) => presentation?.[key]?.length);
  if (!answers.length && !traits.length) return <p className="sharing-hint">No comparte nada por ahora.</p>;
  return (
    <dl className="sharing-shown">
      {traits.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{presentation[key].join(', ')}</dd></div>)}
      {answers.map(({ key, question, answer }) => <div key={key}><dt>{question}</dt><dd>{answer}</dd></div>)}
    </dl>
  );
}
