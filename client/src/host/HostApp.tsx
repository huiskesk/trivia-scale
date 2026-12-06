// The TV screen (/host). It shows what the server sends and has two buttons: Start and End game.

import { QRCodeSVG } from 'qrcode.react';
import { DIFFICULTIES, difficultyLabel, stepsLabel } from '../../../shared/config';
import type { HelloMessage, HostView } from '../../../shared/types';
import { socket } from '../socket';
import { Brand, Clock, cx, findPlayer, Name, playerStyle } from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { Track } from './Track';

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
  const inGame = view.phase !== 'lobby';
  const playing = inGame && view.phase !== 'finished';

  return (
    <div className="tv">
      <header className="tv-header">
        <Brand />
        {inGame && <TurnOrder view={view} />}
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
        {inGame && (
          <div className="mini-qr" title={join.url}>
            <QRCodeSVG value={join.url} marginSize={1} />
            <span>Rejoin</span>
          </div>
        )}
      </header>

      <main className="tv-stage">
        {view.phase === 'lobby' ? <Lobby view={view} join={join} /> : <Stage view={view} clockOffset={clockOffset} />}
      </main>

      {inGame && (
        <Track
          players={view.players}
          trackLength={view.rules.trackLength}
          upId={view.phase === 'finished' ? null : (view.turn?.playerId ?? null)}
          winnerId={view.winnerId}
        />
      )}

      {!connected && <div className="offline-banner">Lost the connection to the game server. Reconnecting…</div>}
    </div>
  );
}

function Lobby({ view, join }: { view: HostView; join: { url: string; unreachable: boolean } }) {
  const { minPlayers, maxPlayers } = view.rules;
  return (
    <div className="lobby">
      <section className="lobby-join">
        <h2>Scan to join</h2>
        <div className="qr-card">
          <QRCodeSVG value={join.url} marginSize={2} />
        </div>
        <p className="join-url">{join.url}</p>
        {join.unreachable && (
          <p className="warn">Phones can't open "localhost". Open this page using this computer's network address instead.</p>
        )}
      </section>

      <section className="lobby-players">
        <h2>
          Players <span className="muted">{view.players.length} of {maxPlayers}</span>
        </h2>
        {view.players.length === 0 ? (
          <p className="muted lobby-empty">Nobody yet. Point your phone's camera at the code.</p>
        ) : (
          <ul className="player-list">
            {view.players.map((player) => (
              <li key={player.id} className={cx('player-chip', !player.connected && 'is-offline')} style={playerStyle(player.color)}>
                <span className="dot" />
                {player.name}
                {!player.connected && <span className="tag">offline</span>}
              </li>
            ))}
          </ul>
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
        <p className="muted lobby-note">
          {view.players.length < minPlayers ? `At least ${minPlayers} players are needed.` : 'The turn order is picked at random.'}
        </p>
      </section>
    </div>
  );
}

/** The players in turn order, showing who is up and who reads. */
function TurnOrder({ view }: { view: HostView }) {
  const showRoles = view.phase !== 'finished';
  return (
    <ol className="turn-order">
      {view.players.map((player) => {
        const isUp = showRoles && player.id === view.turn?.playerId;
        const reads = showRoles && player.id === view.turn?.readerId;
        return (
          <li key={player.id} className={cx('turn-chip', isUp && 'is-up', !player.connected && 'is-offline')} style={playerStyle(player.color)}>
            <span className="dot" />
            {player.name}
            {isUp && <span className="tag">up</span>}
            {reads && <span className="tag">reads</span>}
            {!player.connected && <span className="tag">offline</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** The middle of the screen during a game. */
function Stage({ view, clockOffset }: { view: HostView; clockOffset: number }) {
  const turn = view.turn;
  if (view.phase === 'finished') {
    const winner = findPlayer(view, view.winnerId);
    return (
      <div className="stage stage-finished">
        <div className="trophy" aria-hidden="true">
          🏆
        </div>
        <h1>
          <Name player={winner} /> reached the top!
        </h1>
        <button className="btn btn-primary btn-start" onClick={() => socket.emit('backToLobby')}>
          New game
        </button>
        <p className="muted">Everyone stays joined for the next game.</p>
      </div>
    );
  }
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const steps = turn.difficulty ? view.rules.stepsFor[turn.difficulty] : 0;
  const turnLine = turn.difficulty && (
    <p className="kicker">
      <Name player={player} /> · {turn.category} · {difficultyLabel(turn.difficulty)} ({stepsLabel(steps)})
    </p>
  );

  switch (view.phase) {
    case 'difficulty':
      return (
        <div className="stage stage-difficulty">
          <p className="kicker">Turn {turn.number}</p>
          <h1>
            <Name player={player} />
            's turn
          </h1>
          <div className="category">{turn.category}</div>
          <div className="difficulty-options">
            {DIFFICULTIES.map((difficulty) => (
              <div key={difficulty} className={`difficulty-option d-${difficulty}`}>
                <strong>{difficultyLabel(difficulty)}</strong>
                <span>{stepsLabel(view.rules.stepsFor[difficulty])}</span>
              </div>
            ))}
          </div>
          <p className="hint">
            <Name player={player} /> is picking a difficulty. <Name player={reader} /> will read the question.
          </p>
        </div>
      );

    case 'answer':
      return (
        <div className="stage stage-answer">
          {turnLine}
          <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-tv" />
          <p className="hint">
            <Name player={reader} /> is reading the question. <Name player={player} />, answer out loud!
          </p>
        </div>
      );

    case 'ruling':
      return (
        <div className="stage stage-ruling">
          {turnLine}
          <h1>Time's up!</h1>
          <p className="hint">
            Waiting for <Name player={reader} />
            's ruling…
          </p>
        </div>
      );

    case 'reveal': {
      const correct = turn.result === 'correct';
      const climbed = (turn.toStep ?? 0) - (turn.fromStep ?? 0);
      const reachedTop = correct && turn.toStep === view.rules.trackLength;
      return (
        <div className={cx('stage', 'stage-reveal', correct ? 'is-correct' : 'is-wrong')}>
          <h1 className="verdict">{correct ? 'Correct!' : 'Not quite'}</h1>
          <p className="answer-line">
            The answer: <strong>{turn.answer}</strong>
          </p>
          <p className="hint">
            <Name player={player} />{' '}
            {reachedTop
              ? 'reaches the top!'
              : correct
                ? `climbs ${stepsLabel(climbed)} to step ${turn.toStep}.`
                : `stays on step ${turn.fromStep}.`}
          </p>
        </div>
      );
    }

    default:
      return null;
  }
}
