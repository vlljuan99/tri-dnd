import { Link, useMatch } from 'react-router-dom';
import { useAuth } from '../../../store/auth.js';
import { play } from '../../../lib/sfx/index.js';
import { lastTable, orderTables, tablePath, tableStatus } from '../../main-menu/menu.js';
import { Sigil } from '../../main-menu/GameArt.jsx';
import { isDraft } from '../sections.js';

export default function FeaturedTable({ campaigns }) {
  const userId = useAuth((state) => state.user?.id);
  const home = useMatch('/campanas');
  if (!home || !campaigns?.length) return null;
  const [table] = orderTables(campaigns, lastTable(userId));
  return (
    <Link className="journal-adventure" to={tablePath(table)} onClick={() => play('ui.click')}>
      <span className="journal-state">
        <Sigil name={table.isLive ? 'fire' : 'camp'} /> {tableStatus(table)}
      </span>
      <strong>{table.name}</strong>
      <span className="journal-go">{isDraft(table) ? 'Seguir preparando' : 'Continuar'} <Sigil name="right" size={17} /></span>
    </Link>
  );
}
