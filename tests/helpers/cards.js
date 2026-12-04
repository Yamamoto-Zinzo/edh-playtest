// テスト用のカード。アプリ内の形（name / typeLine / oracleText / manaCost / cmc）で書く。
const card = (name, typeLine, manaCost, cmc, oracleText) => ({ name, typeLine, manaCost, cmc, oracleText });

module.exports = {
    card,
    forest: card('Forest', 'Basic Land — Forest', '', 0, '({T}: Add {G}.)'),
    island: card('Island', 'Basic Land — Island', '', 0, '({T}: Add {U}.)'),
    tapLand: card('Thornwood Falls', 'Land', '', 0, 'This land enters tapped.\nWhen this land enters, you gain 1 life.\n{T}: Add {G} or {U}.'),
    checkLand: card('Glacial Fortress', 'Land', '', 0, 'This land enters tapped unless you control a Plains or an Island.\n{T}: Add {W} or {U}.'),
    slowLand: card('Deathcap Glade', 'Land', '', 0, 'This land enters tapped unless you control two or more other lands.\n{T}: Add {B} or {G}.'),
    fastLand: card('Blackcleave Cliffs', 'Land', '', 0, 'This land enters tapped unless you control two or fewer other lands.\n{T}: Add {B} or {R}.'),
    bounceLand: card('Simic Growth Chamber', 'Land', '', 0, 'This land enters tapped.\nWhen this land enters, return a land you control to its owner\'s hand.\n{T}: Add {G}{U}.'),
    templeOfTheFalseGod: card('Temple of the False God', 'Land', '', 0, '{T}: Add {C}{C}. Activate only if you control five or more lands.'),
    evolvingWilds: card('Evolving Wilds', 'Land', '', 0, '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'),
    solRing: card('Sol Ring', 'Artifact', '{1}', 1, '{T}: Add {C}{C}.'),
    arcaneSignet: card('Arcane Signet', 'Artifact', '{2}', 2, '{T}: Add one mana of any color in your commander\'s color identity.'),
    llanowarElves: card('Llanowar Elves', 'Creature — Elf Druid', '{G}', 1, '{T}: Add {G}.'),
    rampantGrowth: card('Rampant Growth', 'Sorcery', '{1}{G}', 2, 'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.'),
    cultivate: card('Cultivate', 'Sorcery', '{2}{G}', 3, 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.'),
    threeVisits: card('Three Visits', 'Sorcery', '{1}{G}', 2, 'Search your library for a Forest card, put it onto the battlefield, then shuffle.'),
    harrow: card('Harrow', 'Instant', '{2}{G}', 3, 'As an additional cost to cast this spell, sacrifice a land.\nSearch your library for up to two basic land cards, put them onto the battlefield, then shuffle.'),
    exploration: card('Exploration', 'Enchantment', '{G}', 1, 'You may play an additional land on each of your turns.'),
    explore: card('Explore', 'Sorcery', '{1}{G}', 2, 'You may play an additional land this turn.\nDraw a card.'),
    manaFlare: card('Mana Flare', 'Enchantment', '{2}{R}', 3, 'Whenever a player taps a land for mana, that player adds one mana of any type that land produced.'),
    // 検証用にコストを 0 にしたミラーリの目覚め（初手から唱えられるようにするため）
    freeWake: card("Mirari's Wake (cost 0)", 'Enchantment', '{0}', 0, 'Creatures you control get +1/+1.\nWhenever you tap a land for mana, add an additional one mana of any type that land produced.'),
    nightsWhisper: card("Night's Whisper", 'Sorcery', '{1}{B}', 2, 'You draw two cards and you lose 2 life.'),
    phyrexianArena: card('Phyrexian Arena', 'Enchantment', '{1}{B}{B}', 3, 'At the beginning of your upkeep, you draw a card and you lose 1 life.'),
    howlingMine: card('Howling Mine', 'Artifact', '{2}', 2, 'At the beginning of each player\'s draw step, if this artifact is untapped, that player draws an additional card.'),
    brainstorm: card('Brainstorm', 'Instant', '{U}', 1, 'Draw three cards, then put two cards from your hand on top of your library in any order.'),
    mentorOfTheMeek: card('Mentor of the Meek', 'Creature — Human Soldier', '{2}{W}', 3, 'Whenever another creature you control with power 2 or less enters, you may pay {1}. If you do, draw a card.'),
    garruksUprising: card("Garruk's Uprising", 'Enchantment', '{2}{G}', 3, 'When this enchantment enters, if you control a creature with power 4 or greater, draw a card.\nCreatures you control have trample.'),
    vanilla: card('Grizzly Bears', 'Creature — Bear', '{1}{G}', 2, ''),
};
