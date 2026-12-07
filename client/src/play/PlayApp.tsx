// The phone screen (/play). Each phone shows the view for its role in the current turn:
// the player who is up, the reader, or everyone else.

import { useEffect, useState } from 'react';
import { DIFFICULTIES, difficultyLabel, stepsLabel, type Difficulty } from '../../../shared/config';
import type { HelloMessage, PhoneView, Ruling } from '../../../shared/types';
import { forgetSeatToken, readSeatTokens, saveSeatToken } from '../seatToken';
import { socket } from '../socket';
import { Brand, CategoryName, Clock, cx, findPlayer, Name, playerStyle } from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { NamePicker } from './NamePicker';

const phoneHello = (): HelloMessage => ({ role: 'phone', ...readSeatTokens() });

// Registered once, before the first connection, so no seat token is ever missed.
socket.on('seat', ({ token }) => saveSeatToken(token));
socket.on('kicked', () => forgetSeatToken());

export function PlayApp() {
  const { view, connected, clockOffset } = useGameView<PhoneView>(phoneHello);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const show = ({ message: text }: { message: string }) => setMessage(text);
    socket.on('kicked', show);
    socket.on('notice', show);
    return () => {
      socket.off('kicked', show);
      socket.off('notice', show);
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [message]);

  let body;
  if (!view) {
    body = (
      <div className="center-stack phone-body">
        <h1>
          <Brand />
        </h1>
        <p className="muted">Connecting to the game…</p>
      </div>
    );
  } else if (!view.me) {
    body = <NamePicker view={view} onMessage={setMessage} />;
  } else {
    body = (
      <>
        <MeBar view={view} />
        <div className="phone-body">
          <PhoneStep view={view} clockOffset={clockOffset} />
        </div>
      </>
    );
  }

  return (
    <div className="phone">
      {message && (
        <button className="toast" onClick={() => setMessage(null)}>
          {message}
        </button>
      )}
      {body}
      {view && !connected && <div className="offline-banner">Reconnecting to the game…</div>}
    </div>
  );
}

/** The strip at the top: your name, in your color, and your step. */
function MeBar({ view }: { view: PhoneView }) {
  const me = findPlayer(view, view.me?.id);
  return (
    <header className="me-bar" style={playerStyle(me?.color)}>
      <span className="dot" />
      <strong>{view.me?.name}</strong>
      {view.phase !== 'lobby' && me && (
        <span className="me-step">
          Step {me.step} of {view.rules.trackLength}
        </span>
      )}
    </header>
  );
}

