// The phone screen (/play). Each phone shows the view for its role in the current turn:
// the player who is up, the reader, or everyone else. The three-dots button opens a menu for
// leaving the game or ending it for everyone.

import { useEffect, useState, type ReactNode } from 'react';
import { FAMILYS_CHOICE, PLAYERS_CHOICE } from '../../../shared/config';
import type { HelloMessage, PhoneView } from '../../../shared/types';
import { Icon } from '../icons';
import { forgetSeatToken, readSeatToken, saveSeatToken } from '../seatToken';
import { socket } from '../socket';
import { Backdrop, Brand, CategoryName, categoryStyle, Clock, cx, findPlayer, Name, Pips, roman, WedgeName } from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { CategoryPicker, ChooseDifficulty } from './Choices';
import { Listening } from './Listening';
import { NamePicker } from './NamePicker';
import { PlayerAvatar, Watching } from './parts';
import { ReaderCard } from './ReaderCard';
import { Finished, Reveal } from './Reveal';
import { SpinPad } from './SpinPad';
import '../styles/phone.css';

const phoneHello = (): HelloMessage => ({ role: 'phone', token: readSeatToken() });

// Registered once, before the first connection, so no seat token is ever missed.
// The token lives only as long as this page is open: see seatToken.ts.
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
      <div className="center-stack phone-body splash">
        <h1>
          <Brand />
        </h1>
        <p className="muted">Connecting to the game…</p>
        <div className="loading-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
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
      <Backdrop />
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

/** The strip at the top: your token and name, how tall your tower is, your challenges, and the menu button. */
function MeBar({ view, onMenu }: { view: PhoneView; onMenu: () => void }) {
  const me = findPlayer(view, view.me?.id);
  const { trackLength, challengesPerGame } = view.rules;
  return (
    <header className="me-bar plate">
      <PlayerAvatar view={view} id={view.me?.id} />
      <strong className="me-name">{view.me?.name}</strong>
      {/* In the lobby there is no tower yet, and no challenges to count. */}
      {view.phase !== 'lobby' && me && (
        <div className="me-stats">
          <span className="me-height" aria-label={`Your tower: ${me.step} of ${trackLength}`}>
            <b>{me.step}</b> / {trackLength}
          </span>
          <Pips left={me.challengesLeft} total={challengesPerGame} />
        </div>
      )}
      <button className="menu-button" aria-label="Menu" onClick={onMenu}>
        <Icon name="dots" />
      </button>
    </header>
  );
}

