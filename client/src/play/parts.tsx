// Small pieces the phone screens share.

import type { ReactNode } from 'react';
import { difficultyLabel } from '../../../shared/config';
import type { Block, PhoneView, PublicView } from '../../../shared/types';
import { Avatar, BlockView, cx, initials } from '../ui';
import { Standings } from './Standings';

/** What it takes to draw a block: a question's category and difficulty are enough, before any block exists. */
export type BlockLike = Pick<Block, 'category' | 'difficulty' | 'size'> & Partial<Pick<Block, 'wonFrom'>>;

/** A player's round token, with the letters that tell them apart from the other players. */
export function PlayerAvatar({ view, id, className }: { view: PublicView; id: string | null | undefined; className?: string }) {
  const index = view.players.findIndex((player) => player.id === id);
  const marks = initials(view.players.map((player) => player.name));
  return <Avatar player={view.players[index]} mark={marks[index] ?? '?'} className={className} />;
}

/**
 * The block this turn's question is played for: the one at stake in a challenge, or the new block
 * a right answer would add. Null until the category and difficulty are settled.
 */
export function blockAtStake(view: PublicView): BlockLike | null {
  const turn = view.turn;
  if (!turn) return null;
  if (turn.challenge) return turn.challenge.block;
  if (!turn.category || !turn.difficulty) return null;
  return { category: turn.category, difficulty: turn.difficulty, size: view.rules.stepsFor[turn.difficulty] };
}

/** How a block is named in a sentence: "a Hard Science" or "an Easy History". */
export function blockPhrase(block: BlockLike): string {
  const label = difficultyLabel(block.difficulty);
  return `${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label} ${block.category}`;
}

/** A block drawn big, with its difficulty and how much taller it makes a tower underneath. */
export function StakeBlock({ block, note, className }: { block: BlockLike; note?: ReactNode; className?: string }) {
  return (
    <div className={cx('stake', className)}>
      <BlockView block={block} label />
      <p className="stake-note">
        {note ?? (
          <>
            {difficultyLabel(block.difficulty)} · +{block.size}
          </>
        )}
      </p>
    </div>
  );
}

/**
 * A screen where this phone only watches: the news in the middle and everyone's towers underneath,
 * so the phone is always worth a glance.
 */
export function Watching({ view, className, children }: { view: PhoneView; className?: string; children: ReactNode }) {
  return (
    <div className={cx('watching', className)}>
      <div className="center-stack watching-main">{children}</div>
      <Standings view={view} />
    </div>
  );
}