function PhoneStep({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const me = view.me!;
  const turn = view.turn;

  if (view.phase === 'lobby') return <YouAreIn view={view} />;
  if (view.phase === 'finished') {
    const winner = findPlayer(view, view.winnerId);
    return (
      <div className="center-stack">
        <div className="trophy" aria-hidden="true">
          🏆
        </div>
        <h1>{view.winnerId === me.id ? 'You reached the top!' : <><Name player={winner} /> reached the top!</>}</h1>
        <p className="muted">Waiting for the host to start a new game.</p>
      </div>
    );
  }
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const isUp = turn.playerId === me.id;
  const isReader = turn.readerId === me.id;
  const turnLine = turn.difficulty && (
    <p className="kicker">
      <CategoryName category={turn.category} /> · {difficultyLabel(turn.difficulty)} ·{' '}
      {stepsLabel(view.rules.stepsFor[turn.difficulty])}
    </p>
  );

  switch (view.phase) {
    case 'difficulty':
      if (isUp) return <ChooseDifficulty key={turn.number} view={view} />;
      return (
        <div className="center-stack">
          <p className="kicker">
            Turn {turn.number} · <CategoryName category={turn.category} />
          </p>
          <h1>
            <Name player={player} /> is picking a difficulty.
          </h1>
          <p className="muted">{isReader ? "You'll read the question. Get ready!" : 'Hang tight.'}</p>
        </div>
      );

    case 'answer':
    case 'ruling':
      if (isReader && view.card) return <ReaderCard key={`${turn.number}:${view.card.question}`} view={view} clockOffset={clockOffset} />;
      if (isUp) {
        return (
          <div className="center-stack">
            {turnLine}
            {view.phase === 'answer' ? (
              <>
                <h1>
                  Listen to <Name player={reader} />, then answer out loud!
                </h1>
                <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-phone" />
              </>
            ) : (
              <>
                <h1>Time's up!</h1>
                <p className="muted">
                  Waiting for <Name player={reader} />
                  's ruling…
                </p>
              </>
            )}
          </div>
        );
      }
      return (
        <div className="center-stack">
          {turnLine}
          <h1>
            {view.phase === 'answer' ? (
              <>
                <Name player={reader} /> is reading <Name player={player} />
                's question.
              </>
            ) : (
              <>
                Waiting for <Name player={reader} />
                's ruling…
              </>
            )}
          </h1>
          <p className="muted">Listen in!</p>
        </div>
      );

    case 'reveal': {
      const correct = turn.result === 'correct';
      const climbed = (turn.toStep ?? 0) - (turn.fromStep ?? 0);
      const reachedTop = correct && turn.toStep === view.rules.trackLength;
      let detail: string;
      if (isUp) {
        detail = reachedTop
          ? 'You reached the top!'
          : correct
            ? `You climb ${stepsLabel(climbed)}. You're on step ${turn.toStep} of ${view.rules.trackLength}.`
            : `You stay on step ${turn.fromStep} of ${view.rules.trackLength}.`;
      } else {
        const name = player?.name ?? 'They';
        detail = reachedTop
          ? `${name} reaches the top!`
          : correct
            ? `${name} climbs ${stepsLabel(climbed)} to step ${turn.toStep}.`
            : `${name} stays on step ${turn.fromStep}.`;
      }
      return (
        <div className={cx('center-stack', 'reveal', correct ? 'is-correct' : 'is-wrong')}>
          {!isUp && (
            <p className="kicker">
              <Name player={player} />
              's answer
            </p>
          )}
          <h1 className="verdict">{correct ? 'Correct!' : 'Not quite'}</h1>
          <p className="reveal-answer">
            The answer: <strong>{turn.answer}</strong>
          </p>
          <p>{detail}</p>
        </div>
      );
    }

    default:
      return null;
  }
}

function YouAreIn({ view }: { view: PhoneView }) {
  const me = view.me!;
  return (
    <div className="center-stack">
      <div className="big-check" aria-hidden="true">
        ✓
      </div>
      <h1>You're in, {me.name}!</h1>
      <p>Waiting for the host to start the game.</p>
      <p className="muted">
        Joined so far: {view.players.map((player) => player.name).join(', ')}
      </p>
      <button
        className="link-button"
        onClick={() => {
          forgetSeatToken();
          socket.emit('leave');
        }}
      >
        Not {me.name}? Pick another name
      </button>
    </div>
  );
}

function ChooseDifficulty({ view }: { view: PhoneView }) {
  const turn = view.turn!;
  const reader = findPlayer(view, turn.readerId);
  const myStep = findPlayer(view, view.me?.id)?.step ?? 0;
  const { trackLength, stepsFor } = view.rules;
  const [chosen, setChosen] = useState<Difficulty | null>(null);

  // If nothing happened after a tap (a lost message), let the player tap again.
  useEffect(() => {
    if (!chosen) return;
    const timer = window.setTimeout(() => setChosen(null), 4000);
    return () => window.clearTimeout(timer);
  }, [chosen]);

  const choose = (difficulty: Difficulty) => {
    keepScreenAwake();
    setChosen(difficulty);
    socket.emit('chooseDifficulty', difficulty);
  };

  return (
    <div className="choose">
      <p className="kicker center">Your turn!</p>
      <div className="category-pill">
        <CategoryName category={turn.category} />
      </div>
      <h2 className="center">How hard?</h2>
      {DIFFICULTIES.map((difficulty) => {
        const landing = Math.min(trackLength, myStep + stepsFor[difficulty]);
        return (
          <button
            key={difficulty}
            className={cx('btn', 'btn-big', 'diff', `d-${difficulty}`, chosen === difficulty && 'is-chosen')}
            disabled={chosen !== null}
            onClick={() => choose(difficulty)}
          >
            {difficultyLabel(difficulty)}
            <small>
              {stepsLabel(stepsFor[difficulty])} · {landing === trackLength ? 'to the Top!' : `to step ${landing}`}
            </small>
          </button>
        );
      })}
      <p className="muted center">
        <Name player={reader} /> will read your question.
      </p>
    </div>
  );
}

/** The reader's view: the question to read aloud, the answer, and the ruling buttons. */
function ReaderCard({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const card = view.card!;
  const turn = view.turn!;
  const player = findPlayer(view, turn.playerId);
  const [ruled, setRuled] = useState(false);

  useEffect(() => {
    if (!ruled) return;
    const timer = window.setTimeout(() => setRuled(false), 4000);
    return () => window.clearTimeout(timer);
  }, [ruled]);

  const rule = (ruling: Ruling) => {
    keepScreenAwake();
    setRuled(true);
    socket.emit('rule', ruling);
  };

  return (
    <div className="reader">
      <p className="kicker">
        Read this aloud to <Name player={player} />
      </p>
      <p className="reader-meta">
        <CategoryName category={turn.category} /> · {turn.difficulty && difficultyLabel(turn.difficulty)}
      </p>
      <p className="reader-question">{card.question}</p>
      <div className="reader-answer">
        <span className="label">Answer</span>
        <strong>{card.answer}</strong>
        {card.accepted.length > 0 && (
          <p>
            <span className="label">Also accept</span>
            {card.accepted.join(' · ')}
          </p>
        )}
        {card.pronunciation && (
          <p>
            <span className="label">Say it</span>
            {card.pronunciation}
          </p>
        )}
      </div>
      <div className={cx('reader-clock', view.phase === 'ruling' && 'is-up')}>
        {view.phase === 'ruling' ? (
          "Time's up. Make the call."
        ) : (
          <>
            <Clock deadline={turn.deadline} clockOffset={clockOffset} totalSeconds={view.rules.answerSeconds} className="clock-mini" />
            <span>to answer</span>
          </>
        )}
      </div>
      <div className="ruling-buttons">
        <button className="btn btn-big btn-good" disabled={ruled} onClick={() => rule('correct')}>
          Correct
        </button>
        <button className="btn btn-big btn-bad" disabled={ruled} onClick={() => rule('wrong')}>
          Not quite
        </button>
      </div>
      <button className="btn btn-skip" disabled={ruled} onClick={() => rule('skip')}>
        Skip: bad question
      </button>
    </div>
  );
}