/** Leave the game, end it for everyone, or play again. */
function Menu({ view, onLeave, onClose }: { view: PhoneView; onLeave: () => void; onClose: () => void }) {
  const playing = view.phase !== 'lobby' && view.phase !== 'finished';
  const endForEveryone = () => {
    if (!window.confirm('End the game for everyone? Everyone goes back to the lobby, and every tower starts over.')) return;
    socket.emit('backToLobby');
    onClose();
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Menu" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <PlayerAvatar view={view} id={view.me?.id} />
          <h2>{view.me?.name}</h2>
        </div>
        <button className="btn btn-big" onClick={onLeave}>
          Leave the game
        </button>
        <p className="sheet-note">
          {playing
            ? 'Your turns are skipped until you rejoin, and you keep your tower.'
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

/** After leaving, or after being taken out at the TV: rejoin, or quit. */
function ExitPage({ view, onJoinAgain }: { view: PhoneView; onJoinAgain: () => void }) {
  const me = findPlayer(view, view.me?.id);
  const removed = Boolean(view.me?.removed);
  const [quit, setQuit] = useState(false);

  if (quit) {
    return (
      <div className="center-stack phone-body exit">
        <p className="exit-brand">
          <Brand />
        </p>
        <div className="big-icon" aria-hidden="true">
          <Icon name="temple" />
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
    <div className="center-stack phone-body exit">
      <p className="exit-brand">
        <Brand />
      </p>
      <div className="big-icon" aria-hidden="true">
        <Icon name="temple" />
      </div>
      <h1>{removed ? 'You were taken out of the game' : 'You left the game'}</h1>
      {me ? (
        <p>
          {removed && 'Someone at the TV took you out so the game could go on. '}
          Your turns are skipped until you come back. Your tower is still {me.step} of {view.rules.trackLength} tall.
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

/** Picks the screen for this phone's part in the current step of the game. */
function PhoneStep({ view, clockOffset }: { view: PhoneView; clockOffset: number }) {
  const me = view.me!;
  const turn = view.turn;

  if (view.phase === 'lobby') return <YouAreIn view={view} />;
  if (view.phase === 'finished') return <Finished view={view} />;
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const isUp = turn.playerId === me.id;
  const isReader = turn.readerId === me.id;
  // Who reads comes up while everyone waits, so the reader is ready when the question arrives.
  const readerNote = isReader ? (
    <p className="reader-note">
      <Icon name="book" /> You'll read the question. Get ready!
    </p>
  ) : (
    <p className="muted">
      <Name player={reader} /> will read the question.
    </p>
  );
  const upAvatar = <PlayerAvatar view={view} id={turn.playerId} className="avatar-big" />;

  switch (view.phase) {
    case 'spin':
    case 'spinning':
      if (isUp) return <SpinPad key={turn.number} view={view} clockOffset={clockOffset} />;
      return (
        <Watching view={view}>
          <p className="kicker">Turn {roman(turn.number)}</p>
          {upAvatar}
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
        </Watching>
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
        <Watching view={view}>
          <p className="kicker">
            <WedgeName wedge={PLAYERS_CHOICE} />
          </p>
          {upAvatar}
          <h1>
            <Name player={player} /> is picking the category.
          </h1>
          {readerNote}
        </Watching>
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
        <Watching view={view}>
          <p className="kicker">
            <WedgeName wedge={FAMILYS_CHOICE} />
          </p>
          <h1>{isUp ? 'Everyone else is picking your category!' : 'The others are voting on the category.'}</h1>
          {vote && (
            <>
              <div className="vote-progress">
                {clock}
                {/* A tick appears on each voter as their vote comes in. What they picked stays secret. */}
                <ul className="voters">
                  {vote.voterIds.map((id) => (
                    <li key={id} className={cx('voter', vote.votedIds.includes(id) && 'has-voted')}>
                      <PlayerAvatar view={view} id={id} />
                    </li>
                  ))}
                </ul>
              </div>
              <p className="muted">
                {vote.votedIds.length} of {vote.voterIds.length} have voted.
              </p>
            </>
          )}
        </Watching>
      );
    }

    case 'difficulty':
      if (isUp) return <ChooseDifficulty key={turn.number} view={view} />;
      return (
        <Watching view={view}>
          <p className="kicker">Turn {roman(turn.number)}</p>
          {turn.category && (
            <div className="category-pill" style={categoryStyle(turn.category)}>
              <CategoryName category={turn.category} />
            </div>
          )}
          <h1>
            <Name player={player} /> is picking a difficulty.
          </h1>
          {readerNote}
        </Watching>
      );

    case 'answer':
    case 'ruling':
      if (isReader && view.card) return <ReaderCard key={`${turn.number}:${view.card.question}`} view={view} clockOffset={clockOffset} />;
      return <Listening view={view} clockOffset={clockOffset} />;

    case 'reveal':
      return <Reveal view={view} />;

    default:
      return null;
  }
}

function YouAreIn({ view }: { view: PhoneView }) {
  const me = view.me!;
  const [confirming, setConfirming] = useState(false);
  const count = view.players.length;
  return (
    <div className="center-stack lobby">
      <div className="you-are-in">
        <PlayerAvatar view={view} id={me.id} className="avatar-hero" />
        <span className="check-badge" aria-hidden="true">
          <Icon name="check" />
        </span>
      </div>
      <h1>You're in, {me.name}!</h1>
      <div className="roster-card plate">
        <p className="label">Joined so far</p>
        <ul className="roster">
          {view.players.map((player) => (
            <li key={player.id} className={cx(player.id === me.id && 'is-me')}>
              <PlayerAvatar view={view} id={player.id} />
              <span>{player.name}</span>
            </li>
          ))}
        </ul>
      </div>
      {!view.canStart ? (
        <p>Waiting for more players. At least {view.rules.minPlayers} are needed.</p>
      ) : confirming ? (
        <div className="confirm-start">
          <p>
            Start now with {count} players? The first tower to {view.rules.trackLength} steps wins. Nobody else can join once it starts.
          </p>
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
      {!confirming && (
        <button
          className="link-button"
          onClick={() => {
            forgetSeatToken();
            socket.emit('leave');
          }}
        >
          Not {me.name}? Change name
        </button>
      )}
    </div>
  );
}
