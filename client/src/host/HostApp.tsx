// The TV screen (/host).
// Left: the towers, one for each player. Right: the stage, which shows what is happening now:
// joining, the wheel, the category and difficulty, the question clock, a challenge, the answer
// and the winner. The TV only shows what the server sends. Its only buttons are Start game and
// the game length in the lobby, End game and New game, the Players & towers panel for putting
// mistakes right (see Players.tsx), and two small tools: Sound and Full screen.
// Only the TV makes sound (see sound.ts and soundCues.ts).

import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  canChallenge,
  CATEGORIES,
  DIFFICULTIES,
  difficultyLabel,
  FAMILYS_CHOICE,
  GAME_LENGTHS,
  isCategory,
  PLAYERS_CHOICE,
  stepsLabel,
  WHEEL,
  type Category,
  type Difficulty,
  type Wedge,
} from '../../../shared/config';
import type { Block, HelloMessage, HostView, PlayerInfo, TurnInfo } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import {
  Avatar,
  Backdrop,
  BlockView,
  Brand,
  CATEGORY_ICONS,
  CategoryName,
  categoryStyle,
  Clock,
  Confetti,
  cx,
  findPlayer,
  initials,
  Laurels,
  Name,
  Pips,
  playerStyle,
  roman,
  WedgeName,
} from '../ui';
import { useGameView } from '../useGameView';
import { keepScreenAwake } from '../wakeLock';
import { Wheel } from '../Wheel';
import { fullscreenSupported, toggleFullscreen, useFullscreen } from './fullscreen';
import { PlayersPanel, WaitingNote } from './Players';
import {
  keepSoundAwake,
  playAt,
  playSound,
  playWheelClicks,
  setSoundOn,
  soundState,
  soundSupported,
  startSound,
  useSoundState,
} from './sound';
import { clockTicks, cuesFor } from './soundCues';
import { Towers } from './Towers';
import '../styles/tv.css';

const hostHello = (): HelloMessage => ({ role: 'host' });
const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

/** What a block needs to be drawn: the stage draws blocks that are not in a tower yet. */
type BlockShape = Pick<Block, 'category' | 'difficulty' | 'size'>;

/** The address phones open: this page's own address, or the computer's Wi-Fi address if this page is on localhost. */
function joinAddress(lanOrigin: string | null): { url: string; unreachable: boolean } {
  const local = LOCAL_HOSTNAMES.includes(window.location.hostname);
  const origin = local && lanOrigin ? lanOrigin : window.location.origin;
  return { url: `${origin}/play`, unreachable: local && !lanOrigin };
}

