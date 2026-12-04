// ターン別の出せるマナ: カードの分類とシミュレーションのテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, keepOrder } = require('./helpers/load-app');
const C = require('./helpers/cards');

const app = loadApp(['core', 'card-data', 'mana-sim']);
const { classifyForManaSim, simulateManaByTurn, seededRandom, parseTapMana } =
    app('classifyForManaSim', 'simulateManaByTurn', 'seededRandom', 'parseTapMana');

// アプリと同じ手順でデッキを分類する
const describe = (cards) => cards.map(c => {
    const d = classifyForManaSim(c);
    d.basic = /basic/i.test(c.typeLine);
    return d;
});
const repeat = (c, n) => Array(n).fill(c);
// 並べた順のまま1ゲームだけ回す（先頭7枚が初手）
const playInOrder = (cards, turns) => Array.from(simulateManaByTurn(describe(cards), 1, turns, keepOrder));
const kindOf = (c) => classifyForManaSim(c).kind;
// 指定した項目だけを見比べる（vm 内で作られたオブジェクトは deepEqual で直接比べられないため取り出す）
const pick = (c, keys) => { const d = classifyForManaSim(c); return Object.fromEntries(keys.map(k => [k, d[k]])); };

test('分類: 土地', () => {
    assert.deepEqual(pick(C.forest, ['kind', 'mana', 'delayed']), { kind: 'land', mana: 1, delayed: false });
    assert.equal(classifyForManaSim(C.tapLand).delayed, true);
    assert.equal(classifyForManaSim(C.slowLand).tapBelow, 2);
    assert.equal(classifyForManaSim(C.fastLand).tapAbove, 2);
    assert.deepEqual(pick(C.bounceLand, ['mana', 'delayed', 'bounce']), { mana: 2, delayed: true, bounce: 1 });
    assert.deepEqual(pick(C.templeOfTheFalseGod, ['mana', 'boosted', 'needLands']), { mana: 0, boosted: 2, needLands: 5 });
    assert.ok(classifyForManaSim(C.checkLand).needMask > 0, 'チェックランドは必要な土地タイプを持つ');
    assert.equal(classifyForManaSim(C.checkLand).delayed, false);
});

test('分類: マナを出すカード', () => {
    assert.deepEqual(pick(C.solRing, ['kind', 'mana', 'cost', 'delayed']), { kind: 'source', mana: 2, cost: 1, delayed: false });
    assert.deepEqual(pick(C.arcaneSignet, ['kind', 'mana', 'cost']), { kind: 'source', mana: 1, cost: 2 });
    // クリーチャーは出したターンには使えない
    assert.deepEqual(pick(C.llanowarElves, ['kind', 'mana', 'delayed']), { kind: 'source', mana: 1, delayed: true });
    assert.deepEqual(pick(C.manaFlare, ['kind', 'perLand']), { kind: 'boost', perLand: 1 });
});

test('分類: 土地を持ってくるカード', () => {
    assert.deepEqual(pick(C.rampantGrowth, ['kind', 'count', 'basicOnly', 'landTapped']), { kind: 'fetch', count: 1, basicOnly: true, landTapped: true });
    assert.deepEqual(pick(C.cultivate, ['count', 'toHand']), { count: 1, toHand: 1 });
    assert.deepEqual(pick(C.threeVisits, ['kind', 'basicOnly', 'landTapped']), { kind: 'fetch', basicOnly: false, landTapped: false });
    assert.deepEqual(pick(C.harrow, ['count', 'sacLands']), { count: 2, sacLands: 1 });
    const nonbasic = C.card('Test', 'Sorcery', '{1}{G}', 2, 'Search your library for a nonbasic land card, put it onto the battlefield, then shuffle.');
    assert.equal(classifyForManaSim(nonbasic).basicOnly, false);
});

test('分類: 追加の土地プレイ', () => {
    assert.deepEqual(pick(C.exploration, ['kind', 'count', 'once']), { kind: 'extra', count: 1, once: false });
    assert.deepEqual(pick(C.explore, ['kind', 'draw', 'landNow']), { kind: 'draw', draw: 1, landNow: 1 });
});

test('分類: ドロー', () => {
    assert.deepEqual(pick(C.nightsWhisper, ['kind', 'draw']), { kind: 'draw', draw: 2 });
    assert.deepEqual(pick(C.phyrexianArena, ['kind', 'perTurn']), { kind: 'draw', perTurn: 1 });
    assert.deepEqual(pick(C.howlingMine, ['kind', 'perTurn']), { kind: 'draw', perTurn: 1 });
    assert.deepEqual(pick(C.brainstorm, ['kind', 'draw', 'putTop']), { kind: 'draw', draw: 3, putTop: 2 });
});

test('分類: 条件付きのドローや関係ないカードは数えない', () => {
    assert.equal(kindOf(C.mentorOfTheMeek), 'other');
    assert.equal(kindOf(C.garruksUprising), 'other');
    assert.equal(kindOf(C.vanilla), 'other');
});

test('分類: 壊れた入力でも例外を出さない', () => {
    for (const bad of [null, undefined, {}, { typeLine: 'Other', cmc: 'abc' }, { oracleText: null, producedMana: null }]) {
        const d = classifyForManaSim(bad);
        assert.ok(Number.isFinite(d.cost) && d.cost >= 0);
    }
});

test('parseTapMana: 条件付きの能力は、条件なしで出せる量だけ数える', () => {
    assert.equal(parseTapMana('{t}: add {c}{c}.').base, 2);
    assert.equal(parseTapMana('{t}: add {g}. ferocious — {t}: add {g}{g}{g}. activate only if you control a creature with power 4 or greater.').base, 1);
});

