// The TV's control panel. Whoever sits at the TV's computer can:
// - change the reader's last call, when the reader tapped Correct but meant Not quite, or the
//   other way round;
// - take a block off any tower or add one, to put any other mistake right;
// - take a player out, so the game can go on when someone's phone is gone or they have left.
// No phone can do any of this.
//
// - PlayersPanel is the panel. "Players & towers" in the top bar opens it, and the P key opens
//   and closes it. Esc closes it too, but in full screen the browser uses Esc to leave full
//   screen, so the button's hint names P.
// - WaitingNote appears on the stage when the game stands still for one person: see waiting.ts.

import { useEffect, useState } from 'react';
import {
  CATEGORIES,
  DIFFICULTIES,
  difficultyLabel,
  FEWEST_TO_PLAY,
  stepsLabel,
  type Category,
  type Difficulty,
} from '../../../shared/config';
import type { Block, HostView, LastCall, PlayerInfo } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { Avatar, CATEGORY_ICONS, categoryStyle, cx, findPlayer, initials, Name, playerStyle, roman } from '../ui';
import { blockWords, callChange, effectOf, effectText, type Heights } from './fixes';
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
 * Everyone in the game. During a game: the reader's last call with a button to change it, and
 * for each player a tower that can be edited. `askAbout` opens the panel on one player's
 * "remove them?" question: the waiting note uses it.
 */
