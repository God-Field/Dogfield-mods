/** What both the server and the interface know about a tournament. It is saved with the room where people sign up. */
export interface Match {
  /** Indexes of `entrants`. Null is not known yet, or nobody where the match already has a winner. */
  players: [number | null, number | null];
  wins: [number, number];
  games: number;
  /** The room of the last game. */
  roomId?: string;
  isPlaying?: boolean;
  /** When the next game may start, in milliseconds. */
  startsAt: number;
  /** Entrants who do not want to wait until then. */
  ready?: number[];
  winner?: 0 | 1;
}
export interface Cup {
  entrants: { name: string; userId?: string }[];
  /** The last one is the final. */
  rounds: Match[][];
}
/** What the room of a game knows. */
export interface GameOfCup { hub: string; round: number; match: number }

export const hasPeople = ({ entrants }: Cup, { players }: Match) => players.some((player) => player !== null && entrants[player].userId);
/** The semi-finals are played one after another, so that everybody can watch. Nobody waits for bots. */
export const waitsForAnother = (cup: Cup, round: readonly Match[], match: Match) => round.length === 2 && hasPeople(cup, match)
  && round.slice(0, round.indexOf(match)).some((other) => other.winner === undefined && hasPeople(cup, other));
export const currentRound = ({ rounds }: Cup) => rounds.find((round) => round.some(({ winner }) => winner === undefined));
/** The games that can begin, and only wait for their time. */
export function waitingIn(cup: Cup): Match[] {
  const round = currentRound(cup) ?? [];
  return round.filter((match) => match.winner === undefined && !match.isPlaying && !waitsForAnother(cup, round, match));
}
/** Nobody waits for bots. */
export const isReady = ({ entrants }: Cup, { ready }: Match, player: number) => !entrants[player].userId || !!ready?.includes(player);
export const championOf = ({ entrants, rounds }: Cup) => {
  const [{ players, winner }] = rounds.at(-1)!;
  return winner === undefined ? undefined : entrants[players[winner]!];
};

/** Contestants can still win. Whoever is out watches, like those who never played. Nobody has a side before or after the tournament. */
export function sideOf(cup: Cup | null | undefined, userId: string | null): 'contestants' | 'watchers' | null {
  if (!cup || !currentRound(cup)) return null;
  const isIn = cup.entrants.some((entrant, index) => entrant.userId === userId
    && !cup.rounds.flat().some(({ players, winner }) => winner !== undefined && players.includes(index) && players[winner] !== index));
  return isIn ? 'contestants' : 'watchers';
}

/** A match for every two players. When they do not fill the first round, some go on without playing. */
export function drawCup(entrants: Cup['entrants'], startsAt: number): Cup {
  let size = 1;
  while (size * 2 < entrants.length) size *= 2;
  const rounds: Match[][] = [];
  for (let count = size; count >= 1; count /= 2) {
    rounds.push(Array.from({ length: count }, () => ({ players: [null, null], wins: [0, 0], games: 0, startsAt })));
  }
  const cup = { entrants, rounds };
  rounds[0].forEach(({ players }, index) => { players[0] = index; players[1] = size + index < entrants.length ? size + index : null; });
  rounds[0].forEach((match, index) => { if (match.players[1] === null) win(cup, 0, index, 0); });
  return cup;
}

export function win({ rounds }: Cup, round: number, index: number, winner: 0 | 1): void {
  const match = rounds[round][index];
  match.winner = winner;
  const next = rounds[round + 1]?.[index >> 1];
  if (next) next.players[index % 2] = match.players[winner];
}
