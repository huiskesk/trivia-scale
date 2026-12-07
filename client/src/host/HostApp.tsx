// The TV screen (/host).
// Left: the climb, with a lane for each player. Right: the stage, which shows what is happening
// now: joining, the category and difficulty, the question clock, the answer and the winner.
// The TV only shows what the server sends. Its only buttons are Start game, End game and New game.

import type { CSSProperties } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { DIFFICULTIES, difficultyLabel, stepsLabel } from '../../../shared/config';
import type { HelloMessage, HostView, TurnInfo } from '../../../shared/types';
import { socket } from '../socket';
import { Brand, CategoryName, Clock, cx, findPlayer, Name } from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { Climb } from './Climb';

const hostHello = (): HelloMessage => ({ role: 'host' });
const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

/** The address phones open: this page's own address, or the computer's Wi-Fi address if this page is on localhost. */
function joinAddress(lanOrigin: string | null): { url: string; unreachable: boolean } {
  const local = LOCAL_HOSTNAMES.includes(window.location.hostname);
  const origin = local && lanOrigin ? lanOrigin : window.location.origin;
  return { url: `${origin}/play`, unreachable: local && !lanOrigin };
}

export function HostApp() {
  const { view, connected, clockOffset } = useGameView<HostView>(hostHello);

  if (!view) {
    return (
      <div className="tv tv-loading">
        <Brand />
        <p className="muted">Connecting to the game…</p>
      </div>
    );
  }

  const join = joinAddress(view.lanOrigin);
  const playing = view.phase !== 'lobby' && view.phase !== 'finished';

  return (
    <div className="tv" style={{ '--lanes': view.players.length } as CSSProperties}>
      <aside className="climb-panel" aria-label="The climb">
        <Brand />
        <Climb
          phase={view.phase}
          players={view.players}
          turn={view.turn}
          winnerId={view.winnerId}
          trackLength={view.rules.trackLength}
          stepsFor={view.rules.stepsFor}
        />
      </aside>

      <main className="stage-panel">
        <header className="stage-bar">
          <p className="kicker">{stageTitle(view)}</p>
          <div className="stage-tools">
            {playing && (
              <button
                className="link-button end-game"
                onClick={() => {
                  if (window.confirm('End this game and go back to the lobby?')) socket.emit('backToLobby');
                }}
              >
                End game
              </button>
            )}
            {playing && (
              <div className="mini-qr" title={join.url}>
                <QRCodeSVG value={join.url} marginSize={1} />
                <span>Rejoin</span>
              </div>
            )}
          </div>
        </header>

        <div className="stage-body">
          {view.phase === 'lobby' ? <Lobby view={view} join={join} /> : <Stage view={view} clockOffset={clockOffset} />}
        </div>
      </main>

      {!connected && <div className="offline-banner">Lost the connection to the game server. Reconnecting…</div>}
    </div>
  );
}

function stageTitle(view: HostView): string {
  if (view.phase === 'lobby') return 'Lobby';
  if (view.phase === 'finished') return 'Game over';
  return view.turn ? `Turn ${view.turn.number}` : '';
}

function Lobby({ view, join }: { view: HostView; join: { url: string; unreachable: boolean } }) {
  const { minPlayers, maxPlayers } = view.rules;
  const count = view.players.length;
  return (
    <div className="lobby">
      <div className="qr-card">
        <QRCodeSVG value={join.url} marginSize={2} />
      </div>

      <div className="lobby-side">
        <h1>Scan to join</h1>
        <ol className="lobby-steps">
          <li>Point your phone's camera at the code.</li>
          <li>Tap your name.</li>
        </ol>
        <p className="join-url">{join.url}</p>
        {join.unreachable && (
          <p className="warn">Phones can't open "localhost". Open this page using this computer's network address instead.</p>
        )}
        <button
          className="btn btn-primary btn-start"
          disabled={!view.canStart}
          onClick={() => {
            keepScreenAwake();
            socket.emit('start');
          }}
        >
          Start game
        </button>
        <p className="lobby-note">
          {count === 0 ? 'Nobody has joined yet.' : `${count} of ${maxPlayers} players.`}{' '}
          {count < minPlayers ? `At least ${minPlayers} are needed.` : 'The turn order is picked at random.'}
        </p>
      </div>
    </div>
  );
}

