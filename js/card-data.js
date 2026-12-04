// カード1枚分のデータの扱い。
// Scryfall の応答をアプリ内の形（createSafeCardObject）へ変換し、キャッシュ・役割やマナ源の推定・タイプ判定を行う。
// 画面（DOM）には触らない。

const CARD_CACHE_KEY = 'edh_card_data_cache_v1';

function getCardCache() {
    try {
        const saved = localStorage.getItem(CARD_CACHE_KEY);
        return saved ? JSON.parse(saved) : {};
    } catch (e) {
        return {};
    }
}

function saveCardCache(cache) {
    try {
        localStorage.setItem(CARD_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}
}

async function clearCardCache() {
    const ok = await uiConfirm('カードキャッシュの消去', '保存されているカードデータのキャッシュを消去します。\n（デッキごとに設定した画像・タグは残ります）', '消去する', true);
    if (!ok) return;
    localStorage.removeItem(CARD_CACHE_KEY);
    showToast("カードデータのキャッシュをクリアしました！");
    loadDeckData({ silent: true });
}

function extractFacesFromScryfall(cardData) {
    if (!cardData || typeof cardData !== 'object') {
        return { frontImageUrl: '', backFace: null };
    }
    if (Array.isArray(cardData.card_faces) && cardData.card_faces.length >= 2) {
        const f0 = cardData.card_faces[0] || {};
        const f1 = cardData.card_faces[1] || {};
        const frontImg = (f0.image_uris && (f0.image_uris.normal || f0.image_uris.small)) ||
                         (cardData.image_uris && (cardData.image_uris.normal || cardData.image_uris.small)) || '';
        const backImg = (f1.image_uris && (f1.image_uris.normal || f1.image_uris.small)) || '';
        const backName = f1.printed_name || f1.name || '';
        if (backImg || backName) {
            return {
                frontImageUrl: frontImg,
                backFace: {
                    name: backName || '裏面',
                    imageUrl: backImg,
                    typeLine: f1.type_line || ''
                }
            };
        }
        return { frontImageUrl: frontImg, backFace: null };
    }

    const singleImg = (cardData.image_uris && (cardData.image_uris.normal || cardData.image_uris.small)) ||
                      (cardData.card_faces && cardData.card_faces[0] && cardData.card_faces[0].image_uris && (cardData.card_faces[0].image_uris.normal || cardData.card_faces[0].image_uris.small)) || '';
    return { frontImageUrl: singleImg, backFace: null };
}

function createSafeCardObject(rawCard, defaultName = "不明なカード") {
    if (!rawCard || typeof rawCard !== 'object') {
        rawCard = { name: defaultName };
    }
    let backFace = null;
    if (rawCard.backFace && typeof rawCard.backFace === 'object' && (rawCard.backFace.imageUrl || rawCard.backFace.name)) {
        backFace = {
            name: rawCard.backFace.name || '裏面',
            imageUrl: rawCard.backFace.imageUrl || '',
            typeLine: rawCard.backFace.typeLine || ''
        };
    }

    let card = {
        uid: rawCard.uid || ('card_' + Math.random().toString(36).substr(2, 9)),
        name: rawCard.name || defaultName,
        imageUrl: rawCard.imageUrl || '',
        backFace: backFace,
        isFlipped: !!rawCard.isFlipped,
        typeLine: rawCard.typeLine || 'Other',
        oracleText: rawCard.oracleText || '',
        manaCost: rawCard.manaCost || '',
        cmc: typeof rawCard.cmc === 'number' ? rawCard.cmc : 0,
        isLand: !!rawCard.isLand,
        isCommander: !!rawCard.isCommander,
        isToken: !!rawCard.isToken,
        counters: typeof rawCard.counters === 'number' ? Math.max(0, rawCard.counters) : 0,
        attachedToUid: rawCard.attachedToUid ? String(rawCard.attachedToUid) : null,
        tapped: !!rawCard.tapped,
        // Scryfall の「出せるマナの色」。null は未取得
        producedMana: Array.isArray(rawCard.producedMana) ? [...rawCard.producedMana] : null,
        roles: null,
        manaSources: []
    };

    if (Array.isArray(rawCard.roles) && rawCard.roles.length > 0) {
        card.roles = [...rawCard.roles];
    } else {
        card.roles = inferDefaultRoles(card);
    }

    if (!card.roles || !Array.isArray(card.roles) || card.roles.length === 0) {
        card.roles = ['synergy'];
    }

    if (Array.isArray(rawCard.manaSources)) {
        card.manaSources = [...rawCard.manaSources];
    } else if (card.producedMana) {
        card.manaSources = manaSourcesFromProduced(card.producedMana);
    } else if (!card.isLand && !card.isToken) {
        card.manaSources = inferDefaultManaSources(card);
    } else {
        card.manaSources = [];
    }
    return card;
}

// Scryfall の produced_mana（例: ["W","U"]）をマナソースのタグに変換する
function manaSourcesFromProduced(produced) {
    const map = { W: 'source_w', U: 'source_u', B: 'source_b', R: 'source_r', G: 'source_g' };
    const sources = [];
    (produced || []).forEach(sym => {
        const key = map[String(sym).toUpperCase()];
        if (key && !sources.includes(key)) sources.push(key);
    });
    return sources;
}

// マナソースのタグが自動推定のまま（手で変更されていない）かどうか
function hasDefaultManaSources(c) {
    if (!c || typeof c !== 'object') return true;
    const current = Array.isArray(c.manaSources) ? c.manaSources : [];
    const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    if (Array.isArray(c.producedMana) && sameSet(current, manaSourcesFromProduced(c.producedMana))) return true;
    return sameSet(current, c.isLand ? [] : inferDefaultManaSources(c));
}

function getDisplayCardFace(safeCard) {
    if (safeCard && safeCard.isFlipped && safeCard.backFace) {
        return {
            name: safeCard.backFace.name || safeCard.name,
            imageUrl: safeCard.backFace.imageUrl || safeCard.imageUrl
        };
    }
    return {
        name: safeCard ? safeCard.name : '',
        imageUrl: safeCard ? safeCard.imageUrl : ''
    };
}

// タイプやマナコストなどのカード情報を取得済みかどうか（名前だけの仮データは false）
function hasCardData(c) {
    return !!(c && c.typeLine && c.typeLine !== 'Other');
}

function sanitizeSearchKeyword(raw) {
    return String(raw || '')
        .replace(/（[^）]*）/g, '')
        .replace(/\([^)]*\)/g, '')
        .replace(/[：:＝=‐-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function inferDefaultRoles(card) {
    if (!card) return ['synergy'];
    const t = (card.typeLine || '').toLowerCase();
    const n = (card.name || '').toLowerCase();
    const text = (card.oracleText || '').toLowerCase();
    const isLandCard = t.includes('land');
    let roles = [];

    if (isLandCard) roles.push('land');

    // 全体除去: 「すべて破壊/追放」「各クリーチャーにダメージ」「全体マイナス修整」「すべて手札に戻す」
    const isBoardWipe = /(destroy|exile) (all|each) /.test(text) ||
        /damage to each (other )?creature/.test(text) ||
        /(all|each) (other )?creatures? gets? [-−]/.test(text) ||
        /return all (creatures|nonland permanents|permanents|artifacts)/.test(text) ||
        n.includes('サイクロンの裂け目');
    // 単体除去: 対象を破壊/追放（墓地のカードを追放するものは除く）、マイナス修整、格闘
    const isSingleRemoval = /(destroy|exile) (up to \w+ )?(another |other )?target (?!card)/.test(text) ||
        /target creature gets [-−]/.test(text) ||
        text.includes('fight ') || n.includes('剣を鍬に') || n.includes('致命的な一押し') || n.includes('摩耗');
    if (isBoardWipe) roles.push('removal_board');
    else if (isSingleRemoval) roles.push('removal_single');

    // マナ加速: 土地以外でマナを出せるカード、または土地をサーチ・戦場に出すカード
    const produced = Array.isArray(card.producedMana) ? card.producedMana : null;
    const isRampByName = ['太陽の指輪', '魔力の櫃', '秘儀の印鑑', '極楽鳥', '暗黒の儀式', '水蓮の花びら'].some(x => n.includes(x));
    const fetchesLand = /search your library for .{0,80}\bland/.test(text) || /put .{0,60}\bland cards? .{0,60}onto the battlefield/.test(text);
    const producesMana = produced
        ? produced.length > 0
        : ((text.includes('add {') && text.includes('mana')) || (t.includes('creature') && text.includes('add {')));
    if (!isLandCard && (isRampByName || fetchesLand || producesMana)) roles.push('ramp');

    if (text.includes('draw ') || text.includes('card into your hand') || n.includes('宝船の巡航') || n.includes('思案') || n.includes('渦まく知識')) {
        roles.push('draw');
    }

    if (text.includes('win the game') || text.includes('extra turn') || n.includes('むかつき') || n.includes('タッサの神託者')) {
        roles.push('wincon');
    }

    if (roles.length === 0) roles.push('synergy');
    return roles;
}

// 旧ルールでの推定。自動推定のままのタグを新ルールへ移行する判定にだけ使う
function inferDefaultRolesLegacy(card) {
    if (!card) return ['synergy'];
    const t = (card.typeLine || '').toLowerCase();
    const n = (card.name || '').toLowerCase();
    const text = (card.oracleText || '').toLowerCase();
    let roles = [];

    if (t.includes('land')) roles.push('land');

    if (text.includes('destroy all') || text.includes('exile all') || text.includes('each creature') || text.includes('all creatures') || n.includes('サイクロンの裂け目')) {
        roles.push('removal_board');
    } else if (text.includes('destroy target') || text.includes('exile target') || text.includes('fight ') || n.includes('剣を鍬に') || n.includes('致命的な一押し') || n.includes('摩耗')) {
        roles.push('removal_single');
    }

    if (n.includes('太陽の指輪') || n.includes('魔力の櫃') || n.includes('秘儀の印鑑') || n.includes('極楽鳥') || n.includes('暗黒の儀式') || n.includes('水蓮の花びら') ||
        (text.includes('add {') && (text.includes('mana') || text.includes('gererate'))) || 
        (t.includes('creature') && text.includes('add {'))) {
        roles.push('ramp');
    }

    if (text.includes('draw ') || text.includes('card into your hand') || n.includes('宝船の巡航') || n.includes('思案') || n.includes('渦まく知識')) {
        roles.push('draw');
    }

    if (text.includes('win the game') || text.includes('extra turn') || n.includes('むかつき') || n.includes('タッサの神託者')) {
        roles.push('wincon');
    }

    if (roles.length === 0) roles.push('synergy');
    return roles;
}

function inferDefaultManaSources(card) {
    if (!card) return [];
    const text = (card.oracleText || '').toLowerCase();
    const name = (card.name || '').toLowerCase();
    let sources = [];

    let isW = text.includes('{w}') || name.includes('平地') || name.includes('白') || name.includes('tundra') || name.includes('savannah') || name.includes('plateau') || name.includes('scrubland');
    let isU = text.includes('{u}') || name.includes('島') || name.includes('青') || name.includes('undersea') || name.includes('volcanic') || name.includes('underground') || name.includes('tropical');
    let isB = text.includes('{b}') || name.includes('沼') || name.includes('黒') || name.includes('badlands') || name.includes('bayou') || name.includes('scrubland') || name.includes('underground');
    let isR = text.includes('{r}') || name.includes('山') || name.includes('赤') || name.includes('plateau') || name.includes('badlands') || name.includes('volcanic') || name.includes('taiga');
    let isG = text.includes('{g}') || name.includes('森') || name.includes('緑') || name.includes('taiga') || name.includes('savannah') || name.includes('bayou') || name.includes('tropical') || name.includes('極楽鳥');

    if (name.includes('統率の塔') || name.includes('マナの合流点') || name.includes('シティ・オブ・トラス') || name.includes('色あせた城塞')) {
        isW = isU = isB = isR = isG = true;
    }

    if (isW) sources.push('source_w');
    if (isU) sources.push('source_u');
    if (isB) sources.push('source_b');
    if (isR) sources.push('source_r');
    if (isG) sources.push('source_g');

    return sources;
}

function classifyCardType(typeLine) {
    // 両面カードは第1面のタイプで分類する
    const t = String(typeLine || '').split(' // ')[0].toLowerCase();
    if (t.includes('land')) return 'land';
    if (t.includes('creature')) return 'creature';
    if (t.includes('instant')) return 'instant';
    if (t.includes('sorcery')) return 'sorcery';
    if (t.includes('artifact')) return 'artifact';
    if (t.includes('enchantment')) return 'enchantment';
    if (t.includes('planeswalker')) return 'planeswalker';
    return 'other';
}

function normalizeCardNameKey(name) {
    return (sanitizeSearchKeyword(name) || String(name || '').trim()).replace(/"/g, '').toLowerCase();
}
