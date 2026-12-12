// Choosing a block to challenge for. Instead of spinning, the player who is up picks one block
// from a taller tower and confirms. A right answer to a question in that block's category and
// difficulty moves the block to the top of their own tower.

import { useEffect, useState, type CSSProperties } from 'react';
import { canChallenge, difficultyLabel } from '../../../shared/config';
import type { Block, PhoneView, PlayerInfo } from '../../../shared/types';
import { Icon } from '../icons';
import { socket } from '../socket';
import { BlockView, CATEGORY_ICONS, categoryStyle, cx, findPlayer, marbleStyle, Name, Pips } from '../ui';
import { keepScreenAwake } from '../wakeLock';
import { blockPhrase, PlayerAvatar } from './parts';

export function ChallengePicker({ view, onBack }: { view: PhoneView; onBack: () => void }) {
  const me = findPlayer(view, view.me?.id);
  /** The block the player tapped: its id, and the id of the player whose tower it is in. */
  const [choice, setChoice] = useState<{ targetId: string; blockId: string } | null>(null);
  const [sent, setSent] = useState(false);

  // If nothing happened after the tap (a lost message), let the player tap again.
  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => setSent(false), 4000);
    return () => window.clearTimeout(timer);
  }, [sent]);

  if (!me) return null;
  const { trackLength, challengesPerGame } = view.rules;

  // The tallest tower comes first: the leader is the one most players are after.
  const targets = view.players.filter((player) => canChallenge(me, player)).sort((a, b) => b.step - a.step);
  // Find the tapped block again in the latest view: a tower can change while this screen is open
  // (its player may leave the game), and a block that is gone can't be challenged for.
  const target = targets.find((player) => player.id === choice?.targetId);
  const block = target?.blocks.find((candidate) => candidate.id === choice?.blockId);

  if (target && block) {
    return (
      <ConfirmChallenge
        view={view}
        me={me}
        target={target}
        block={block}
        sent={sent}
        onConfirm={() => {
          keepScreenAwake();
          setSent(true);
          socket.emit('challenge', { targetId: target.id, blockId: block.id });
        }}
        onBack={() => setChoice(null)}
      />
    );
  }

  return (
    <div className="challenge">
      <div className="challenge-head">
        <button className="btn back-button" onClick={onBack}>
          <Icon name="back" /> Back
        </button>
        <h2>
          <Icon name="swords" /> Challenge
        </h2>
        <Pips left={me.challengesLeft} total={challengesPerGame} />
      </div>
      <p className="challenge-how">
        Pick a block from a taller tower. Answer a question in its category and difficulty, and the block is yours.
      </p>
      {choice && <p className="challenge-gone">That block is no longer there. Pick another one.</p>}
      {targets.length === 0 && <p className="challenge-empty plate">No taller tower to challenge right now.</p>}

      {targets.map((player) => (
        <section key={player.id} className="target plate" aria-label={`${player.name}'s tower`}>
          <div className="target-head">
            <PlayerAvatar view={view} id={player.id} />
            <strong className="target-name">
              <Name player={player} />
            </strong>
            <span className="target-height" aria-label={`${player.step} of ${trackLength} tall`}>
              <b>{player.step}</b> / {trackLength}
            </span>
          </div>
          {/* The top of the tower first, as it stands. */}
          <div className="target-tower">
            {[...player.blocks].reverse().map((candidate) => (
              <button
                key={candidate.id}
                className={cx('block', 'challenge-block', `d-${candidate.difficulty}`)}
                data-block-id={candidate.id}
                style={{ ...categoryStyle(candidate.category), ...marbleStyle(candidate.id), '--size': candidate.size } as CSSProperties}
                onClick={() => {
                  keepScreenAwake();
                  setChoice({ targetId: player.id, blockId: candidate.id });
                }}
              >
                <span className="block-icon">
                  <Icon name={CATEGORY_ICONS[candidate.category]} />
                </span>
                <span className="block-label">{candidate.category}</span>
                <span className="block-worth">
                  {difficultyLabel(candidate.difficulty)} · +{candidate.size}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The second step: the chosen block drawn big, what is at stake, and the button that starts the challenge. */
function ConfirmChallenge(props: {
  view: PhoneView;
  me: PlayerInfo;
  target: PlayerInfo;
  block: Block;
  /** True for a few seconds after the tap, while the server is answering. */
  sent: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const { view, me, target, block, sent } = props;
  const phrase = blockPhrase(block);
  return (
    <div className="center-stack challenge-confirm">
      <p className="challenge-title">
        <Icon name="swords" /> Challenge
      </p>
      <div className="stake">
        <BlockView block={block} label />
      </div>
      <h1>
        Challenge <Name player={target} /> for this block?
      </h1>
      <div className="challenge-terms plate">
        <p>{phrase.charAt(0).toUpperCase() + phrase.slice(1)} question.</p>
        <p>
          <b className="is-right">Right:</b> your tower +{block.size}, {target.name}'s −{block.size}.
        </p>
        <p>
          <b className="is-wrong">Wrong:</b> your turn ends.
        </p>
      </div>
      <p className="challenge-cost">
        <Pips left={me.challengesLeft} total={view.rules.challengesPerGame} />
        <span>
          {view.rules.challengesPerGame === 1
            ? 'This uses your one challenge for this game.'
            : me.challengesLeft === 1
              ? 'This uses your last challenge.'
              : `This uses 1 of your ${me.challengesLeft} challenges.`}
        </span>
      </p>
      <button className="btn btn-duel btn-big" disabled={sent} onClick={props.onConfirm}>
        Challenge!
      </button>
      <button className="btn btn-big btn-quiet" disabled={sent} onClick={props.onBack}>
        Back
      </button>
    </div>
  );
}