export function HostApp() {
  const { view, connected, clockOffset } = useGameView<HostView>(hostHello);
  /** The Players panel: closed (null), or open, perhaps on one player's "remove them?" question. */
  const [playersPanel, setPlayersPanel] = useState<{ askAbout: string | null } | null>(null);
  const togglePlayersPanel = useCallback(() => setPlayersPanel((open) => (open ? null : { askAbout: null })), []);
  const closePlayersPanel = useCallback(() => setPlayersPanel(null), []);
  const notice = useNotice();
  useSoundCues(view, clockOffset);
  useToolKeys(togglePlayersPanel);

  if (!view) {
    return (
      <div className="tv tv-loading">
        <Backdrop />
        <Brand />
        <p className="muted">Connecting to the game…</p>
      </div>
    );
  }

  const join = joinAddress(view.lanOrigin);
  const playing = view.phase !== 'lobby' && view.phase !== 'finished';

  return (
    <div className="tv" style={{ '--lanes': view.players.length } as CSSProperties}>
      <Backdrop />
      <aside className="towers-panel" aria-label="The towers">
        <Brand />
        <Towers view={view} />
      </aside>

      <main className="stage-panel">
        <header className="stage-bar">
          <p className="stage-title">{stageTitle(view)}</p>
          <div className="stage-tools">
            <SoundButton compact={playing} />
            <FullscreenButton />
            <button
              className="link-button bar-link"
              title={
                view.phase === 'lobby'
                  ? 'See who has joined, or remove someone (or press P).'
                  : 'Put a wrong call right, fix a tower, or remove a player (or press P).'
              }
              onClick={() => setPlayersPanel({ askAbout: null })}
            >
              {view.phase === 'lobby' ? 'Players' : 'Players & towers'}
            </button>
            {playing && (
              <button
                className="link-button bar-link end-game"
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
          {playing && !playersPanel && <WaitingNote view={view} onRemove={(playerId) => setPlayersPanel({ askAbout: playerId })} />}
        </div>
      </main>

      {playersPanel && (
        <PlayersPanel key={playersPanel.askAbout ?? 'everyone'} view={view} askAbout={playersPanel.askAbout} onClose={closePlayersPanel} />
      )}

      {notice && (
        <div className="tv-notice" role="alert">
          {notice}
        </div>
      )}
      {!connected && <div className="offline-banner">Lost the connection to the game server. Reconnecting…</div>}
    </div>
  );
}

/** The server's latest "that can't be done" message, shown for a few seconds. */
function useNotice(): string | null {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const show = ({ message }: { message: string }) => setNotice(message);
    socket.on('notice', show);
    return () => {
      socket.off('notice', show);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return notice;
}

/**
 * Plays the sound for each thing that happens: each new view of the game is compared with the
 * one before it. It also ticks the answer clock through its last seconds.
 */
function useSoundCues(view: HostView | null, clockOffset: number): void {
  const before = useRef<HostView | null>(null);
  useEffect(startSound, []);
  useEffect(() => {
    if (!view) return;
    // The game is being played: keep the sound line open, so the next sound starts on time.
    keepSoundAwake();
    for (const cue of cuesFor(before.current, view)) playSound(cue.sound, { delay: cue.delay });
    before.current = view;
  }, [view]);

  // The ticks are set up once for each answer clock, at the moments its number will change.
  // A new clock (the reader skipped a question) sets up new ticks, and a clock that stops calls its ticks off.
  const deadline = view?.phase === 'answer' ? (view.turn?.deadline ?? null) : null;
  const offset = useRef(clockOffset);
  offset.current = clockOffset;
  useEffect(() => {
    if (deadline === null) return;
    // The deadline is on the server's clock. Taking the offset away puts it on this computer's.
    return playAt('clockTick', clockTicks(deadline - offset.current));
  }, [deadline]);
}

/**
 * Three keys work anywhere on the TV page: M turns the sound on and off, F goes full screen and
 * back, and P opens and closes the Players & towers panel.
 */
function useToolKeys(onPlayersKey: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key?.toLowerCase();
      if (key === 'm' && soundSupported) setSoundOn(soundState() !== 'on');
      if (key === 'f') toggleFullscreen();
      if (key === 'p') onPlayersKey();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPlayersKey]);
}

/**
 * A tool that was clicked with the mouse lets go of the keyboard's attention. Otherwise the
 * browser would draw its outline round the button at the next key press, and leave it there
 * for the rest of the game. (A click made from the keyboard keeps it.)
 */
function letGo(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

/**
 * The Sound button: a small speaker. Browsers keep a page silent until someone clicks it, so
 * until that first click it is a brass button that asks for one. During a game the bar is
 * fuller, so the brass button is `compact`: the speaker without the words.
 */
function SoundButton({ compact }: { compact: boolean }) {
  const state = useSoundState();
  if (!soundSupported) return null;
  if (state === 'blocked') {
    return (
      <button
        className={cx('btn', 'btn-primary', 'sound-prompt', compact && 'is-compact')}
        title="Browsers keep a page silent until someone clicks it. One click anywhere on this page turns the sound on."
        aria-label="Turn sound on"
        onClick={() => setSoundOn(true)}
      >
        <Icon name="speaker" />
        {!compact && 'Turn sound on'}
      </button>
    );
  }
  const on = state === 'on';
  return (
    <button
      className={cx('tool-button', !on && 'is-off')}
      title={on ? 'The sound is on. Click to mute it (or press M).' : 'The sound is off. Click to turn it on (or press M).'}
      aria-label={on ? 'Mute the sound' : 'Turn the sound on'}
      onClick={(event) => {
        letGo(event);
        setSoundOn(!on);
      }}
    >
      <Icon name={on ? 'speaker' : 'speaker-off'} />
    </button>
  );
}

/** The Full screen button. A browser that can't go full screen (an iPhone) gets no button. */
function FullscreenButton() {
  const full = useFullscreen();
  if (!fullscreenSupported) return null;
  return (
    <button
      className="tool-button"
      title={full ? 'Leave full screen (or press F or Esc).' : 'Fill the whole screen (or press F).'}
      aria-label={full ? 'Leave full screen' : 'Full screen'}
      onClick={(event) => {
        letGo(event);
        toggleFullscreen();
      }}
    >
      <Icon name={full ? 'shrink' : 'expand'} />
    </button>
  );
}

function stageTitle(view: HostView): string {
  if (view.phase === 'lobby') return 'Lobby';
  if (view.phase === 'finished') return 'Game over';
  if (!view.turn) return '';
  // The turn is counted in Roman numerals, like the chapters of an old book.
  const turn = `Turn ${roman(view.turn.number)}`;
  return view.turn.challenge ? `${turn} · Challenge` : turn;
}

/** The three blocks drawn in the lobby to show what Easy, Medium and Hard are worth. */
const SAMPLE_BLOCKS: Category[] = ['Geography', 'Science', 'Art & Music'];

function Lobby({ view, join }: { view: HostView; join: { url: string; unreachable: boolean } }) {
  const { minPlayers, maxPlayers, trackLength, challengesPerGame, stepsFor } = view.rules;
  const count = view.players.length;
  return (
    <div className="lobby">
      <div className="lobby-join">
        <div className="qr-card">
          <QRCodeSVG value={join.url} marginSize={2} />
        </div>

        <div className="lobby-side">
          <h1>
            Scan to <span className="gold-text">join</span>
          </h1>
          <ol className="lobby-steps">
            <li>Point your phone's camera at the code.</li>
            <li>Type your name and tap Join.</li>
          </ol>
          <p className="join-url">{join.url}</p>
          {join.unreachable && (
            <p className="warn">Phones can't open "localhost". Open this page using this computer's network address instead.</p>
          )}
          {/* How tall a tower must grow to win. It can only be set here, before the game starts. */}
          <div className="length-pick" role="group" aria-label="Game length: steps to win">
            <span className="label">Steps to win</span>
            <div className="length-options">
              {GAME_LENGTHS.map((steps) => (
                <button
                  key={steps}
                  className={cx('btn', 'length-option', steps === trackLength && 'btn-primary')}
                  aria-pressed={steps === trackLength}
                  title={steps < 16 ? 'A shorter game' : steps > 16 ? 'A longer game' : 'The usual game'}
                  onClick={(event) => {
                    letGo(event);
                    socket.emit('setGameLength', steps);
                  }}
                >
                  {steps}
                </button>
              ))}
            </div>
          </div>
          <button
            className={cx('btn', 'btn-primary', 'btn-start', view.canStart && 'is-ready')}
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
            {/* One line, so the game length above has room. (The turn order is picked at random: the README says so.) */}
            {count < minPlayers ? `At least ${minPlayers} are needed.` : 'Start here or on any phone.'}
          </p>
        </div>
      </div>

      {/* The rules in three pictures, for anyone new. */}
      <ul className="how-to">
        <li>
          <span className="how-blocks" aria-hidden="true">
            {DIFFICULTIES.map((difficulty, index) => (
              <BlockView key={difficulty} block={{ category: SAMPLE_BLOCKS[index], difficulty, size: stepsFor[difficulty] }} />
            ))}
          </span>
          <span className="how-text">
            <strong>Stack blocks</strong>
            Right answers win blocks. Harder questions win bigger ones.
          </span>
        </li>
        <li>
          <span className="how-icon" aria-hidden="true">
            <Icon name="laurel" />
          </span>
          <span className="how-text">
            <strong>Reach the top</strong>
            The first tower to the gold line, {trackLength} steps up, wins.
          </span>
        </li>
        {/* With challenges switched off (0 in the settings), the card is left out. */}
        {challengesPerGame > 0 && (
          <li>
            <span className="how-icon" aria-hidden="true">
              <Icon name="swords" />
            </span>
            <span className="how-text">
              <strong>
                {challengesPerGame} {challengesPerGame === 1 ? 'challenge' : 'challenges'} each
              </strong>
              Skip the wheel to win a block from a taller tower.
            </span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** A block drawn large on the stage, with what it is underneath. */
function StageBlock({ block, note }: { block: BlockShape; note?: string }) {
  return (
    <div className="stage-block">
      {note && <p className="stage-block-note">{note}</p>}
      <BlockView block={block} />
      <p className="stage-block-name">
        <CategoryName category={block.category} />
      </p>
      <p className={`stage-block-size d-${block.difficulty}`}>
        {difficultyLabel(block.difficulty)} · {stepsLabel(block.size)}
      </p>
    </div>
  );
}

/** One side of a challenge: a player's token, their name, and what they are doing. */
function Fighter({ view, player, role }: { view: HostView; player: PlayerInfo | undefined; role: string }) {
  const marks = initials(view.players.map((each) => each.name));
  const index = view.players.findIndex((each) => each.id === player?.id);
  return (
    <div className="fighter" style={playerStyle(player?.color)}>
      <Avatar player={player} mark={marks[index] ?? '?'} />
      <strong className="fighter-name">{player?.name ?? 'Someone'}</strong>
      <span className="fighter-role">{role}</span>
    </div>
  );
}

/** The stage during a game. */
function Stage({ view, clockOffset }: { view: HostView; clockOffset: number }) {
  const turn = view.turn;
  const { trackLength, stepsFor } = view.rules;

  if (view.phase === 'finished') {
    const winner = findPlayer(view, view.winnerId);
    const marks = initials(view.players.map((each) => each.name));
    return (
      <Fragment key="finished">
        <Confetti mode="rain" count={110} />
        <div className="stage stage-finished">
          {/* The winner's token, crowned with laurel. */}
          <Laurels player={winner} mark={marks[view.players.findIndex((each) => each.id === winner?.id)] ?? '?'} className="trophy" />
          <h1>
            <Name player={winner} /> <span className="gold-text">wins!</span>
          </h1>
          <p className="hint">The first tower to reach the top.</p>
          <button className="btn btn-primary btn-start is-ready" onClick={() => socket.emit('backToLobby')}>
            New game
          </button>
          <p className="lobby-note">Everyone stays joined for the next game.</p>
        </div>
      </Fragment>
    );
  }
  if (!turn) return null;

  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const challenge = turn.challenge;
  const target = findPlayer(view, challenge?.targetId);
  /** The block a right answer wins this turn. */
  const prize: BlockShape | null = challenge
    ? challenge.block
    : turn.category && turn.difficulty
      ? { category: turn.category, difficulty: turn.difficulty, size: stepsFor[turn.difficulty] }
      : null;

  switch (view.phase) {
    case 'spin':
    case 'spinning':
      return <WheelStage key={turn.number} view={view} clockOffset={clockOffset} />;

    case 'choose':
      return (
        <div key="choose" className="stage stage-choice">
          <h1>
            <WedgeName wedge={PLAYERS_CHOICE} />!
          </h1>
          <p className="hint">
            <Name player={player} /> is picking the category on their phone.
          </p>
          <CategoryBoard options={turn.options} />
        </div>
      );

    case 'vote': {
      const vote = turn.vote;
      return (
        <div key="vote" className="stage stage-choice">
          <h1>
            <WedgeName wedge={FAMILYS_CHOICE} />!
          </h1>
          <p className="hint">
            Everyone but <Name player={player} /> votes on their phone. Most votes wins; a tie is settled at random.
          </p>
          {vote && (
            <div className="vote-status">
              <Clock deadline={vote.deadline} clockOffset={clockOffset} totalSeconds={view.rules.voteSeconds} className="clock-vote" />
              <div className="voters">
                {vote.voterIds.map((id) => {
                  const voter = findPlayer(view, id);
                  const voted = vote.votedIds.includes(id);
                  return (
                    <span key={id} className={cx('voter', voted && 'has-voted')} style={playerStyle(voter?.color)}>
                      {voter?.name ?? 'Someone'}
                      {voted && <Icon name="check" />}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
          <CategoryBoard options={turn.options} />
        </div>
      );
    }

    case 'difficulty':
      return (
        <div key="difficulty" className="stage stage-difficulty">
          {turn.category && (
            <div className="category" style={categoryStyle(turn.category)}>
              <CategoryName category={turn.category} />
            </div>
          )}
          <ChoiceNote view={view} turn={turn} />
          <h1>
            <Name player={player} />, pick your block
          </h1>
          {turn.category && (
            <div className="difficulty-options">
              {DIFFICULTIES.map((difficulty) => (
                <DifficultyOption
                  key={difficulty}
                  category={turn.category!}
                  difficulty={difficulty}
                  size={stepsFor[difficulty]}
                  landing={(player?.step ?? 0) + stepsFor[difficulty]}
                  trackLength={trackLength}
                />
              ))}
            </div>
          )}
          <p className="hint">
            Choose on your phone. <Name player={reader} /> will read the question.
          </p>
        </div>
      );

    case 'answer':
    case 'ruling': {
      const timeUp = view.phase === 'ruling';
      const clock = timeUp ? (
        <div className="big-icon time-up-icon" aria-hidden="true">
          <Icon name="hourglass" />
        </div>
      ) : null;

      if (challenge) {
        return (
          <Fragment key="challenge">
            <ChallengeSplash />
            <div className={cx('stage', 'stage-challenge', timeUp && 'is-time-up')}>
              <p className="challenge-banner">
                <Icon name="swords" /> Challenge!
              </p>
              <div className="versus">
                <Fighter view={view} player={player} role="challenges" />
                <StageBlock block={challenge.block} />
                <Fighter view={view} player={target} role="defends" />
              </div>
              <div className="challenge-clock">
                {clock ?? (
                  <Clock
                    deadline={turn.deadline}
                    clockOffset={clockOffset}
                    totalSeconds={view.rules.answerSeconds}
                    className="clock-side"
                  />
                )}
                <div className="challenge-words">
                  <p className="callout">
                    {timeUp ? (
                      "Time's up!"
                    ) : (
                      <>
                        <Name player={player} />, answer out loud!
                      </>
                    )}
                  </p>
                  <p className="hint">
                    {timeUp ? (
                      <>
                        Waiting for <Name player={reader} /> to make the call.
                      </>
                    ) : (
                      <>
                        <Name player={reader} /> reads. Get it right and the block is yours.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </Fragment>
        );
      }

      return (
        <div key="answer" className={cx('stage', 'stage-answer', timeUp && 'is-time-up')}>
          <div className="answer-row">
            {prize && <StageBlock block={prize} note="Playing for" />}
            {clock ?? (
              <Clock
                deadline={turn.deadline}
                clockOffset={clockOffset}
                totalSeconds={view.rules.answerSeconds}
                className="clock-tv"
              />
            )}
          </div>
          <p className="callout">
            {timeUp ? (
              "Time's up!"
            ) : (
              <>
                <Name player={player} />, answer out loud!
              </>
            )}
          </p>
          <p className="hint">
            {timeUp ? (
              <>
                Waiting for <Name player={reader} /> to make the call.
              </>
            ) : (
              <>
                <Name player={reader} /> is reading the question.
              </>
            )}
          </p>
        </div>
      );
    }

    case 'reveal': {
      const correct = turn.result === 'correct';
      const from = turn.fromStep ?? 0;
      const to = turn.toStep ?? from;
      const won = turn.block;
      const topped = correct && to >= trackLength;
      let outcome: ReactNode;
      if (challenge) {
        outcome = correct ? (
          <>
            <Name player={player} /> takes <Name player={target} />
            's {challenge.block.category} block{topped ? ' and reaches the top!' : '!'}
          </>
        ) : (
          <>
            <Name player={target} /> keeps the {challenge.block.category} block.
          </>
        );
      } else if (correct && won) {
        outcome = topped ? (
          <>
            <Name player={player} /> stacks {aBlock(won.difficulty)} and reaches the top!
          </>
        ) : (
          <>
            <Name player={player} /> stacks {aBlock(won.difficulty)}: up to {to}.
          </>
        );
      } else {
        outcome = (
          <>
            No block this time. <Name player={player} />
            's tower stays at {from}.
          </>
        );
      }
      return (
        <Fragment key="reveal">
          {correct && <Confetti mode="burst" count={80} />}
          <div className={cx('stage', 'stage-reveal', correct ? 'is-correct' : 'is-wrong')}>
            <h1 className="verdict">{correct ? 'Correct!' : 'Not quite'}</h1>
            <div className="answer-card">
              <span className="label">The answer</span>
              <strong>{turn.answer}</strong>
            </div>
            <div className="outcome">
              {correct && won && <BlockView block={won} />}
              <p className="hint">{outcome}</p>
            </div>
          </div>
        </Fragment>
      );
    }

    default:
      return null;
  }
}

/** "an Easy block", "a Medium block", "a Hard block". */
function aBlock(difficulty: Difficulty): string {
  return `${difficulty === 'easy' ? 'an' : 'a'} ${difficultyLabel(difficulty)} block`;
}

/** One of the three blocks on offer when the player picks how hard. */
function DifficultyOption(props: { category: Category; difficulty: Difficulty; size: number; landing: number; trackLength: number }) {
  const { category, difficulty, size, landing, trackLength } = props;
  return (
    <div className={`difficulty-option d-${difficulty}`}>
      <BlockView block={{ category, difficulty, size }} />
      <strong>{difficultyLabel(difficulty)}</strong>
      <span>{stepsLabel(size)}</span>
      <small>{landing >= trackLength ? 'to the top!' : `up to ${landing}`}</small>
    </div>
  );
}

/** The burst of "Challenge!" that opens a challenge. It fades by itself to show who is playing for what. */
function ChallengeSplash() {
  return (
    <div className="challenge-splash" aria-hidden="true">
      <Icon name="swords" className="challenge-splash-icon" />
      <span className="challenge-splash-word">Challenge!</span>
    </div>
  );
}

/** The wheel on the stage: waiting for a flick, spinning, then where it landed. */
function WheelStage({ view, clockOffset }: { view: HostView; clockOffset: number }) {
  const turn = view.turn!;
  const player = findPlayer(view, turn.playerId);
  const reader = findPlayer(view, turn.readerId);
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const spin = turn.spin;
  const landed = spin !== null && stoppedAt === spin.startedAt;
  const wedge = spin ? WHEEL[spin.wedge] : null;
  const mayChallenge =
    player !== undefined && player.challengesLeft > 0 && view.players.some((other) => canChallenge(player, other));

  let side: ReactNode;
  if (!spin) {
    side = (
      <>
        <h1>
          <Name player={player} />
          's turn
        </h1>
        <p className="callout">Flick the wheel on your phone!</p>
        {mayChallenge && player && (
          <p className="challenge-hint">
            <Icon name="swords" />
            <span>or challenge</span>
            <Pips left={player.challengesLeft} total={view.rules.challengesPerGame} />
          </p>
        )}
        <p className="hint">
          <Name player={reader} /> will read the question.
        </p>
      </>
    );
  } else if (!landed || !wedge) {
    side = (
      <>
        <h1>
          <Name player={player} /> spins…
        </h1>
        <p className="hint">Where will it land?</p>
      </>
    );
  } else {
    side = (
      <>
        <p className="kicker">The wheel says</p>
        <div className={cx('category', 'landed-category', !isCategory(wedge) && 'is-choice')} style={wedgeStyle(wedge)}>
          <WedgeName wedge={wedge} />
        </div>
        <p className="hint">
          {wedge === PLAYERS_CHOICE ? (
            <>
              <Name player={player} /> picks the category!
            </>
          ) : wedge === FAMILYS_CHOICE ? (
            <>Everyone else votes on the category!</>
          ) : (
            <>
              Next, <Name player={player} /> picks a block.
            </>
          )}
        </p>
      </>
    );
  }

  return (
    <div className="stage stage-wheel">
      <Wheel
        spin={spin}
        clockOffset={clockOffset}
        landedWedge={landed ? spin.wedge : null}
        onStop={setStoppedAt}
        onClicks={playWheelClicks}
        idle
        className="wheel-tv"
      />
      <div className="wheel-side">{side}</div>
    </div>
  );
}

/** A category's colors for its badge. The two choice wedges keep the gold look. */
function wedgeStyle(wedge: Wedge): CSSProperties | undefined {
  return isCategory(wedge) ? categoryStyle(wedge) : undefined;
}

/** Every category for a choice, with the ones on offer lit up. */
function CategoryBoard({ options }: { options: Category[] }) {
  return (
    <div className="category-board">
      {CATEGORIES.map((category) => {
        const offered = options.includes(category);
        return (
          <div
            key={category}
            className={cx('category-chip', !offered && 'is-out')}
            // The number of letters lets the style shrink the longest name until it fits its tile.
            style={{ ...categoryStyle(category), '--letters': category.length } as CSSProperties}
          >
            <span className="category-icon" aria-hidden="true">
              <Icon name={CATEGORY_ICONS[category]} />
            </span>
            <span>{category}</span>
            {!offered && <small>last turn</small>}
          </div>
        );
      })}
    </div>
  );
}

/** Who picked the category, when it wasn't the wheel. */
function ChoiceNote({ view, turn }: { view: HostView; turn: TurnInfo }) {
  if (turn.wedge === PLAYERS_CHOICE) {
    return (
      <p className="choice-note">
        <WedgeName wedge={PLAYERS_CHOICE} />: <Name player={findPlayer(view, turn.playerId)} /> picked it
      </p>
    );
  }
  const tally = turn.vote?.tally;
  if (turn.wedge !== FAMILYS_CHOICE || !tally) return null;
  const total = Object.values(tally).reduce((sum, votes) => sum + (votes ?? 0), 0);
  const votes = turn.category ? (tally[turn.category] ?? 0) : 0;
  return (
    <p className="choice-note">
      <WedgeName wedge={FAMILYS_CHOICE} />:{' '}
      {total === 0
        ? 'nobody voted, so it was drawn at random'
        : turn.vote?.random
          ? 'a tie, settled at random'
          : `${votes} of ${total} ${total === 1 ? 'vote' : 'votes'}`}
    </p>
  );
}
