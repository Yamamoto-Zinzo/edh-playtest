// 初手7枚の検証（集計部分）のテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers/load-app');

const app = loadApp(['core', 'card-data', 'opening-hand']);
const { simulateOpeningHands, HAND_SIM_TYPES } = app('simulateOpeningHands', 'HAND_SIM_TYPES');

const deckOf = (lands, others) => [...Array(lands).fill('land'), ...Array(others).fill(HAND_SIM_TYPES.find(t => t.key !== 'land').key)];

test('初手の検証: 枚数の合計が合う', () => {
    const r = simulateOpeningHands(deckOf(36, 63), 2000, 7);
    assert.equal(r.trials, 2000);
    assert.equal(r.handSize, 7);
    assert.equal(r.deckSize, 99);
    assert.equal(r.stats.land.inDeck, 36);
    assert.equal(Array.from(r.landHist).reduce((a, b) => a + b, 0), 2000);
    const drawn = Object.values(r.stats).reduce((a, s) => a + s.total, 0);
    assert.equal(drawn, 2000 * 7);
});

test('初手の検証: 土地の平均枚数が理論値に近い', () => {
    const r = simulateOpeningHands(deckOf(36, 63), 40000, 7);
    const mean = r.stats.land.total / r.trials;
    assert.ok(Math.abs(mean - 7 * 36 / 99) < 0.05, '平均 ' + mean);
});

test('初手の検証: デッキが7枚より少なければ全部引く', () => {
    const r = simulateOpeningHands(deckOf(2, 1), 100, 7);
    assert.equal(r.handSize, 3);
    assert.equal(r.landHist[2], 100);
});
