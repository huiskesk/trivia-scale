// The TV's player controls. Whoever sits at the TV's computer can take a player out, so the game
// can go on when someone's phone is gone or they have left the room.
//
// - PlayersPanel lists everyone, with a Remove button for each. "Players" in the top bar opens
//   it, and the P key opens and closes it. Esc closes it too, but in full screen the browser
//   uses Esc to leave full screen, so the button's hint names P.
// - WaitingNote appears on the stage when the game stands still for one person: see waiting.ts.

import { useEffect, useState } from 'react';
import { FEWEST_TO_PLAY } from '../../../shared/config';
import type { HostView, PlayerInfo } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { Avatar, cx, findPlayer, initials, Name, playerStyle } from '../ui';
import { noteDelay, waitingFor, waitKey } from './waiting';

/** What the panel says under a player's name. */
function statusOf(view: HostView, player: PlayerInfo): string {
  if (player.away) return 'Sitting out';
  if (!player.connected) return 'Phone not connected';
  if (view.phase === 'lobby') return 'Joined';
  if (view.phase === 'finished') return player.id === view.winnerId ? 'Winner' : 'Playing';
  if (player.id === view.turn?.playerId) return 'Up now';
  if (player.id === view.turn?.readerId) return 'Reading';
  return 'Playing';
}

/** What removing this player does. The panel says it before the click that does it. */
function whatRemovingDoes(view: HostView, player: PlayerInfo): string {
  if (view.phase === 'lobby') return `${player.name} can join again on a phone.`;
  if (view.phase === 'finished') return `${player.name} gives up their seat for the next game, and can join again on a phone.`;
  const left = view.players.filter((each) => !each.away && each.id !== player.id).length;
  if (left < FEWEST_TO_PLAY) return 'That leaves too few players, so the game ends and everyone goes back to the lobby.';
  return `${player.name}'s turns are skipped, and their tower stays. They can come back by tapping their name on a phone.`;
}

/**
 * Everyone in the game, each with a Remove button. `askAbout` opens the panel on one player's
 * "remove them?" question: the waiting note uses it.
 */
export function PlayersPanel({ view, askAbout, onClose }: { view: HostView; askAbout: string | null; onClose: () => void }) {
  /** The player whose Remove button was clicked. Their row asks before anything happens. */
  const [asking, setAsking] = useState<string | null>(askAbout);
  const marks = initials(view.players.map((player) => player.name));
  const inLobby = view.phase === 'lobby';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const remove = (player: PlayerInfo) => {
    socket.emit('removePlayer', player.id);
    setAsking(null);
    // During a game the point was to get it moving again, so the panel gets out of the way.
    if (!inLobby) onClose();
  };

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <section className="players-panel" role="dialog" aria-label="Players" onClick={(event) => event.stopPropagation()}>
        <header className="players-head">
          <h2>Players</h2>
          <button className="tool-button" aria-label="Close" title="Close (or press P)" onClick={onClose}>
            <Icon name="cross" />
          </button>
        </header>
        <p className="players-intro">
          {inLobby
            ? 'Remove anyone who should not be in the next game.'
            : 'Remove a player who has left, and the game goes on without them.'}
        </p>

        {view.players.length === 0 ? (
          <p className="players-empty">Nobody has joined yet.</p>
        ) : (
          <ul className="player-rows">
            {view.players.map((player, index) => (
              <li
                key={player.id}
                className={cx('player-row', player.away && 'is-away', !player.connected && !player.away && 'is-offline')}
                style={playerStyle(player.color)}
              >
                <Avatar player={player} mark={marks[index]} />
                <div className="player-row-text">
                  <strong>{player.name}</strong>
                  <span>{statusOf(view, player)}</span>
                </div>
                {asking === player.id ? (
                  <div className="player-confirm">
                    <p>{whatRemovingDoes(view, player)}</p>
                    <button className="btn btn-bad" onClick={() => remove(player)}>
                      Remove {player.name}
                    </button>
                    <button className="btn" onClick={() => setAsking(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  // A player who is sitting out is already out of the game's way.
                  !player.away && (
                    <button className="btn player-remove" onClick={() => setAsking(player.id)}>
                      Remove
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * A note on the stage when the game stands still for one person: after a few seconds if their
 * phone is gone, and after a long pause if it is connected. Its button opens the Players panel
 * on that player.
 */
export function WaitingNote({ view, onRemove }: { view: HostView; onRemove: (playerId: string) => void }) {
  const key = waitKey(view);
  const waiting = waitingFor(view);
  const player = findPlayer(view, waiting?.playerId);
  const connected = player?.connected ?? true;
  /** The wait this note is shown for. A new wait hides the note until its own delay has passed. */
  const [shown, setShown] = useState<string | null>(null);

  const delay = waiting ? noteDelay(waiting, connected) : null;

  useEffect(() => {
    if (!key || delay === null) return;
    const timer = window.setTimeout(() => setShown(key), delay * 1000);
    return () => window.clearTimeout(timer);
  }, [key, delay]);

  if (!key || shown !== key || !waiting || !player) return null;
  return (
    <div className="waiting-note" role="status">
      <p>
        {connected ? (
          <>
            Still waiting for <Name player={player} /> to {waiting.task}.
          </>
        ) : (
          <>
            <Name player={player} />
            's phone is not connected. Waiting for them to {waiting.task}.
          </>
        )}
      </p>
      <button className="btn" onClick={() => onRemove(player.id)}>
        Remove {player.name}
      </button>
    </div>
  );
}
