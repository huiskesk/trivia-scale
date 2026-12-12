// The phone screen (/play). Each phone shows the view for its role in the current turn:
// the player who is up, the reader, or everyone else. The ⋯ button opens a menu for
// leaving the game or ending it for everyone.

import { useEffect, useState, type ReactNode } from 'react';
import {
  DIFFICULTIES,
  difficultyLabel,
  FAMILYS_CHOICE,
  PLAYERS_CHOICE,
  stepsLabel,
  type Category,
  type Difficulty,
} from '../../../shared/config';
import type { HelloMessage, PhoneView, Ruling } from '../../../shared/types';
import { forgetSeatToken, readSeatTokens, saveSeatToken } from '../seatToken';
import { socket } from '../socket';
import { Brand, CATEGORY_ICONS, CategoryName, Clock, cx, findPlayer, Name, playerStyle, WedgeName } from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { Wheel } from '../Wheel';
import { NamePicker } from './NamePicker';
import '../styles/phone.css';

const phoneHello = (): HelloMessage => ({ role: 'phone', ...readSeatTokens() });

// Registered once, before the first connection, so no seat token is ever missed.
socket.on('seat', ({ token }) => saveSeatToken(token));
socket.on('kicked', () => forgetSeatToken());

export function PlayApp() {
  const { view, connected, clockOffset } = useGameView<PhoneView>(phoneHello);
  const [message, setMessage] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  /** True after leaving from the lobby, so the phone says goodbye instead of asking for a name. */
  const [leftLobby, setLeftLobby] = useState(false);
  const seated = Boolean(view?.me);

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

  useEffect(() => {
    if (seated) setLeftLobby(false);
    else setMenuOpen(false);
  }, [seated]);

  const leave = () => {
    setMenuOpen(false);
    if (view?.phase === 'lobby') {
      forgetSeatToken();
      setLeftLobby(true);
    }
    socket.emit('leave');
  };

  const me = view?.me ? findPlayer(view, view.me.id) : undefined;
  let body: ReactNode;
  if (!view) {
    body = (
      <div className="center-stack phone-body">
        <h1>
          <Brand />
        </h1>
        <p className="muted">Connecting to the game…</p>
      </div>
    );
  } else if (me?.away || (leftLobby && !view.me)) {
    body = <ExitPage view={view} onJoinAgain={() => setLeftLobby(false)} />;
  } else if (!view.me) {
    body = <NamePicker view={view} onMessage={setMessage} />;
  } else {
    body = (
      <>
        <MeBar view={view} onMenu={() => setMenuOpen(true)} />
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
      {menuOpen && view?.me && <Menu view={view} onLeave={leave} onClose={() => setMenuOpen(false)} />}
      {view && !connected && <div className="offline-banner">Reconnecting to the game…</div>}
    </div>
  );
}

/** The strip at the top: your name, in your color, your step, and the menu button. */
function MeBar({ view, onMenu }: { view: PhoneView; onMenu: () => void }) {
  const me = findPlayer(view, view.me?.id);
  return (
    <header className="me-bar" style={playerStyle(me?.color)}>
      <span className="dot" />
      <strong className="me-name">{view.me?.name}</strong>
      {view.phase !== 'lobby' && me && (
        <span className="me-step">
          Step {me.step} of {view.rules.trackLength}
        </span>
      )}
      <button className="menu-button" aria-label="Menu" onClick={onMenu}>
        ⋯
      </button>
    </header>
  );
}

/** Leave the game, end it for everyone, or play again. */
function Menu({ view, onLeave, onClose }: { view: PhoneView; onLeave: () => void; onClose: () => void }) {
  const playing = view.phase !== 'lobby' && view.phase !== 'finished';
  const endForEveryone = () => {
    if (!window.confirm("End the game for everyone? Everyone goes back to the lobby, and the climb starts over.")) return;
    socket.emit('backToLobby');
    onClose();
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Menu" onClick={(event) => event.stopPropagation()}>
        <h2>{view.me?.name}</h2>
        <button className="btn btn-big" onClick={onLeave}>
          Leave the game
        </button>
        <p className="sheet-note">
          {playing
            ? 'Your turns are skipped until you rejoin, and you keep your place on the climb.'
            : view.phase === 'lobby'
              ? 'You can join again any time before the game starts.'
              : 'You give up your seat for the next game.'}
        </p>
        {playing && (
          <button className="btn btn-big btn-danger" onClick={endForEveryone}>
            End the game for everyone
          </button>
        )}
        {view.phase === 'finished' && (
          <button
            className="btn btn-big btn-primary"
            onClick={() => {
              socket.emit('backToLobby');
              onClose();
            }}
          >
            Play again
          </button>
        )}
        <button className="btn btn-big btn-quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/** After leaving: rejoin, or quit. */
function ExitPage({ view, onJoinAgain }: { view: PhoneView; onJoinAgain: () => void }) {
  const me = findPlayer(view, view.me?.id);
  const [quit, setQuit] = useState(false);

  if (quit) {
    return (
      <div className="center-stack phone-body">
        <p>
          <Brand />
        </p>
        <div className="big-icon" aria-hidden="true">
          👋
        </div>
        <h1>Thanks for playing!</h1>
        <p className="muted">You can close this tab now.</p>
        <button className="link-button" onClick={() => setQuit(false)}>
          Back
        </button>
      </div>
    );
  }

  return (
    <div className="center-stack phone-body">
      <p>
        <Brand />
      </p>
      <div className="big-icon" aria-hidden="true">
        👋
      </div>
      <h1>You left the game</h1>
      {me ? (
        <p>
          Your turns are skipped until you come back. You're still on step {me.step} of {view.rules.trackLength}.
        </p>
      ) : (
        <p>You gave up your seat. You can join again any time before the game starts.</p>
      )}
      <button
        className="btn btn-primary btn-big"
        onClick={() => {
          keepScreenAwake();
          if (me) socket.emit('rejoin');
          else onJoinAgain();
        }}
      >
        {me ? 'Rejoin the game' : 'Join again'}
      </button>
      <button
        className="btn btn-big"
        onClick={() => {
          window.close(); // Browsers only allow this for tabs a page opened itself.
          setQuit(true);
        }}
      >
        Quit
      </button>
    </div>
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
        <button className="btn btn-primary btn-big" onClick={() => socket.emit('backToLobby')}>
          Play again
        </button>
        <p className="muted">Everyone goes back to the lobby for a new game.</p>
      </div>
    );
  }
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const isUp = turn.playerId === me.id;
  const isReader = turn.readerId === me.id;
  const readerNote = <p className="muted">{isReader ? "You'll read the question. Get ready!" : 'Hang tight.'}</p>;
  const turnLine = turn.difficulty && turn.category && (
    <p className="kicker">
      <CategoryName category={turn.category} /> · {difficultyLabel(turn.difficulty)} ·{' '}
      {stepsLabel(view.rules.stepsFor[turn.difficulty])}
    </p>
  );

  switch (view.phase) {
    case 'spin':
    case 'spinning':
      if (isUp) return <SpinPad key={turn.number} view={view} clockOffset={clockOffset} />;
      return (
        <div className="center-stack">
          <p className="kicker">Turn {turn.number}</p>
          <h1>
            {view.phase === 'spin' ? (
              <>
                <Name player={player} /> is spinning the wheel.
              </>
            ) : (
              'The wheel is spinning. Watch the TV!'
            )}
          </h1>
          {readerNote}
        </div>
      );

    case 'choose':
      if (isUp) {
        return (
          <CategoryPicker key={turn.number} options={turn.options} lock onPick={(category) => socket.emit('pickCategory', category)}>
            <p className="kicker center">
              <WedgeName wedge={PLAYERS_CHOICE} />
            </p>
            <h1 className="center">Pick your category</h1>
          </CategoryPicker>
        );
      }
      return (
        <div className="center-stack">
          <p className="kicker">
            <WedgeName wedge={PLAYERS_CHOICE} />
          </p>
          <h1>
            <Name player={player} /> is picking the category.
          </h1>
          {readerNote}
        </div>
      );

    case 'vote': {
      const vote = turn.vote;
      const clock = vote && (
        <Clock deadline={vote.deadline} clockOffset={clockOffset} totalSeconds={view.rules.voteSeconds} className="clock-mini" />
      );
      if (vote?.voterIds.includes(me.id)) {
        return (
          <CategoryPicker
            key={turn.number}
            options={turn.options}
            picked={view.myVote}
            onPick={(category) => socket.emit('vote', category)}
          >
            <p className="kicker center">
              <WedgeName wedge={FAMILYS_CHOICE} />
            </p>
            <h1 className="center">
              Vote for <Name player={player} />
              's category
            </h1>
            <div className="vote-line">
              {clock}
              <span>{view.myVote ? 'You can change your vote until time runs out.' : 'Most votes wins. A tie is settled at random.'}</span>
            </div>
          </CategoryPicker>
        );
      }
      return (
        <div className="center-stack">
          <p className="kicker">
            <WedgeName wedge={FAMILYS_CHOICE} />
          </p>
          <h1>{isUp ? 'Everyone else is picking your category!' : 'The others are voting on the category.'}</h1>
          {clock}
        </div>
      );
    }

    case 'difficulty':
      if (isUp) return <ChooseDifficulty key={turn.number} view={view} />;
      return (
        <div className="center-stack">
          <p className="kicker">
            Turn {turn.number} · {turn.category && <CategoryName category={turn.category} />}
          </p>
          <h1>
            <Name player={player} /> is picking a difficulty.
          </h1>
          {readerNote}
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
  const [confirming, setConfirming] = useState(false);
  const names = view.players.map((player) => player.name);
  return (
    <div className="center-stack">
      <div className="big-check" aria-hidden="true">
        ✓
      </div>
      <h1>You're in, {me.name}!</h1>
      <p className="muted">Joined so far: {names.join(', ')}</p>
      {!view.canStart ? (
        <p>Waiting for more players. At least {view.rules.minPlayers} are needed.</p>
      ) : confirming ? (
        <div className="confirm-start">
          <p>Start now with {names.length} players? Nobody else can join once it starts.</p>
          <button
            className="btn btn-primary btn-big"
            onClick={() => {
              keepScreenAwake();
              socket.emit('start');
            }}
          >
            Yes, start
          </button>
          <button className="btn btn-big" onClick={() => setConfirming(false)}>
            Not yet
          </button>
        </div>
      ) : (
        <button className="btn btn-primary btn-big" onClick={() => setConfirming(true)}>
          Start the game
        </button>
      )}
      <button
        className="link-button"
        onClick={() => {
          forgetSeatToken();
          socket.emit('leave');
        }}
      >
        Not {me.name}? Change name
      </button>
    </div>
  );
}

/** The player who is up flicks the wheel with a finger, or taps a button to spin it. */
function SpinPad({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const turn = view.turn!;
  const reader = findPlayer(view, turn.readerId);
  const [flicked, setFlicked] = useState(false);
  const [tooSlow, setTooSlow] = useState(false);
  const spinning = view.phase === 'spinning';

  // If nothing happened after a flick (a lost message), let the player flick again.
  useEffect(() => {
    if (!flicked) return;
    const timer = window.setTimeout(() => setFlicked(false), 5000);
    return () => window.clearTimeout(timer);
  }, [flicked]);

  const spin = (strength: number) => {
    keepScreenAwake();
    setFlicked(true);
    setTooSlow(false);
    socket.emit('spin', strength);
  };

  return (
    <div className="spin-pad">
      <p className="kicker">Your turn!</p>
      <h1>{spinning ? 'Spinning… watch the TV!' : 'Flick the wheel!'}</h1>
      <Wheel
        spin={turn.spin}
        clockOffset={clockOffset}
        onFlick={spinning || flicked ? undefined : spin}
        onWeakFlick={() => setTooSlow(true)}
        className="wheel-phone"
      />
      {!spinning && (
        <>
          <p className={cx('spin-hint', tooSlow && 'is-warning')}>
            {tooSlow ? 'Faster! Swipe it round and let go.' : 'Swipe it round with your finger and let go. A harder flick spins longer.'}
          </p>
          <button className="btn" disabled={flicked} onClick={() => spin(0.45 + Math.random() * 0.4)}>
            Just spin it for me
          </button>
        </>
      )}
      <p className="muted">
        <Name player={reader} /> reads this turn.
      </p>
    </div>
  );
}

/** Buttons for the categories: for Player's Choice, or for a vote on Family's Choice. */
function CategoryPicker(props: {
  options: Category[];
  /** The choice the server has recorded, if any. */
  picked?: Category | null;
  /** Lock the buttons after a tap (for a choice that can't be changed). */
  lock?: boolean;
  onPick: (category: Category) => void;
  children: ReactNode;
}) {
  const [tapped, setTapped] = useState<Category | null>(null);
  const chosen = props.picked ?? tapped;

  // If nothing happened after a tap (a lost message), let the player tap again.
  useEffect(() => {
    if (!tapped || !props.lock) return;
    const timer = window.setTimeout(() => setTapped(null), 4000);
    return () => window.clearTimeout(timer);
  }, [tapped, props.lock]);

  return (
    <div className="choose">
      {props.children}
      <div className="category-buttons">
        {props.options.map((category) => (
          <button
            key={category}
            className={cx('category-button', chosen === category && 'is-picked')}
            disabled={Boolean(props.lock && tapped)}
            onClick={() => {
              keepScreenAwake();
              setTapped(category);
              props.onPick(category);
            }}
          >
            <span className="category-icon" aria-hidden="true">
              {CATEGORY_ICONS[category]}
            </span>
            <span>{category}</span>
          </button>
        ))}
      </div>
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
      {turn.category && (
        <div className="category-pill">
          <CategoryName category={turn.category} />
        </div>
      )}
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
        {turn.category && <CategoryName category={turn.category} />} · {turn.difficulty && difficultyLabel(turn.difficulty)}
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