test('シミュレーション: 土地だけなら毎ターン1マナずつ増える', () => {
    assert.deepEqual(playInOrder(repeat(C.forest, 30), 6), [1, 2, 3, 4, 5, 6]);
});

test('シミュレーション: タップインの土地は次のターンから使える', () => {
    assert.deepEqual(playInOrder(repeat(C.tapLand, 30), 5), [0, 1, 2, 3, 4]);
});

test('シミュレーション: 土地の枚数で決まるタップイン', () => {
    // 他の土地が2枚そろうまではタップイン
    assert.deepEqual(playInOrder(repeat(C.slowLand, 30), 5), [0, 1, 3, 4, 5]);
    // 他の土地が3枚以上あるとタップイン
    assert.deepEqual(playInOrder(repeat(C.fastLand, 30), 5), [1, 2, 3, 3, 4]);
});

test('シミュレーション: チェックランドは対応する土地があればアンタップで出る', () => {
    assert.deepEqual(playInOrder(repeat(C.checkLand, 30), 4), [0, 1, 2, 3]);
    assert.deepEqual(playInOrder([C.island, ...repeat(C.checkLand, 29)], 4), [1, 2, 3, 4]);
    // 島を先に置けば同じターンから使えるので、チェックランドは後回しにする
    assert.deepEqual(playInOrder([C.checkLand, C.island, ...repeat(C.forest, 28)], 3), [1, 2, 3]);
});

test('シミュレーション: 太陽の指輪は1ターン目から2マナ増やす', () => {
    // 1ターン目: 土地1 + 指輪2 = 3、以降は土地の分だけ増える
    assert.deepEqual(playInOrder([C.solRing, ...repeat(C.forest, 29)], 4), [3, 4, 5, 6]);
});

test('シミュレーション: マナクリーチャーは次のターンから数える', () => {
    assert.deepEqual(playInOrder([C.llanowarElves, ...repeat(C.forest, 29)], 4), [1, 3, 4, 5]);
});

test('シミュレーション: タップ状態で出す土地サーチは次のターンに効く', () => {
    // 2ターン目に唱え、3ターン目から土地が1枚多い
    assert.deepEqual(playInOrder([C.rampantGrowth, ...repeat(C.forest, 29)], 4), [1, 2, 4, 5]);
});

test('シミュレーション: 追加の土地プレイ', () => {
    // 1ターン目から毎ターン土地を2枚置ける（初手の土地が尽きるまで）
    assert.deepEqual(playInOrder([C.exploration, ...repeat(C.forest, 29)], 3), [2, 4, 6]);
});

test('シミュレーション: 土地のマナを増やすカード', () => {
    // 3ターン目に唱え、4ターン目から土地1枚につき1マナ増える
    assert.deepEqual(playInOrder([C.manaFlare, ...repeat(C.forest, 29)], 5), [1, 2, 3, 8, 10]);
});

test('シミュレーション: 土地が足りると2マナ出る土地', () => {
    assert.deepEqual(playInOrder(repeat(C.templeOfTheFalseGod, 30), 6), [0, 0, 0, 0, 10, 12]);
});

test('シミュレーション: あとから2マナ出るようになった土地にも、マナを増やすカードが効く', () => {
    // 5ターン目: 土地5枚 ×（2マナ + 追加1マナ）= 15
    const deck = [...repeat(C.templeOfTheFalseGod, 6), C.freeWake, ...repeat(C.templeOfTheFalseGod, 23)];
    assert.deepEqual(playInOrder(deck, 6), [0, 0, 0, 0, 15, 18]);
});

test('シミュレーション: 山札の上に戻したカードは、次に引き直す', () => {
    // 手札に不要なカードが無い状態で渦まく知識を唱えても、土地は毎ターン置ける
    const deck = [C.forest, C.forest, C.forest, C.brainstorm, ...repeat(C.forest, 26)];
    assert.deepEqual(playInOrder(deck, 8), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('シミュレーション: 同じ乱数の種なら同じ結果になる', () => {
    const deck = describe([...repeat(C.forest, 36), C.solRing, C.arcaneSignet, C.rampantGrowth, C.nightsWhisper, ...repeat(C.vanilla, 59)]);
    const a = Array.from(simulateManaByTurn(deck, 500, 20, seededRandom('seed')));
    const b = Array.from(simulateManaByTurn(deck, 500, 20, seededRandom('seed')));
    assert.deepEqual(a, b);
});

test('シミュレーション: 99枚のデッキで値が妥当な範囲に収まる', () => {
    const deck = describe([...repeat(C.forest, 36), C.solRing, C.arcaneSignet, C.rampantGrowth, C.cultivate, C.nightsWhisper, C.phyrexianArena, ...repeat(C.vanilla, 57)]);
    const avg = Array.from(simulateManaByTurn(deck, 5000, 20, seededRandom('range')));
    assert.equal(avg.length, 20);
    avg.forEach((v, i) => {
        assert.ok(Number.isFinite(v) && v >= 0, 'ターン' + (i + 1) + 'が有限で0以上');
        if (i > 0) assert.ok(v >= avg[i - 1] - 0.01, 'ターン' + (i + 1) + 'で前のターンより減らない');
    });
    // 土地36枚なら1ターン目はほぼ1マナ、20ターン目は土地の枚数を大きく超えない
    assert.ok(avg[0] > 0.9 && avg[0] < 1.4, '1ターン目: ' + avg[0]);
    assert.ok(avg[19] > 9 && avg[19] < 16, '20ターン目: ' + avg[19]);
});
