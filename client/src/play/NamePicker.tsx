// The first phone screen: pick your name from the family list.
// The only typing in the game is "Not on the list? Add your name".

import { useState, type FormEvent } from 'react';
import type { JoinResult, NameChoice, PhoneView } from '../../../shared/types';
import { socket } from '../socket';
import { Brand, cx } from '../ui';
import { keepScreenAwake } from '../wakeLock';

const JOIN_PROBLEMS: Record<Exclude<JoinResult, { ok: true }>['reason'], string> = {
  confirm: '',
  closed: 'A game is under way. You can join the next one.',
  full: 'The game is full. Share a phone with someone and play as a team.',
  'bad-name': 'Please type a name.',
};

export function NamePicker({ view, onMessage }: { view: PhoneView; onMessage: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [typedName, setTypedName] = useState('');
  const inGame = view.phase !== 'lobby';

  const pick = (name: string, force = false) => {
    keepScreenAwake();
    setBusy(true);
    socket.timeout(8000).emit('join', { name, force }, (error: Error | null, result?: JoinResult) => {
      setBusy(false);
      if (error || !result) return onMessage('The game server did not answer. Try again.');
      if (result.ok) return setConfirmName(null);
      if (result.reason === 'confirm') return setConfirmName(name);
      onMessage(JOIN_PROBLEMS[result.reason]);
    });
  };

  const submitTypedName = (event: FormEvent) => {
    event.preventDefault();
    if (typedName.trim()) pick(typedName);
  };

  if (confirmName) {
    return (
      <div className="picker center-stack phone-body">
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

  return (
    <div className="picker phone-body">
      <p className="center">
        <Brand />
      </p>
      <h1 className="center">Who are you?</h1>
      {inGame && <p className="muted center">A game is under way. Pick your name to get back in.</p>}

      <div className="name-grid">
        {view.names.map((choice: NameChoice) => (
          <button
            key={choice.name}
            className={cx('name-button', `is-${choice.status}`)}
            disabled={busy || (choice.status === 'free' && !view.canJoin)}
            onClick={() => pick(choice.name)}
          >
            {choice.name}
            {choice.status === 'online' && <small>playing</small>}
            {choice.status === 'offline' && <small>tap to rejoin</small>}
          </button>
        ))}
      </div>

      {view.canJoin &&
        (adding ? (
          <form className="add-name" onSubmit={submitTypedName}>
            <input
              autoFocus
              value={typedName}
              maxLength={16}
              placeholder="Your name"
              aria-label="Your name"
              onChange={(event) => setTypedName(event.target.value)}
            />
            <button className="btn btn-primary" disabled={busy || !typedName.trim()}>
              Join
            </button>
          </form>
        ) : (
          <button className="link-button" onClick={() => setAdding(true)}>
            Not on the list? Add your name
          </button>
        ))}
      {!inGame && !view.canJoin && (
        <p className="muted center">The game is full ({view.rules.maxPlayers} players). Share a phone and play as a team.</p>
      )}
    </div>
  );
}
