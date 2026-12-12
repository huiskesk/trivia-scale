// Everyone's towers in one small list. Each tower lies on its side: its blocks run from left to
// right along a track that ends at the top, so who is ahead, and by how much, shows at a glance.

import type { CSSProperties } from 'react';
import type { PhoneView } from '../../../shared/types';
import { Avatar, BlockView, cx, initials } from '../ui';

export function Standings({ view, ranked = false }: { view: PhoneView; ranked?: boolean }) {
  const { trackLength } = view.rules;
  const turn = view.turn;
  const playing = view.phase !== 'lobby' && view.phase !== 'finished';
  const marks = initials(view.players.map((player) => player.name));
  const rows = view.players.map((player, index) => ({ player, mark: marks[index] }));
  // At the end of a game the tallest tower comes first. Before that, the list keeps the turn order.
  if (ranked) rows.sort((a, b) => b.player.step - a.player.step);

  // The track is as long as the climb to the top, or longer if a tower has grown past it.
  const cells = Math.max(trackLength, ...view.players.map((player) => player.step));
  // Room for the longest name. A narrow phone gives a name ten letters at most (see phone.css)
  // and ends a longer one with "…", so the towers keep most of the row.
  const nameLetters = Math.max(...view.players.map((player) => Array.from(player.name).length));
  // The block won this turn stands out while the result is shown.
  const newBlockId = view.phase === 'reveal' ? turn?.block?.id : undefined;

  return (
    <section
      className="standings glass"
      aria-label="Everyone's towers"
      style={{ '--cells': cells, '--goal': trackLength, '--name-letters': nameLetters } as CSSProperties}
    >
      <p className="standings-head">
        <span>{view.phase === 'finished' ? 'Final towers' : 'Towers'}</span>
        <span>First to {trackLength} wins</span>
      </p>
      <ul>
        {rows.map(({ player, mark }) => {
          const isUp = playing && player.id === turn?.playerId;
          // A player who left the game, or whose phone dropped, has a small note under their name.
          const tag = player.away ? 'away' : !player.connected ? 'offline' : null;
          return (
            <li
              key={player.id}
              className={cx(
                'standing',
                player.id === view.me?.id && 'is-me',
                isUp && 'is-up',
                player.id === view.winnerId && 'is-winner',
                player.away && 'is-away',
                !player.connected && 'is-offline',
              )}
            >
              <Avatar player={player} mark={mark} />
              <span className="standing-name">
                <span>{player.name}</span>
                {tag && <small>{tag}</small>}
              </span>
              <div className="mini-tower" role="img" aria-label={`${player.blocks.length} blocks`}>
                {player.blocks.map((block) => (
                  <BlockView
                    key={block.id}
                    block={block}
                    className={cx(`is-size-${block.size}`, block.id === newBlockId && 'is-new')}
                  />
                ))}
              </div>
              <span className="standing-height" aria-label={`${player.step} tall`}>
                {player.step}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
