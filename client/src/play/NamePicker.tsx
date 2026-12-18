// The first phone screen: type your name and tap Join. The phone remembers the name for next time,
// but it never joins by itself: someone has to tap.
// Names already playing, and the family list, can be tapped instead. During a game only the
// seated names are shown, so a player whose phone dropped can tap theirs to get back in. The name
// this phone used last comes first.

import { useState, type FormEvent } from 'react';
import type { JoinResult, NameChoice, PhoneView } from '../../../shared/types';
import { socket } from '../socket';
import { Brand, cx } from '../ui';
import { keepScreenAwake } from '../wakeLock';

const JOIN_PROBLEMS: Record<Exclude<JoinResult, { ok: true }>['reason'], string> = {
  confirm: '',
  closed: 'A game is under way. You can join the next one.',
  full: 'The game is full. Share a phone with someone and play as a team.',
  'bad-name': 'Please type your name.',
};

const NAME_KEY = 'trivia-scale-name';

function readLastName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLastName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim());
  } catch {
    // Without storage the name just isn't filled in next time.
  }
}

export function NamePicker({ view, onMessage }: { view: PhoneView; onMessage: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const [typedName, setTypedName] = useState(readLastName);
  const inGame = view.phase !== 'lobby';

  const pick = (name: string, force = false) => {
    keepScreenAwake();
    setBusy(true);
    socket.timeout(8000).emit('join', { name, force }, (error: Error | null, result?: JoinResult) => {
      setBusy(false);
      if (error || !result) return onMessage('The game server did not answer. Try again.');
      if (result.ok) {
        saveLastName(name);
        return setConfirmName(null);
      }
      if (result.reason === 'confirm') return setConfirmName(name);
      onMessage(JOIN_PROBLEMS[result.reason]);
    });
  };

  const submitTypedName = (event: FormEvent) => {
    event.preventDefault();
    if (typedName.trim()) pick(typedName);
  };

  const brand = (
    <p className="picker-brand">
      <Brand />
    </p>
  );

  if (confirmName) {
    return (
      <div className="picker center-stack phone-body">
        {brand}
        <h1>Is this you?</h1>
        <p>
          <strong>{confirmName}</strong> is already playing on another phone. Move {confirmName} to this phone?
        </p>
        <button className="btn btn-primary btn-big" disabled={busy} onClick={() => pick(confirmName, true)}>
          Yes, I'm {confirmName}
        </button>
        <button className="btn btn-big" onClick={() => setConfirmName(null)}>
          Cancel
        </button>
      </div>
    );
  }

  // In the lobby, names someone else is playing as can't be tapped by mistake.
  const tappable = view.names.filter((choice) => inGame || choice.status !== 'online');
  // During a game, the name this phone used last comes first and is drawn wider: it is most
  // likely the one its owner is looking for.
  const lastName = readLastName().trim().toLowerCase();
  const isMine = (choice: NameChoice) => inGame && lastName !== '' && choice.name.trim().toLowerCase() === lastName;
  const inOrder = [...tappable.filter(isMine), ...tappable.filter((choice) => !isMine(choice))];
  const nameButtons = inOrder.length > 0 && (
    <div className="name-grid">
      {inOrder.map((choice: NameChoice) => (
        <button
          key={choice.name}
          className={cx('name-button', `is-${choice.status}`, isMine(choice) && 'is-mine')}
          disabled={busy || (choice.status === 'free' && !view.canJoin)}
          onClick={() => pick(choice.name)}
        >
          <span>{choice.name}</span>
          {choice.status === 'online' && <small>playing</small>}
          {choice.status === 'offline' && <small>tap to rejoin</small>}
        </button>
      ))}
    </div>
  );

  if (inGame) {
    return (
      <div className="picker phone-body">
        {brand}
        <h1 className="center">Who are you?</h1>
        <p className="muted center">A game is under way. Tap your name to get back in.</p>
        {nameButtons}
        <p className="muted center">New players can join the next game.</p>
      </div>
    );
  }

  return (
    <div className="picker phone-body">
      {brand}
      {view.canJoin ? (
        <>
          <h1 className="center">What's your name?</h1>
          <form className="name-form plate" onSubmit={submitTypedName}>
            <input
              value={typedName}
              maxLength={16}
              placeholder="Type your name"
              aria-label="Your name"
              autoComplete="given-name"
              autoCapitalize="words"
              enterKeyHint="go"
              onChange={(event) => setTypedName(event.target.value)}
            />
            <button className="btn btn-primary btn-big" disabled={busy || !typedName.trim()}>
              Join the game
            </button>
          </form>
          {nameButtons && <p className="muted center">Or tap your name:</p>}
        </>
      ) : (
        <>
          <h1 className="center">The game is full</h1>
          <p className="muted center">
            {view.rules.maxPlayers} players have joined. Share a phone with someone and play as a team.
          </p>
        </>
      )}
      {nameButtons}
    </div>
  );
}
