// 一人回し: 装着のつなぎ直しのテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers/load-app');

const app = loadApp(['core', 'card-data', 'play-modals']);
const { resolveAttachHost } = app('resolveAttachHost');

const make = (...uids) => uids.map(uid => ({ uid, attachedToUid: null }));
const links = (cards) => cards.map(c => c.uid + '>' + (c.attachedToUid || '-')).join(' ');

test('装着: 何にも付いていないカードにはそのまま付く', () => {
    const [a, b] = make('A', 'B'); const cards = [a, b];
    assert.equal(resolveAttachHost(cards, a, b), b);
    assert.equal(links(cards), 'A>B B>-');
});

test('装着: すでに何かに付いているカードを選んだら、いちばん上の装着先に付く', () => {
    const cards = make('A', 'B', 'C'); const [a, b, c] = cards;
    resolveAttachHost(cards, b, c);
    assert.equal(resolveAttachHost(cards, a, b), c);
    assert.equal(links(cards), 'A>C B>C C>-');
});

test('装着: 自分に付いているカードへ付けても輪にならない', () => {
    const cards = make('A', 'B', 'C'); const [a, b, c] = cards;
    resolveAttachHost(cards, a, c);
    resolveAttachHost(cards, b, c);
    // C を A に付ける: A が上になり、C と、C に付いていた B は A の下に移る
    assert.equal(resolveAttachHost(cards, c, a), a);
    assert.equal(links(cards), 'A>- B>A C>A');
});

test('装着: どう付け替えても、装着は1段までに収まる', () => {
    const cards = make('A', 'B', 'C', 'D', 'E');
    let seed = 7;
    const next = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let i = 0; i < 2000; i++) {
        const s = cards[next(5)], t = cards[next(5)];
        if (s === t) continue;
        resolveAttachHost(cards, s, t);
        for (const c of cards) {
            if (!c.attachedToUid) continue;
            const host = cards.find(x => x.uid === c.attachedToUid);
            assert.ok(host && host !== c && !host.attachedToUid, i + ': ' + links(cards));
        }
    }
});
