import type { ItemDefinition } from '#src/domain/models.ts';
import { engine } from '#server/engine.ts';
import { areTeammates } from '#server/battle/targets.ts';
import type { ServerMod } from '#server/mods.ts';
import type { Attack, Command, Player, Slot } from '#server/types.ts';
import { cards, patches } from './cards.ts';

const ID = 'flash-2013', GUARDIAN_HP = 20, HAND = 16, USED_MIRACLES = 6, PESTLE_IN_MORTAR = 10, MAX_ATK = 9999;
const diseases = ['cold', 'fever', 'hell', 'heaven'];
export const rules = {
  initialItems: 10, maxPlayers: 9, tiebreakValues: [], broomItems: 1, soapMiracles: 1,
  guardianActionPercent: 30, guardianLeavePercent: 0,
  // The limits of a hand are below. This only leaves room for both kinds of cards.
  maxItems: 99,
};
export const cardsOfMode = [`${ID}/*`, 'phenomena/*'];

interface State {
  /** The HP of guardians, by the ID of their player. */
  hp: Record<number, number>;
  /** Turns that a player has been ill, which make it likelier to get worse. */
  ill: Record<number, number>;
  /** Who still has a turn in this round. */
  waiting: number[];
}

const newCards = ({ items }: Player): Slot[] => items.filter(({ used }) => !used);
const dealtCards = (player: Player): Slot[] => newCards(player).filter(({ modelId }) => modelId > 0);
const isFull = (player: Player): boolean => dealtCards(player).length >= HAND;