/** The category and difficulty of the question being played. */
function TurnTags({ turn, steps }: { turn: TurnInfo; steps: number }) {
  return (
    <div className="turn-tags">
      <span className="category category-small">
        <CategoryName category={turn.category} />
      </span>
      {turn.difficulty && (
        <span className={`difficulty-tag d-${turn.difficulty}`}>
          {difficultyLabel(turn.difficulty)} · {stepsLabel(steps)}
        </span>
      )}
    </div>
  );
}

/** The stage during a game. */
function Stage({ view, clockOffset }: { view: HostView; clockOffset: number }) {
  const turn = view.turn;
  const { trackLength, stepsFor } = view.rules;

  if (view.phase === 'finished') {
    const winner = findPlayer(view, view.winnerId);
    return (
      <div className="stage stage-finished">
        <div className="trophy" aria-hidden="true">
          🏆
        </div>
        <h1>
          <Name player={winner} /> wins!
        </h1>
        <p className="hint">First to reach the top.</p>
        <button className="btn btn-primary btn-start" onClick={() => socket.emit('backToLobby')}>
          New game
        </button>
        <p className="lobby-note">Everyone stays joined for the next game.</p>
      </div>
    );
  }
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const steps = turn.difficulty ? stepsFor[turn.difficulty] : 0;

  switch (view.phase) {
    case 'difficulty':
      return (
        <div className="stage stage-difficulty">
          <h1>
            <Name player={player} />
            's turn
          </h1>
          <div className="category">
            <CategoryName category={turn.category} />
          </div>
          <div className="difficulty-options">
            {DIFFICULTIES.map((difficulty) => {
              const landing = Math.min(trackLength, (player?.step ?? 0) + stepsFor[difficulty]);
              return (
                <div key={difficulty} className={`difficulty-option d-${difficulty}`}>
                  <strong>{difficultyLabel(difficulty)}</strong>
                  <span>{stepsLabel(stepsFor[difficulty])}</span>
                  <small>{landing === trackLength ? 'to the Top!' : `to step ${landing}`}</small>
                </div>
              );
            })}
          </div>
          <p className="hint">
            <Name player={player} /> is choosing on their phone. <Name player={reader} /> will read the question.
          </p>
        </div>
      );

    case 'answer':
      return (
        <div className="stage stage-answer">
          <TurnTags turn={turn} steps={steps} />
          <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-tv" />
          <p className="hint">
            <Name player={reader} /> is reading the question.
          </p>
          <p className="callout">
            <Name player={player} />, answer out loud!
          </p>
        </div>
      );

    case 'ruling':
      return (
        <div className="stage stage-ruling">
          <TurnTags turn={turn} steps={steps} />
          <div className="big-icon" aria-hidden="true">
            ⏰
          </div>
          <h1>Time's up!</h1>
          <p className="hint">
            Waiting for <Name player={reader} /> to make the call.
          </p>
        </div>
      );

    case 'reveal': {
      const correct = turn.result === 'correct';
      const from = turn.fromStep ?? 0;
      const to = turn.toStep ?? from;
      return (
        <div className={cx('stage', 'stage-reveal', correct ? 'is-correct' : 'is-wrong')}>
          <h1 className="verdict">{correct ? 'Correct!' : 'Not quite'}</h1>
          <div className="answer-card">
            <span className="label">The answer</span>
            <strong>{turn.answer}</strong>
          </div>
          <p className="hint">
            <Name player={player} />{' '}
            {correct && to === trackLength
              ? 'reaches the top!'
              : correct
                ? `climbs ${stepsLabel(to - from)} to step ${to}.`
                : from === 0
                  ? 'stays at the start.'
                  : `stays on step ${from}.`}
          </p>
        </div>
      );
    }

    default:
      return null;
  }
}
