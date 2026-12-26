import { Button, Fit, after, closeDialog, effect, modTools, openDialog, room, signal, state, useSignal, type ClientMod } from '#modern/mods/api.ts';
import { ItemBubble } from '#modern/cards/Bubble.tsx';
import { itemImage } from '#modern/design/artwork.ts';
import { allCategories, itemGroups, type ItemDefinition } from '#modern/platform.ts';
import { ModsButton } from '#modern/rooms/Mods.tsx';
import { cardKey } from '#src/domain/mod-content.ts';
import { useEffect } from 'preact/hooks';

const mod = modTools('starting-cards');

/** The keys of the chosen cards, which the server keeps. */
const chosen = signal<readonly string[]>([]);
const most = () => Math.min(mod.settings.cards, state.rules.maxItems);
/** The cards that this room deals, in the order of the Bible. */
const choices = () => allCategories.map((category) => itemGroups(category, 'desktop')
  .map(({ items }) => items.filter(({ giftRate }) => giftRate > 0)).filter((items) => items.length > 0)).filter((groups) => groups.length > 0);
const chosenHere = () => {
  const cards = new Map(choices().flat(2).map((card) => [cardKey(card), card]));
  return chosen.value.flatMap((key) => cards.get(key) ?? []).slice(0, most());
};

const Card = ({ card, press, disabled, show }: { card: ItemDefinition; press: () => void; disabled?: boolean; show: (card: ItemDefinition) => void }) => (
  <Button class="picker-card" aria-label={card.name} disabled={disabled} onMouseOver={() => show(card)} action={() => { show(card); press(); }}>
    <img src={itemImage(card)} alt="" draggable={false} />
  </Button>
);

const Picker = () => {
  const hand = useSignal(chosenHere()), shown = useSignal<ItemDefinition | null>(null);
  const isFull = hand.value.length >= most(), show = (card: ItemDefinition) => { shown.value = card; };
  // Somebody else may start the battle meanwhile.
  useEffect(() => effect(() => { if (room.value?.battle.value) closeDialog(); }), []);
  const save = async (event: Event) => {
    event.preventDefault();
    const cards = hand.value.map(cardKey);
    await mod.query('choose', cards);
    chosen.value = cards;
    closeDialog();
  };
  return (
    <section class="mod-settings card-picker" role="dialog" aria-label={mod.text('title')}><form onSubmit={save}>
      <h2>{mod.text('title')}</h2>
      <div class="picker-top">
        <div class="picker-shown">{shown.value && <ItemBubble item={shown.value} />}</div>
        <b class="picker-count">{hand.value.length} / {most()}</b>
        <Button class="picker-clear" disabled={hand.value.length === 0} action={() => { hand.value = []; }}><Fit>{mod.text('clear')}</Fit></Button>
      </div>
      <div class="picker-hand">
        {hand.value.map((card, index) => <Card key={index} card={card} show={show} press={() => { hand.value = hand.value.filter((_, other) => other !== index); }} />)}
      </div>
      <div class="mod-list">
        {choices().map((groups) => <div key={groups[0][0].id} class="picker-category">
          {groups.flat().map((card) => <Card key={card.id} card={card} show={show} disabled={isFull} press={() => { hand.value = [...hand.value, card]; }} />)}
        </div>)}
      </div>
      <Button type="submit" class="mod-settings-update"><Fit>{state.translations.getHomeText('update')}</Fit></Button>
    </form></section>
  );
};

const CardsButton = () => {
  useEffect(() => { void mod.playerData().then(({ cards = [] }) => { chosen.value = cards; }); }, []);
  return (
    <Button class="mods-button cards-button framed" action={() => openDialog({ label: mod.text('title'), keepUnderBible: true, content: () => <Picker /> })}>
      <Fit>{mod.text('button', { count: chosenHere().length })}</Fit>
    </Button>
  );
};

export default { views: [after(ModsButton, CardsButton)] } satisfies ClientMod;