export function PlayersPanel({ view, askAbout, onClose }: { view: HostView; askAbout: string | null; onClose: () => void }) {
  /** The player whose Remove button was clicked. Their row asks before anything happens. */
  const [asking, setAsking] = useState<string | null>(askAbout);
  /** The player whose tower is open for editing. While it is, the panel shows that player alone. */
  const [editing, setEditing] = useState<string | null>(null);
  const marks = initials(view.players.map((player) => player.name));
  const inLobby = view.phase === 'lobby';
  const editingPlayer = inLobby ? undefined : findPlayer(view, editing);

  // There are no towers in the lobby: a tower that was open is put away when the game ends.
  useEffect(() => {
    if (inLobby) setEditing(null);
  }, [inLobby]);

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

  const title = inLobby ? 'Players' : 'Players & towers';
  return (
    <div className="panel-backdrop" onClick={onClose}>
      <section
        className={cx('players-panel', !inLobby && 'has-towers')}
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="players-head">
          <h2>{title}</h2>
          <button className="tool-button" aria-label="Close" title="Close (or press P)" onClick={onClose}>
            <Icon name="cross" />
          </button>
        </header>
        <p className="players-intro">
          {inLobby
            ? 'Remove anyone who should not be in the next game.'
            : 'Put a wrong call right, fix a tower, or remove a player who has left. Only this screen can.'}
        </p>

        {!inLobby && <LastCallCard view={view} />}

        {view.players.length === 0 ? (
          <p className="players-empty">Nobody has joined yet.</p>
        ) : (
          <ul className="player-rows">
            {view.players.map((player, index) => {
              // An open tower needs the room, so the other players step aside until it is closed.
              if (editingPlayer && player !== editingPlayer) return null;
              const open = player === editingPlayer;
              return (
                <li
                  key={player.id}
                  className={cx('player-row', player.away && 'is-away', !player.connected && !player.away && 'is-offline')}
                  style={playerStyle(player.color)}
                >
                  <Avatar player={player} mark={marks[index]} />
                  <div className="player-row-text">
                    <strong>{player.name}</strong>
                    <span>
                      {statusOf(view, player)}
                      {!inLobby && ` · Tower ${player.step}`}
                    </span>
                  </div>
                  <div className="player-row-buttons">
                    {open && (
                      <button className="btn" onClick={() => setEditing(null)}>
                        <Icon name="back" /> All players
                      </button>
                    )}
                    {!inLobby && !open && (
                      <button
                        className="btn"
                        onClick={() => {
                          setEditing(player.id);
                          setAsking(null);
                        }}
                      >
                        Edit tower
                      </button>
                    )}
                    {/* A player who is sitting out is already out of the game's way. */}
                    {!player.away && !open && asking !== player.id && (
                      <button className="btn player-remove" onClick={() => setAsking(player.id)}>
                        Remove
                      </button>
                    )}
                  </div>
                  {asking === player.id && !open && (
                    <div className="player-confirm">
                      <p>{whatRemovingDoes(view, player)}</p>
                      <button className="btn btn-bad" onClick={() => remove(player)}>
                        Remove {player.name}
                      </button>
                      <button className="btn" onClick={() => setAsking(null)}>
                        Cancel
                      </button>
                    </div>
                  )}
                  {open && <TowerEditor view={view} player={player} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** "Not quite" is what the reader's button says for a wrong answer. */
const callLabel = (result: 'correct' | 'wrong') => (result === 'correct' ? 'Correct' : 'Not quite');

/** What a fix would do to the game, in red when it ends or restarts it. */
function EffectNote({ view, heights }: { view: HostView; heights: Heights }) {
  const text = effectText(view, effectOf(view, heights));
  return text ? <p className="fix-effect">{text}</p> : null;
}

/**
 * The reader's latest Correct or Not quite, with one button that changes it. The button can be
 * clicked again to change it back.
 */
function LastCallCard({ view }: { view: HostView }) {
  const call: LastCall | null = view.lastCall;
  const player = findPlayer(view, call?.playerId);
  const target = findPlayer(view, call?.targetId);
  const change = call ? callChange(view, call) : null;
  if (!call || !player || !change) {
    return (
      <div className="last-call is-empty">
        <p className="label">The last call</p>
        <p>No answer has been called yet in this game.</p>
      </div>
    );
  }
  const stuck = effectOf(view, change.heights).kind === 'stuck';
  return (
    <div className="last-call">
      <p className="label">The last call · Turn {roman(call.turn)}</p>
      <p className="last-call-what">
        <Name player={player} />{' '}
        {target ? (
          <>
            challenged <Name player={target} /> for a {difficultyLabel(call.difficulty)} {call.category} block.
          </>
        ) : (
          <>
            answered a {difficultyLabel(call.difficulty)} {call.category} question.
          </>
        )}{' '}
        {call.changed ? 'It now counts as ' : 'The reader called it '}
        <strong className={cx('call-word', `is-${call.result}`)}>{callLabel(call.result)}</strong>
        {call.changed ? ': changed here.' : '.'}
      </p>
      <div className="fix-action">
        <button
          className={cx('btn', change.to === 'correct' ? 'btn-good' : 'btn-bad')}
          disabled={stuck}
          onClick={() => socket.emit('changeLastCall', { turn: call.turn, to: change.to })}
        >
          {call.changed ? 'Change it back to ' : 'Change it to '}
          {callLabel(change.to)}
        </button>
        <div className="fix-words">
          <p>{change.what}</p>
          <EffectNote view={view} heights={change.heights} />
        </div>
      </div>
    </div>
  );
}

/**
 * One player's tower, to take a block off or add one. Each change is picked first and then
 * confirmed, so a stray click changes nothing.
 */
function TowerEditor({ view, player }: { view: HostView; player: PlayerInfo }) {
  /** The block picked to take off. */
  const [pickedId, setPickedId] = useState<string | null>(null);
  /** The block being put together to add. */
  const [category, setCategory] = useState<Category | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);

  const picked = player.blocks.find((block) => block.id === pickedId) ?? null;
  /** A block that a challenge question is being asked for right now can't be touched. */
  const atStakeId = view.phase === 'answer' || view.phase === 'ruling' ? view.turn?.challenge?.block.id : null;
  const adding = category && difficulty ? { category, difficulty, size: view.rules.stepsFor[difficulty] } : null;
  const afterTaking: Heights = picked ? { [player.id]: player.step - picked.size } : {};
  const afterAdding: Heights = adding ? { [player.id]: player.step + adding.size } : {};

  const pick = (block: Block) => {
    setPickedId(pickedId === block.id ? null : block.id);
    setCategory(null);
    setDifficulty(null);
  };
  const clearAdding = () => {
    setCategory(null);
    setDifficulty(null);
  };

  return (
    <div className="tower-editor">
      <p className="label">
        {player.name}'s tower, from the top · {stepsLabel(player.step)} of {view.rules.trackLength}
      </p>
      {player.blocks.length === 0 ? (
        <p className="tower-editor-empty">No blocks yet.</p>
      ) : (
        <ul className="block-chips">
          {[...player.blocks].reverse().map((block) => (
            <li key={block.id}>
              <button
                className={cx('block-chip', pickedId === block.id && 'is-picked')}
                style={categoryStyle(block.category)}
                aria-pressed={pickedId === block.id}
                disabled={block.id === atStakeId}
                title={block.id === atStakeId ? "At stake in a challenge right now: wait for the reader's call." : 'Pick this block to take it off'}
                onClick={() => pick(block)}
              >
                <Icon name={CATEGORY_ICONS[block.category]} />
                <span>{block.category}</span>
                <small>
                  {difficultyLabel(block.difficulty)} · {block.size}
                </small>
                {block.wonFrom && <Icon name="swords" className="chip-won" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <div className="fix-action">
          <button
            className="btn btn-bad"
            disabled={effectOf(view, afterTaking).kind === 'stuck'}
            onClick={() => {
              socket.emit('removeBlock', { playerId: player.id, blockId: picked.id });
              setPickedId(null);
            }}
          >
            Take it off
          </button>
          <button className="btn" onClick={() => setPickedId(null)}>
            Cancel
          </button>
          <div className="fix-words">
            <p>
              Takes the {blockWords(picked)} off {player.name}'s tower.
            </p>
            <EffectNote view={view} heights={afterTaking} />
          </div>
        </div>
      )}

      <p className="label tower-editor-add">Add a block to the top</p>
      <div className="add-choices" role="group" aria-label="Category">
        {CATEGORIES.map((each) => (
          <button
            key={each}
            className={cx('block-chip', category === each && 'is-picked')}
            style={categoryStyle(each)}
            aria-pressed={category === each}
            onClick={() => {
              setCategory(category === each ? null : each);
              setPickedId(null);
            }}
          >
            <Icon name={CATEGORY_ICONS[each]} />
            <span>{each}</span>
          </button>
        ))}
      </div>
      <div className="add-choices" role="group" aria-label="Difficulty">
        {DIFFICULTIES.map((each) => (
          <button
            key={each}
            className={cx('btn', 'difficulty-choice', difficulty === each && 'btn-primary')}
            aria-pressed={difficulty === each}
            onClick={() => {
              setDifficulty(difficulty === each ? null : each);
              setPickedId(null);
            }}
          >
            {difficultyLabel(each)} · {stepsLabel(view.rules.stepsFor[each])}
          </button>
        ))}
      </div>
      {adding ? (
        <div className="fix-action">
          <button
            className="btn btn-good"
            onClick={() => {
              socket.emit('addBlock', { playerId: player.id, category: adding.category, difficulty: adding.difficulty });
              clearAdding();
            }}
          >
            Add it
          </button>
          <button className="btn" onClick={clearAdding}>
            Cancel
          </button>
          <div className="fix-words">
            <p>
              Adds a {blockWords(adding)} to {player.name}'s tower.
            </p>
            <EffectNote view={view} heights={afterAdding} />
          </div>
        </div>
      ) : (
        <p className="tower-editor-hint">Pick a category and a difficulty.</p>
      )}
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