export default {
  cards,
  patches,
  modes: {
    [`${ID}-training`]: { name: 'Flash: Training', text: 'The old rules vs Computers', base: 'training', cards: cardsOfMode, rules },
    [ID]: { name: 'Flash: Private Free Fight', text: 'The old rules vs Friends', base: 'private', cards: cardsOfMode, rules },
  },
  queries: {
    /** For players who reload the page. The rest comes with events. */
    state: ({ rooms, data }) => new Map(rooms.store.roomDocuments()).get(String(data))?.game?.mods?.[ID] as State | undefined,
  },
  extendBattle: (Base) => class extends Base {
    /** What clients have to hear once the event is over that they know the change from. */
    private news: (() => void)[] = [];

    get state(): State { return ((this.game.mods ??= {})[ID] ??= { hp: {}, ill: {}, waiting: [] }) as State; }
    private share(): void {
      const { hp, waiting } = this.state;
      this.emit(`${ID}:state`, { state: { hp, waiting } });
    }

    // Every round has a new order, and nobody knows it.

    override onStart(): void {
      super.onStart();
      this.startRound(this.alive.slice(1).map(({ id }) => id));
    }
    private startRound(order: number[]): void {
      (this.game.secrets ??= {})[ID] = order;
      this.state.waiting = [...order].sort((a, b) => a - b);
      this.share();
    }
    override nextTurnPlayer(): Player {
      const isAlive = (id: number) => this.alive.some((player) => player.id === id);
      const order = (this.game.secrets?.[ID] as number[] | undefined ?? []).filter(isAlive);
      const [next, ...rest] = order.length ? order : this.random.shuffle('flashOrder', this.alive.map(({ id }) => id));
      this.startRound(rest);
      return this.findPlayer(next) ?? super.nextTurnPlayer();
    }

    // Guardians lose HP in the place of their player.

    /** Returns how much the player loses. */
    private hurtGuardian(player: Player, amount: number): number {
      const { hp } = this.state, left = (hp[player.id] ?? GUARDIAN_HP) - amount;
      if (left > 0) hp[player.id] = left;
      else this.dropGuardian(player);
      return Math.max(0, -left);
    }
    private dropGuardian(player: Player): void {
      delete player.guardian;
      delete this.state.hp[player.id];
    }
    private setGuardian(player: Player): void {
      player.guardian = this.random.pick('guardian', this.guardianPool());
      this.state.hp[player.id] = GUARDIAN_HP;
    }
    private tellDamage(player: Player, damage: number, lostHp: number): void {
      this.forPlayer(player, () => this.emit(`${ID}:damage`, { playerId: player.id, damage, lostHp }));
      if (!player.guardian) this.emit('removeGuardian', { playerId: player.id });
      this.share();
    }
    override applyDamage(player: Player, amount: number, includePlayerId?: boolean, isDark?: boolean): void {
      const { guardian } = player;
      if (!guardian) return super.applyDamage(player, amount, includePlayerId, isDark);
      if (isDark) {
        // Darkness kills both.
        delete player.guardian;
        super.applyDamage(player, amount, includePlayerId, isDark);
        player.guardian = guardian;
        return;
      }
      const lost = this.hurtGuardian(player, amount);
      if (lost) this.applyStatChange(player, 'hp', -lost);
      this.tellDamage(player, amount, lost);
    }
    /** Debts of MP and money are HP too. */
    override applyStatChange(...[player, stat, amount]: Parameters<InstanceType<typeof Base>['applyStatChange']>): void {
      const { hp, mp, cp, guardian } = player, debt = -amount - (stat === 'hp' ? 0 : stat === 'mp' ? mp : mp + cp);
      super.applyStatChange(player, stat, amount);
      if (!guardian || debt <= 0) return;
      const shown = player.hp, lost = this.hurtGuardian(player, debt);
      player.hp = Math.max(0, hp - lost);
      this.news.push(() => this.tellDamage(player, 0, shown - player.hp));
    }
    override checkGuardianLeave(player: Player): void {
      if (!player.guardian || player.hp > 0) return;
      this.dropGuardian(player);
      this.emit('removeGuardian', { playerId: player.id });
      this.share();
    }
    override completeAttack(): void {
      for (const tell of this.news.splice(0)) tell();
      super.completeAttack();
    }
    override selectGuardianAction(player: Player): ItemDefinition[] | null {
      if (player.guardian !== 'earth') return super.selectGuardianAction(player);
      const gift = this.pickGift(player, false);
      return gift && [this.getCatalogItem('Drop', ({ category, ability }) => category === engine.CategoryGuardians && ability === 'addItem'), gift];
    }

    // Illness gets likelier to worsen with every turn.

    protected override applyTurnDisease(player: Player): void {
      const { ill } = this.state, usual = this.rules, turns = ill[player.id] ?? 0;
      Object.assign(this, { rules: { ...usual, diseaseWorsenPercent: turns } });
      super.applyTurnDisease(player);
      Object.assign(this, { rules: usual });
      if (this.isIll(player)) ill[player.id] = turns + 1;
    }
    private isIll({ curses }: Player): boolean { return !!curses?.some((curse) => diseases.includes(curse)); }
    override removeCurses(player: Player, removeAll: boolean): void {
      super.removeCurses(player, removeAll);
      if (!this.isIll(player)) delete this.state.ill[player.id];
    }
    override applyDisease(player: Player, curse: string | null, natural?: boolean): string | null {
      // The last stage kills, whatever the guardian does.
      if (player.guardian && player.curses?.includes('heaven')) {
        this.dropGuardian(player);
        this.emit('removeGuardian', { playerId: player.id });
      }
      return super.applyDisease(player, curse, natural);
    }

    // A hand holds 16 cards and 6 used miracles. What is too much is lost.

    override refillConsumedSlots(actingPlayer: Player): void {
      for (const player of this.alive) {
        const cards = newCards(player), dealt = dealtCards(player), used = player.items.filter((slot) => slot.used);
        // The last ones came last.
        const lost = new Set([...dealt.slice(HAND), ...used.slice(0, -USED_MIRACLES), ...cards.filter(({ modelId }) => !modelId).slice(Math.max(0, HAND - dealt.length))]);
        if (!lost.size) continue;
        player.items = player.items.filter((slot) => !lost.has(slot));
        this.syncPlayer(player);
      }
      super.refillConsumedSlots(actingPlayer);
    }
    override trySelectCommandItems(player: Player, command: Command, defense: boolean) {
      const { itemIds = [] } = command, isDiscard = itemIds[0] === 0;
      if (!defense && (itemIds.length ? isDiscard && player.items.some(({ id, used }) => used && itemIds.includes(id)) : isFull(player))) return null;
      return super.trySelectCommandItems(player, command, defense);
    }
    override botCommand() {
      const player = this.findPlayer(this.expectedCommandPlayerId);
      try {
        return super.botCommand();
      } catch (error) {
        if (!player || !isFull(player)) throw error;
        return { player, command: { itemIds: [0, dealtCards(player)[0]!.id] } };
      }
    }

    // Cards

    /** Fog hides teammates too, so the chosen one may be another. */
    override resolvePlayCommand(player: Player, command: Command): void {
      const target = this.findPlayer(command.targetPlayerId ?? player.id);
      const isGuess = player.curses?.includes('fog') && target && areTeammates(player, target) && !target.dead;
      super.resolvePlayCommand(player, isGuess
        ? { ...command, targetPlayerId: this.random.pick('fogTarget', this.alive.filter((other) => areTeammates(player, other))).id } : command);
    }
    private isMortar({ modelId }: Slot): boolean { return modelId > 0 && this.getItemDefinition(modelId).ability === 'attractDanger'; }
    /** Nobody can discard the Mortar. */
    override takeSlots(player: Player, slots: Slot[], removePermanently?: boolean): void {
      const isDiscard = slots[0]?.id === 0, kept = isDiscard ? slots.filter((slot) => this.isMortar(slot)) : [];
      super.takeSlots(player, slots.filter((slot) => !kept.includes(slot)), removePermanently);
      if (kept.length) this.syncPlayer(player);
    }
    private strikeMortar(player: Player, item: Slot): void {
      const attack = this.currentAttack, damage = engine.calculateAttackDamage(this.attackDefinitions(attack), attack.atk ?? 0);
      this.emit('attractDanger', { playerId: player.id, item });
      super.takeSlots(player, [item], false);
      this.applyDamage(player, Math.min(MAX_ATK, PESTLE_IN_MORTAR * damage), false);
      this.completeAttack();
    }
    override resolveDangerHolder(): boolean {
      const mortars = this.alive.flatMap((player) => player.items.filter((slot) => this.isMortar(slot)).map((slot) => ({ player, slot })));
      if (!mortars.length) return false;
      const { player, slot } = this.random.pick('dangerItem', mortars);
      this.strikeMortar(player, slot);
      return true;
    }
    /** With Mirage the Pestle strikes every enemy, and all of them have to look after their own Mortar. */
    override resolveAttackTarget(): void {
      const attack = this.currentAttack, [card, ...added] = this.attackDefinitions(attack);
      if (card!.ability !== 'danger' || !added.some(({ ability }) => ability === 'attackEveryEnemy')) return super.resolveAttackTarget();
      const target = this.requirePlayer(attack.targetPlayerId), mortar = target.items.find((slot) => this.isMortar(slot));
      if (mortar && !target.dead) return this.strikeMortar(target, mortar);
      this.emit('setTargetPlayer', { playerId: target.id });
      if (target.dead) this.resolveDefenseCommand(target, {}, false);
    }
    override applyItemEffect(attacker: Player, target: Player, card: ItemDefinition, attack?: Partial<Attack>): boolean | void {
      switch (card.ability) {
        case 'setGuardian':
          this.setGuardian(target);
          this.emit('setGuardian', { guardian: target.guardian });
          return this.share();
        case 'setGuardianOfEverybody':
          for (const player of this.alive) this.setGuardian(player);
          this.emit('setGuardianOfEverybody', { guardians: this.alive.map(({ guardian }) => guardian!) });
          return this.share();
        case 'setHPOfEverybody':
          super.applyItemEffect(attacker, target, card, attack);
          for (const player of this.alive) if (player.guardian) {
            this.dropGuardian(player);
            this.syncPlayer(player);
          }
          return;
        case 'removeItems': {
          const { items } = target;
          target.items = items.filter((slot) => !this.isMortar(slot));
          super.applyItemEffect(attacker, target, card, attack);
          target.items = items.filter((slot) => this.isMortar(slot) || target.items.includes(slot));
          return;
        }
        case 'shuffleItemsOfEverybody': {
          const hands = this.alive.map(dealtCards), cards = this.random.shuffle('shuffleItems', hands.flat().map(({ modelId }) => modelId));
          for (const slot of hands.flat()) {
            slot.modelId = cards.pop()!;
            delete slot.fakeModelId;
          }
          for (const player of this.alive) this.syncPlayer(player);
          return;
        }
        default: return super.applyItemEffect(attacker, target, card, attack);
      }
    }
  },
} satisfies ServerMod;
