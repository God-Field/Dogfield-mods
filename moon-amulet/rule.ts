/** The dead can come back, but not those who left the room. */
export const canReturn = ({ dead, isBot, userId }: { dead?: boolean; isBot?: boolean; userId?: string | null }): boolean =>
  !!dead && !(isBot && userId);
