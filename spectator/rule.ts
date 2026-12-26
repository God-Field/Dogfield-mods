interface Seat { dead?: boolean; team?: number }

/** Whether a player can watch another one. The server decides with it who gets which cards, and pages who can be pressed. */
export const canWatch = (viewer: Seat, other: Seat, { deadPlayers, teammatesOnly }: Record<string, unknown>): boolean =>
  !!viewer.dead && !!deadPlayers && (!teammatesOnly || !viewer.team || viewer.team === other.team);
