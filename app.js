let decksData = {};
let currentDeckId = '';

let masterCommander = null;
let masterDeck = [];
let candidateDeck = [];
let currentFilterType = 'all';
let currentTagFilter = 'all';
let editingCardUid = null;
let currentCandidateToSwap = null;
let attachingSourceUid = null;

let library = [];
let hand = [];
let battlefield = [];
let graveyard = [];
let commanderInZone = true;
let draggedCardUid = null;

// ライブラリー上部操作用の一時保持配列
let topPeekCards = [];

let manaPool = { w: 0, u: 0, b: 0, r: 0, g: 0, c: 0 };
let commanderCastCount = 0;
let opponentLife = 40;

let turnNumber = 1;
const stepsOrder = [
    'untap', 'upkeep', 'draw', 
    'main1', 
    'combat_begin', 'combat_attacker', 'combat_blocker', 'combat_damage', 'combat_end', 
    'main2', 
    'ending', 'cleanup'
];
let currentStepIndex = 0;

function nextTurn() {
    currentStepIndex = 0;
    turnNumber++;
    updateTurnDisplay();
    showToast("第" + turnNumber + "ターンに進みました");
}

const archetypeConfig = {
    land: { label: '土地', min: 36, max: 38 },
    ramp: { label: 'マナ加速', min: 10, max: 14 },
    draw: { label: 'ドロー', min: 10, max: 14 },
    removal_single: { label: '単体除去', min: 6, max: 8 },
    removal_board: { label: '全体除去', min: 2, max: 4 },
    wincon: { label: '勝ち手段', min: 2, max: 6 },
    synergy: { label: 'シナジー枠', min: 10, max: 30 }
};

const roleMeta = {
    land: { label: '土地', icon: '<i class="ms ms-land"></i>' },
    ramp: { label: 'マナ加速', icon: '<i class="ms ms-ability-duels-haste"></i>' },
    draw: { label: 'ドロー', icon: '<i class="ms ms-ability-duels-copy"></i>' },
    removal_single: { label: '単体除去', icon: '<i class="ms ms-ability-duels-battle-cry"></i>' },
    removal_board: { label: '全体除去', icon: '<i class="ms ms-ability-duels-fear"></i>' },
    wincon: { label: '勝ち手段', icon: '<i class="ms ms-ability-duels-rally"></i>' },
    synergy: { label: 'シナジー', icon: '<i class="ms ms-ability-duels-dfc"></i>' }
};

const manaSourceMeta = {
    source_w: { label: '白マナソース', icon: '<i class="ms ms-w"></i>' },
    source_u: { label: '青マナソース', icon: '<i class="ms ms-u"></i>' },
    source_b: { label: '黒マナソース', icon: '<i class="ms ms-b"></i>' },
    source_r: { label: '赤マナソース', icon: '<i class="ms ms-r"></i>' },
    source_g: { label: '緑マナソース', icon: '<i class="ms ms-g"></i>' }
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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

window.addEventListener('DOMContentLoaded', () => {
    initDecksStorage();

    const tabBuilder = document.getElementById('tabBuilder');
    const tabPlay = document.getElementById('tabPlay');
    if (tabBuilder) tabBuilder.addEventListener('click', () => switchTab('builder'));
    if (tabPlay) tabPlay.addEventListener('click', () => switchTab('play'));

    const loadDeckBtn = document.getElementById('loadDeckBtn');
    if (loadDeckBtn) loadDeckBtn.addEventListener('click', loadDeckData);

    const searchCardBtn = document.getElementById('searchCardBtn');
    if (searchCardBtn) searchCardBtn.addEventListener('click', searchCards);

    const cardSearchInput = document.getElementById('cardSearchInput');
    if (cardSearchInput) {
        cardSearchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') searchCards();
        });
    }

    initCardSearchMode();
    initCardViewer();
    window.addEventListener('resize', positionOpeningHandRedrawButton);
    const manaSimInfoModal = document.getElementById('manaSimInfoModal');
    if (manaSimInfoModal) {
        manaSimInfoModal.addEventListener('click', (e) => {
            if (e.target === manaSimInfoModal) closeManaSimInfo();
        });
    }
    const handSimModal = document.getElementById('handSimModal');
    if (handSimModal) {
        handSimModal.addEventListener('click', (e) => {
            if (e.target === handSimModal) closeHandSimulation();
        });
    }
    const openingHandModal = document.getElementById('openingHandModal');
    if (openingHandModal) {
        openingHandModal.addEventListener('click', (e) => {
            if (e.target === openingHandModal) closeOpeningHand();
        });
    }

    const swapModal = document.getElementById('swapModal');
    if (swapModal) {
        swapModal.addEventListener('click', (e) => {
            if (e.target === swapModal) closeSwapModal();
        });
    }

    const imageAssignModal = document.getElementById('imageAssignModal');
    if (imageAssignModal) {
        imageAssignModal.addEventListener('click', (e) => {
            if (e.target === imageAssignModal) closeImageAssignModal();
        });
    }

    const tokenModal = document.getElementById('tokenModal');
    if (tokenModal) {
        tokenModal.addEventListener('click', (e) => {
            if (e.target === tokenModal) closeTokenModal();
        });
    }

    const peekModal = document.getElementById('peekModal');
    if (peekModal) {
        peekModal.addEventListener('click', (e) => {
            if (e.target === peekModal) closePeekModal();
        });
    }

    const attachModal = document.getElementById('attachModal');
    if (attachModal) {
        attachModal.addEventListener('click', (e) => {
            if (e.target === attachModal) closeAttachModal();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeTopmostModal();
            return;
        }
        if (handleViewerKey(e)) return;
        // 初手7枚の画面では R で引き直す
        if (isModalOpen('openingHandModal') && !isModalOpen('imageModal') && !isModalOpen('handSimModal') && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'r') {
            e.preventDefault();
            redrawOpeningHand();
            return;
        }
        handlePlayShortcut(e);
    });

    const dialogModal = document.getElementById('dialogModal');
    if (dialogModal) {
        dialogModal.addEventListener('click', (e) => {
            if (e.target === dialogModal) closeDialog(null);
        });
        document.getElementById('dialogOkBtn').addEventListener('click', () => closeDialog(true));
        document.getElementById('dialogCancelBtn').addEventListener('click', () => closeDialog(null));
        document.getElementById('dialogInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); closeDialog(true); }
        });
    }

    const searchModal = document.getElementById('searchModal');
    if (searchModal) {
        searchModal.addEventListener('click', (e) => {
            if (e.target === searchModal) closeSearchModal();
        });
    }

    const tagModal = document.getElementById('tagModal');
    if (tagModal) {
        tagModal.addEventListener('click', (e) => {
            if (e.target === tagModal) closeTagModal();
        });
    }

    // 入力内容は少し待ってから自動保存する
    let autosaveTimer = null;
    ['deckInput', 'candidateInput'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            clearTimeout(autosaveTimer);
            autosaveTimer = setTimeout(saveDecksToStorage, 600);
        });
    });

    initHoverPreview();

    if (document.getElementById('playGraveyardZone')) setupDropZone(document.getElementById('playGraveyardZone'), (e) => dropToZone(e, 'graveyard'));
    if (document.getElementById('playHandZone')) setupDropZone(document.getElementById('playHandZone'), (e) => dropToZone(e, 'hand'));
    if (document.getElementById('battlefieldNonLand')) setupDropZone(document.getElementById('battlefieldNonLand'), (e) => dropToBattlefieldRow(e, false));
    if (document.getElementById('battlefieldLand')) setupDropZone(document.getElementById('battlefieldLand'), (e) => dropToBattlefieldRow(e, true));

    // 保存済みのデッキをそのまま表示する
    const initialList = (document.getElementById('deckInput') || {}).value || '';
    if (initialList.trim()) loadDeckData({ silent: true });
});

// =========================================================================
// 共通ダイアログ（alert / confirm / prompt の代替）
// =========================================================================
let dialogResolver = null;
let dialogHasInput = false;

function openDialog(opts) {
    const modal = document.getElementById('dialogModal');
    if (!modal) return Promise.resolve(null);
    if (dialogResolver) closeDialog(null);

    document.getElementById('dialogTitle').innerText = opts.title || '';
    document.getElementById('dialogMessage').innerText = opts.message || '';
    const input = document.getElementById('dialogInput');
    const okBtn = document.getElementById('dialogOkBtn');
    dialogHasInput = opts.input === true;
    input.style.display = dialogHasInput ? 'block' : 'none';
    input.value = opts.defaultValue !== undefined ? String(opts.defaultValue) : '';
    okBtn.innerText = opts.okLabel || 'OK';
    okBtn.classList.toggle('danger', opts.danger === true);

    modal.classList.add('show');
    if (dialogHasInput) { input.focus(); input.select(); }
    else { okBtn.focus(); }

    return new Promise(resolve => { dialogResolver = resolve; });
}

function closeDialog(accepted) {
    const modal = document.getElementById('dialogModal');
    if (modal) modal.classList.remove('show');
    const resolve = dialogResolver;
    dialogResolver = null;
    if (!resolve) return;
    if (!accepted) { resolve(dialogHasInput ? null : false); return; }
    resolve(dialogHasInput ? document.getElementById('dialogInput').value : true);
}

function uiConfirm(title, message, okLabel, danger) {
    return openDialog({ title: title, message: message, okLabel: okLabel, danger: danger === true });
}

function uiPrompt(title, message, defaultValue) {
    return openDialog({ title: title, message: message, input: true, defaultValue: defaultValue });
}

function isModalOpen(id) {
    const el = document.getElementById(id);
    if (!el) return false;
    return el.classList.contains('show') || (id === 'imageAssignModal' && el.style.display === 'flex');
}

function isAnyModalOpen() {
    return ['dialogModal', 'imageModal', 'manaSimInfoModal', 'handSimModal', 'openingHandModal', 'imageAssignModal', 'attachModal', 'tokenModal', 'swapModal', 'tagModal', 'peekModal', 'searchModal'].some(isModalOpen);
}

// Esc では一番手前に出ているものだけを閉じる
function closeTopmostModal() {
    if (isModalOpen('dialogModal')) { closeDialog(null); return; }
    if (isModalOpen('imageModal')) { closeModal(); return; }
    if (isModalOpen('manaSimInfoModal')) { closeManaSimInfo(); return; }
    if (isModalOpen('handSimModal')) { closeHandSimulation(); return; }
    if (isModalOpen('openingHandModal')) { closeOpeningHand(); return; }
    if (isModalOpen('imageAssignModal')) { closeImageAssignModal(); return; }
    if (isModalOpen('attachModal')) { closeAttachModal(); return; }
    if (isModalOpen('tokenModal')) { closeTokenModal(); return; }
    if (isModalOpen('swapModal')) { closeSwapModal(); return; }
    if (isModalOpen('tagModal')) { closeTagModal(); return; }
    if (isModalOpen('peekModal')) { closePeekModal(); return; }
    if (isModalOpen('searchModal')) { closeSearchModal(); return; }
}

// 一人回し画面のキーボードショートカット
function handlePlayShortcut(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const viewPlay = document.getElementById('viewPlay');
    if (!viewPlay || !viewPlay.classList.contains('active')) return;
    if (isAnyModalOpen()) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!masterCommander && (masterDeck || []).length === 0) return;

    const key = e.key.toLowerCase();
    if (key === 'd') drawCard();
    else if (key === 'u') untapAll();
    else if (key === 'n') nextStep();
    else if (key === 't') nextTurn();
    else return;
    e.preventDefault();
}

// 一人回し画面でカードにカーソルを置くと拡大プレビューを出す
function initHoverPreview() {
    const box = document.getElementById('hoverPreview');
    if (!box) return;
    const previewImg = box.querySelector('img');
    let timer = null;

    const hide = () => {
        clearTimeout(timer);
        box.classList.remove('show');
    };

    document.addEventListener('mouseover', (e) => {
        const t = e.target;
        if (!(t instanceof HTMLImageElement) || !t.closest('#viewPlay .card-visual')) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (!t.isConnected || draggedCardUid || isAnyModalOpen()) return;
            previewImg.src = t.src;
            const r = t.getBoundingClientRect();
            const w = 300, h = 418, gap = 16;
            let left = r.right + gap;
            let top = r.top + r.height / 2 - h / 2;
            if (t.closest('.hand-zone')) {
                // 手札は横に並ぶので、隣のカードを隠さないよう上側に出す
                left = r.left + r.width / 2 - w / 2;
                top = r.top - gap - h;
            } else if (left + w > window.innerWidth - 8) {
                left = r.left - gap - w;
            }
            left = Math.min(Math.max(8, left), window.innerWidth - w - 8);
            top = Math.min(Math.max(8, top), window.innerHeight - h - 8);
            box.style.left = left + 'px';
            box.style.top = top + 'px';
            box.classList.add('show');
        }, 450);
    });
    document.addEventListener('mouseout', (e) => {
        if (e.target instanceof HTMLImageElement) hide();
    });
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('dragstart', hide, true);
    document.addEventListener('scroll', hide, true);
}

function initDecksStorage() {
    const saved = localStorage.getItem('edh_decks_data');
    if (saved) {
        try { decksData = JSON.parse(saved); } catch (e) { decksData = {}; }
    }

    if (Object.keys(decksData).length === 0) {
        decksData = {
            "deck_default": {
                name: "サンプルデッキ",
                list: "1 統率者の名前\n1 太陽の指輪\n1 平地",
                candidate: "1 思考の器"
            }
        };
    }

    for (let id in decksData) {
        if (decksData[id].candidate === undefined) {
            decksData[id].candidate = "";
        }
    }

    const ids = Object.keys(decksData);
    currentDeckId = ids[0];
    updateDeckSelectorOptions();
    loadCurrentDeckIntoTextarea();
}

// タイプやマナコストなどのカード情報を取得済みかどうか（名前だけの仮データは false）
function hasCardData(c) {
    return !!(c && c.typeLine && c.typeLine !== 'Other');
}

function saveDecksToStorage() {
    const deckInput = document.getElementById('deckInput');
    const candidateInput = document.getElementById('candidateInput');
    if (currentDeckId && decksData[currentDeckId]) {
        if (deckInput) decksData[currentDeckId].list = deckInput.value;
        if (candidateInput) decksData[currentDeckId].candidate = candidateInput.value;
        
        if (!decksData[currentDeckId].customCardData) {
            decksData[currentDeckId].customCardData = {};
        }
        let customCardData = decksData[currentDeckId].customCardData;

        const saveCardCustom = (c) => {
            if (!c || !c.name) return;
            // カード情報が未取得のときは、保存済みの情報を空で上書きしない
            const prev = customCardData[c.name] || {};
            const hasData = hasCardData(c);
            customCardData[c.name] = {
                roles: [...(c.roles || [])],
                manaSources: [...(c.manaSources || [])],
                imageUrl: c.imageUrl,
                backFace: c.backFace ? { ...c.backFace } : null,
                typeLine: hasData ? c.typeLine : prev.typeLine,
                manaCost: hasData ? c.manaCost : prev.manaCost,
                cmc: hasData ? c.cmc : prev.cmc,
                isLand: hasData ? c.isLand : prev.isLand,
                producedMana: Array.isArray(c.producedMana) ? [...c.producedMana] : prev.producedMana
            };
        };

        if (masterCommander) saveCardCustom(masterCommander);
        (masterDeck || []).forEach(saveCardCustom);
        (candidateDeck || []).forEach(saveCardCustom);
    }
    localStorage.setItem('edh_decks_data', JSON.stringify(decksData));
}

function updateDeckSelectorOptions(selectId = currentDeckId) {
    const selector = document.getElementById('deckSelector');
    if (!selector) return;
    selector.innerHTML = '';
    for (let id in decksData) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.innerText = decksData[id].name;
        if (id === selectId) opt.selected = true;
        selector.appendChild(opt);
    }
}

function loadCurrentDeckIntoTextarea() {
    const textarea = document.getElementById('deckInput');
    const candidateArea = document.getElementById('candidateInput');
    if (decksData[currentDeckId]) {
        if (textarea) textarea.value = decksData[currentDeckId].list || '';
        if (candidateArea) candidateArea.value = decksData[currentDeckId].candidate || '';
    }
}

// 読み込み済みのカードを破棄する（別デッキへタグ等が混ざらないようにする）
function resetLoadedDeckState() {
    bulkFetchToken++;
    masterCommander = null;
    masterDeck = [];
    candidateDeck = [];
}

function switchSelectedDeck() {
    saveDecksToStorage();
    const selector = document.getElementById('deckSelector');
    if (!selector) return;
    resetLoadedDeckState();
    currentDeckId = selector.value;
    loadCurrentDeckIntoTextarea();
    loadDeckData({ silent: true });
    showToast("「" + decksData[currentDeckId].name + "」に切り替えました");
}

async function createNewDeck() {
    const input = await uiPrompt('新規デッキ', '新しいデッキの名前を入力してください', 'マイデッキ');
    const name = input ? input.trim() : '';
    if (!name) return;

    saveDecksToStorage();
    resetLoadedDeckState();
    const newId = 'deck_' + Date.now();
    decksData[newId] = { name: name, list: "1 統率者の名前\n1 平地", candidate: "" };
    currentDeckId = newId;
    updateDeckSelectorOptions(newId);
    loadCurrentDeckIntoTextarea();
    loadDeckData({ silent: true });
    showToast("「" + name + "」を作成しました");
}

async function renameCurrentDeck() {
    if (!currentDeckId || !decksData[currentDeckId]) return;
    const currentName = decksData[currentDeckId].name;
    const input = await uiPrompt('デッキ名の変更', 'デッキの新しい名前を入力してください', currentName);
    const newName = input ? input.trim() : '';
    if (!newName || newName === currentName) return;

    decksData[currentDeckId].name = newName;
    saveDecksToStorage();
    updateDeckSelectorOptions(currentDeckId);
    showToast("デッキ名を「" + newName + "」に変更しました");
}

async function deleteCurrentDeck() {
    const ids = Object.keys(decksData);
    if (ids.length <= 1) { showToast('最後のデッキは削除できません', 'warn'); return; }
    const deckName = decksData[currentDeckId].name;
    const ok = await uiConfirm('デッキの削除', 'デッキ「' + deckName + '」を削除します。この操作は取り消せません。', '削除する', true);
    if (!ok) return;

    resetLoadedDeckState();
    delete decksData[currentDeckId];
    const remainingIds = Object.keys(decksData);
    currentDeckId = remainingIds[0];
    localStorage.setItem('edh_decks_data', JSON.stringify(decksData));
    updateDeckSelectorOptions(currentDeckId);
    loadCurrentDeckIntoTextarea();
    loadDeckData({ silent: true });
    showToast("デッキ「" + deckName + "」を削除しました");
}

function copyDeckList() {
    const text = document.getElementById('deckInput').value;
    navigator.clipboard.writeText(text).then(() => {
        showToast('メインデッキリストをコピーしました！');
    });
}

function copyCandidateList() {
    const text = document.getElementById('candidateInput').value;
    navigator.clipboard.writeText(text).then(() => {
        showToast('候補カードリストをコピーしました！');
    });
}

function exportDeckFile() {
    saveDecksToStorage();
    if (!currentDeckId || !decksData[currentDeckId]) return;

    const deckObj = decksData[currentDeckId];
    let exportContent = "[Deck]\n" + deckObj.list + "\n\n[Candidate]\n" + (deckObj.candidate || '');
    const blob = new Blob([exportContent], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    const safeName = deckObj.name.replace(/[\\/:*?"<>|]/g, '_');
    a.download = safeName + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast("「" + deckObj.name + ".txt」をダウンロードしました");
}

function importDeckFile(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        const textarea = document.getElementById('deckInput');
        const candidateArea = document.getElementById('candidateInput');
        
        if (text.includes('[Candidate]')) {
            let parts = text.split('[Candidate]');
            let mainPart = parts[0].replace('[Deck]', '').trim();
            let candPart = parts[1].trim();
            if (textarea) textarea.value = mainPart;
            if (candidateArea) candidateArea.value = candPart;
        } else {
            if (textarea) textarea.value = text;
        }
        
        saveDecksToStorage();
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        if (currentDeckId && decksData[currentDeckId]) {
            decksData[currentDeckId].name = baseName;
            updateDeckSelectorOptions(currentDeckId);
        }
        loadDeckData({ silent: true });
        showToast("「" + file.name + "」をインポートしました！");
        event.target.value = '';
    };
    reader.readAsText(file);
}

let toastTimer = null;
function showToast(message, type) {
    const toast = document.getElementById('toastMessage');
    if (!toast) return;
    toast.innerText = message;
    toast.classList.toggle('warn', type === 'warn');
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.classList.remove('show'); }, type === 'warn' ? 3200 : 2200);
}

function sanitizeSearchKeyword(raw) {
    return String(raw || '')
        .replace(/（[^）]*）/g, '')
        .replace(/\([^)]*\)/g, '')
        .replace(/[：:＝=‐-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

let cardSearchSeq = 0;
async function searchCards() {
    const input = document.getElementById('cardSearchInput');
    const resultsContainer = document.getElementById('searchResults');
    if (!input || !resultsContainer) return;

    const rawQuery = input.value.trim();
    if (!rawQuery) { input.focus(); return; }

    resultsContainer.innerHTML = '<span class="status-text">検索中...</span>';
    if (cardSearchMode === 'text') { await searchCardsByText(rawQuery, resultsContainer); return; }
    const cleanQuery = sanitizeSearchKeyword(rawQuery);
    const seq = ++cardSearchSeq;
    
    const queries = [];
    if (cleanQuery) {
        queries.push('!"' + cleanQuery + '" lang:ja');
        queries.push(cleanQuery + ' lang:ja');
        queries.push(cleanQuery);
    }
    if (rawQuery !== cleanQuery) {
        queries.push(rawQuery);
    }

    for (const q of queries) {
        const res = await scryfallSearch(q);
        if (seq !== cardSearchSeq) return;
        if (res.limited) {
            resultsContainer.innerHTML = '<span class="status-text" style="color:var(--warn);">' + SCRYFALL_BUSY_MESSAGE + '</span>';
            return;
        }
        if (res.data.length > 0) {
            renderSearchResults(res.data.slice(0, 15), resultsContainer);
            return;
        }
    }

    resultsContainer.innerHTML = '<span class="status-text">該当するカードが見つかりませんでした。</span>';
}

// -------------------------------------------------------------------------
// カード検索のモード: 'name'（カード名） / 'text'（名前・タイプ・テキストの全文検索）
// -------------------------------------------------------------------------
const CARD_SEARCH_MODE_KEY = 'edh_card_search_mode';
const TEXT_SEARCH_MAX_RESULTS = 30;
let cardSearchMode = 'name';

function setCardSearchMode(mode) {
    cardSearchMode = mode === 'text' ? 'text' : 'name';
    try { localStorage.setItem(CARD_SEARCH_MODE_KEY, cardSearchMode); } catch (e) { /* 保存できなくても動作に支障はない */ }
    const input = document.getElementById('cardSearchInput');
    if (input) input.placeholder = cardSearchMode === 'text' ? '語句（例: カードを引く 飛行）' : 'カード名（日本語 / 英語）';
    document.querySelectorAll('#searchModeToggle button').forEach(b => b.classList.toggle('active', b.dataset.mode === cardSearchMode));
    const opt = document.getElementById('searchTextOptions');
    if (opt) opt.style.display = cardSearchMode === 'text' ? '' : 'none';
}

function initCardSearchMode() {
    let saved = 'name';
    try { saved = localStorage.getItem(CARD_SEARCH_MODE_KEY) || 'name'; } catch (e) { /* 既定のまま */ }
    document.querySelectorAll('#searchModeToggle button').forEach(b => b.addEventListener('click', () => setCardSearchMode(b.dataset.mode)));
    setCardSearchMode(saved);
}

// 統率者の固有色（マナ・コストとルール文中のマナ・シンボルから求める）。例: 'wub'。無色は 'c'
function getCommanderColorIdentity() {
    if (!masterCommander || !hasCardData(masterCommander)) return '';
    const src = (String(masterCommander.manaCost || '') + ' ' + String(masterCommander.oracleText || '')).toLowerCase();
    let colors = '';
    (src.match(/\{[^}]+\}/g) || []).forEach(token => {
        ['w', 'u', 'b', 'r', 'g'].forEach(c => {
            if (!colors.includes(c) && new RegExp('(^|[^a-z])' + c + '([^a-z]|$)').test(token.replace(/[{}]/g, ''))) colors += c;
        });
    });
    return ['w', 'u', 'b', 'r', 'g'].filter(c => colors.includes(c)).join('') || 'c';
}

// 入力した語句をすべて含むカードを探す（各語は カード名・タイプ・テキスト のどれかに含まれればよい）
function buildTextSearchQuery(rawQuery) {
    const words = String(rawQuery || '').replace(/["\\]/g, ' ').split(/[\s\u3000]+/).filter(Boolean).slice(0, 6);
    return words.map(w => '(o:"' + w + '" or t:"' + w + '" or name:"' + w + '")').join(' ');
}

async function searchCardsByText(rawQuery, resultsContainer) {
    const base = buildTextSearchQuery(rawQuery);
    if (!base) { resultsContainer.innerHTML = ''; return; }
    const seq = ++cardSearchSeq;

    const limitEl = document.getElementById('searchLimitToCommander');
    const identity = (limitEl && limitEl.checked) ? getCommanderColorIdentity() : '';
    const scope = (identity ? ' id<=' + identity : '') + ' f:commander order:edhrec';
    // 日本語版を優先し、見つからなければ言語を問わず探す
    const queries = [base + ' lang:ja' + scope, base + scope];

    for (const q of queries) {
        const res = await scryfallSearch(q, { unique: 'cards' });
        if (seq !== cardSearchSeq) return;
        if (res.limited) {
            resultsContainer.innerHTML = '<span class="status-text" style="color:var(--warn);">' + SCRYFALL_BUSY_MESSAGE + '</span>';
            return;
        }
        if (res.data.length > 0) {
            renderSearchResults(res.data.slice(0, TEXT_SEARCH_MAX_RESULTS), resultsContainer, {
                total: res.total, showText: true, scopeLabel: identity ? '統率者の色のみ' : '全色'
            });
            return;
        }
    }
    resultsContainer.innerHTML = '<span class="status-text">該当するカードが見つかりませんでした。' +
        (identity ? '「統率者の色に限定」を外すと見つかるかもしれません。' : '') + '</span>';
}

// 検索結果に添える、タイプとテキストの抜粋
function searchResultTextOf(cardData) {
    const faces = Array.isArray(cardData.card_faces) ? cardData.card_faces : [];
    const type = cardData.printed_type_line || cardData.type_line || '';
    const text = cardData.printed_text || cardData.oracle_text ||
        faces.map(f => f.printed_text || f.oracle_text || '').filter(Boolean).join(' // ');
    return { type: type, text: String(text || '').replace(/\s+/g, ' ').trim() };
}

function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderSearchResults(items, resultsContainer, opts) {
    const o = opts || {};
    resultsContainer.innerHTML = '';
    resultsContainer.classList.toggle('text-mode', !!o.showText);
    const head = document.createElement('div');
    head.className = 'search-results-head';
    const countLabel = (o.total && o.total > items.length)
        ? '検索結果 ' + o.total + '件中 上位' + items.length + '件'
        : '検索結果 ' + items.length + '件';
    head.innerHTML = '<span>' + countLabel + (o.showText ? '<span class="srh-sub">人気順 ／ ' + o.scopeLabel + '</span>' : '') + '</span><button type="button">✕ 閉じる</button>';
    head.querySelector('button').addEventListener('click', () => { resultsContainer.innerHTML = ''; });
    resultsContainer.appendChild(head);
    items.forEach(cardData => {
        const cardName = cardData.printed_name || cardData.name;
        let imageUrl = '';
        if (cardData.image_uris) { imageUrl = cardData.image_uris.small; }
        else if (cardData.card_faces && cardData.card_faces[0].image_uris) { imageUrl = cardData.card_faces[0].image_uris.small; }

        const facesInfo = extractFacesFromScryfall(cardData);
        const dfcBadge = facesInfo.backFace ? ' <span style="color:#f1c40f; font-size:9px;">[両面]</span>' : '';

        const div = document.createElement('div');
        div.className = 'search-result-item';

        let textHtml = '';
        if (o.showText) {
            const info = searchResultTextOf(cardData);
            textHtml = '<div class="sr-text" title="' + escapeHtml(info.type + '\n' + info.text) + '">' +
                '<span class="sr-type">' + escapeHtml(info.type) + '</span> ' + escapeHtml(info.text) + '</div>';
        }

        div.innerHTML = '<img src="' + imageUrl + '" alt="' + cardName + '" title="クリックで拡大">' +
            '<div class="sr-name">' + cardName + dfcBadge + textHtml + '</div>' +
            '<div class="sr-actions">' +
            '<button class="secondary-btn accent btn-add-main" title="メインデッキに追加">＋メイン</button>' +
            '<button class="secondary-btn btn-add-cand" title="候補カード枠に追加">＋候補</button>' +
            '</div>';

        div.querySelector('img').addEventListener('click', () => {
            const normalImg = facesInfo.frontImageUrl || imageUrl;
            openModal(normalImg, cardName);
        });
        
        div.querySelector('.btn-add-main').addEventListener('click', () => addCardToTextArea(cardName, 'main', cardData));
        div.querySelector('.btn-add-cand').addEventListener('click', () => addCardToTextArea(cardName, 'candidate', cardData));
        resultsContainer.appendChild(div);
    });
}

function addCardToTextArea(cardName, targetType, cardDataObj = null) {
    const targetId = targetType === 'main' ? 'deckInput' : 'candidateInput';
    const textarea = document.getElementById(targetId);
    
    if (cardDataObj) {
        let cache = getCardCache();
        const facesInfo = extractFacesFromScryfall(cardDataObj);

        let typeLine = cardDataObj.type_line || '';
        let oracleText = cardDataObj.oracle_text || (cardDataObj.card_faces ? cardDataObj.card_faces.map(f => f.oracle_text).join(' ') : '') || '';
        let manaCost = cardDataObj.mana_cost || (cardDataObj.card_faces ? cardDataObj.card_faces[0].mana_cost : '') || '';
        let cmc = cardDataObj.cmc !== undefined ? cardDataObj.cmc : 0;
        let basicLands = ['平地', '島', '沼', '山', '森', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
        let isLand = basicLands.includes(cardName) || typeLine.toLowerCase().includes('land');

        let cardObj = {
            uid: 'card_' + Math.random().toString(36).substr(2, 9),
            name: cardName,
            imageUrl: facesInfo.frontImageUrl || '',
            backFace: facesInfo.backFace,
            typeLine: typeLine,
            oracleText: oracleText,
            manaCost: manaCost,
            cmc: cmc,
            isLand: isLand,
            producedMana: Array.isArray(cardDataObj.produced_mana) ? cardDataObj.produced_mana : []
        };

        cache[cardName] = createSafeCardObject(cardObj, cardName);
        saveCardCache(cache);
    }

    if (textarea) {
        let val = textarea.value.trim();
        textarea.value = val ? (val + '\n1 ' + cardName) : ('1 ' + cardName);
        saveDecksToStorage();
        showToast("🎵「" + cardName + "」を" + (targetType === 'main' ? 'メイン' : '候補枠') + "に追加しました");
        loadDeckData();
    }
}

function openSwapModal(candidateName) {
    currentCandidateToSwap = candidateName;
    const deckInput = document.getElementById('deckInput');
    if (!deckInput) return;

    let mainLines = deckInput.value.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    let mainCardNames = [];
    for (let i = 1; i < mainLines.length; i++) {
        let m = mainLines[i].match(/^(\d+)\s+(.+)$/);
        if (m) {
            let name = m[2].trim();
            if (!mainCardNames.includes(name)) mainCardNames.push(name);
        } else if (mainLines[i]) {
            if (!mainCardNames.includes(mainLines[i])) mainCardNames.push(mainLines[i]);
        }
    }

    const container = document.getElementById('swapCardListContainer');
    if (!container) return;
    container.innerHTML = '';

    if (mainCardNames.length === 0) {
        container.innerHTML = '<span class="status-text">メインデッキにカードがありません。</span>';
        return;
    }

    mainCardNames.forEach((name) => {
        let btn = document.createElement('button');
        btn.className = 'list-btn';
        btn.innerHTML = '🔄 <b>' + name + '</b> と入れ替える';
        btn.addEventListener('click', () => executeSwap(name));
        container.appendChild(btn);
    });

    const modal = document.getElementById('swapModal');
    if (modal) modal.classList.add('show');
}

function closeSwapModal() {
    const modal = document.getElementById('swapModal');
    if (modal) modal.classList.remove('show');
    currentCandidateToSwap = null;
}

function executeSwap(targetMainName) {
    if (!currentCandidateToSwap) return;
    let candidateName = currentCandidateToSwap;
    closeSwapModal();

    const deckInput = document.getElementById('deckInput');
    const candidateInput = document.getElementById('candidateInput');
    if (!deckInput || !candidateInput) return;

    let mainLines = deckInput.value.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    let candLines = candidateInput.value.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    let foundMainLineIdx = -1;
    for (let i = 1; i < mainLines.length; i++) {
        let m = mainLines[i].match(/^(\d+)\s+(.+)$/);
        let name = m ? m[2].trim() : mainLines[i];
        if (name.toLowerCase() === targetMainName.toLowerCase()) {
            foundMainLineIdx = i;
            break;
        }
    }

    if (foundMainLineIdx !== -1) {
        let lineStr = mainLines[foundMainLineIdx];
        let m = lineStr.match(/^(\d+)\s+(.+)$/);
        let count = m ? parseInt(m[1], 10) : 1;
        if (count > 1) {
            mainLines[foundMainLineIdx] = (count - 1) + ' ' + targetMainName;
        } else {
            mainLines.splice(foundMainLineIdx, 1);
        }
    }

    let candIdx = -1;
    for (let i = 0; i < candLines.length; i++) {
        let m = candLines[i].match(/^(\d+)\s+(.+)$/);
        let name = m ? m[2].trim() : candLines[i];
        if (name.toLowerCase() === candidateName.toLowerCase()) {
            candIdx = i;
            break;
        }
    }

    if (candIdx !== -1) {
        let lineStr = candLines[candIdx];
        let m = lineStr.match(/^(\d+)\s+(.+)$/);
        let count = m ? parseInt(m[1], 10) : 1;
        if (count > 1) {
            candLines[candIdx] = (count - 1) + ' ' + candidateName;
        } else {
            candLines.splice(candIdx, 1);
        }
    }

    let existingMainTargetIdx = -1;
    for (let i = 1; i < mainLines.length; i++) {
        let m = mainLines[i].match(/^(\d+)\s+(.+)$/);
        let name = m ? m[2].trim() : mainLines[i];
        if (name.toLowerCase() === candidateName.toLowerCase()) {
            existingMainTargetIdx = i;
            break;
        }
    }
    if (existingMainTargetIdx !== -1) {
        let m = mainLines[existingMainTargetIdx].match(/^(\d+)\s+(.+)$/);
        let count = m ? parseInt(m[1], 10) : 1;
        mainLines[existingMainTargetIdx] = (count + 1) + ' ' + candidateName;
    } else {
        mainLines.push('1 ' + candidateName);
    }

    let existingCandTargetIdx = -1;
    for (let i = 0; i < candLines.length; i++) {
        let m = candLines[i].match(/^(\d+)\s+(.+)$/);
        let name = m ? m[2].trim() : candLines[i];
        if (name.toLowerCase() === targetMainName.toLowerCase()) {
            existingCandTargetIdx = i;
            break;
        }
    }
    if (existingCandTargetIdx !== -1) {
        let m = candLines[existingCandTargetIdx].match(/^(\d+)\s+(.+)$/);
        let count = m ? parseInt(m[1], 10) : 1;
        candLines[existingCandTargetIdx] = (count + 1) + ' ' + targetMainName;
    } else {
        candLines.push('1 ' + targetMainName);
    }

    deckInput.value = mainLines.join('\n');
    candidateInput.value = candLines.join('\n');

    saveDecksToStorage();
    loadDeckData();
    showToast("「" + targetMainName + "」を外し、「" + candidateName + "」に入れ替えました！");
}

function nextStep() {
    currentStepIndex++;
    if (currentStepIndex >= stepsOrder.length) { currentStepIndex = 0; turnNumber++; }
    updateTurnDisplay();
}

function setStep(stepName) {
    const idx = stepsOrder.indexOf(stepName);
    if (idx !== -1) { currentStepIndex = idx; updateTurnDisplay(); }
}

function updateTurnDisplay() {
    const turnDisplay = document.getElementById('turnDisplay');
    if (turnDisplay) turnDisplay.innerText = "第" + turnNumber + "ターン";
    stepsOrder.forEach((step, idx) => {
        const el = document.getElementById('step-' + step);
        if (el) {
            if (idx === currentStepIndex) { el.classList.add('active'); }
            else { el.classList.remove('active'); }
        }
    });
}

function clearMana() {
    manaPool = { w: 0, u: 0, b: 0, r: 0, g: 0, c: 0 };
    updateCountersDisplay();
}

function adjustMana(colorKey, delta) {
    if (!manaPool || manaPool[colorKey] === undefined) return;
    manaPool[colorKey] = Math.max(0, (manaPool[colorKey] || 0) + delta);
    updateCountersDisplay();
}

async function editManaPrompt(colorKey) {
    if (!manaPool || manaPool[colorKey] === undefined) return;
    const labels = { w: '白 (W)', u: '青 (U)', b: '黒 (B)', r: '赤 (R)', g: '緑 (G)', c: '無色 (C)' };
    const currentVal = manaPool[colorKey] || 0;
    const input = await uiPrompt((labels[colorKey] || colorKey.toUpperCase()) + ' マナ', 'マナの数を入力してください（0以上の整数）', String(currentVal));
    if (input === null) return;
    const parsed = parseInt(input.trim(), 10);
    if (isNaN(parsed)) {
        showToast('0以上の整数を入力してください', 'warn');
        return;
    }
    manaPool[colorKey] = Math.max(0, parsed);
    updateCountersDisplay();
}

function adjustOpponentLife(amount) {
    opponentLife += amount;
    updateOpponentLifeDisplay();
}

function updateOpponentLifeDisplay() {
    const lifeEl = document.getElementById('opponentLifeDisplay');
    if (lifeEl) {
        lifeEl.innerText = opponentLife;
    }
}

function adjustCommanderTax(amount) {
    commanderCastCount = Math.max(0, commanderCastCount + amount);
    updateCountersDisplay();
}

function updateCountersDisplay() {
    if (document.getElementById('manaW')) document.getElementById('manaW').innerText = manaPool.w;
    if (document.getElementById('manaU')) document.getElementById('manaU').innerText = manaPool.u;
    if (document.getElementById('manaB')) document.getElementById('manaB').innerText = manaPool.b;
    if (document.getElementById('manaR')) document.getElementById('manaR').innerText = manaPool.r;
    if (document.getElementById('manaG')) document.getElementById('manaG').innerText = manaPool.g;
    if (document.getElementById('manaC')) document.getElementById('manaC').innerText = manaPool.c;
    ['w', 'u', 'b', 'r', 'g', 'c'].forEach(k => {
        const cell = document.getElementById('manaCell' + k.toUpperCase());
        if (cell) cell.classList.toggle('has-mana', (manaPool[k] || 0) > 0);
    });
    if (document.getElementById('commanderTaxCount')) document.getElementById('commanderTaxCount').innerText = commanderCastCount + '回';
    if (document.getElementById('commanderTaxCost')) document.getElementById('commanderTaxCost').innerText = '追加: ' + (commanderCastCount * 2) + 'マナ';
}

function setupDropZone(element, dropCallback) {
    if (!element) return;
    element.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (draggedCardUid) element.classList.add('zone-drag-over');
    });
    element.addEventListener('dragleave', (e) => {
        if (!element.contains(e.relatedTarget)) element.classList.remove('zone-drag-over');
    });
    element.addEventListener('drop', (e) => {
        element.classList.remove('zone-drag-over');
        dropCallback(e);
    });
}

function switchTab(tabName) {
    const tabBuilder = document.getElementById('tabBuilder');
    const tabPlay = document.getElementById('tabPlay');
    const viewBuilder = document.getElementById('viewBuilder');
    const viewPlay = document.getElementById('viewPlay');

    if (tabBuilder) tabBuilder.classList.remove('active');
    if (tabPlay) tabPlay.classList.remove('active');
    if (viewBuilder) viewBuilder.classList.remove('active');
    if (viewPlay) viewPlay.classList.remove('active');

    if (tabName === 'builder') {
        if (tabBuilder) tabBuilder.classList.add('active');
        if (viewBuilder) viewBuilder.classList.add('active');
    } else {
        if (tabPlay) tabPlay.classList.add('active');
        if (viewPlay) viewPlay.classList.add('active');
        const validCards = (masterDeck || []).filter(c => c && typeof c === 'object');
        const emptyState = document.getElementById('playEmptyState');
        if (emptyState) emptyState.style.display = (masterCommander || validCards.length > 0) ? 'none' : 'flex';
        if ((masterCommander || validCards.length > 0) && library.length === 0 && hand.length === 0 && battlefield.length === 0) {
            startNewGame();
        }
    }
}

// 拡大ビューアの状態。items は { name, imageUrl, backName, backImageUrl } の配列
let viewerItems = [];
let viewerIndex = 0;
let viewerShowBack = false;

function openModal(imageUrl, cardName) {
    openCardViewer([{ name: cardName, imageUrl: imageUrl }], 0);
}

// カードを1枚ずつ拡大表示する。← → キー・スワイプ・左右のボタンで前後に移動できる
function openCardViewer(items, startIndex) {
    viewerItems = (items || []).filter(it => it && it.imageUrl);
    if (viewerItems.length === 0) return;
    viewerIndex = Math.min(Math.max(startIndex || 0, 0), viewerItems.length - 1);
    viewerShowBack = false;
    const imageModal = document.getElementById('imageModal');
    if (imageModal) {
        imageModal.classList.toggle('single', viewerItems.length === 1);
        imageModal.classList.add('show');
    }
    renderCardViewer();
}

// Scryfall の画像 URL なら高解像度版の URL を返す（それ以外は空文字）
function largeImageUrlOf(url) {
    return /^https:\/\/cards\.scryfall\.io\/normal\//.test(url || '') ? url.replace('/normal/', '/large/') : '';
}

function renderCardViewer() {
    const item = viewerItems[viewerIndex];
    const modalImg = document.getElementById('modalImg');
    const modalCaption = document.getElementById('modalCaption');
    const flipBtn = document.getElementById('viewerFlipBtn');
    if (!item || !modalImg) return;

    const showBack = viewerShowBack && !!item.backImageUrl;
    const url = showBack ? item.backImageUrl : item.imageUrl;
    const name = showBack ? (item.backName || item.name) : item.name;
    modalImg.src = url;
    modalImg.alt = name;
    modalImg.dataset.shown = url;

    // まず一覧と同じ画像をすぐ出し、高解像度版が読み込めたら差し替える
    const large = largeImageUrlOf(url);
    if (large) {
        const loader = new Image();
        loader.onload = () => { if (modalImg.dataset.shown === url && isModalOpen('imageModal')) modalImg.src = large; };
        loader.src = large;
    }

    const many = viewerItems.length > 1;
    if (modalCaption) {
        modalCaption.innerText = name + (many ? '　' + (viewerIndex + 1) + ' / ' + viewerItems.length : '') +
            (many ? ' ― ← → キーまたはスワイプで移動、Esc で閉じる' : ' ― クリックまたは Esc で閉じる');
    }
    if (flipBtn) {
        flipBtn.style.display = item.backImageUrl ? '' : 'none';
        flipBtn.innerText = showBack ? '🔄 表面へ' : '🔄 裏面を見る';
    }

    // 先頭・末尾では、それ以上進めない側のボタンを無効にする
    const prevBtn = document.getElementById('viewerPrevBtn');
    const nextBtn = document.getElementById('viewerNextBtn');
    if (prevBtn) prevBtn.disabled = viewerIndex <= 0;
    if (nextBtn) nextBtn.disabled = viewerIndex >= viewerItems.length - 1;

    // 前後のカードを先読みしておく
    if (many) {
        [-1, 1].forEach(d => {
            const n = viewerItems[viewerIndex + d];
            if (n && n.imageUrl) { const pre = new Image(); pre.src = n.imageUrl; }
        });
    }
}

function stepCardViewer(delta) {
    if (viewerItems.length < 2) return;
    // 先頭・末尾では止まる（反対側へは回り込まない）
    const next = Math.min(Math.max(viewerIndex + delta, 0), viewerItems.length - 1);
    if (next === viewerIndex) return;
    viewerIndex = next;
    viewerShowBack = false;
    renderCardViewer();
}

function flipCardViewer() {
    const item = viewerItems[viewerIndex];
    if (!item || !item.backImageUrl) return;
    viewerShowBack = !viewerShowBack;
    renderCardViewer();
}

// 拡大ビューアを開いている間のキー操作。処理したら true を返す
function handleViewerKey(e) {
    if (!isModalOpen('imageModal') || isModalOpen('dialogModal')) return false;
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'ArrowLeft') stepCardViewer(-1);
    else if (e.key === 'ArrowRight' || e.key === ' ') stepCardViewer(1);
    else if (e.key === 'Home') stepCardViewer(-viewerIndex);
    else if (e.key === 'End') stepCardViewer(viewerItems.length - 1 - viewerIndex);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key.toLowerCase() === 'f') flipCardViewer();
    else return false;
    e.preventDefault();
    return true;
}

// 拡大ビューアのボタン・背景クリック・スワイプ操作を登録する
function initCardViewer() {
    const modal = document.getElementById('imageModal');
    if (!modal) return;
    const on = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    };
    on('viewerPrevBtn', () => stepCardViewer(-1));
    on('viewerNextBtn', () => stepCardViewer(1));
    on('viewerFlipBtn', flipCardViewer);
    on('viewerCloseBtn', closeModal);

    let suppressClick = false;
    modal.addEventListener('click', (e) => {
        if (suppressClick) { suppressClick = false; return; }
        // 複数枚のときは画像の左右半分で前後に移動、背景で閉じる。1枚だけのときはどこでも閉じる
        if (viewerItems.length > 1 && e.target && e.target.id === 'modalImg') {
            const r = e.target.getBoundingClientRect();
            stepCardViewer(e.clientX < r.left + r.width / 2 ? -1 : 1);
            return;
        }
        closeModal();
    });

    let startX = 0, startY = 0, tracking = false;
    modal.addEventListener('touchstart', (e) => {
        tracking = e.touches.length === 1;
        if (tracking) { startX = e.touches[0].clientX; startY = e.touches[0].clientY; }
    }, { passive: true });
    modal.addEventListener('touchend', (e) => {
        if (!tracking) return;
        tracking = false;
        const t = e.changedTouches[0];
        const dx = t.clientX - startX, dy = t.clientY - startY;
        if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        // 左へスワイプで次、右へスワイプで前。直後に来るクリックは無視する
        stepCardViewer(dx < 0 ? 1 : -1);
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 400);
    }, { passive: true });
}

function closeModal() {
    const imageModal = document.getElementById('imageModal');
    if (imageModal) imageModal.classList.remove('show');
}

// デッキ構築画面に今表示されているカードを、表示順のままビューア用の一覧にする
function collectBuilderViewerItems() {
    return [...document.querySelectorAll('#previewScrollArea .card-wrapper')]
        .filter(el => el.dataset.viewerImg)
        .map(el => ({ el: el, name: el.dataset.viewerName, imageUrl: el.dataset.viewerImg, backName: el.dataset.viewerBackName || '', backImageUrl: el.dataset.viewerBackImg || '' }));
}

function openSearchModal() {
    if (library.length === 0) { showToast('山札が空です', 'warn'); return; }
    renderSearchGrid();
    const searchModal = document.getElementById('searchModal');
    if (searchModal) searchModal.classList.add('show');
}

function closeSearchModal() {
    shuffleLibrary();
    const searchModal = document.getElementById('searchModal');
    if (searchModal) searchModal.classList.remove('show');
    renderPlayBoard();
}

function shuffleLibrary() {
    for (let i = library.length - 1; i > 0; i--) {
        let j = Math.floor(Math.random() * (i + 1));
        [library[i], library[j]] = [library[j], library[i]];
    }
}

function searchTakeToHand(uid) {
    const idx = library.findIndex(c => c && typeof c === 'object' && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = library.splice(idx, 1)[0];
        if (card) { 
            let safeC = createSafeCardObject(card);
            safeC.tapped = false; 
            safeC.isFlipped = false;
            hand.push(safeC); 
        }
        renderSearchGrid();
    }
}

function searchTakeToBattlefield(uid, isLand) {
    const idx = library.findIndex(c => c && typeof c === 'object' && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = library.splice(idx, 1)[0];
        if (card) { 
            let safeC = createSafeCardObject(card);
            safeC.tapped = false; 
            safeC.isFlipped = false;
            safeC.isLand = isLand; 
            battlefield.push(safeC); 
        }
        renderSearchGrid();
    }
}

function renderSearchGrid() {
    const grid = document.getElementById('searchCardGrid');
    if (!grid) return;
    grid.innerHTML = '';
    library = (library || []).filter(c => c && typeof c === 'object').map(c => createSafeCardObject(c));
    if (library.length === 0) { grid.innerHTML = '<span class="status-text" style="padding:20px; grid-column:1 / -1;">山札のカードがすべてなくなりました。</span>'; return; }

    library.forEach((card) => {
        const safeCard = createSafeCardObject(card);
        const wrapper = document.createElement('div');
        wrapper.className = 'card-wrapper';
        const img = document.createElement('div');
        img.className = 'card-frame';
        img.innerHTML = '<div class="card-visual">' + buildCardVisualHtml(safeCard, false) + '</div>';
        const imgEl = img.querySelector('img');
        if (imgEl) imgEl.addEventListener('click', () => openModal(safeCard.imageUrl, safeCard.name));
        const nameEl = document.createElement('div');
        nameEl.className = 'card-name';
        nameEl.title = safeCard.name;
        nameEl.innerText = safeCard.name;

        const actions = document.createElement('div');
        actions.className = 'card-mini-actions';
        const btnHand = document.createElement('button');
        btnHand.className = 'mini-btn';
        btnHand.innerText = '手札へ';
        btnHand.addEventListener('click', () => searchTakeToHand(safeCard.uid));

        const btnBf = document.createElement('button');
        btnBf.className = 'mini-btn';
        btnBf.innerText = safeCard.isLand ? '場(土地)' : '場(呪文)';
        btnBf.addEventListener('click', () => searchTakeToBattlefield(safeCard.uid, safeCard.isLand));

        actions.appendChild(btnHand);
        actions.appendChild(btnBf);
        wrapper.appendChild(img);
        wrapper.appendChild(nameEl);
        wrapper.appendChild(actions);
        grid.appendChild(wrapper);
    });
}

// =========================================================================
// トークン生成
// =========================================================================
function openTokenModal() {
    const nameInput = document.getElementById('tokenNameInput');
    const countInput = document.getElementById('tokenCountInput');
    const isLandCheck = document.getElementById('tokenIsLandInput');
    if (nameInput && !nameInput.value.trim()) nameInput.value = '宝物';
    if (countInput) countInput.value = '1';
    if (isLandCheck) isLandCheck.checked = false;

    const modal = document.getElementById('tokenModal');
    if (modal) modal.classList.add('show');
}

function setTokenPreset(name, isLand = false) {
    const nameInput = document.getElementById('tokenNameInput');
    const isLandCheck = document.getElementById('tokenIsLandInput');
    if (nameInput) nameInput.value = name;
    if (isLandCheck) isLandCheck.checked = isLand;
}

function closeTokenModal() {
    const modal = document.getElementById('tokenModal');
    if (modal) modal.classList.remove('show');
}

function createTokensToBattlefield() {
    const nameInput = document.getElementById('tokenNameInput');
    const countInput = document.getElementById('tokenCountInput');
    const isLandCheck = document.getElementById('tokenIsLandInput');

    const rawName = nameInput ? nameInput.value.trim() : '';
    const tokenName = rawName || 'トークン';
    const count = Math.max(1, Math.min(50, parseInt(countInput ? countInput.value : '1', 10) || 1));
    const isLand = !!(isLandCheck && isLandCheck.checked);

    for (let i = 0; i < count; i++) {
        const tokenCard = createSafeCardObject({
            uid: 'token_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
            name: tokenName,
            imageUrl: '',
            typeLine: isLand ? 'Token Land' : 'Token',
            isLand: isLand,
            isToken: true,
            counters: 0,
            attachedToUid: null,
            tapped: false,
            manaSources: []
        }, tokenName);
        battlefield.push(tokenCard);
    }

    closeTokenModal();
    renderPlayBoard();
    showToast("「" + tokenName + "」トークンを" + count + "体生成しました！");
}

// =========================================================================
// カウンター付与・増減
// =========================================================================
function adjustCardCounter(uid, delta) {
    const card = (battlefield || []).find(c => c && String(c.uid) === String(uid));
    if (!card) return;
    const current = typeof card.counters === 'number' ? card.counters : 0;
    card.counters = Math.max(0, current + delta);
    renderPlayBoard();
}

// =========================================================================
// 装備品・エンチャント装着機能
// =========================================================================
function openAttachModal(sourceUid) {
    const sourceCard = (battlefield || []).find(c => c && String(c.uid) === String(sourceUid));
    if (!sourceCard) return;

    const candidates = (battlefield || []).filter(c => c && String(c.uid) !== String(sourceUid));
    const listContainer = document.getElementById('attachTargetListContainer');
    const titleEl = document.getElementById('attachModalTitle');
    if (!listContainer) return;

    attachingSourceUid = String(sourceUid);
    const dispSource = getDisplayCardFace(sourceCard);
    if (titleEl) {
        titleEl.innerText = '📎 「' + dispSource.name + '」をどのカードに装着しますか？';
    }
    listContainer.innerHTML = '';

    if (candidates.length === 0) {
        listContainer.innerHTML = '<span class="status-text" style="color:var(--text-muted);">戦場に装着先となる他のパーマネントがありません。</span>';
    } else {
        candidates.forEach(target => {
            const dispTarget = getDisplayCardFace(target);
            const btn = document.createElement('button');
            btn.className = 'list-btn';
            const kindLabel = target.isCommander ? ' [統率者]' : (target.isToken ? ' [トークン]' : (target.isLand ? ' [土地]' : ''));
            btn.innerHTML = '📎 <b>' + dispTarget.name + '</b>' + kindLabel + ' に装着する';
            btn.addEventListener('click', () => attachCardToTarget(attachingSourceUid, String(target.uid)));
            listContainer.appendChild(btn);
        });
    }

    const modal = document.getElementById('attachModal');
    if (modal) modal.classList.add('show');
}

function closeAttachModal() {
    const modal = document.getElementById('attachModal');
    if (modal) modal.classList.remove('show');
    attachingSourceUid = null;
}

function attachCardToTarget(sourceUid, targetUid) {
    const sourceCard = (battlefield || []).find(c => c && String(c.uid) === String(sourceUid));
    const targetCard = (battlefield || []).find(c => c && String(c.uid) === String(targetUid));
    if (!sourceCard || !targetCard) return;

    if (targetCard.attachedToUid && String(targetCard.attachedToUid) === String(sourceCard.uid)) {
        targetCard.attachedToUid = null;
    }
    sourceCard.attachedToUid = String(targetCard.uid);
    closeAttachModal();
    renderPlayBoard();
    showToast("「" + getDisplayCardFace(sourceCard).name + "」を「" + getDisplayCardFace(targetCard).name + "」の下に装着しました");
}

function detachCard(sourceUid) {
    const sourceCard = (battlefield || []).find(c => c && String(c.uid) === String(sourceUid));
    if (!sourceCard) return;

    sourceCard.attachedToUid = null;
    renderPlayBoard();
    showToast("「" + getDisplayCardFace(sourceCard).name + "」の装着を解除しました");
}

function clearAttachmentsOnTargetLeave(targetUid) {
    (battlefield || []).forEach(c => {
        if (c && String(c.attachedToUid) === String(targetUid)) {
            c.attachedToUid = null;
        }
    });
}

// =========================================================================
// ライブラリー操作（上からX枚見る・移動・並べ替え）
// =========================================================================
function openPeekModal() {
    if (!Array.isArray(library) || library.length === 0) {
        showToast('山札が空です', 'warn');
        return;
    }
    const countInput = document.getElementById('peekCountInput');
    let requested = parseInt(countInput ? countInput.value : '3', 10);
    if (isNaN(requested) || requested < 1) requested = 3;

    const actualCount = Math.min(requested, library.length);
    topPeekCards = [];
    for (let i = 0; i < actualCount; i++) {
        const card = library.pop();
        if (card) topPeekCards.push(createSafeCardObject(card));
    }

    renderPeekModal();
    const modal = document.getElementById('peekModal');
    if (modal) modal.classList.add('show');
}

function renderPeekModal() {
    const grid = document.getElementById('peekCardGrid');
    const info = document.getElementById('peekInfoText');
    if (!grid) return;

    if (info) {
        info.innerText = '見ているカード: ' + topPeekCards.length + '枚 ／ 残りの山札: ' + library.length + '枚（左から順に1枚目・2枚目…）';
    }

    grid.innerHTML = '';
    if (topPeekCards.length === 0) {
        grid.innerHTML = '<span class="status-text" style="padding:20px;">確認中のカードはありません。「完了して閉じる」を押してください。</span>';
        return;
    }

    topPeekCards.forEach((card, idx) => {
        const safeCard = createSafeCardObject(card);
        const wrapper = document.createElement('div');
        wrapper.className = 'card-wrapper';

        let imgHtml = safeCard.imageUrl
            ? '<img src="' + safeCard.imageUrl + '" alt="' + safeCard.name + '">'
            : '<div class="card-visual"><div class="card-placeholder"><span class="ph-name">' + safeCard.name + '</span></div></div>';

        wrapper.innerHTML = imgHtml +
            '<div class="card-name" style="color:#fff; font-weight:bold;" title="' + safeCard.name + '">' + (idx + 1) + '. ' + safeCard.name + '</div>';

        const imgEl = wrapper.querySelector('img');
        if (imgEl && safeCard.imageUrl) {
            imgEl.addEventListener('click', () => openModal(safeCard.imageUrl, safeCard.name));
        }

        const btnCol = document.createElement('div');
        btnCol.style.cssText = 'display:flex; flex-direction:column; gap:2px; width:100%; margin-top:4px;';

        const row1 = document.createElement('div');
        row1.style.cssText = 'display:flex; gap:2px;';

        const btnHand = document.createElement('button');
        btnHand.className = 'mini-btn';
        btnHand.style.background = '#2ecc71';
        btnHand.style.color = '#000';
        btnHand.style.fontWeight = 'bold';
        btnHand.innerText = '手札へ';
        btnHand.addEventListener('click', () => peekMoveToHand(idx));

        const btnGy = document.createElement('button');
        btnGy.className = 'mini-btn';
        btnGy.style.background = '#7f8c8d';
        btnGy.innerText = '墓地へ';
        btnGy.addEventListener('click', () => peekMoveToGraveyard(idx));

        row1.appendChild(btnHand);
        row1.appendChild(btnGy);

        const row2 = document.createElement('div');
        row2.style.cssText = 'display:flex; gap:2px;';

        const btnTop = document.createElement('button');
        btnTop.className = 'mini-btn';
        btnTop.style.background = '#2980b9';
        btnTop.innerText = '山札の上';
        btnTop.addEventListener('click', () => peekMoveToTop(idx));

        const btnBot = document.createElement('button');
        btnBot.className = 'mini-btn';
        btnBot.style.background = '#8e44ad';
        btnBot.innerText = '山札の下';
        btnBot.addEventListener('click', () => peekMoveToBottom(idx));

        row2.appendChild(btnTop);
        row2.appendChild(btnBot);

        btnCol.appendChild(row1);
        btnCol.appendChild(row2);
        wrapper.appendChild(btnCol);
        grid.appendChild(wrapper);
    });
}

function peekMoveToHand(idx) {
    const removed = topPeekCards.splice(idx, 1)[0];
    if (removed) {
        removed.tapped = false;
        removed.isFlipped = false;
        hand.push(createSafeCardObject(removed));
        showToast("「" + removed.name + "」を手札に加えました");
    }
    renderPeekModal();
}

function peekMoveToGraveyard(idx) {
    const removed = topPeekCards.splice(idx, 1)[0];
    if (removed) {
        removed.tapped = false;
        removed.isFlipped = false;
        graveyard.push(createSafeCardObject(removed));
        showToast("「" + removed.name + "」を墓地に送りました");
    }
    renderPeekModal();
}

function peekMoveToTop(idx) {
    const removed = topPeekCards.splice(idx, 1)[0];
    if (removed) {
        removed.isFlipped = false;
        library.push(createSafeCardObject(removed));
        showToast("「" + removed.name + "」を山札の一番上に置きました");
    }
    renderPeekModal();
}

function peekMoveToBottom(idx) {
    const removed = topPeekCards.splice(idx, 1)[0];
    if (removed) {
        removed.isFlipped = false;
        library.unshift(createSafeCardObject(removed));
        showToast("「" + removed.name + "」を山札の一番下に送りました");
    }
    renderPeekModal();
}

function peekAllToTop() {
    for (let i = topPeekCards.length - 1; i >= 0; i--) {
        const c = createSafeCardObject(topPeekCards[i]);
        c.isFlipped = false;
        library.push(c);
    }
    topPeekCards = [];
    closePeekModal();
    showToast("残りのカードを山札の上に戻しました");
}

function peekAllToBottom() {
    topPeekCards.forEach(c => {
        const safeC = createSafeCardObject(c);
        safeC.isFlipped = false;
        library.unshift(safeC);
    });
    topPeekCards = [];
    closePeekModal();
    showToast("残りのカードを山札の下に送りました");
}

function peekAllShuffle() {
    topPeekCards.forEach(c => {
        const safeC = createSafeCardObject(c);
        safeC.isFlipped = false;
        library.push(safeC);
    });
    topPeekCards = [];
    shuffleLibrary();
    closePeekModal();
    showToast("残りのカードを山札に戻してシャッフルしました");
}

function closePeekModal() {
    if (topPeekCards.length > 0) {
        for (let i = topPeekCards.length - 1; i >= 0; i--) {
            const c = createSafeCardObject(topPeekCards[i]);
            c.isFlipped = false;
            library.push(c);
        }
        topPeekCards = [];
    }
    const modal = document.getElementById('peekModal');
    if (modal) modal.classList.remove('show');
    renderPlayBoard();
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

function fetchCardData(cardName) {
    const cleanName = sanitizeSearchKeyword(cardName) || String(cardName || '').trim();
    const basicLands = ['平地', '島', '沼', '山', '森', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
    
    let cache = getCardCache();
    if (cache[cardName]) {
        return createSafeCardObject(cache[cardName], cardName);
    }
    if (cache[cleanName]) {
        return createSafeCardObject({ ...cache[cleanName], name: cardName }, cardName);
    }

    const imageUrl = '';
    const isLand = basicLands.includes(cleanName) || cleanName.toLowerCase().includes('land') || cleanName.toLowerCase().includes('lands');

    const cardObj = {
        uid: 'card_' + Math.random().toString(36).substr(2, 9),
        name: cardName,
        imageUrl: imageUrl,
        backFace: null,
        typeLine: isLand ? 'Basic Land' : 'Other',
        oracleText: '',
        manaCost: '',
        cmc: 0,
        isLand: isLand
    };

    const safeObj = createSafeCardObject(cardObj, cardName);
    cache[cardName] = safeObj;
    saveCardCache(cache);

    return safeObj;
}

const BUILDER_EMPTY_HTML = '<div class="empty-state">' +
    '<div class="empty-icon">🃏</div>' +
    '<b>デッキリストを入力しましょう</b>' +
    '<ol><li>左の「メインデッキ」に <code>枚数 カード名</code> の形式で入力（1行目が統率者）</li>' +
    '<li>「デッキを適用・分析する」を押す</li>' +
    '<li>「一人回し」タブでテストプレイ</li></ol></div>';

function renderBuilderEmptyState() {
    const scrollArea = document.getElementById('previewScrollArea');
    if (scrollArea) scrollArea.innerHTML = BUILDER_EMPTY_HTML;
    const filterCard = document.getElementById('filterCard');
    if (filterCard) filterCard.style.display = 'none';
}

function loadDeckData(opts) {
    const silent = !!(opts && opts.silent === true);
    saveDecksToStorage();
    const deckInput = document.getElementById('deckInput');
    const candidateInput = document.getElementById('candidateInput');
    if (!deckInput) return;

    const rawText = deckInput.value;
    const rawCandidateText = candidateInput ? candidateInput.value : '';

    const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const candidateLines = rawCandidateText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    const scrollArea = document.getElementById('previewScrollArea');
    if (lines.length === 0) {
        resetLoadedDeckState();
        library = []; hand = []; battlefield = []; graveyard = []; topPeekCards = [];
        renderBuilderEmptyState();
        if (!silent) showToast('メインデッキリストを入力してください', 'warn');
        return;
    }
    bulkFetchToken++;

    let commanderLine = lines[0].replace(/^\d+\s*/, '');
    let mainDeckLines = lines.slice(1);

    let savedCustomData = (decksData[currentDeckId] && decksData[currentDeckId].customCardData) || {};

    let expandedDeck = [];
    for (let line of mainDeckLines) {
        let match = line.match(/^(\d+)\s+(.+)$/);
        let count = 1;
        let cardName = line;
        if (match) { count = parseInt(match[1], 10); cardName = match[2]; }
        for (let i = 0; i < count; i++) { expandedDeck.push(cardName); }
    }

    let expandedCandidate = [];
    for (let line of candidateLines) {
        let match = line.match(/^(\d+)\s+(.+)$/);
        let count = 1;
        let cardName = line;
        if (match) { count = parseInt(match[1], 10); cardName = match[2]; }
        for (let i = 0; i < count; i++) { expandedCandidate.push(cardName); }
    }

    const ROLE_RULE_VERSION = 2;
    const deckEntry = decksData[currentDeckId];
    const migrateRoles = !!deckEntry && (deckEntry.rolesRuleVersion || 1) < ROLE_RULE_VERSION;

    const applyCustomToCard = (cardObj, nameKey) => {
        const custom = savedCustomData[nameKey] || savedCustomData[sanitizeSearchKeyword(nameKey)];
        if (custom) {
            if (Array.isArray(custom.roles)) cardObj.roles = [...custom.roles];
            if (Array.isArray(custom.manaSources)) cardObj.manaSources = [...custom.manaSources];
            if (custom.imageUrl) cardObj.imageUrl = custom.imageUrl;
            if (custom.backFace) cardObj.backFace = { ...custom.backFace };
            // キャッシュが消えていても、デッキに保存した情報から復元する
            if (!hasCardData(cardObj) && custom.typeLine && custom.typeLine !== 'Other') {
                cardObj.typeLine = custom.typeLine;
                cardObj.manaCost = custom.manaCost || '';
                cardObj.cmc = typeof custom.cmc === 'number' ? custom.cmc : 0;
                cardObj.isLand = !!custom.isLand;
            }
            if (!Array.isArray(cardObj.producedMana) && Array.isArray(custom.producedMana)) {
                cardObj.producedMana = [...custom.producedMana];
            }
        }
        // 枠タグが旧ルールの自動推定のままなら、現在のルールで推定し直す（手で変更したタグは残す）。
        // デッキごとに一度だけ行う。毎回行うと、手で旧ルールと同じ内容に戻したタグまで書き換えてしまう
        if (migrateRoles && hasCardData(cardObj) && cardObj.oracleText && Array.isArray(cardObj.roles)) {
            const legacyRoles = inferDefaultRolesLegacy(cardObj);
            if (cardObj.roles.length === legacyRoles.length && cardObj.roles.every(r => legacyRoles.includes(r))) {
                cardObj.roles = inferDefaultRoles(cardObj);
            }
        }
    };

    try {
        masterCommander = fetchCardData(commanderLine);
        masterCommander.isCommander = true;
        applyCustomToCard(masterCommander, masterCommander.name);

        let tempDeck = [];
        for (let name of expandedDeck) {
            let safeCard = fetchCardData(name);
            applyCustomToCard(safeCard, name);
            tempDeck.push(safeCard);
        }
        masterDeck = tempDeck.filter(c => c && typeof c === 'object').map(c => createSafeCardObject(c));

        let tempCandidate = [];
        for (let name of expandedCandidate) {
            let safeCard = fetchCardData(name);
            applyCustomToCard(safeCard, name);
            tempCandidate.push(safeCard);
        }
        candidateDeck = tempCandidate.filter(c => c && typeof c === 'object').map(c => createSafeCardObject(c));

        currentFilterType = 'all';
        currentTagFilter = 'all';
        renderBuilderPreview();
        library = []; hand = []; battlefield = []; graveyard = []; topPeekCards = [];
        if (migrateRoles) {
            deckEntry.rolesRuleVersion = ROLE_RULE_VERSION;
            saveDecksToStorage();
        }
        if (!silent) showToast('デッキの読み込みが完了しました！');
        // 画像が未設定のカードは自動で取得する（日本語版優先）
        fetchMissingCardData({ auto: true });
    } catch (e) {
        console.error(e);
        showToast('読み込み中にエラーが発生しました', 'warn');
    }
}

function filterCardType(typeKey) {
    if (currentFilterType === typeKey && typeKey !== 'all') { currentFilterType = 'all'; }
    else { currentFilterType = typeKey; }
    renderBuilderPreview();
}

function filterByTag(tagKey) {
    if (currentTagFilter === tagKey && tagKey !== 'all') { currentTagFilter = 'all'; }
    else { currentTagFilter = tagKey; }
    renderBuilderPreview();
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

function openTagModal(cardUid) {
    editingCardUid = cardUid;
    let card = (masterCommander && typeof masterCommander === 'object' && String(masterCommander.uid) === String(cardUid)) ? masterCommander : (masterDeck || []).concat(candidateDeck || []).find(c => c && String(c.uid) === String(cardUid));
    if (!card) return;

    const safeCard = createSafeCardObject(card);
    const cardNameEl = document.getElementById('tagModalCardName');
    if (cardNameEl) cardNameEl.innerText = safeCard.name + " のタグ編集";
    
    const roleOpts = document.getElementById('roleModalOptions');
    if (roleOpts) {
        roleOpts.innerHTML = '';
        for (let key in archetypeConfig) {
            let isChecked = Array.isArray(safeCard.roles) && safeCard.roles.includes(key);
            let labelDiv = document.createElement('label');
            labelDiv.className = 'tag-checkbox-label';
            labelDiv.innerHTML = '<input type="checkbox" value="' + key + '" ' + (isChecked ? 'checked' : '') + ' onchange="toggleCardRole(\'' + cardUid + '\', \'' + key + '\', this.checked)">' +
                '<span>' + roleMeta[key].icon + ' ' + archetypeConfig[key].label + '</span>';
            roleOpts.appendChild(labelDiv);
        }
    }

    const sourceOpts = document.getElementById('manaSourceModalOptions');
    if (sourceOpts) {
        sourceOpts.innerHTML = '';
        for (let key in manaSourceMeta) {
            let isChecked = Array.isArray(safeCard.manaSources) && safeCard.manaSources.includes(key);
            let labelDiv = document.createElement('label');
            labelDiv.className = 'tag-checkbox-label';
            labelDiv.innerHTML = '<input type="checkbox" value="' + key + '" ' + (isChecked ? 'checked' : '') + ' onchange="toggleManaSource(\'' + cardUid + '\', \'' + key + '\', this.checked)">' +
                '<span>' + manaSourceMeta[key].icon + ' ' + manaSourceMeta[key].label + '</span>';
            sourceOpts.appendChild(labelDiv);
        }
    }

    const tagModal = document.getElementById('tagModal');
    if (tagModal) tagModal.classList.add('show');
}

function closeTagModal() {
    const tagModal = document.getElementById('tagModal');
    if (tagModal) tagModal.classList.remove('show');
    editingCardUid = null;
    renderBuilderPreview();
}

function toggleCardRole(cardUid, roleKey, isChecked) {
    let targetList = [masterCommander, ...(masterDeck || []), ...(candidateDeck || [])];
    let card = targetList.find(c => c && typeof c === 'object' && String(c.uid) === String(cardUid));
    if (!card) return;
    let safeCard = createSafeCardObject(card);
    if (!Array.isArray(safeCard.roles)) safeCard.roles = ['synergy'];

    if (isChecked) {
        if (!safeCard.roles.includes(roleKey)) safeCard.roles.push(roleKey);
    } else {
        safeCard.roles = safeCard.roles.filter(r => r !== roleKey);
        if (safeCard.roles.length === 0) safeCard.roles.push('synergy');
    }
    updateCardInStorageList(cardUid, safeCard);
}

function toggleManaSource(cardUid, sourceKey, isChecked) {
    let targetList = [masterCommander, ...(masterDeck || []), ...(candidateDeck || [])];
    let card = targetList.find(c => c && typeof c === 'object' && String(c.uid) === String(cardUid));
    if (!card) return;
    let safeCard = createSafeCardObject(card);
    if (!Array.isArray(safeCard.manaSources)) safeCard.manaSources = [];

    if (isChecked) {
        if (!safeCard.manaSources.includes(sourceKey)) safeCard.manaSources.push(sourceKey);
    } else {
        safeCard.manaSources = safeCard.manaSources.filter(s => s !== sourceKey);
    }
    updateCardInStorageList(cardUid, safeCard);
}

function updateCardInStorageList(cardUid, safeCard) {
    const targetName = safeCard.name;
    if (masterCommander && (String(masterCommander.uid) === String(cardUid) || (targetName && masterCommander.name === targetName))) {
        if (String(masterCommander.uid) === String(cardUid)) {
            masterCommander = createSafeCardObject(safeCard);
        } else if (targetName && masterCommander.name === targetName) {
            masterCommander.roles = [...safeCard.roles];
            masterCommander.manaSources = [...safeCard.manaSources];
        }
    }
    if (Array.isArray(masterDeck)) {
        masterDeck = masterDeck.map(c => {
            if (!c) return c;
            if (String(c.uid) === String(cardUid)) {
                return createSafeCardObject(safeCard);
            }
            if (targetName && c.name === targetName) {
                let updated = createSafeCardObject(c);
                updated.roles = [...safeCard.roles];
                updated.manaSources = [...safeCard.manaSources];
                return updated;
            }
            return c;
        });
    }
    if (Array.isArray(candidateDeck)) {
        candidateDeck = candidateDeck.map(c => {
            if (!c) return c;
            if (String(c.uid) === String(cardUid)) {
                return createSafeCardObject(safeCard);
            }
            if (targetName && c.name === targetName) {
                let updated = createSafeCardObject(c);
                updated.roles = [...safeCard.roles];
                updated.manaSources = [...safeCard.manaSources];
                return updated;
            }
            return c;
        });
    }

    if (targetName) {
        let cache = getCardCache();
        if (cache[targetName]) {
            cache[targetName].roles = [...safeCard.roles];
            cache[targetName].manaSources = [...safeCard.manaSources];
            saveCardCache(cache);
        }
    }

    saveDecksToStorage();
}

function renderBuilderPreview() {
    const scrollArea = document.getElementById('previewScrollArea');
    if (!scrollArea) return;
    const prevScrollTop = scrollArea.scrollTop;
    scrollArea.innerHTML = '';

    if (!Array.isArray(masterDeck)) masterDeck = [];
    else masterDeck = masterDeck.filter(c => c && typeof c === 'object').map(c => createSafeCardObject(c));

    if (!Array.isArray(candidateDeck)) candidateDeck = [];
    else candidateDeck = candidateDeck.filter(c => c && typeof c === 'object').map(c => createSafeCardObject(c));

    if (masterCommander && typeof masterCommander === 'object') {
        masterCommander = createSafeCardObject(masterCommander);
        masterCommander.isCommander = true;
    } else {
        masterCommander = null;
    }

    const totalCount = (masterCommander ? 1 : 0) + masterDeck.length;
    const totalCountEl = document.getElementById('totalDeckCount');
    if (totalCountEl) {
        totalCountEl.innerText = totalCount + ' / 100枚';
        totalCountEl.classList.toggle('ok', totalCount === 100);
        totalCountEl.classList.toggle('off', totalCount !== 100);
        totalCountEl.title = totalCount === 100 ? '統率者戦の規定枚数です' : '統率者戦のデッキは統率者を含めて100枚です';
    }

    let stats = { all: totalCount, land: 0, creature: 0, instant: 0, sorcery: 0, artifact: 0, enchantment: 0, planeswalker: 0, other: 0 };
    if (masterCommander) {
        let cmdType = classifyCardType(masterCommander.typeLine);
        if (stats[cmdType] !== undefined) stats[cmdType]++;
    }
    masterDeck.forEach(card => {
        let safeC = createSafeCardObject(card);
        let cType = classifyCardType(safeC.typeLine);
        if (stats[cType] !== undefined) stats[cType]++;
    });

    for (let k in stats) {
        let el = document.getElementById('stat' + k.charAt(0).toUpperCase() + k.slice(1));
        if (el) el.innerText = stats[k];
    }
    
    const statsPanel = document.getElementById('deckStatsPanel');
    const tagPanel = document.getElementById('tagFilterPanel');
    const filterCard = document.getElementById('filterCard');
    if (filterCard) filterCard.style.display = 'block';
    if (statsPanel) statsPanel.style.display = 'flex';
    if (tagPanel) tagPanel.style.display = 'flex';
    updateBulkFetchButton();

    let cmcCounts = { 0:0, 1:0, 2:0, 3:0, 4:0, 5:0, '6+':0 };
    masterDeck.forEach(card => {
        let safeC = createSafeCardObject(card);
        if (classifyCardType(safeC.typeLine) === 'land') return;
        let cmc = Math.floor(safeC.cmc || 0);
        if (cmc >= 6) cmcCounts['6+']++;
        else if (cmcCounts[cmc] !== undefined) cmcCounts[cmc]++;
        else cmcCounts['6+']++;
    });

    document.querySelectorAll('.stat-badge').forEach(el => el.classList.remove('active'));
    const activeBadge = document.getElementById('badge-' + currentFilterType);
    if (activeBadge) activeBadge.classList.add('active');

    document.querySelectorAll('.tag-filter-badge').forEach(el => el.classList.remove('active'));
    const activeTagBadge = document.getElementById('tag-filter-' + currentTagFilter);
    if (activeTagBadge) activeTagBadge.classList.add('active');

    let showCommander = null;
    if (masterCommander && typeof masterCommander === 'object') {
        let safeCmd = createSafeCardObject(masterCommander);
        safeCmd.isCommander = true;
        let passType = (currentFilterType === 'all') || (classifyCardType(safeCmd.typeLine) === currentFilterType);
        let passTag = (currentTagFilter === 'all') || (Array.isArray(safeCmd.roles) && safeCmd.roles.includes(currentTagFilter));
        if (passType && passTag) showCommander = safeCmd;
    }

    // 分析パネルは絞り込み中も常に表示する（統率者カードだけ絞り込みに従う）
    if (masterCommander && typeof masterCommander === 'object') {
        const cmdSection = document.createElement('div');
        cmdSection.innerHTML = '<div class="preview-section-title"><span>' + (showCommander ? '👑 統率者' : '📊 デッキ分析') + '</span></div>' +
            '<div class="commander-row">' +
            '<div id="commanderPreviewGrid"></div>' +
            '<div class="analysis-col">' +
            '<div id="archetypeCheckerPanel" class="analysis-panel">' +
            '<div class="analysis-title">' +
            '<span>📊 アーキタイプ枠チェッカー</span>' +
            '<span id="archetypeTotalInfo"></span>' +
            '</div>' +
            '<div id="archetypeGrid" class="analysis-grid"></div>' +
            '</div>' +
            '<div id="manabaseCheckerPanel" class="analysis-panel">' +
            '<div class="analysis-title"><span>🧪 マナベース適合チェッカー</span></div>' +
            '<div id="manabaseGrid" class="analysis-grid"></div>' +
            '</div>' +
            '</div>' +
            '<div class="curve-col">' +
            '<div id="manaCurvePanel" class="analysis-panel curve">' +
            '<div class="analysis-title"><span>📈 マナカーブ（土地除く）</span></div>' +
            '<div id="manaCurveBars"></div>' +
            '<div id="manaCurveNote"></div>' +
            '</div>' +
            '<div id="manaSimPanel" class="analysis-panel curve">' +
            '<div class="analysis-title"><span title="初手7枚から20ターン目まで、土地を置きマナ加速を最優先で唱えた場合に、各ターンで出せるマナの平均です">⚡ ターン別の出せるマナ</span>' +
            '<button type="button" class="info-btn" onclick="openManaSimInfo()" title="前提条件と補足を見る" aria-label="前提条件と補足を見る">?</button></div>' +
            '<div id="manaSimChart"></div>' +
            '<div id="manaSimNote"></div>' +
            '</div>' +
            '</div>' +
            '</div>';
        scrollArea.appendChild(cmdSection);
        const cmdGrid = cmdSection.querySelector('#commanderPreviewGrid');
        if (showCommander) cmdGrid.appendChild(createCardWrapperElement(showCommander));
        else cmdGrid.style.display = 'none';
        
        renderArchetypeChecker();
        renderManabaseChecker(masterDeck);
        renderManaCurve(cmcCounts);
        renderManaSimChart();
    }

    let displayMainCards = masterDeck
        .map(c => createSafeCardObject(c))
        .filter(safeC => {
            if (!safeC || typeof safeC !== 'object') return false;
            let passType = (currentFilterType === 'all') || (classifyCardType(safeC.typeLine) === currentFilterType);
            let passTag = (currentTagFilter === 'all') || (Array.isArray(safeC.roles) && safeC.roles.includes(currentTagFilter));
            return passType && passTag;
        });

    const mainSection = document.createElement('div');
    const isFiltered = currentFilterType !== 'all' || currentTagFilter !== 'all';
    mainSection.innerHTML = '<div class="preview-section-title"><span>メインデッキ (' + displayMainCards.length + '枚)</span>' +
        (isFiltered ? '<small>絞り込み中 ― もう一度押すか「すべて」で解除</small>' : '') + '</div>' +
        '<div class="preview-grid" id="mainPreviewGrid"></div>';
    scrollArea.appendChild(mainSection);

    const mainGrid = mainSection.querySelector('#mainPreviewGrid');
    if (displayMainCards.length === 0) {
        mainGrid.innerHTML = '<span class="status-text">該当するカードはありません。</span>';
    } else {
        displayMainCards.forEach(card => {
            let safeCard = createSafeCardObject(card);
            mainGrid.appendChild(createCardWrapperElement(safeCard));
        });
    }

    if (candidateDeck.length > 0) {
        const candidateSection = document.createElement('div');
        candidateSection.innerHTML = '<div class="preview-section-title candidate">' +
            '<span>📌 候補カード枠・検証用 (' + candidateDeck.length + '枚)</span>' +
            '<small>マナカーブやチェッカー、一人回しには含まれません</small>' +
            '</div>' +
            '<div class="preview-grid" id="candidatePreviewGrid"></div>';
        scrollArea.appendChild(candidateSection);

        const candGrid = candidateSection.querySelector('#candidatePreviewGrid');
        candidateDeck.forEach(card => {
            let safeCard = createSafeCardObject(card);
            candGrid.appendChild(createCardWrapperElement(safeCard, true));
        });
    }
    scrollArea.scrollTop = prevScrollTop;
    // カードを並べ終えてから枚数を数える
    updateViewerOpenButton();
}

function renderManabaseChecker(allCards) {
    const panel = document.getElementById('manabaseCheckerPanel');
    const grid = document.getElementById('manabaseGrid');
    if (!panel || !grid) return;
    grid.innerHTML = '';

    if (!masterCommander) {
        panel.style.display = 'none';
        return;
    }

    let cmd = createSafeCardObject(masterCommander);
    let commanderManaCost = cmd.manaCost || '';
    let cmdColors = { w: 0, u: 0, b: 0, r: 0, g: 0 };
    let cmdMatches = commanderManaCost.toLowerCase().match(/\{([wubrgc])\}/g);
    if (cmdMatches) {
        cmdMatches.forEach(m => {
            let c = m.replace(/[\{\}]/g, '');
            if (cmdColors[c] !== undefined) cmdColors[c]++;
        });
    }

    let symbolCounts = { w: 0, u: 0, b: 0, r: 0, g: 0 };
    let sourceCounts = { w: 0, u: 0, b: 0, r: 0, g: 0 };
    let allDeckCards = [cmd, ...((allCards || []).map(c => createSafeCardObject(c)))];

    allDeckCards.forEach(c => {
        let safeC = createSafeCardObject(c);

        // カードのマナコスト文字列から各色シンボル数を集計
        let costStr = String(safeC.manaCost || '').toLowerCase();
        let symMatches = costStr.match(/\{[^}]+\}/g);
        if (symMatches) {
            symMatches.forEach(token => {
                ['w', 'u', 'b', 'r', 'g'].forEach(colorKey => {
                    // {u}, {2/u}, {u/p} などの色要素を含むシンボルをカウント
                    const re = new RegExp('(^|[^a-z])' + colorKey + '([^a-z]|$)');
                    if (re.test(token.replace(/[\{\}]/g, ''))) {
                        symbolCounts[colorKey]++;
                    }
                });
            });
        }

        // マナソース枚数の集計
        if (Array.isArray(safeC.manaSources)) {
            if (safeC.manaSources.includes('source_w')) sourceCounts.w++;
            if (safeC.manaSources.includes('source_u')) sourceCounts.u++;
            if (safeC.manaSources.includes('source_b')) sourceCounts.b++;
            if (safeC.manaSources.includes('source_r')) sourceCounts.r++;
            if (safeC.manaSources.includes('source_g')) sourceCounts.g++;
        }
    });

    const colorLabels = { w: '白 (W)', u: '青 (U)', b: '黒 (B)', r: '赤 (R)', g: '緑 (G)' };
    let displayedCount = 0;

    for (let c in colorLabels) {
        let cmdReq = cmdColors[c];
        let srcCount = sourceCounts[c];
        let symCount = symbolCounts[c];

        if (cmdReq === 0 && symCount === 0) continue;

        displayedCount++;
        let targetRecommended = 12;
        let isOk = srcCount >= targetRecommended;

        let item = document.createElement('div');
        item.className = 'manabase-item';
        item.innerHTML = '<div class="manabase-item-top">' +
            '<span style="font-weight:bold; color:#fff;">' + colorLabels[c] + '</span>' +
            '<span style="color: ' + (isOk ? 'var(--success)' : 'var(--danger)') + '; font-weight:bold;">' + (isOk ? '✅ 適正' : '⚠️ 要ソース') + '</span>' +
            '</div>' +
            '<div style="font-size:10.5px; color:var(--text-dim); line-height:1.4; margin-top:3px;">' +
            'シンボル: <b>' + symCount + '個</b> ／ ソース: <b>' + srcCount + '枚</b> <span style="color:#888;">(推奨:' + targetRecommended + '~)</span>' +
            '</div>';
        grid.appendChild(item);
    }

    if (displayedCount === 0) panel.style.display = 'none';
    else panel.style.display = 'flex';
}
function createCardWrapperElement(card, isCandidate = false) {
    const wrapper = document.createElement('div');
    wrapper.className = 'card-wrapper';

    const safeCard = createSafeCardObject(card);
    const rolesArr = Array.isArray(safeCard.roles) ? safeCard.roles : ['synergy'];

    let badgesHtml = rolesArr.map(r => '<span class="role-icon-badge" onclick="openTagModal(\'' + safeCard.uid + '\')" title="' + (archetypeConfig[r]?.label || r) + ' (クリックして編集)">' +
        (roleMeta[r]?.icon || '📌') +
        '</span>').join('');

    if (Array.isArray(safeCard.manaSources) && safeCard.manaSources.length > 0) {
        let sourceBadges = safeCard.manaSources.map(s => '<span class="role-icon-badge" onclick="openTagModal(\'' + safeCard.uid + '\')" style="background:#15263a; font-size:10px;" title="' + (manaSourceMeta[s]?.label || s) + '">' +
            (manaSourceMeta[s]?.icon || '🔹') +
            '</span>').join('');
        badgesHtml += sourceBadges;
    }

    if (safeCard.backFace) {
        badgesHtml += '<span class="role-icon-badge" style="background:#5c4d1a; color:#f1c40f;" title="両面カード（裏面: ' + safeCard.backFace.name + '）">🔄</span>';
    }

    if (!badgesHtml) {
        badgesHtml = '<span class="role-icon-badge" onclick="openTagModal(\'' + safeCard.uid + '\')" title="タグを追加">➕</span>';
    }

    const placeholderInner = '<span>📷 画像未設定</span><span class="ph-name">' + safeCard.name + '</span>';
    let imgHtml = '';
    if (safeCard.imageUrl) {
        imgHtml = '<img src="' + safeCard.imageUrl + '" alt="' + safeCard.name + '" loading="lazy" onerror="this.onerror=null; this.style.display=\'none\'; this.nextElementSibling.style.display=\'flex\';">' +
                  '<div class="card-placeholder clickable" style="display:none;" title="クリックして画像を検索・選択">' + placeholderInner + '</div>';
    } else {
        imgHtml = '<div class="card-placeholder clickable" title="クリックして画像を検索・選択">' + placeholderInner + '</div>';
    }

    const escapedName = safeCard.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
    let swapBtnHtml = isCandidate ? '<div class="card-mini-actions"><button class="mini-btn" style="background:#2980b9;" onclick="openSwapModal(\'' + escapedName + '\')">🔄 メインと入替</button></div>' : '';
    let assignImgBtnHtml = '<div class="card-mini-actions">' +
        '<button class="mini-btn" onclick="openTagModal(\'' + safeCard.uid + '\')" title="枠・マナソースのタグを編集">🏷️ タグ</button>' +
        '<button class="mini-btn" onclick="openImageAssignModal(\'' + escapedName + '\')" title="別のイラスト・版に変更">🖼️ 画像</button>' +
        '</div>';

    wrapper.innerHTML = '<div class="card-frame">' +
        '<div class="card-visual">' + imgHtml + '</div>' +
        '<div class="card-overlay">' + swapBtnHtml + assignImgBtnHtml + '</div>' +
        '</div>' +
        '<div class="card-tags-row">' +
        '<div class="card-icon-badges">' + badgesHtml + '</div>' +
        '</div>' +
        '<div class="card-name" title="' + safeCard.name.replace(/"/g, '&quot;') + '">' + safeCard.name + '</div>';
    
    const imgEl = wrapper.querySelector('img');
    if (imgEl && safeCard.imageUrl) {
        wrapper.dataset.viewerImg = safeCard.imageUrl;
        wrapper.dataset.viewerName = safeCard.name;
        if (safeCard.backFace && safeCard.backFace.imageUrl) {
            wrapper.dataset.viewerBackImg = safeCard.backFace.imageUrl;
            wrapper.dataset.viewerBackName = safeCard.backFace.name || '';
        }
        // 表示中のカード全体を一覧にして、このカードから拡大表示を始める
        imgEl.addEventListener('click', () => {
            const items = collectBuilderViewerItems();
            const idx = items.findIndex(it => it.el === wrapper);
            if (idx >= 0) openCardViewer(items, idx);
            else openModal(safeCard.imageUrl, safeCard.name);
        });
    }
    
    const placeholderEl = wrapper.querySelector('.card-placeholder');
    if (placeholderEl) {
        placeholderEl.addEventListener('click', () => openImageAssignModal(safeCard.name));
    }

    return wrapper;
}

function openImageAssignModal(cardName) {
    const modal = document.getElementById('imageAssignModal');
    const titleEl = document.getElementById('imageAssignModalTitle');
    const resultsContainer = document.getElementById('imageAssignResults');

    if (titleEl) {
        titleEl.innerHTML = '「' + cardName + '」の画像を選択' +
            '<div class="image-assign-search">' +
            '<input type="text" id="imageAssignSearchInput" value="' + cardName.replace(/"/g, '&quot;') + '" placeholder="カード名（日本語 または 英語名）">' +
            '<button class="secondary-btn" id="imageAssignReSearchBtn">🔍 検索</button>' +
            '</div>';

        const inputEl = document.getElementById('imageAssignSearchInput');
        const btnEl = document.getElementById('imageAssignReSearchBtn');
        if (btnEl && inputEl) {
            btnEl.addEventListener('click', () => {
                fetchCardCandidatesForAssign(cardName, inputEl.value);
            });
            inputEl.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') fetchCardCandidatesForAssign(cardName, inputEl.value);
            });
        }
    }

    if (resultsContainer) {
        resultsContainer.innerHTML = '<span class="status-text" style="color:#aaa; grid-column: 1 / -1; text-align:center; padding:20px;">検索中...</span>';
    }
    if (modal) modal.style.display = 'flex';

    fetchCardCandidatesForAssign(cardName, cardName);
}

let imageAssignSearchSeq = 0;
async function fetchCardCandidatesForAssign(originalName, searchQuery) {
    const rawTrimmed = String(searchQuery || '').trim();
    const cleaned = sanitizeSearchKeyword(rawTrimmed);
    if (!rawTrimmed && !cleaned) return;
    // 後から始めた検索だけを反映する（古い検索結果での上書きを防ぐ）
    const seq = ++imageAssignSearchSeq;

    const resultsContainer = document.getElementById('imageAssignResults');
    if (resultsContainer) {
        resultsContainer.innerHTML = '<span class="status-text" style="color:#aaa; grid-column: 1 / -1; text-align:center; padding:20px;">検索中...</span>';
    }

    const candidateQueries = [];
    if (cleaned) {
        candidateQueries.push('!"' + cleaned + '" lang:ja');
        candidateQueries.push(cleaned + ' lang:ja');
        candidateQueries.push('!"' + cleaned + '"');
        candidateQueries.push(cleaned);
    }
    if (rawTrimmed && rawTrimmed !== cleaned) {
        candidateQueries.push(rawTrimmed + ' lang:ja');
        candidateQueries.push(rawTrimmed);
    }

    for (const q of candidateQueries) {
        const res = await scryfallSearch(q);
        if (seq !== imageAssignSearchSeq) return;
        if (res.limited) {
            if (resultsContainer) {
                resultsContainer.innerHTML = '<span class="status-text" style="color:var(--warn); grid-column: 1 / -1; text-align:center; padding:20px;">' + SCRYFALL_BUSY_MESSAGE + '</span>';
            }
            return;
        }
        if (res.data.length > 0) {
            renderImageAssignCandidates(res.data.slice(0, 30), originalName);
            return;
        }
    }

    if (resultsContainer) {
        resultsContainer.innerHTML = '<span class="status-text" style="color:#ff6b6b; grid-column: 1 / -1; text-align:center; padding:20px;">該当するカードが見つかりませんでした。<br><span style="font-size:11px; color:#aaa;">上の検索欄に英語名（例: Swords to Plowshares, Swamp）や短いキーワードを入れて再検索してください。</span></span>';
    }
}

function renderImageAssignCandidates(items, originalName) {
    const container = document.getElementById('imageAssignResults');
    if (!container) return;
    container.innerHTML = '';

    items.forEach(cardData => {
        const cardName = cardData.printed_name || cardData.name;
        const setName = (cardData.set_name || cardData.set || '').toUpperCase();
        const facesInfo = extractFacesFromScryfall(cardData);
        const imageUrl = facesInfo.frontImageUrl;

        if (!imageUrl) return;

        const dfcLabel = facesInfo.backFace ? '<br><span style="color:#f1c40f; font-size:9px;">🔄 両面 (' + facesInfo.backFace.name + ')</span>' : '';

        const itemDiv = document.createElement('div');
        itemDiv.className = 'image-assign-item';
        
        itemDiv.innerHTML = '<img src="' + imageUrl + '" alt="' + cardName + '" loading="lazy">' +
            '<div class="ia-name">' + cardName + '<br><span style="color: var(--muted); font-size: 9.5px;">(' + setName + ')</span>' + dfcLabel + '</div>';

        itemDiv.addEventListener('click', () => {
            assignSelectedImageToCard(originalName, cardData, imageUrl);
        });


        container.appendChild(itemDiv);
    });
}

// カード情報が未取得（名前だけの仮データ）で、タグも初期値のままかどうか
function looksLikePlaceholderCard(c) {
    if (!c || typeof c !== 'object') return false;
    if (c.oracleText || c.manaCost) return false;
    if (c.typeLine && c.typeLine !== 'Other' && c.typeLine !== 'Basic Land') return false;

    // 自動推定された値から手で変更されていれば、ユーザーの設定として残す
    const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    const defaultSources = c.isLand ? [] : inferDefaultManaSources(c);
    if (Array.isArray(c.manaSources) && !sameSet(c.manaSources, defaultSources)) return false;
    if (!Array.isArray(c.roles) || c.roles.length === 0) return true;
    return sameSet(c.roles, inferDefaultRoles(c));
}

function applyImageUrlToCardObj(cardObj, targetName, normalizedTargetName, imageUrl, cardData, backFace, keepZone = false) {
    if (!cardObj || typeof cardObj !== 'object') return false;
    const cName = String(cardObj.name || '');
    const cNorm = sanitizeSearchKeyword(cName);
    if (cName === targetName || (normalizedTargetName && cNorm === normalizedTargetName)) {
        const wasPlaceholder = looksLikePlaceholderCard(cardObj);
        const sourcesWereDefault = hasDefaultManaSources(cardObj);
        cardObj.imageUrl = imageUrl;
        cardObj.backFace = backFace ? { ...backFace } : null;
        if (cardData) {
            if (cardData.type_line) cardObj.typeLine = cardData.type_line;
            if (cardData.mana_cost !== undefined) cardObj.manaCost = cardData.mana_cost;
            if (cardData.cmc !== undefined) cardObj.cmc = cardData.cmc;
            const oracle = cardData.oracle_text || (cardData.card_faces ? cardData.card_faces.map(f => f.oracle_text).join(' ') : '');
            if (oracle) cardObj.oracleText = oracle;

            // 仮データだったカードは、取得した情報から枠・マナソースを推定し直す
            if (wasPlaceholder) {
                const basicLands = ['平地', '島', '沼', '山', '森', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
                const isLand = basicLands.includes(cName) || String(cardObj.typeLine || '').toLowerCase().includes('land');
                if (!keepZone) cardObj.isLand = isLand;
                const fresh = createSafeCardObject({ name: cName, typeLine: cardObj.typeLine, oracleText: cardObj.oracleText, manaCost: cardObj.manaCost, cmc: cardObj.cmc, isLand: isLand, producedMana: Array.isArray(cardData.produced_mana) ? cardData.produced_mana : [] }, cName);
                cardObj.roles = fresh.roles;
                cardObj.manaSources = fresh.manaSources;
            }

            // 出せるマナの色からマナソースを付ける（土地も対象。手で変更したタグは残す）
            cardObj.producedMana = Array.isArray(cardData.produced_mana) ? [...cardData.produced_mana] : [];
            if (sourcesWereDefault) cardObj.manaSources = manaSourcesFromProduced(cardObj.producedMana);
        }
        return true;
    }
    return false;
}

// Scryfall のカードデータを指定名のカードへ反映する（画面の再描画は呼び出し側で行う）
function applyScryfallDataToCard(originalName, cardData, imageUrl) {
    const targetName = String(originalName || '').trim();
    const normalizedTarget = sanitizeSearchKeyword(targetName);
    if (!targetName || !imageUrl) return false;

    const facesInfo = extractFacesFromScryfall(cardData);
    const backFace = facesInfo.backFace;

    let cache = getCardCache();
    let existingCached = cache[targetName] || cache[normalizedTarget] || null;
    const reinferTags = !existingCached || looksLikePlaceholderCard(existingCached);
    const reinferSources = reinferTags || hasDefaultManaSources(existingCached);

    let typeLine = (cardData && cardData.type_line) || (existingCached && existingCached.typeLine) || '';
    let oracleText = (cardData && (cardData.oracle_text || (cardData.card_faces ? cardData.card_faces.map(f => f.oracle_text).join(' ') : ''))) || (existingCached && existingCached.oracleText) || '';
    let manaCost = (cardData && cardData.mana_cost !== undefined ? cardData.mana_cost : (cardData && cardData.card_faces && cardData.card_faces[0] ? cardData.card_faces[0].mana_cost : '')) || (existingCached && existingCached.manaCost) || '';
    let cmc = (cardData && cardData.cmc !== undefined) ? cardData.cmc : ((existingCached && existingCached.cmc) || 0);
    let basicLands = ['平地', '島', '沼', '山', '森', 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
    let isLand = basicLands.includes(targetName) || basicLands.includes(normalizedTarget) || typeLine.toLowerCase().includes('land');

    let baseCard = {
        uid: (existingCached && existingCached.uid) || ('card_' + Math.random().toString(36).substr(2, 9)),
        name: targetName,
        imageUrl: imageUrl,
        backFace: backFace,
        typeLine: typeLine,
        oracleText: oracleText,
        manaCost: manaCost,
        cmc: cmc,
        isLand: isLand,
        roles: !reinferTags && Array.isArray(existingCached.roles) ? existingCached.roles : undefined,
        manaSources: !reinferSources && Array.isArray(existingCached.manaSources) ? existingCached.manaSources : undefined,
        producedMana: cardData && Array.isArray(cardData.produced_mana) ? cardData.produced_mana : []
    };

    const safeUpdatedCard = createSafeCardObject(baseCard, targetName);
    safeUpdatedCard.imageUrl = imageUrl;
    safeUpdatedCard.backFace = backFace ? { ...backFace } : null;

    cache[targetName] = safeUpdatedCard;
    if (normalizedTarget && normalizedTarget !== targetName) {
        cache[normalizedTarget] = { ...safeUpdatedCard, name: normalizedTarget };
    }
    saveCardCache(cache);

    if (masterCommander) {
        applyImageUrlToCardObj(masterCommander, targetName, normalizedTarget, imageUrl, cardData, backFace);
    }
    if (Array.isArray(masterDeck)) {
        masterDeck.forEach(c => applyImageUrlToCardObj(c, targetName, normalizedTarget, imageUrl, cardData, backFace));
    }
    if (Array.isArray(candidateDeck)) {
        candidateDeck.forEach(c => applyImageUrlToCardObj(c, targetName, normalizedTarget, imageUrl, cardData, backFace));
    }
    if (Array.isArray(battlefield)) {
        battlefield.forEach(c => applyImageUrlToCardObj(c, targetName, normalizedTarget, imageUrl, cardData, backFace, true));
    }
    if (Array.isArray(hand)) {
        hand.forEach(c => applyImageUrlToCardObj(c, targetName, normalizedTarget, imageUrl, cardData, backFace));
    }
    if (Array.isArray(library)) {
        library.forEach(c => applyImageUrlToCardObj(c, targetName, normalizedTarget, imageUrl, cardData, backFace));
    }

    if (currentDeckId && decksData[currentDeckId]) {
        if (!decksData[currentDeckId].customCardData) {
            decksData[currentDeckId].customCardData = {};
        }
        const customMap = decksData[currentDeckId].customCardData;
        [targetName, normalizedTarget].forEach(k => {
            if (!k) return;
            const prev = customMap[k] || {};
            customMap[k] = {
                ...prev,
                roles: (!reinferTags && prev.roles) || [...(safeUpdatedCard.roles || [])],
                manaSources: (!reinferSources && prev.manaSources) || [...(safeUpdatedCard.manaSources || [])],
                producedMana: [...(safeUpdatedCard.producedMana || [])],
                imageUrl: imageUrl,
                backFace: backFace ? { ...backFace } : null
            };
        });
        saveDecksToStorage();
    }
    return true;
}

function assignSelectedImageToCard(originalName, cardData, imageUrl) {
    if (!applyScryfallDataToCard(originalName, cardData, imageUrl)) return;
    const hasBack = !!extractFacesFromScryfall(cardData).backFace;

    closeImageAssignModal();
    renderBuilderPreview();
    renderPlayBoard();
    showToast('「' + String(originalName || '').trim() + '」に選択したイラスト' + (hasBack ? '（両面）' : '') + 'を割り当てました！');
}

// =========================================================================
// 画像が未設定のカードをまとめて取得
// =========================================================================
let bulkFetchToken = 0;
let bulkFetchRunning = false;

function getMissingImageCardNames() {
    const names = [];
    [masterCommander, ...(masterDeck || []), ...(candidateDeck || [])].forEach(c => {
        if (!c || typeof c !== 'object' || !c.name || c.isToken || names.includes(c.name)) return;
        if (!c.imageUrl || !hasCardData(c) || !Array.isArray(c.producedMana)) names.push(c.name);
    });
    return names;
}

// 「1枚ずつ見る」ボタン。表示中のカードを先頭から拡大表示する
function openBuilderViewer() {
    const items = collectBuilderViewerItems();
    if (items.length === 0) { showToast('拡大表示できる画像がありません', 'warn'); return; }
    openCardViewer(items, 0);
}

// -------------------------------------------------------------------------
// 初手7枚の確認（デッキ構築画面）
// -------------------------------------------------------------------------
const OPENING_HAND_SIZE = 7;
let openingHandCards = [];

function getDeckTotalCount() {
    return (masterCommander ? 1 : 0) + (masterDeck || []).length;
}

// 100枚そろっていないときの警告文。そろっていれば空文字
function getOpeningHandWarning() {
    const total = getDeckTotalCount();
    if (total === 100) return '';
    return 'デッキが100枚ではありません（現在 ' + total + '枚）。統率者を含めて100枚登録すると初手を確認できます';
}

function updateOpeningHandButton() {
    const btn = document.getElementById('openingHandBtn');
    if (!btn) return;
    const warning = getOpeningHandWarning();
    btn.style.display = getDeckTotalCount() > 0 ? '' : 'none';
    btn.classList.toggle('is-disabled', !!warning);
    btn.setAttribute('aria-disabled', warning ? 'true' : 'false');
    btn.title = warning || '統率者を除く99枚から、初手7枚をランダムに引いて表示します';
    if (!btn.dataset.hoverBound) {
        // グレーアウト中はカーソルを乗せただけでも警告を出す
        btn.dataset.hoverBound = '1';
        btn.addEventListener('mouseenter', () => {
            const w = getOpeningHandWarning();
            if (w) showToast(w, 'warn');
        });
    }
}

function openOpeningHand() {
    const warning = getOpeningHandWarning();
    if (warning) { showToast(warning, 'warn'); return; }
    const modal = document.getElementById('openingHandModal');
    if (!modal) return;
    // 先に表示してから並べる（引き直しボタンの位置決めに実際の配置が必要なため）
    modal.classList.add('show');
    drawOpeningHand();
}

function closeOpeningHand() {
    const modal = document.getElementById('openingHandModal');
    if (modal) modal.classList.remove('show');
}

// 統率者を除くメインデッキから、重複なしで7枚を無作為に選んで表示する
function drawOpeningHand() {
    const pool = (masterDeck || []).map(c => createSafeCardObject(c));
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    openingHandCards = pool.slice(0, OPENING_HAND_SIZE);
    renderOpeningHand();
}

// 右上の引き直しボタン用: アイコンを1回転させてから引き直す
function redrawOpeningHand() {
    const btn = document.getElementById('openingHandRedrawBtn');
    if (btn) {
        btn.classList.remove('spin');
        void btn.offsetWidth;
        btn.classList.add('spin');
    }
    drawOpeningHand();
}

// 引き直しボタンを「閉じる」ボタンと一番右のカードのちょうど中間に置く
function positionOpeningHandRedrawButton() {
    const btn = document.getElementById('openingHandRedrawBtn');
    const stage = btn ? btn.parentElement : null;
    const closeBtn = document.getElementById('openingHandCloseBtn');
    const cards = document.querySelectorAll('#openingHandGrid .opening-hand-card');
    const last = cards[cards.length - 1];
    if (!btn || !stage || !closeBtn || !last || !isModalOpen('openingHandModal')) return;

    const stageRect = stage.getBoundingClientRect();
    const closeRect = closeBtn.getBoundingClientRect();
    const cardRect = last.getBoundingClientRect();
    const size = btn.offsetWidth;
    // 横: 「閉じる」の中心と、一番右のカードの右上あたりの中間
    const cx = (closeRect.left + closeRect.width / 2 + cardRect.right - cardRect.width * 0.2) / 2;
    // 縦: 見出し下の線（stage の上端）と、一番右のカードの右上の角の中間。
    // カードは右に傾いているので、右上の角は外接矩形の上端より「幅 × sin(傾き)」だけ下にある
    const angle = Math.abs(parseFloat(last.style.getPropertyValue('--oh-a')) || 0) * Math.PI / 180;
    const cornerY = cardRect.top + (cardRect.width > 0 ? last.offsetWidth * (stageRect.width / (stage.offsetWidth || 1)) * Math.sin(angle) : 0);
    const cy = (stageRect.top + cornerY) / 2;
    // 開いた直後は表示アニメーションで全体が少し縮小されているので、その倍率を割り戻す
    // （割り戻さないと、開いた直後と引き直した後でボタンの位置がずれる）
    const scale = (stage.offsetWidth > 0 && stageRect.width > 0) ? stageRect.width / stage.offsetWidth : 1;
    const left = Math.min(Math.max((cx - stageRect.left) / scale - size / 2, 6), stage.offsetWidth - size - 6);
    const top = Math.max((cy - stageRect.top) / scale - size / 2, 6);
    btn.style.left = left + 'px';
    btn.style.top = top + 'px';
    btn.style.right = 'auto';
}

function renderOpeningHand() {
    const grid = document.getElementById('openingHandGrid');
    const info = document.getElementById('openingHandInfo');
    if (!grid) return;
    grid.innerHTML = '';

    const viewerItems = openingHandCards.filter(c => c.imageUrl).map(c => ({
        name: c.name, imageUrl: c.imageUrl,
        backName: c.backFace ? (c.backFace.name || '') : '', backImageUrl: c.backFace ? (c.backFace.imageUrl || '') : ''
    }));

    const caption = document.getElementById('openingHandCaption');
    const hintText = 'カードにカーソルを乗せると手前に出ます。クリックで拡大';
    const setCaption = (text) => {
        if (!caption) return;
        caption.innerText = text || hintText;
        caption.classList.toggle('hint', !text);
    };
    setCaption('');

    // 扇状に並べる: 中央を基準に左右へ傾け、端のカードほど少し下げる
    const mid = (openingHandCards.length - 1) / 2;
    let imageIndex = 0;
    openingHandCards.forEach((c, i) => {
        const offset = i - mid;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'opening-hand-card';
        cell.setAttribute('aria-label', c.name);
        cell.style.setProperty('--oh-a', (offset * 5) + 'deg');
        cell.style.setProperty('--oh-y', 'calc(var(--oh-w) * ' + (offset * offset * 0.014).toFixed(4) + ')');
        cell.style.zIndex = String(i + 1);

        const inner = document.createElement('span');
        inner.className = 'oh-inner';
        if (c.imageUrl) {
            const img = document.createElement('img');
            // 大きく表示するので高解像度版を使い、読み込めなければ通常版に戻す
            const large = largeImageUrlOf(c.imageUrl);
            if (large) img.onerror = () => { img.onerror = null; img.src = c.imageUrl; };
            img.src = large || c.imageUrl;
            img.alt = c.name;
            img.draggable = false;
            inner.appendChild(img);
            // 同名カードが複数あっても、押したカードの位置から開く
            const idx = imageIndex++;
            cell.addEventListener('click', () => openCardViewer(viewerItems, idx));
        } else {
            const ph = document.createElement('span');
            ph.className = 'oh-placeholder';
            ph.innerText = '📷 画像未設定\n' + c.name;
            inner.appendChild(ph);
            cell.style.cursor = 'default';
        }
        cell.appendChild(inner);
        cell.addEventListener('mouseenter', () => setCaption(c.name));
        cell.addEventListener('focus', () => setCaption(c.name));
        cell.addEventListener('mouseleave', () => setCaption(''));
        cell.addEventListener('blur', () => setCaption(''));
        grid.appendChild(cell);
    });

    if (info) {
        const lands = openingHandCards.filter(c => classifyCardType(c.typeLine) === 'land').length;
        info.innerText = '統率者を除く' + (masterDeck || []).length + '枚からランダムに' + openingHandCards.length + '枚 ／ 土地 ' + lands + '枚・土地以外 ' + (openingHandCards.length - lands) + '枚';
    }
    // 見出しの文言を入れ終えてから測る（先に測ると見出しの高さが変わってずれる）
    positionOpeningHandRedrawButton();
}

// -------------------------------------------------------------------------
// 初手7枚の検証: 何度も引いて、カード種別ごとの割合を集計する
// -------------------------------------------------------------------------
const HAND_SIM_TRIALS = 1000000;
const HAND_SIM_TYPES = [
    { key: 'land', label: '土地' }, { key: 'creature', label: 'クリーチャー' }, { key: 'instant', label: 'インスタント' },
    { key: 'sorcery', label: 'ソーサリー' }, { key: 'artifact', label: 'アーティファクト' }, { key: 'enchantment', label: 'エンチャント' },
    { key: 'planeswalker', label: 'プレインズウォーカー' }, { key: 'other', label: 'その他' }
];

// types: メインデッキ各カードの種別キーの配列。trials 回、handSize 枚を無作為に引いて集計する
function simulateOpeningHands(types, trials, handSize) {
    const n = types.length;
    const size = Math.min(handSize, n);
    const order = types.map((_, i) => i);
    const stats = {};
    HAND_SIM_TYPES.forEach(t => { stats[t.key] = { inDeck: 0, total: 0, handsWith: 0 }; });
    types.forEach(k => { stats[k].inDeck++; });
    const landHist = new Array(size + 1).fill(0);
    const perHand = {};

    for (let t = 0; t < trials; t++) {
        HAND_SIM_TYPES.forEach(x => { perHand[x.key] = 0; });
        // 先頭 size 枚だけを確定させる部分シャッフル（重複なしの無作為抽出）
        for (let i = 0; i < size; i++) {
            const j = i + Math.floor(Math.random() * (n - i));
            const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
            perHand[types[order[i]]]++;
        }
        HAND_SIM_TYPES.forEach(x => {
            const c = perHand[x.key];
            stats[x.key].total += c;
            if (c > 0) stats[x.key].handsWith++;
        });
        landHist[perHand.land]++;
    }
    return { trials: trials, handSize: size, deckSize: n, stats: stats, landHist: landHist };
}

function openHandSimulation() {
    const warning = getOpeningHandWarning();
    if (warning) { showToast(warning, 'warn'); return; }
    const modal = document.getElementById('handSimModal');
    if (!modal) return;
    modal.classList.add('show');
    runHandSimulation();
}

function closeHandSimulation() {
    const modal = document.getElementById('handSimModal');
    if (modal) modal.classList.remove('show');
}

function runHandSimulation() {
    const body = document.getElementById('handSimBody');
    const info = document.getElementById('handSimInfo');
    if (!body) return;
    const types = (masterDeck || []).map(c => classifyCardType(createSafeCardObject(c).typeLine));
    const unknown = (masterDeck || []).filter(c => !hasCardData(c)).length;
    const r = simulateOpeningHands(types, HAND_SIM_TRIALS, OPENING_HAND_SIZE);
    const pct = (v) => (v * 100).toFixed(1) + '%';

    if (info) info.innerText = '統率者を除く' + r.deckSize + '枚から' + r.handSize + '枚を引く操作を ' + r.trials.toLocaleString() + ' 回試した結果';

    const rows = HAND_SIM_TYPES.filter(t => r.stats[t.key].inDeck > 0).map(t => {
        const st = r.stats[t.key];
        const avg = st.total / r.trials;
        const share = avg / r.handSize;
        return '<tr><td>' + t.label + '</td>' +
            '<td>' + st.inDeck + '枚</td>' +
            '<td>' + avg.toFixed(2) + '枚</td>' +
            '<td class="sim-share">' + pct(share) + '</td>' +
            '<td class="bar-cell"><div class="sim-bar"><i style="width:' + (share * 100).toFixed(1) + '%"></i></div></td>' +
            '<td>' + pct(st.handsWith / r.trials) + '</td></tr>';
    }).join('');

    const maxHist = Math.max(...r.landHist, 1);
    const distCols = r.landHist.map((cnt, lands) =>
        '<div class="sim-dist-col' + (lands >= 2 && lands <= 4 ? ' good' : '') + '" title="土地' + lands + '枚: ' + cnt.toLocaleString() + '回">' +
        '<span class="v">' + pct(cnt / r.trials) + '</span>' +
        '<span class="b" style="height:' + Math.round((cnt / maxHist) * 100) + 'px"></span>' +
        '<span class="l">' + lands + '枚</span></div>').join('');
    const keep = r.landHist.slice(2, 5).reduce((a, b) => a + b, 0) / r.trials;

    body.innerHTML =
        '<div><p class="sim-title">カード種別の割合</p>' +
        '<table class="sim-table"><thead><tr><th>種別</th><th>デッキ内</th><th>初手の平均</th><th>初手に占める割合</th><th></th><th>1枚以上引く確率</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>' +
        '<div><p class="sim-title">初手の土地枚数の分布　<span style="font-weight:400; color:var(--text-dim);">土地2〜4枚の初手: <b style="color:#5fd38d;">' + pct(keep) + '</b></span></p>' +
        '<div class="sim-dist">' + distCols + '</div></div>' +
        '<p class="sim-note">種別はカードの第1面で数えます（表がソーサリーで裏が土地の両面カードはソーサリー扱い）。複数のタイプを持つカードは 土地 → クリーチャー → インスタント → ソーサリー → アーティファクト → エンチャント の順で最初に当てはまるものに数えます。' +
        (unknown > 0 ? '<br><b style="color:var(--warn);">カード情報が未取得のカードが ' + unknown + '枚あり、「その他」に入っています。</b>' : '') + '</p>';
}

function updateViewerOpenButton() {
    updateOpeningHandButton();
    const btn = document.getElementById('viewerOpenBtn');
    if (!btn) return;
    const count = collectBuilderViewerItems().length;
    btn.style.display = count > 0 ? '' : 'none';
    btn.innerText = '🔍 1枚ずつ見る (' + count + '枚)';
}

function updateBulkFetchButton() {
    updateViewerOpenButton();
    const btn = document.getElementById('bulkFetchBtn');
    if (!btn || bulkFetchRunning) return;
    const count = getMissingImageCardNames().length;
    btn.style.display = count > 0 ? '' : 'none';
    btn.innerText = '🖼️ 未取得の画像・カード情報を一括取得 (' + count + '種)';
}

// -------------------------------------------------------------------------
// Scryfall への問い合わせは必ずここを通す。
// 1件ずつ順番に、間隔を空けて送る（短時間に連続で送ると利用制限を受けるため）。
// -------------------------------------------------------------------------
const SCRYFALL_MIN_INTERVAL_MS = 600;
const SCRYFALL_COOLDOWN_MS = 65000;
const SCRYFALL_BUSY_MESSAGE = 'Scryfall の利用制限にかかりました。1分ほど待ってからもう一度お試しください';
let scryfallQueue = Promise.resolve();
let scryfallLastRequestAt = 0;
let scryfallBlockedUntil = 0;

// 戻り値: { ok, limited, data, hasMore }。limited は利用制限・通信失敗（＝「見つからない」とは別）
function scryfallSearch(query, opts) {
    const unique = (opts && opts.unique) || 'prints';
    const run = async () => {
        if (Date.now() < scryfallBlockedUntil) return { ok: false, limited: true, data: [], hasMore: false };
        const wait = scryfallLastRequestAt + SCRYFALL_MIN_INTERVAL_MS - Date.now();
        if (wait > 0) await sleep(wait);
        scryfallLastRequestAt = Date.now();

        const url = 'https://api.scryfall.com/cards/search?q=' + encodeURIComponent(query) + '&unique=' + unique;
        try {
            const response = await fetch(url);
            if (response.status === 429) {
                scryfallBlockedUntil = Date.now() + SCRYFALL_COOLDOWN_MS;
                return { ok: false, limited: true, data: [], hasMore: false };
            }
            if (response.ok) {
                const json = await response.json();
                return { ok: true, limited: false, data: json.data || [], hasMore: json.has_more === true, total: json.total_cards || (json.data || []).length };
            }
            // 404 は「該当なし」
            return { ok: false, limited: false, data: [], hasMore: false };
        } catch (err) {
            // 利用制限時は応答を読めず通信エラーになることがあるため、同様にしばらく止める
            console.error(err);
            scryfallBlockedUntil = Date.now() + SCRYFALL_COOLDOWN_MS;
            return { ok: false, limited: true, data: [], hasMore: false };
        }
    };
    const result = scryfallQueue.then(run, run);
    scryfallQueue = result.catch(() => {});
    return result;
}

// 実際のカード画像を持つ印刷を選ぶ（Scryfall の仮画像は除く）
function pickPrintWithImage(prints) {
    for (const cardData of (prints || [])) {
        if (cardData.image_status === 'placeholder' || cardData.image_status === 'missing') continue;
        const imageUrl = extractFacesFromScryfall(cardData).frontImageUrl;
        if (imageUrl) return { cardData: cardData, imageUrl: imageUrl };
    }
    return null;
}

function normalizeCardNameKey(name) {
    return (sanitizeSearchKeyword(name) || String(name || '').trim()).replace(/"/g, '').toLowerCase();
}

// 検索に使う名前。「：」などの記号はカード名の一部なので残し、括弧書きの注記だけ除く
function scryfallQueryName(name) {
    return String(name || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').replace(/"/g, '').replace(/\s+/g, ' ').trim();
}

// Scryfall のカードが持つ名前（日本語名・英語名・各面の名前）
function scryfallCardNameKeys(cardData) {
    const keys = [cardData.printed_name, cardData.name];
    (cardData.card_faces || []).forEach(f => { keys.push(f.printed_name, f.name); });
    return keys.filter(k => !!k).map(normalizeCardNameKey);
}

// 複数のカード名をまとめて完全一致検索し、名前ごとの印刷一覧を返す。
// 結果が1ページに収まらなかった場合は、見つからなかった分を半分に分けて検索し直す。
async function fetchPrintsByNames(names, langFilter, isCancelled) {
    const byName = new Map();
    if (names.length === 0 || isCancelled()) return { limited: false, byName: byName };

    const clause = names.map(n => '!"' + scryfallQueryName(n) + '"').join(' or ');
    const res = await scryfallSearch((langFilter ? langFilter + ' ' : '') + '(' + clause + ')');
    if (res.limited) return { limited: true, byName: byName };

    names.forEach(n => {
        const key = normalizeCardNameKey(n);
        const prints = res.data.filter(c => scryfallCardNameKeys(c).includes(key));
        if (prints.length > 0) byName.set(n, prints);
    });

    const unresolved = names.filter(n => !byName.has(n));
    if (res.hasMore && unresolved.length > 0 && names.length > 1) {
        const mid = Math.ceil(unresolved.length / 2);
        for (const part of [unresolved.slice(0, mid), unresolved.slice(mid)]) {
            const sub = await fetchPrintsByNames(part, langFilter, isCancelled);
            if (sub.limited) return { limited: true, byName: byName };
            sub.byName.forEach((v, k) => byName.set(k, v));
        }
    }
    return { limited: false, byName: byName };
}

const BULK_FETCH_BATCH_SIZE = 8;
const bulkFetchFailedNames = new Set();
let bulkFetchAutoPending = false;

// 画像が未設定のカードをまとめて取得する。
// 名前が完全一致するカードだけを採用し、日本語版の画像を優先、無ければ同じカードの英語版を使う。
// opts.auto: デッキ読み込み時の自動実行（一度見つからなかった名前は再検索しない）
async function fetchMissingCardData(opts) {
    const auto = !!(opts && opts.auto === true);
    if (bulkFetchRunning) {
        // 自動実行は前の取得が止まってからやり直す。ボタンをもう一度押した場合は中断
        if (auto) bulkFetchAutoPending = true;
        else bulkFetchToken++;
        return;
    }

    let names = getMissingImageCardNames();
    if (auto) names = names.filter(n => !bulkFetchFailedNames.has(n));
    if (names.length === 0) return;
    if (Date.now() < scryfallBlockedUntil) {
        if (!auto) showToast(SCRYFALL_BUSY_MESSAGE, 'warn');
        return;
    }

    const btn = document.getElementById('bulkFetchBtn');
    const token = ++bulkFetchToken;
    const isCancelled = () => token !== bulkFetchToken;
    bulkFetchRunning = true;
    let found = 0;
    let missed = 0;
    let done = 0;
    let limited = false;

    const updateLabel = () => {
        if (btn) btn.innerText = '⏹ 画像を取得中… ' + done + ' / ' + names.length + '（クリックで中断）';
    };
    const chunksOf = (list) => {
        const chunks = [];
        for (let i = 0; i < list.length; i += BULK_FETCH_BATCH_SIZE) chunks.push(list.slice(i, i + BULK_FETCH_BATCH_SIZE));
        return chunks;
    };
    // すでに画像が設定されているカードは、その画像を変えずにカード情報だけ補う
    const currentImageOf = (name) => {
        const card = [masterCommander, ...(masterDeck || []), ...(candidateDeck || [])].find(c => c && c.name === name && c.imageUrl);
        return card ? card.imageUrl : '';
    };
    const applyHit = (name, hit) => {
        if (hit && applyScryfallDataToCard(name, hit.cardData, currentImageOf(name) || hit.imageUrl)) {
            found++;
            bulkFetchFailedNames.delete(name);
        } else {
            missed++;
            bulkFetchFailedNames.add(name);
        }
        done++;
    };

    try {
        updateLabel();

        // 1) 日本語版を探す
        const needEnglishByOracle = new Map();   // 日本語版はあるが画像が無い: name -> oracle_id
        const needEnglishByName = [];            // 日本語版が見つからない
        const needKeywordSearch = [];            // 完全一致検索では見つからない
        for (const chunk of chunksOf(names)) {
            if (isCancelled()) break;
            const res = await fetchPrintsByNames(chunk, 'lang:ja', isCancelled);
            if (isCancelled()) break;
            if (res.limited) { limited = true; break; }
            chunk.forEach(name => {
                const prints = res.byName.get(name) || [];
                const hit = pickPrintWithImage(prints);
                if (hit) applyHit(name, hit);
                else if (prints.length > 0 && prints[0].oracle_id) needEnglishByOracle.set(name, prints[0].oracle_id);
                else needEnglishByName.push(name);
            });
            updateLabel();
            renderBuilderPreview();
        }

        // 2) 日本語版に画像が無いカードは、同じカードの英語版を使う
        for (const chunk of chunksOf([...needEnglishByOracle.keys()])) {
            if (isCancelled() || limited) break;
            const ids = [...new Set(chunk.map(n => needEnglishByOracle.get(n)))];
            const res = await scryfallSearch('(' + ids.map(id => 'oracleid:' + id).join(' or ') + ')');
            if (isCancelled()) break;
            if (res.limited) { limited = true; break; }
            chunk.forEach(name => {
                const oracleId = needEnglishByOracle.get(name);
                applyHit(name, pickPrintWithImage(res.data.filter(c => c.oracle_id === oracleId)));
            });
            updateLabel();
            renderBuilderPreview();
        }

        // 3) 日本語版が無いカード（英語名で書かれたカードなど）は英語版を探す
        for (const chunk of chunksOf(needEnglishByName)) {
            if (isCancelled() || limited) break;
            const res = await fetchPrintsByNames(chunk, '', isCancelled);
            if (isCancelled()) break;
            if (res.limited) { limited = true; break; }
            chunk.forEach(name => {
                const hit = pickPrintWithImage(res.byName.get(name) || []);
                if (hit) applyHit(name, hit);
                else needKeywordSearch.push(name);
            });
            updateLabel();
            renderBuilderPreview();
        }

        // 4) 記号を含む名前は完全一致検索に掛からないことがあるため、キーワードで探し直す。
        //    採用するのは、返ってきた候補のうち名前が完全に一致するものだけ。
        for (const name of needKeywordSearch) {
            if (isCancelled() || limited) break;
            const key = normalizeCardNameKey(name);
            const keyword = sanitizeSearchKeyword(name);
            let hit = null;
            for (const q of (keyword ? [keyword + ' lang:ja', keyword] : [])) {
                const res = await scryfallSearch(q);
                if (isCancelled()) break;
                if (res.limited) { limited = true; break; }
                hit = pickPrintWithImage(res.data.filter(c => scryfallCardNameKeys(c).includes(key)));
                if (hit) break;
            }
            if (isCancelled() || limited) break;
            applyHit(name, hit);
            updateLabel();
        }
    } finally {
        bulkFetchRunning = false;
        if (masterCommander || (masterDeck || []).length > 0) renderBuilderPreview();
        renderPlayBoard();
        if (bulkFetchAutoPending) {
            bulkFetchAutoPending = false;
            setTimeout(() => fetchMissingCardData({ auto: true }), 0);
        }
    }

    const interrupted = isCancelled();
    if (interrupted && auto) return;
    if (limited) {
        showToast(SCRYFALL_BUSY_MESSAGE + '（' + found + '種は取得済み。右上の一括取得ボタンで続きから再開できます）', 'warn');
        return;
    }
    if (found === 0 && missed === 0) return;
    let msg = found + '種の画像・カード情報を取得しました';
    if (missed > 0) msg += '（' + missed + '種は名前が一致せず。カードをクリックして個別に検索できます）';
    if (interrupted) msg = '取得を中断しました（' + found + '種を取得済み）';
    showToast(msg, missed > 0 || interrupted ? 'warn' : undefined);
}

function closeImageAssignModal() {
    imageAssignSearchSeq++;
    const modal = document.getElementById('imageAssignModal');
    if (modal) modal.style.display = 'none';
}

function renderArchetypeChecker() {
    const panel = document.getElementById('archetypeCheckerPanel');
    const grid = document.getElementById('archetypeGrid');
    if (!panel || !grid) return;
    grid.innerHTML = '';

    let counts = { land: 0, ramp: 0, draw: 0, removal_single: 0, removal_board: 0, wincon: 0, synergy: 0 };
    // 土地枠のうち、第1面が呪文の両面カードの枚数
    let spellLandCount = 0;
    
    if (masterCommander) {
        let cmd = createSafeCardObject(masterCommander);
        let cmdRoles = Array.isArray(cmd.roles) ? cmd.roles : [];
        cmdRoles.forEach(r => { if (counts[r] !== undefined) counts[r]++; });
    }
    (masterDeck || []).forEach(c => {
        let safeC = createSafeCardObject(c);
        let cRoles = Array.isArray(safeC.roles) ? safeC.roles : [];
        cRoles.forEach(r => { if (counts[r] !== undefined) counts[r]++; });
        if (cRoles.includes('land') && classifyCardType(safeC.typeLine) !== 'land') spellLandCount++;
    });

    let totalCards = (masterCommander ? 1 : 0) + (masterDeck || []).length;
    const infoEl = document.getElementById('archetypeTotalInfo');
    if (infoEl) infoEl.innerText = '自動推定 ― 🏷️タグで修正できます ／ 総枚数: ' + totalCards + '枚';

    for (let key in archetypeConfig) {
        let conf = archetypeConfig[key];
        let cnt = counts[key] || 0;
        let percent = Math.min(Math.round((cnt / conf.max) * 100), 100);

        let statusText = cnt < conf.min ? '不足' : (cnt > conf.max ? '多め' : '適正');
        let extraNote = (key === 'land' && spellLandCount > 0) ? ' <span class="archetype-note">うち両面 ' + spellLandCount + '</span>' : '';

        let item = document.createElement('div');
        item.className = 'archetype-item clickable' + (currentTagFilter === key ? ' active' : '');
        item.title = conf.label + ': ' + cnt + '枚（推奨 ' + conf.min + '〜' + conf.max + '枚・' + statusText + '）。クリックでこの枠のカードだけ表示';
        item.addEventListener('click', () => filterByTag(key));
        item.innerHTML = '<div class="archetype-item-top">' +
            '<span>' + roleMeta[key].icon + ' ' + conf.label + extraNote + '</span>' +
            '<span class="archetype-item-count">' + cnt + ' <span style="font-size:9px; color:#888;">(推奨：' + conf.min + '-' + conf.max + '枚)</span></span>' +
            '</div>' +
            '<div class="archetype-progress">' +
            '<div class="archetype-progress-fill" style="width: ' + percent + '%; background: ' + (cnt < conf.min ? 'var(--danger)' : (cnt > conf.max ? 'var(--warn)' : 'var(--success)')) + ';"></div>' +
            '</div>';
        grid.appendChild(item);
    }
    panel.style.display = 'flex';
}

function renderManaCurve(cmcCounts) {
    const panel = document.getElementById('manaCurvePanel');
    const barsContainer = document.getElementById('manaCurveBars');
    if (!panel || !barsContainer) return;
    barsContainer.innerHTML = '';

    let maxCount = Math.max(...Object.values(cmcCounts), 1);
    const keys = ['0', '1', '2', '3', '4', '5', '6+'];

    keys.forEach(k => {
        let cnt = cmcCounts[k];
        // 棒の高さは枠の高さに対する割合で決める（枠が伸びれば棒も伸びる）
        let heightPercent = Math.round((cnt / maxCount) * 100);

        let col = document.createElement('div');
        col.className = 'curve-bar-col';
        col.innerHTML = '<div class="curve-count">' + (cnt > 0 ? cnt : '') + '</div>' +
            '<div class="curve-bar-area"><div class="curve-bar" style="height: ' + heightPercent + '%;" title="CMC ' + k + ': ' + cnt + '枚"></div></div>' +
            '<div class="curve-label">' + k + '</div>';
        barsContainer.appendChild(col);
    });

    // 土地以外の枚数と平均マナ総量
    const note = document.getElementById('manaCurveNote');
    if (note) {
        const nonLands = (masterDeck || []).map(c => createSafeCardObject(c)).filter(c => classifyCardType(c.typeLine) !== 'land');
        const avg = nonLands.length ? nonLands.reduce((sum, c) => sum + (c.cmc || 0), 0) / nonLands.length : 0;
        note.innerHTML = '土地以外 <b>' + nonLands.length + '</b>枚　平均 <b>' + avg.toFixed(2) + '</b>マナ';
    }
    panel.style.display = 'flex';
}

// -------------------------------------------------------------------------
// ターン別マナのシミュレーション
// 初手7枚から20ターン目まで実際にプレイしたものとして、各ターンに出せるマナの平均を求める。
// -------------------------------------------------------------------------
const MANA_SIM_TRIALS = 30000;
const MANA_SIM_TURNS = 20;
let manaSimCache = { signature: '', result: null };

// 文字列から決まる乱数（同じデッキなら毎回同じ結果になるようにする）
function seededRandom(seedText) {
    let h = 1779033703 ^ seedText.length;
    for (let i = 0; i < seedText.length; i++) {
        h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ルール文から「タップで出せるマナ」を読み取る（起動コストのマナは差し引いた正味の量）。
// 戻り値: base 無条件で出せる量 / boosted・needLands 「土地をN枚以上コントロールしていれば」出せる量と、その N
function parseTapMana(text) {
    const res = { base: 0, boosted: 0, needLands: 0 };
    let conditional = 0;
    const re = /([^.\n:]*):[ \t]*(?:for each [^,.\n]*, |choose a color[^.\n]*\. )?add ([^.\n]*)([^\n]*)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        const cost = m[1];
        const effect = m[2];
        const rest = m[3];
        if (!cost.includes('{t}')) continue;
        // 生け贄や追放などが必要な能力は、毎ターン使えるマナ源として数えない
        if (/sacrifice|exile|discard|remove|return/.test(cost)) continue;
        let costMana = 0;
        (cost.match(/\{[^}]+\}/g) || []).forEach(sym => {
            const inner = sym.slice(1, -1);
            if (inner === 't' || inner === 'q') return;
            costMana += /^\d+$/.test(inner) ? parseInt(inner, 10) : 1;
        });
        let amount = 0;
        effect.split(/,| or /).forEach(part => {
            const n = (part.match(/\{[^}]+\}/g) || []).length;
            if (n > amount) amount = n;
        });
        if (amount === 0) {
            const word = effect.match(/\b(two|three|four|five|six|seven|eight|nine|ten) mana\b/);
            if (word) amount = MANA_SIM_NUMBERS[word[1]];
            else if (/\bmana\b/.test(effect)) amount = 1;
        }
        const net = amount - costMana;
        if (net <= 0) continue;
        const lands = rest.match(/activate only if you control (two|three|four|five|six|seven|eight) or more lands/);
        if (lands) {
            if (net > res.boosted) { res.boosted = net; res.needLands = MANA_SIM_NUMBERS[lands[1]]; }
        } else if (/activate only if/.test(rest) || /[—|]/.test(cost)) {
            if (net > conditional) conditional = net;
        } else if (net > res.base) {
            res.base = net;
        }
    }
    // 条件付きの能力しか無いものは、条件を満たしたものとして1マナだけ数える
    if (res.base === 0 && res.needLands === 0 && conditional > 0) res.base = 1;
    if (res.boosted <= res.base) { res.boosted = 0; res.needLands = 0; }
    return res;
}

// 無条件にタップ状態で出るかどうか（「〜でないかぎり」「支払ってもよい」などの条件付きはアンタップ扱い）
function entersTappedUnconditionally(text) {
    const sentences = text.split(/[.\n]/);
    for (let i = 0; i < sentences.length; i++) {
        const st = sentences[i];
        if (!/enters (the battlefield )?tapped/.test(st)) continue;
        if (/unless|you may|if you don't|if you control/.test(st)) continue;
        if (i > 0 && /you may/.test(sentences[i - 1])) continue;
        return true;
    }
    return false;
}

// 「コスト: 効果」の形の行（起動型能力）かどうか。プレインズウォーカーの忠誠度能力は含めない
function isActivatedAbilityLine(line) {
    return /^[^.]*:/.test(line) && !/^\s*[+−-]?\d+:/.test(line);
}

// text の idx 文字目を含む行と、その文の中で idx より前の部分を返す
function manaSimContextAt(text, idx) {
    const lineStart = text.lastIndexOf('\n', idx - 1) + 1;
    let lineEnd = text.indexOf('\n', idx);
    if (lineEnd < 0) lineEnd = text.length;
    const sentenceStart = Math.max(lineStart, text.lastIndexOf('.', idx - 1) + 1);
    return { line: text.slice(lineStart, lineEnd), before: text.slice(sentenceStart, idx) };
}

// ルール文から「自分がカードを引く効果」を読み取る。hasX はマナ・コストに X を含むかどうか。
// 戻り値: draw 唱えたときに引く枚数（-1 は X 枚）/ perTurn 毎ターン追加で引く枚数 / discard 引いた後に捨てる枚数 / putTop 山札の上に戻す枚数
function parseDrawInfo(text, hasX) {
    const info = { draw: 0, perTurn: 0, discard: 0, putTop: 0 };
    // 手札を入れ替える類、打ち消し呪文、コイン投げやダイスで決まるものは扱わない
    if (/discards? (your|their) hand|shuffles? (your|their) hand|cards in (your|their) hand on the bottom|(^|\n)counter target|flip a coin|roll a d20/.test(text)) return info;
    const numbers = MANA_SIM_NUMBERS;
    const beginRe = /at the beginning of (your|each|each player's) (upkeep|draw step|end step|first main phase|precombat main phase|postcombat main phase)/;
    // 「次の中から選ぶ」形式の能力は、選択肢（• で始まる行）が前の行の条件を引き継ぐ
    const sentences = [];
    let context = '';
    text.split('\n').forEach(rawLine => {
        let line = rawLine.trim();
        const bullet = line.startsWith('•');
        const loyalty = line.match(/^([+−-]?)(\d+): ?/);
        if (loyalty) {
            // プレインズウォーカーの大きなマイナス能力は、使えないものとして数えない
            if (loyalty[1] !== '+' && parseInt(loyalty[2], 10) >= 4) return;
            // プラスか 0 の忠誠度能力は毎ターン使えるものとして数える
            if (loyalty[1] === '+' || loyalty[2] === '0') {
                line.slice(loyalty[0].length).split('.').forEach(part => sentences.push({ text: part, context: 'perTurn' }));
                return;
            }
            line = line.slice(loyalty[0].length);
        } else if (isActivatedAbilityLine(line)) {
            // 起動型能力は、タップだけで毎ターン引けるもの（一つの指輪など）を除いて数えない
            if (!/^\{t\}: /.test(line) || /activate only|on top of|sacrifice/.test(line)) return;
            line.slice(5).split('.').forEach(part => sentences.push({ text: part, context: 'perTurn' }));
            return;
        }
        if (!bullet) {
            context = '';
            if (/choose/.test(line)) {
                if (beginRe.test(line)) context = 'perTurn';
                else if (/whenever|at the beginning of|\bdies\b|leaves the battlefield/.test(line)) context = 'skip';
            }
        }
        line.split('.').forEach(part => sentences.push({ text: part, context: bullet ? context : '' }));
    });

    for (let i = 0; i < sentences.length; i++) {
        const st = sentences[i].text;
        const ctx = sentences[i].context;
        if (ctx === 'skip') continue;
        const m = st.match(/\bdraws? (a card|an additional card|cards equal to|that many cards|(\w+) (?:additional )?cards)/);
        if (!m) continue;
        const before = st.slice(0, m.index);
        const next = sentences[i + 1] ? sentences[i + 1].text : '';
        if (before.includes(':')) continue;
        // 自分以外が引く効果、置換効果（「引く場合、代わりに」）は数えない。全員が毎ターン引くものは自分の分を数える
        const someoneElse = /(opponents?|each player|that player|its controller|their controller|its owner|defending player) (may )?$/.test(before);
        const everyone = /(each player|that player) (may )?$/.test(before) &&
            (/at the beginning of (your (upkeep|draw step|end step)|each player's (upkeep|draw step))/.test(before) || (ctx === 'perTurn' && /each player (may )?$/.test(before)));
        if (someoneElse && !everyone) continue;
        if (/would $/.test(before) || /instead/.test(st)) continue;
        // 「〜するたび」「死亡したとき」など、起きるかどうか分からない誘発は数えない
        if (/whenever|\bdies\b|leaves the battlefield|is put into|attacks|deals (combat )?damage|becomes/.test(before)) continue;
        // 「〜なら引く」のような条件付きは数えない（「そうしたなら」「唱えていたなら」は条件を満たせるので数える）
        if (ctx !== 'perTurn' && /\bif\b/.test(before.replace(/if (this artifact|this creature|it) is untapped/, '')) && !/\bif (you do|you cast it|it was cast)\b/.test(before)) continue;
        if (/^ if /.test(st.slice(m.index + m[0].length))) continue;
        // 「〜するたび、〜してもよい。そうしたなら引く」は、前の文の誘発条件を引き継ぐ
        if (/\bif you do\b/.test(before) && i > 0 && /whenever|\bdies\b|attacks|deals (combat )?damage/.test(sentences[i - 1].text)) continue;
        // 引いた分を戻すかライフを払うもの（森の知恵など）は、手札が増えないので数えない
        if (/drawn this turn/.test(st + next)) continue;

        let n;
        // 「〜1つにつき1枚」は枚数が状況次第なので2枚と見積もる
        if (m[1] === 'a card' || m[1] === 'an additional card') n = /^ for each/.test(st.slice(m.index + m[0].length)) ? 2 : 1;
        else if (m[1] === 'cards equal to' || m[1] === 'that many cards') n = 2; // 枚数が状況次第のものは2枚と見積もる
        else if (m[2] === 'x') n = hasX ? -1 : 2; // マナで決まる X だけ余ったマナを注ぎ込む。それ以外の X は2枚と見積もる
        else if (numbers[m[2]] !== undefined) n = numbers[m[2]];
        else continue;

        // 引いた後に捨てる・山札に戻す枚数（同じ文か、次の文に書かれている）
        const tail = st.slice(m.index) + ' ' + next;
        let discard = 0, putTop = 0;
        const dm = tail.match(/discards? (a|an|one|two|three|four) cards?/);
        if (dm) discard = numbers[dm[1]];
        const pm = tail.match(/puts? (a|an|one|two|three) cards? from your hand on (top of|the bottom of) your library/);
        if (pm) { if (pm[2] === 'top of') putTop = numbers[pm[1]]; else discard += numbers[pm[1]]; }

        // 毎ターン引くもの。引いた後に捨てる分は差し引く（差し引きで増えないものは数えない）
        if (ctx === 'perTurn') { if (n - discard - putTop > 0) info.perTurn += n - discard - putTop; continue; }
        if (/at the beginning of/.test(before)) {
            // 自分のターンに毎回、無条件で引くものだけを数える
            if (beginRe.test(before) && !/\bif\b/.test(before.replace(/if (this artifact|this creature|it) is untapped/, '')) && n - discard - putTop > 0) {
                info.perTurn += n - discard - putTop;
            }
            continue;
        }

        const value = (n < 0 ? 99 : n) - discard - putTop;
        const current = (info.draw < 0 ? 99 : info.draw) - info.discard - info.putTop;
        if (info.draw === 0 || value > current) { info.draw = n; info.discard = discard; info.putTop = putTop; }
    }
    return info;
}

const MANA_SIM_NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MANA_SIM_LAND_TYPES = ['plains', 'island', 'swamp', 'mountain', 'forest'];

// カード1枚を、シミュレーション用の役割に分類する
// kind: 'land' 土地 / 'source' マナを出すパーマネント / 'boost' 土地のマナを増やすパーマネント / 'fetch' 土地を戦場に出すカード /
//       'extra' 追加の土地プレイ / 'draw' カードを引く / 'other'
function classifyForManaSim(card) {
    const c = createSafeCardObject(card);
    const type = String(c.typeLine || '').toLowerCase();
    const rawText = String(c.oracleText || '').toLowerCase();
    const produced = Array.isArray(c.producedMana) ? c.producedMana : [];
    const cost = Math.max(0, Math.floor(Number(c.cmc) || 0));
    const numbers = MANA_SIM_NUMBERS;
    const desc = {
        name: c.name, kind: 'other', mana: 0, cost: cost, delayed: false, count: 0, basicOnly: false, landTapped: true,
        draw: 0, perTurn: 0, discard: 0, putTop: 0, refund: 0,
        boosted: 0, needLands: 0,   // 土地が needLands 枚以上あれば boosted マナ出せる
        tapBelow: 0, tapAbove: 0,   // 他の土地が tapBelow 枚未満 / tapAbove 枚より多いとタップイン
        bounce: 0, sacLands: 0,     // 出すときに手札へ戻す土地・生け贄にする土地の枚数
        typeMask: 0, needMask: 0,   // 持っている基本土地タイプ / このどれかの土地が無いとタップイン（ビット列）
        tapBasicBelow: 0,           // 基本土地がこの枚数未満だとタップイン
        types: '', landTypes: null, toHand: 0, once: false, landNow: 0, perLand: 0, landType: '',
        landfallMana: 0, landfallDraw: 0   // 土地が出るたびに出るマナ・引く枚数
    };

    // 変身して土地になるカード（表面が土地でないもの）は、手札から土地として置けないので数えない
    const frontType = type.split(' // ')[0];
    if (type.includes('land') && !frontType.includes('land') && /\btransform|\bconvert/.test(rawText)) return desc;

    // 土地（片面が土地のモードを持つ両面カードも、土地として置くものとして扱う）
    if (type.includes('land')) {
        desc.kind = 'land';
        desc.cost = 0;
        desc.types = type;
        const tap = parseTapMana(rawText.replace(/"[^"]*"/g, ''));
        let mana = tap.base;
        if (mana === 0 && tap.needLands === 0) {
            if (/plains|island|swamp|mountain|forest/.test(type) || produced.length > 0) mana = 1;
            // 土地を探してくる土地（フェッチランドなど）は、持ってきた土地の1マナとして数える
            else if (/search your library for [^.]*\b(land|plains|island|swamp|mountain|forest)\b/.test(rawText)) mana = 1;
            // 基本土地タイプを選ぶ土地、他の土地のコピーになる土地
            else if (/choose a basic land type|as a copy of any land/.test(rawText)) mana = 1;
        }
        desc.mana = mana;
        desc.boosted = tap.boosted;
        desc.needLands = tap.needLands;
        // 「戦場にタップ状態で出す」は、自分ではマナを出せない土地（進化する未開地など）が持ってきた土地のこと
        desc.delayed = entersTappedUnconditionally(rawText) || /enter tapped as a copy/.test(rawText) || (tap.base === 0 && /onto the battlefield tapped/.test(rawText)) ||
                       /enters tapped unless a player has 13 or less life/.test(rawText);
        MANA_SIM_LAND_TYPES.forEach((tp, i) => { if (type.includes(tp)) desc.typeMask |= (1 << i); });
        // 「平地か島をコントロールしていないかぎりタップ」「基本土地を2つ以上コントロールしていないかぎりタップ」
        const check = rawText.match(/enters tapped unless you control an? (plains|island|swamp|mountain|forest)(?: or an? (plains|island|swamp|mountain|forest))?\b/);
        if (check) [check[1], check[2]].forEach(tp => { if (tp) desc.needMask |= (1 << MANA_SIM_LAND_TYPES.indexOf(tp)); });
        if (/enters tapped unless you control two or more basic lands/.test(rawText)) desc.tapBasicBelow = 2;
        const below = rawText.match(/enters tapped unless you control (two|three) or more other lands/);
        if (below) desc.tapBelow = numbers[below[1]];
        const above = rawText.match(/enters tapped unless you control (two|three) or fewer other lands/);
        if (above) desc.tapAbove = numbers[above[1]];
        if (mana > 0) {
            if (/return (a|an untapped) (land|plains|island|swamp|mountain|forest) you control to its owner's hand/.test(rawText)) desc.bounce = 1;
            const sac = rawText.match(/enters, sacrifice (a|two) lands?\b/) || rawText.match(/sacrifice (an|two) untapped (?:lands?|plains|island|swamp|mountain|forest) instead/);
            if (sac) desc.sacLands = sac[1] === 'two' ? 2 : 1;
        }
        return desc;
    }

    // 注釈文（括弧内）と、他のカードに与える能力（引用符内）は、そのカード自身の能力ではないので除く
    const text = rawText.replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '');
    const isPermanent = /artifact|creature|enchantment|planeswalker/.test(type);
    const hasX = /\{x\}/i.test(String(c.manaCost || ''));
    // マナ・コストが無く、待機でしか唱えられないカード（太陽のタリスマンなど）は、すぐには使えないので数えない
    if (cost === 0 && !String(c.manaCost || '') && /\bsuspend \d/.test(rawText)) return desc;
    const symbolCost = (s) => {
        let v = 0;
        (s.match(/\{[^}]+\}/g) || []).forEach(sym => {
            const inner = sym.slice(1, -1);
            if (inner === 't' || inner === 'q' || inner === 'x') return;
            v += /^\d+$/.test(inner) ? parseInt(inner, 10) : 1;
        });
        return v;
    };

    // 土地を戦場に出すカード（土地サーチ呪文、戦場に出たとき土地を持ってくるクリーチャーなど）。「森カード」のような土地タイプ指定も含む
    const landWord = '\\b(?:land|plains|island|swamp|mountain|forest)\\b';
    const fetchMatch = text.match(new RegExp('search your library for ([^.]*?' + landWord + '[^.]*?)(?:\\.|,? and) ?(?:[^.]*?)onto the battlefield( tapped)?')) ||
                       text.match(new RegExp('search your library for ([^.]*?' + landWord + '[^.]*?)onto the battlefield( tapped)?'));
    if (fetchMatch && !/into your hand/.test(fetchMatch[0])) {
        const fetchCtx = manaSimContextAt(text, fetchMatch.index);
        const before = fetchCtx.before;
        const what = fetchMatch[1];
        const many = what.split(/,| where /)[0].match(/\b(two|three|four|five|six|seven|eight|nine|ten)\b/);
        const count = many && /put (them|those cards|both|that many)/.test(fetchMatch[0]) ? numbers[many[1]] : 1;
        // 土地の生け贄が必要なものは、その分を差し引く（差し引きで増えないものは数えない）
        const upTo = text.slice(0, fetchMatch.index + fetchMatch[0].length);
        const sac = /sacrifice any number of lands/.test(upTo) ? 99 : (/sacrifice two lands/.test(upTo) ? 2 : (/sacrifice a land\b/.test(upTo) ? 1 : 0));
        // 起きるかどうか分からないもの（対戦相手の土地の枚数しだい、死亡時、戦闘ダメージ時など）と、大きなマイナスの忠誠度能力は数えない
        const unsure = /controls more lands|opponent's control|\bdies\b|leaves the battlefield|turned face up|deals combat damage|is dealt damage|grandeur|from your graveyard:/.test(fetchCtx.line) ||
                       /^\s*[−-]([4-9]|\d\d):/.test(fetchCtx.line);
        if (!unsure) {
            if (count - sac <= 0) return desc;
            desc.kind = 'fetch';
            desc.count = count;
            desc.sacLands = sac;
            desc.basicOnly = /\bbasic\b/.test(what);
            const types = MANA_SIM_LAND_TYPES.filter(t => what.includes(t));
            desc.landTypes = (types.length > 0 && !/\bland\b/.test(what)) ? types : null;
            desc.landTapped = !!fetchMatch[2];
            desc.toHand = /the other into your hand/.test(text) ? 1 : 0;
            // 起動型能力で持ってくるものは、起動コストのマナも足す
            if (before.includes(':')) desc.cost = (/channel/.test(before) ? 0 : desc.cost) + symbolCost(before.slice(0, before.lastIndexOf(':')));
            return desc;
        }
    }
    // 着陸船トークン（{2} と生け贄で基本土地をタップ状態で出す）を無条件に生成するカード
    const lander = text.match(/(?:^|\n|\. )(?:when [^,.\n]* enters, )?(?:you )?create (a|two) lander tokens?/);
    if (lander) {
        desc.kind = 'fetch';
        desc.count = lander[1] === 'two' ? 2 : 1;
        desc.basicOnly = true;
        desc.cost += 2 * desc.count;
        return desc;
    }

    // 上陸（自分の土地が出るたび）でマナが出る・カードを引くパーマネント。宝物を生成するものも1マナとして数える
    const landfallMana = isPermanent && /whenever a land you control enters, (add one mana|add \{|create a treasure token|create a food token or a treasure token)/.test(text) ? 1 : 0;
    const landfallDraw = isPermanent && /whenever a land you control enters, (you gain 1 life and |you may )?draw a card/.test(text) ? 1 : 0;

    // 追加の土地プレイ。「各ターン」は置いてある間ずっと、「このターン」は1回かぎり
    let landNow = 0;
    const extra = text.match(/play (an|one|two|three|up to two|up to three) additional lands? (on each of (?:your|their) turns|during each of (?:your|their) turns|this turn)/);
    if (extra) {
        const ctx = manaSimContextAt(text, extra.index);
        const n = numbers[extra[1].replace('up to ', '')];
        if (extra[2] === 'this turn') {
            if (!isActivatedAbilityLine(ctx.line) && !/whenever|as long as/.test(ctx.line)) landNow = n;
        } else if (isPermanent && !/as long as/.test(ctx.before) && !/return it to its owner's hand/.test(text)) {
            desc.kind = 'extra';
            desc.count = n;
            desc.perTurn = parseDrawInfo(text, hasX).perTurn;
            desc.landfallDraw = landfallDraw;
            return desc;
        }
    }
    const putLand = text.match(/put (a|up to two) land cards? from your hand onto the battlefield/);
    if (putLand && landNow === 0) {
        const ctx = manaSimContextAt(text, putLand.index);
        if (!isActivatedAbilityLine(ctx.line) && !/whenever|at the beginning of/.test(ctx.before)) landNow = putLand[1] === 'a' ? 1 : 2;
    }

    if (isPermanent) {
        const tap = parseTapMana(text);
        // アンタップ・ステップにアンタップしないもの（魔力の櫃など）は、毎ターン使えるマナ源に数えない
        let mana = /doesn't untap during your untap step/.test(text) ? 0 : tap.base;
        // ルール文が手元に無いときは、「出せるマナ」の情報だけで1マナ出るものとして扱う
        if (mana === 0 && !rawText && produced.length > 0) mana = 1;
        // 土地につけて、その土地のマナを増やすオーラ（繁茂など）
        const aura = text.match(/enchanted (?:land|plains|island|swamp|mountain|forest) is tapped for mana, its controller adds an additional ([^.\n]*)/);
        if (mana === 0 && aura) mana = (aura[1].match(/\{[^}]+\}/g) || []).length || (/\btwo\b/.test(aura[1]) ? 2 : 1);
        // タップで土地（やパーマネント）をアンタップするもの（東屋のエルフなど）は、1マナ出るものとして数える
        if (mana === 0 && /(^|\n|\. ?)\{t\}: untap (another )?target (basic land|snow land|land|plains|island|swamp|mountain|forest|permanent)\b/.test(text)) mana = 1;
        // 自分の第1メイン・フェイズの開始時にマナが出るもの（次のターンから）
        const phase = text.match(/at the beginning of (?:your|each player's) (?:first|precombat) main phase, (?:that player adds|add) ([^.\n]*)/);
        if (mana === 0 && phase) mana = (phase[1].split(' for each ')[0].match(/\{[^}]+\}/g) || []).length || 1;
        if (mana > 0) {
            desc.kind = 'source';
            desc.mana = mana;
            // クリーチャーは出したターンには使えない（速攻持ちを除く）
            desc.delayed = !aura && (!!phase || (type.includes('creature') && !/\bhaste\b/.test(text)) || entersTappedUnconditionally(text));
            // 多重キッカーで蓄積カウンターを置くもの（永遠溢れの杯）は、1回キッカーしたものとして扱う
            const kick = text.match(/multikicker \{(\d+)\}/);
            if (kick && /for each charge counter/.test(text)) desc.cost += parseInt(kick[1], 10);
            return desc;
        }

        // 土地から出るマナを増やすパーマネント（土地1枚につき追加で perLand マナ）
        const more = text.match(/whenever (?:you tap|a player taps) an? (basic )?(land|plains|island|swamp|mountain|forest) for mana, (?:that player adds|add)/) ||
                     text.match(/whenever an? (basic )?(land|plains|island|swamp|mountain|forest) is tapped for mana, its controller adds/);
        const times = text.match(/if you tap an? (basic )?(permanent|land) for mana, it produces (twice|three times)/);
        if ((more && !/until end of turn/.test(manaSimContextAt(text, more.index).before)) || times) {
            desc.kind = 'boost';
            desc.perLand = times ? (times[3] === 'twice' ? 1 : 2) : 1;
            if (times) desc.landType = times[1] ? 'basic' : '';
            else desc.landType = more[2] !== 'land' ? more[2] : (more[1] ? 'basic' : '');
            desc.landfallMana = landfallMana;
            return desc;
        }
        if (landfallMana > 0) {
            desc.kind = 'boost';
            desc.landfallMana = landfallMana;
            return desc;
        }
    }

    // カードを引く呪文・パーマネント（毎ターン引けるのはパーマネントだけ）
    const drawInfo = parseDrawInfo(text, hasX);
    if (!isPermanent) drawInfo.perTurn = 0;
    if (drawInfo.draw !== 0 || drawInfo.perTurn > 0 || landfallDraw > 0) {
        desc.kind = 'draw';
        desc.landfallDraw = landfallDraw;
        desc.draw = drawInfo.draw;
        desc.perTurn = drawInfo.perTurn;
        desc.discard = drawInfo.discard;
        desc.putTop = drawInfo.putTop;
        desc.landNow = landNow;
        // 「土地を最大N枚アンタップする」は、その分のマナが戻ってくるものとして扱う
        const untap = text.match(/untap up to (two|three|four|five) lands/);
        if (untap) desc.refund = Math.min(numbers[untap[1]], desc.cost);
        return desc;
    }
    // そのターンだけ土地を追加で置けるカード
    if (landNow > 0) {
        desc.kind = 'extra';
        desc.once = true;
        desc.count = landNow;
    }
    return desc;
}

// descs: メインデッキ各カードの分類。trials 回プレイして、ターンごとの出せるマナの平均を返す
function simulateManaByTurn(descs, trials, turns, random) {
    const n = descs.length;
    const totals = new Array(turns).fill(0);
    const lib = new Array(n);
    const isLand = descs.map(d => d.kind === 'land');
    // 土地を手札に戻す土地（バウンスランド）で戻ってくる土地。1マナ出るアンタップインの土地として扱う
    const RETURNED_LAND = { kind: 'land', mana: 1, delayed: false, boosted: 0, needLands: 0, tapBelow: 0, tapAbove: 0, bounce: 0, sacLands: 0, types: '', basic: false, typeMask: 0, needMask: 0, tapBasicBelow: 0 };

    const shuffle = () => {
        for (let i = 0; i < n; i++) lib[i] = i;
        for (let i = n - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            const tmp = lib[i]; lib[i] = lib[j]; lib[j] = tmp;
        }
    };
    const landsInOpening = () => { let k = 0; for (let i = 0; i < 7 && i < n; i++) if (isLand[lib[i]]) k++; return k; };

    for (let t = 0; t < trials; t++) {
        // マリガン: 土地が2〜5枚でなければ引き直す（1回目は7枚のまま、2回目は1枚を山札の下に送る）
        shuffle();
        let lands = landsInOpening();
        let bottomOne = false;
        if (lands < 2 || lands > 5) {
            shuffle();
            lands = landsInOpening();
            if (lands < 2 || lands > 5) { shuffle(); lands = landsInOpening(); bottomOne = true; }
        }

        const handLands = [];
        const handPlays = [];   // マナを伸ばすカード
        const handDraws = [];   // カードを引くカード
        let others = 0;         // それ以外の手札の枚数
        const topStack = [];    // 山札の上に戻したカード（null は不要なカード）。次に引くときはここから引く
        let libTop = 0;
        let libEnd = n;
        const draw = () => {
            let d;
            if (topStack.length > 0) {
                d = topStack.pop();
                if (!d) { others++; return; }
            } else {
                if (libTop >= libEnd) return;
                d = descs[lib[libTop++]];
            }
            if (d.kind === 'land') handLands.push(d);
            else if (d.kind === 'draw') handDraws.push(d);
            else if (d.kind !== 'other') handPlays.push(d);
            else others++;
        };
        // 手札から k 枚を手放す。不要なカード → 引くカード → マナを伸ばすカード → 土地 の順に選ぶ
        const shed = (k) => {
            let shedOthers = 0;
            for (let i = 0; i < k; i++) {
                if (others > 0) { others--; shedOthers++; }
                else if (handDraws.length > 0) handDraws.pop();
                else if (handPlays.length > 0) handPlays.pop();
                else if (handLands.length > 0) handLands.pop();
            }
            return shedOthers;
        };
        // 手札から k 枚を山札の上に戻す（手放す順は shed と同じ）
        const putBack = (k) => {
            for (let i = 0; i < k; i++) {
                if (others > 0) { others--; topStack.push(null); }
                else if (handDraws.length > 0) topStack.push(handDraws.pop());
                else if (handPlays.length > 0) topStack.push(handPlays.pop());
                else if (handLands.length > 0) topStack.push(handLands.pop());
            }
        };
        for (let i = 0; i < 7; i++) draw();
        // 2回目のマリガンで下に送る1枚: 土地が多すぎるときは土地、そうでなければ不要なカードから
        if (bottomOne) {
            if (lands > 5 && handLands.length > 0) handLands.pop();
            else shed(1);
        }

        let ready = 0;          // 毎ターン使えるマナ源の合計
        let pending = 0;        // 次のターンから使えるようになるマナ源の合計
        let landCount = 0;      // 戦場にある土地の枚数
        let readyLands = 0;     // そのうち、マナが出てアンタップしている土地の枚数
        let pendingLands = 0;   // 次のターンから使える土地の枚数
        let rate = 0;           // 土地1枚につき追加で出るマナ（マナを増やすパーマネントの分）
        let lfMana = 0;         // 土地が出るたびに出るマナ
        let lfDraw = 0;         // 土地が出るたびに引く枚数
        let fieldMask = 0;      // 戦場の土地が持っている基本土地タイプ
        let basicCount = 0;     // 戦場の基本土地の枚数
        let extraDrops = 0;
        let extraDraws = 0;     // 毎ターン追加で引ける枚数
        let pool = 0;           // このターンにまだ使っていないマナ
        let produced = 0;       // このターンに出せるマナの合計
        const boosts = [];      // 土地が一定枚数そろうとマナが増える土地

        // 土地を k 枚失う（1マナの土地とみなす。先にタップしてマナを出しておけるので、このターンのマナは減らない）
        const loseLands = (k) => {
            landCount = Math.max(0, landCount - k);
            const fromReady = Math.min(k, readyLands);
            readyLands -= fromReady;
            ready -= Math.min(ready, fromReady);
            const fromPending = Math.min(k - fromReady, pendingLands);
            pendingLands -= fromPending;
            pending -= Math.min(pending, fromPending);
        };
        const entersTapped = (d) => d.delayed || (d.tapBelow > 0 && landCount < d.tapBelow) || (d.tapAbove > 0 && landCount > d.tapAbove) ||
            (d.needMask > 0 && (fieldMask & d.needMask) === 0) || (d.tapBasicBelow > 0 && basicCount < d.tapBasicBelow);
        const canEnter = (d) => d.bounce + d.sacLands <= landCount;
        const enterLand = (d, forceTapped) => {
            const tapped = forceTapped || entersTapped(d);
            if (d.sacLands > 0) loseLands(d.sacLands);
            if (d.bounce > 0) {
                loseLands(d.bounce);
                for (let k = 0; k < d.bounce; k++) handLands.push(RETURNED_LAND);
            }
            landCount++;
            fieldMask |= d.typeMask;
            if (d.basic) basicCount++;
            let mana = d.mana;
            if (d.needLands > 0) {
                if (landCount >= d.needLands) mana = d.boosted;
                else boosts.push({ need: d.needLands, add: d.boosted - d.mana, uncounted: d.mana <= 0 });
            }
            if (mana > 0) {
                if (tapped) { pending += mana; pendingLands++; }
                else { ready += mana; readyLands++; pool += mana + rate; produced += mana + rate; }
            }
            for (let i = boosts.length - 1; i >= 0; i--) {
                if (landCount >= boosts[i].need) {
                    ready += boosts[i].add; pool += boosts[i].add; produced += boosts[i].add;
                    // それまでマナが出なかった土地は、ここからマナの出る土地として数える
                    if (boosts[i].uncounted) { readyLands++; pool += rate; produced += rate; }
                    boosts.splice(i, 1);
                }
            }
            pool += lfMana;
            produced += lfMana;
            for (let k = 0; k < lfDraw; k++) draw();
        };
        // 山札に残っている土地（デッキ内のカードだけ）から、条件に合うものを取り出す
        const takeLand = (p) => {
            for (let j = libTop; j < libEnd; j++) {
                const d = descs[lib[j]];
                if (d.kind !== 'land' || (d.mana <= 0 && d.needLands <= 0)) continue;
                if (p.basicOnly && !d.basic) continue;
                if (p.landTypes && !p.landTypes.some(tp => d.types.includes(tp))) continue;
                if (!canEnter(d)) continue;
                lib[j] = lib[libEnd - 1];
                libEnd--;
                return d;
            }
            return null;
        };

        for (let turn = 0; turn < turns; turn++) {
            ready += pending;
            pending = 0;
            readyLands += pendingLands;
            pendingLands = 0;
            for (let k = 0; k < 1 + extraDraws; k++) draw();
            pool = ready + rate * readyLands;
            produced = pool;
            let landDrops = 1 + extraDrops;

            let progress = true;
            while (progress) {
                progress = false;

                // 土地を置く
                while (landDrops > 0) {
                    // bestWait: 今出すとタップインだが、他の土地を先に置けばアンタップで出せるようになる土地（後回しにする）
                    let bestUntapped = -1, bestTapped = -1, bestWait = -1;
                    const landValue = (i) => handLands[i].mana - handLands[i].bounce - handLands[i].sacLands;
                    for (let i = 0; i < handLands.length; i++) {
                        const l = handLands[i];
                        if (!canEnter(l)) continue;
                        if (!entersTapped(l)) { if (bestUntapped < 0 || landValue(i) > landValue(bestUntapped)) bestUntapped = i; }
                        else if (l.delayed || (l.tapAbove > 0 && landCount > l.tapAbove)) { if (bestTapped < 0 || landValue(i) > landValue(bestTapped)) bestTapped = i; }
                        else if (bestWait < 0 || landValue(i) > landValue(bestWait)) bestWait = i;
                    }
                    if (bestUntapped < 0 && bestTapped < 0) bestTapped = bestWait;
                    if (bestUntapped < 0 && bestTapped < 0) break;
                    let pick = bestUntapped >= 0 ? bestUntapped : bestTapped;
                    if (bestUntapped >= 0 && bestTapped >= 0) {
                        // アンタップで出る土地のマナが今すぐ役に立たないなら、タップインの土地を先に置く
                        const gain = handLands[bestUntapped].mana;
                        let useful = false;
                        for (let i = 0; i < handPlays.length; i++) {
                            if (handPlays[i].cost > pool && handPlays[i].cost <= pool + gain) { useful = true; break; }
                        }
                        if (!useful) pick = bestTapped;
                    }
                    const land = handLands.splice(pick, 1)[0];
                    landDrops--;
                    enterLand(land, false);
                    progress = true;
                }

                // マナを伸ばすカードを、払える範囲で効率の良い順に唱える
                let bestIdx = -1, bestScore = -1;
                for (let i = 0; i < handPlays.length; i++) {
                    const p = handPlays[i];
                    if (p.cost > pool) continue;
                    if (p.kind === 'fetch' && p.sacLands > landCount) continue;
                    // そのターンだけの追加の土地プレイは、置ける土地が手札に残っているときだけ使う
                    if (p.kind === 'extra' && p.once && !handLands.some(canEnter)) continue;
                    let gain = 1.5;
                    if (p.kind === 'source') gain = p.mana;
                    else if (p.kind === 'fetch') gain = p.count - p.sacLands + p.toHand * 0.5;
                    else if (p.kind === 'boost') gain = Math.max(p.perLand * landCount, 0.5) + p.landfallMana;
                    else if (p.once) gain = 1;
                    // すぐ使えてコスト以上のマナを出すものを最優先、次にコストあたりの伸びが大きいもの
                    const immediate = (p.kind === 'source' && !p.delayed && p.mana >= p.cost) ? 1000 : 0;
                    const score = immediate + gain / (p.cost + 0.5);
                    if (score > bestScore) { bestScore = score; bestIdx = i; }
                }
                if (bestIdx >= 0) {
                    const p = handPlays.splice(bestIdx, 1)[0];
                    pool -= p.cost;
                    if (p.kind === 'source') {
                        if (p.delayed) pending += p.mana;
                        else { ready += p.mana; pool += p.mana; produced += p.mana; }
                    } else if (p.kind === 'boost') {
                        // すでにタップした土地には効かないので、次のターンから（この後に出る土地にはすぐ）効く
                        rate += p.perLand;
                        lfMana += p.landfallMana;
                    } else if (p.kind === 'extra') {
                        landDrops += p.count;
                        if (!p.once) { extraDrops += p.count; extraDraws += p.perTurn; lfDraw += p.landfallDraw; }
                    } else if (p.kind === 'fetch') {
                        if (p.sacLands > 0) loseLands(p.sacLands);
                        // 山札を切り直すので、上に戻してあった不要なカードは混ざって無くなる
                        for (let k = topStack.length - 1; k >= 0; k--) if (!topStack[k]) topStack.splice(k, 1);
                        for (let k = 0; k < p.count; k++) {
                            const d = takeLand(p);
                            if (!d) break;
                            enterLand(d, p.landTapped);
                        }
                        // 「もう1枚は手札に」（耕作など）
                        for (let k = 0; k < p.toHand; k++) {
                            const d = takeLand(p);
                            if (d) handLands.push(d);
                        }
                    }
                    progress = true;
                    continue;
                }

                // マナを伸ばすカードが唱えられないときは、余ったマナでカードを引く
                let drawIdx = -1, drawScore = 0;
                for (let i = 0; i < handDraws.length; i++) {
                    const p = handDraws[i];
                    if (p.cost > pool) continue;
                    const cards = p.draw < 0 ? Math.floor(pool - p.cost) : p.draw;
                    if (cards <= 0 && p.perTurn <= 0 && p.landfallDraw <= 0) continue;
                    // 毎ターン引けるものは、残りのターン数ぶん引けるものとして評価する
                    const value = (cards - p.putTop) + (p.perTurn + p.landfallDraw * 0.7) * Math.min(turns - turn - 1, 6);
                    const score = (value + 0.01) / (p.cost + 0.5);
                    if (score > drawScore) { drawScore = score; drawIdx = i; }
                }
                if (drawIdx >= 0) {
                    const p = handDraws.splice(drawIdx, 1)[0];
                    const cards = p.draw < 0 ? Math.floor(pool - p.cost) : p.draw;
                    pool = p.draw < 0 ? 0 : pool - p.cost + (p.refund || 0);
                    for (let k = 0; k < cards; k++) draw();
                    if (p.discard > 0) shed(p.discard);
                    if (p.putTop > 0) putBack(p.putTop);
                    extraDraws += p.perTurn;
                    lfDraw += p.landfallDraw;
                    landDrops += p.landNow || 0;
                    progress = true;
                }
            }
            // ターン終了時、手札が7枚を超えていたら捨てる
            const handSize = handLands.length + handPlays.length + handDraws.length + others;
            if (handSize > 7) shed(handSize - 7);
            totals[turn] += produced;
        }
    }
    return totals.map(v => v / trials);
}

// 今のデッキでの結果を返す（デッキが変わらないかぎり計算し直さない）。計算できないときは { reason }
function getManaSimResult() {
    const total = (masterCommander ? 1 : 0) + (masterDeck || []).length;
    if (total !== 100) return { reason: '100枚のデッキで計算します（現在 ' + total + '枚）' };
    const unknown = (masterDeck || []).filter(c => !hasCardData(c)).length;
    if (unknown > 0) return { reason: 'カード情報の取得後に計算します（未取得 ' + unknown + '枚）' };

    const descs = (masterDeck || []).map(c => {
        const d = classifyForManaSim(c);
        d.basic = /basic/i.test(String(createSafeCardObject(c).typeLine || ''));
        return d;
    });
    // 特定の土地タイプだけマナを増やすカードは、デッキの土地のうち該当する割合で効くものとして扱う
    const landDescs = descs.filter(d => d.kind === 'land');
    descs.forEach(d => {
        if (d.kind !== 'boost' || !d.landType) return;
        const hit = landDescs.filter(l => d.landType === 'basic' ? l.basic : l.types.includes(d.landType)).length;
        d.perLand = landDescs.length > 0 ? d.perLand * hit / landDescs.length : 0;
    });
    const signature = descs.map(d => JSON.stringify(d)).sort().join(';');
    if (manaSimCache.signature === signature && manaSimCache.result) return manaSimCache.result;

    const averages = simulateManaByTurn(descs, MANA_SIM_TRIALS, MANA_SIM_TURNS, seededRandom(signature));
    const count = (kind) => descs.filter(d => d.kind === kind).length;
    const result = {
        averages: averages, trials: MANA_SIM_TRIALS, descs: descs,
        counts: { land: count('land'), source: count('source') + count('boost'), fetch: count('fetch'), extra: count('extra'), draw: count('draw') }
    };
    manaSimCache = { signature: signature, result: result };
    return result;
}

function renderManaSimChart() {
    const box = document.getElementById('manaSimChart');
    const note = document.getElementById('manaSimNote');
    if (!box) return;
    const r = getManaSimResult();
    if (r.reason) {
        box.innerHTML = '<div class="mana-sim-empty">' + r.reason + '</div>';
        if (note) note.innerText = '';
        return;
    }

    const W = 340, H = 160, L = 24, R = 8, T = 8, B = 20;
    const turns = r.averages.length;
    const maxY = Math.max(Math.ceil(Math.max(...r.averages, turns) / 5) * 5, 5);
    const x = (i) => L + (W - L - R) * (i / (turns - 1));
    const y = (v) => T + (H - T - B) * (1 - v / maxY);

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ターン別の出せるマナの平均">';
    for (let v = 0; v <= maxY; v += 5) {
        svg += '<line class="ms-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
               '<text class="ms-axis" x="' + (L - 4) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end">' + v + '</text>';
    }
    [1, 5, 10, 15, 20].filter(tn => tn <= turns).forEach(tn => {
        svg += '<text class="ms-axis" x="' + x(tn - 1).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + tn + '</text>';
    });
    // 目安: 毎ターン土地を1枚ずつ置いた場合（ターン数 = マナ数）
    svg += '<line class="ms-ref" x1="' + x(0).toFixed(1) + '" y1="' + y(1).toFixed(1) + '" x2="' + x(turns - 1).toFixed(1) + '" y2="' + y(turns).toFixed(1) + '"/>';
    svg += '<polyline class="ms-line" points="' + r.averages.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '"/>';
    r.averages.forEach((v, i) => {
        svg += '<circle class="ms-dot" cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2.2"><title>' + (i + 1) + 'ターン目: 平均 ' + v.toFixed(2) + ' マナ</title></circle>';
    });
    svg += '</svg>';
    box.innerHTML = svg;

    if (note) {
        // 代表的なターンの数値を、見出し付きの小さな表で示す
        const picks = [1, 3, 5, 10, 20].filter(tn => tn <= turns);
        note.innerHTML = '<table class="ms-table">' +
            '<tr><th>ターン</th>' + picks.map(tn => '<td>' + tn + '</td>').join('') + '</tr>' +
            '<tr><th>出せるマナ（平均）</th>' + picks.map(tn => '<td><b>' + r.averages[tn - 1].toFixed(1) + '</b></td>').join('') + '</tr>' +
            '</table>' +
            '<span class="ms-legend"><i class="solid"></i>出せるマナ（平均） <i class="dashed"></i>毎ターン土地を1枚置いた場合</span>';
        note.title = r.trials.toLocaleString() + '回プレイした平均です。土地 ' + r.counts.land + '枚、マナを出すパーマネント ' + r.counts.source +
            '枚、土地を持ってくるカード ' + r.counts.fetch + '枚、追加の土地プレイ ' + r.counts.extra + '枚、カードを引くカード ' + r.counts.draw + '枚として計算しています。';
    }
}

// 「ターン別の出せるマナ」の前提条件・補足を小窓で表示する
function openManaSimInfo() {
    const modal = document.getElementById('manaSimInfoModal');
    const body = document.getElementById('manaSimInfoBody');
    if (!modal || !body) return;
    const r = getManaSimResult();

    let deckHtml;
    if (r.reason) {
        deckHtml = '<p class="muted">' + escapeHtml(r.reason) + '</p>';
    } else {
        const lands = r.descs.filter(d => d.kind === 'land');
        const sources = r.descs.filter(d => d.kind === 'source');
        const fetches = r.descs.filter(d => d.kind === 'fetch');
        const extras = r.descs.filter(d => d.kind === 'extra');
        const draws = r.descs.filter(d => d.kind === 'draw');
        const boosters = r.descs.filter(d => d.kind === 'boost');
        const landNote = (d) => [d.delayed ? 'タップイン' : '', d.tapBelow ? '他の土地が' + d.tapBelow + '枚未満ならタップイン' : '', d.tapAbove ? '他の土地が' + (d.tapAbove + 1) + '枚以上ならタップイン' : '',
            d.needMask ? '指定の土地タイプが無ければタップイン' : '', d.tapBasicBelow ? '基本土地が' + d.tapBasicBelow + '枚未満ならタップイン' : '',
            d.needLands ? '土地' + d.needLands + '枚から' + d.boosted + 'マナ' : (d.mana >= 2 ? d.mana + 'マナ' : ''), d.mana === 0 && !d.needLands ? 'マナは出ない' : '',
            d.bounce ? '土地を1枚手札に戻す' : '', d.sacLands ? '土地を' + d.sacLands + '枚生け贄' : ''].filter(Boolean).join('・');
        const special = lands.filter(d => landNote(d));
        const fetchNote = (d) => [d.cost + 'マナ', (d.landTypes ? '特定の土地タイプ' : (d.basicOnly ? '基本土地' : '土地')) + d.count + '枚' + (d.landTapped ? '（タップ状態）' : ''),
            d.toHand ? '手札にも' + d.toHand + '枚' : '', d.sacLands ? '土地を' + d.sacLands + '枚生け贄' : ''].filter(Boolean).join('・');
        deckHtml = '<ul>' +
            '<li><b>土地 ' + lands.length + '枚</b>（土地面を持つ両面カードを含む）' +
                '<br><span class="muted">特別な扱いをする土地: ' +
                (special.length ? special.map(d => escapeHtml(d.name) + '（' + landNote(d) + '）').join('、') : 'なし') + '</span></li>' +
            '<li><b>マナを出すパーマネント ' + sources.length + '枚</b><br><span class="muted">' +
                (sources.length ? sources.map(d => escapeHtml(d.name) + '（' + d.cost + 'マナで' + d.mana + 'マナ' + (d.delayed ? '・次のターンから' : '') + '）').join('、') : 'なし') + '</span></li>' +
            '<li><b>土地のマナを増やすカード ' + boosters.length + '枚</b><br><span class="muted">' +
                (boosters.length ? boosters.map(d => escapeHtml(d.name) + '（' + [d.cost + 'マナ', d.perLand > 0 ? '土地1枚につき+' + (Math.round(d.perLand * 100) / 100) + 'マナ' : '', d.landfallMana > 0 ? '土地を出すたび+' + d.landfallMana + 'マナ' : ''].filter(Boolean).join('・') + '）').join('、') : 'なし') + '</span></li>' +
            '<li><b>土地を持ってくるカード ' + fetches.length + '枚</b><br><span class="muted">' +
                (fetches.length ? fetches.map(d => escapeHtml(d.name) + '（' + fetchNote(d) + '）').join('、') : 'なし') + '</span></li>' +
            '<li><b>追加で土地を置けるカード ' + extras.length + '枚</b><br><span class="muted">' +
                (extras.length ? extras.map(d => escapeHtml(d.name) + '（' + d.cost + 'マナ・' + (d.once ? 'そのターンだけ' : '毎ターン') + '+' + d.count + '枚）').join('、') : 'なし') + '</span></li>' +
            '<li><b>カードを引くカード ' + draws.length + '枚</b><br><span class="muted">' +
                (draws.length ? draws.map(d => escapeHtml(d.name) + '（' + d.cost + 'マナ・' +
                    [d.draw < 0 ? 'X枚引く' : (d.draw > 0 ? d.draw + '枚引く' : ''), d.perTurn > 0 ? '毎ターン' + d.perTurn + '枚' : '',
                     d.discard > 0 ? d.discard + '枚捨てる' : '', d.putTop > 0 ? d.putTop + '枚戻す' : '', d.landNow > 0 ? '土地を追加で' + d.landNow + '枚置ける' : '', d.landfallDraw > 0 ? '土地を出すたび' + d.landfallDraw + '枚' : ''].filter(Boolean).join('、') + '）').join('、') : 'なし') + '</span></li>' +
            '</ul>';
    }

    body.innerHTML =
        '<div><h4>このグラフについて</h4>' +
        '<p style="margin:0;">今読み込んでいるデッキで、1ターン目から' + MANA_SIM_TURNS + 'ターン目まで実際にプレイしたものとして、各ターンに出せるマナの合計を求めています。' +
        MANA_SIM_TRIALS.toLocaleString() + '回プレイした平均です。点線は「毎ターン土地を1枚ずつ置けた場合」の目安です。</p></div>' +

        '<div><h4>前提条件</h4><ul>' +
        '<li>統率者を含めて<b>100枚</b>のデッキで、全カードの情報が取得済みのときだけ計算します。</li>' +
        '<li>使うのは<b>デッキ内のカードだけ</b>です。統率者を除く99枚を山札にします。</li>' +
        '<li>同じデッキなら毎回同じ結果になります。</li>' +
        '</ul></div>' +

        '<div><h4>プレイの進め方</h4><ol>' +
        '<li><b>初手</b>: 7枚引きます。土地が2〜5枚でなければ引き直します（1回目は7枚のまま、2回目は1枚を山札の下へ）。</li>' +
        '<li><b>毎ターン</b>: 1枚引き（1ターン目も引きます）、土地を1枚置き、払える範囲でマナを伸ばすカードを唱えます。</li>' +
        '<li><b>唱える順</b>: すぐ使えてコスト以上のマナを出すものを最優先し、次にコストあたりの伸びが大きいものを選びます。</li>' +
        '<li><b>土地の置き方</b>: アンタップで出る土地のマナがそのターンに役立たないなら、タップインの土地を先に置きます。</li>' +
        '<li><b>カードを引く</b>: マナを伸ばすカードを唱え終えて余ったマナで、カードを引くカードを唱えます。引いた土地やマナ加速は、同じターンのうちに使えれば使います。</li>' +
        '<li><b>手札の上限</b>: ターン終了時に7枚を超えていたら、不要なカードから捨てます。</li>' +
        '</ol></div>' +

        '<div><h4>マナ源の扱い</h4><ul>' +
        '<li><b>ライフを支払えばアンタップで出る土地</b>（ショックランド、両面カードの土地面など）は、支払ってアンタップで出します。ライフの残りは管理していません。</li>' +
        '<li><b>戦場の土地で決まるタップイン</b>（「他の土地が2枚以上なければタップ」「2枚以下でなければタップ」「平地か島が無ければタップ」「基本土地が2枚以上なければタップ」）は、そのときの戦場の土地で判定します。「いずれかのプレイヤーのライフが13以下でなければタップ」はタップインとして扱います。それ以外の条件付きタップイン（手札の土地を公開するものなど）は、条件を満たしたものとしてアンタップで出します。</li>' +
        '<li><b>土地が一定枚数そろうとマナが出る・増える土地</b>（偽神の神殿など）は、その枚数に達してから数えます。</li>' +
        '<li><b>土地を手札に戻す土地・土地を生け贄にする土地</b>（バウンスランド、睡蓮の原野など）は、土地が足りるときだけ置き、戻した・失った土地の分を差し引きます。</li>' +
        '<li><b>フェッチランド</b>は、持ってきた土地の1マナとして数えます。</li>' +
        '<li><b>クリーチャー</b>のマナは、出した次のターンから使えます（速攻持ちを除く）。</li>' +
        '<li>起動にマナが要る能力は、そのマナを差し引いた正味の量で数えます。条件付きでマナが増える能力（獰猛など）は、条件なしで出せる量だけを数えます。条件付きの能力しか無いもの（金属術のモックスなど）は、条件を満たしたものとして1マナだけ数えます。</li>' +
        '<li><b>土地を持ってくるカード</b>は「森カード」のような土地タイプ指定も読み取り、デッキ内の該当する土地だけを持ってきます。起動して使うものは起動コストも足し、土地の生け贄が要るものは差し引きます。</li>' +
        '<li><b>土地のマナを増やすカード</b>（土地につけるオーラ、「土地をタップしてマナを出すたび追加で1マナ」、土地が出るたびにマナや宝物が出るものなど）を数えます。特定の土地タイプだけに効くものは、デッキの土地のうち該当する割合で効くものとします。</li>' +
        '<li><b>アンタップしないマナ源</b>（魔力の櫃など）は、毎ターン使えないので数えません。</li>' +
        '<li>統率者戦のデッキなので、基本土地以外は<b>各1枚</b>の前提です。</li>' +
        '</ul></div>' +

        '<div><h4>カードを引く効果の扱い</h4><ul>' +
        '<li><b>数えるもの</b>: 呪文そのものの効果、戦場に出たときの効果、自分のターンに毎回無条件で引く効果（アップキープごと、全員が引くものの自分の分、タップだけで引ける能力、プレインズウォーカーのプラス能力、自分の土地が出るたびに引く効果）。</li>' +
        '<li><b>引いた後に捨てる・戻す</b>カードは、不要なカードから手放します。山札の上に戻した分は、次に引くカードが無駄になります。</li>' +
        '<li><b>枚数が状況で変わるもの</b>（「〜1つにつき1枚」「〜に等しい枚数」）は、2枚と見積もります。マナ・コストに X を含む呪文は、余ったマナをすべて注ぎ込みます。</li>' +
        '<li><b>数えないもの</b>: 「〜するたび」「〜なら引く」などの条件付きの効果、コストを払って引く起動型能力、サイクリング、サーチや「手札に加える」効果、手札を入れ替える効果（Wheel of Fortune など）、打ち消し呪文、コイン投げやダイスで決まる効果、毎ターン「引いて同じ枚数を捨てる」だけの効果。1回かぎりの「引いて捨てる」呪文は、不要なカードを捨てて入れ替えるものとして数えます。</li>' +
        '<li>追加コスト（生け贄やライフの支払いなど）は、支払えるものとして扱います。</li>' +
        '</ul></div>' +

        '<div><h4>このデッキでの分類</h4>' + deckHtml + '</div>' +

        '<div><h4>省略していること</h4><ul>' +
        '<li><b>色は見ていません。</b>マナの数だけで唱えられるかを判定します。</li>' +
        '<li><b>統率者は唱えません。</b>統率者自身がマナを出すデッキでは低めに出ます。</li>' +
        '<li><b>使い切りのマナは数えません。</b>宝物トークン、生け贄で出すマナ、儀式呪文などです。</li>' +
        '<li>「〜の数だけマナを出す」のような能力は、1マナとして数えます。</li>' +
        '<li>他のカードにマナ能力を与えるカード（クリーチャーをマナ源にするものなど）、色や状況で効果が変わるマナ増加は反映していません。</li>' +
        '<li>判定はルール文の決まった言い回しを読み取っているので、珍しい書き方のカードは「その他」として扱われることがあります。上の「このデッキでの分類」で確認できます。</li>' +
        '</ul></div>';
    modal.classList.add('show');
}

function closeManaSimInfo() {
    const modal = document.getElementById('manaSimInfoModal');
    if (modal) modal.classList.remove('show');
}

let uidCounter = 1;
function startNewGame() {
    const validMasterDeck = (masterDeck || []).map(c => createSafeCardObject(c));
    if (!masterCommander && validMasterDeck.length === 0) {
        showToast('先に「デッキ構築・一覧」タブでデッキを読み込んでください', 'warn');
        switchTab('builder');
        return;
    }

    library = validMasterDeck.map((c) => ({ ...createSafeCardObject(c), uid: String(uidCounter++), tapped: false, isFlipped: false, counters: 0, attachedToUid: null }));
    hand = [];
    battlefield = [];
    graveyard = [];
    topPeekCards = [];
    commanderInZone = true;
    commanderCastCount = 0;
    turnNumber = 1;
    currentStepIndex = 0;
    
    opponentLife = 40;
    updateOpponentLifeDisplay();

    clearMana();

    shuffleLibrary();

    for (let i = 0; i < 7 && library.length > 0; i++) {
        let drawn = library.pop();
        if (drawn) hand.push(createSafeCardObject(drawn));
    }

    updateCountersDisplay();
    updateTurnDisplay();
    renderPlayBoard();
}

async function confirmResetGame() {
    const inProgress = turnNumber > 1 || (battlefield || []).length > 0 || (graveyard || []).length > 0;
    if (inProgress) {
        const ok = await uiConfirm('ゲームリセット', '現在の盤面を破棄して、初手7枚から始め直します。', 'リセットする', true);
        if (!ok) return;
    }
    startNewGame();
    if (masterCommander || (masterDeck || []).length > 0) showToast('新しいゲームを開始しました');
}

function playFromHandToBattlefield(uid) {
    const idx = (hand || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx === -1) return;
    const card = hand.splice(idx, 1)[0];
    if (card) {
        const safeC = createSafeCardObject(card);
        safeC.tapped = false;
        battlefield.push(safeC);
    }
    renderPlayBoard();
}

function drawCard() {
    if (library.length === 0) { showToast('山札がありません', 'warn'); return; }
    let card = library.pop();
    if (card) hand.push(createSafeCardObject(card));
    renderPlayBoard();
}

function untapAll() { (battlefield || []).forEach(c => c.tapped = false); renderPlayBoard(); }

function castCommander() {
    if (!masterCommander) return;
    commanderInZone = false;
    let safeCmd = createSafeCardObject(masterCommander);
    safeCmd.isCommander = true;
    safeCmd.uid = 'cmd_battle';
    safeCmd.tapped = false;
    safeCmd.isFlipped = false;
    safeCmd.isLand = false;
    safeCmd.counters = 0;
    safeCmd.attachedToUid = null;
    battlefield.push(safeCmd);
    commanderCastCount++;
    updateCountersDisplay();
    renderPlayBoard();
}

function toggleTapByUid(uid) {
    const card = (battlefield || []).find(c => c && String(c.uid) === String(uid));
    if (card) { card.tapped = !card.tapped; renderPlayBoard(); }
}

function flipBattlefieldCardByUid(uid) {
    const card = (battlefield || []).find(c => c && String(c.uid) === String(uid));
    if (!card || !card.backFace) return;
    card.isFlipped = !card.isFlipped;
    renderPlayBoard();
    const disp = getDisplayCardFace(card);
    showToast('「' + disp.name + '」に裏返しました');
}

function castSpellFromHand(uid) {
    const idx = (hand || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = hand.splice(idx, 1)[0];
        if (card) {
            const safeC = createSafeCardObject(card);
            safeC.isFlipped = false;
            graveyard.push(safeC);
        }
        renderPlayBoard();
    }
}

function returnToLibraryTopFromHand(uid) {
    const idx = (hand || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = hand.splice(idx, 1)[0];
        if (card) {
            const safeC = createSafeCardObject(card);
            safeC.tapped = false;
            safeC.isFlipped = false;
            safeC.counters = 0;
            safeC.attachedToUid = null;
            library.push(safeC);
            showToast("「" + safeC.name + "」を山札の一番上に戻しました");
        }
        renderPlayBoard();
    }
}

function returnToLibraryBottomFromHand(uid) {
    const idx = (hand || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = hand.splice(idx, 1)[0];
        if (card) {
            const safeC = createSafeCardObject(card);
            safeC.tapped = false;
            safeC.isFlipped = false;
            safeC.counters = 0;
            safeC.attachedToUid = null;
            library.unshift(safeC);
            showToast("「" + safeC.name + "」を山札の一番下に送りました");
        }
        renderPlayBoard();
    }
}

function destroyFromBattlefield(uid) {
    const idx = (battlefield || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = battlefield.splice(idx, 1)[0];
        clearAttachmentsOnTargetLeave(uid);
        if (card) {
            let safeC = createSafeCardObject(card);
            safeC.counters = 0;
            safeC.attachedToUid = null;
            safeC.isFlipped = false;
            if (safeC.isCommander) { 
                commanderInZone = true; 
            } else if (!safeC.isToken) { 
                graveyard.push(safeC); 
            }
        }
        renderPlayBoard();
    }
}

function returnToHandFromBattlefield(uid) {
    const idx = (battlefield || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = battlefield.splice(idx, 1)[0];
        clearAttachmentsOnTargetLeave(uid);
        if (card) {
            let safeC = createSafeCardObject(card);
            safeC.tapped = false;
            safeC.isFlipped = false;
            safeC.counters = 0;
            safeC.attachedToUid = null;
            if (safeC.isCommander) {
                commanderInZone = true;
            } else if (!safeC.isToken) {
                hand.push(safeC);
            }
        }
        renderPlayBoard();
    }
}

function returnToHandFromGraveyard(uid) {
    const idx = (graveyard || []).findIndex(c => c && String(c.uid) === String(uid));
    if (idx !== -1) {
        const card = graveyard.splice(idx, 1)[0];
        if (card) {
            const safeC = createSafeCardObject(card);
            safeC.isFlipped = false;
            hand.push(safeC);
        }
        renderPlayBoard();
    }
}

function handleDragStart(e, uid) {
    draggedCardUid = String(uid);
    e.dataTransfer.setData('text/plain', String(uid));
    setTimeout(() => {
        e.target.classList.add('dragging');
        document.body.classList.add('is-dragging');
    }, 0);
}

function handleDragEnd(e) {
    e.target.classList.remove('dragging');
    document.querySelectorAll('.card-wrapper').forEach(el => el.classList.remove('drag-over'));
    document.querySelectorAll('.zone-drag-over').forEach(el => el.classList.remove('zone-drag-over'));
    setTimeout(() => document.body.classList.remove('is-dragging'), 0);
    draggedCardUid = null;
}

function handleDragOver(e, targetUid) { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }
function handleDragLeave(e) { e.currentTarget.classList.remove('drag-over'); }

function dropOnCard(e, targetUid, isLandRow) {
    e.preventDefault();
    e.stopPropagation();
    if (!draggedCardUid || draggedCardUid === String(targetUid)) return;

    let card = null;
    let hIdx = (hand || []).findIndex(c => c && String(c.uid) === draggedCardUid);
    if (hIdx !== -1) { card = hand.splice(hIdx, 1)[0]; if (card) card.tapped = false; }
    else {
        let bIdx = (battlefield || []).findIndex(c => c && String(c.uid) === draggedCardUid);
        if (bIdx !== -1) { card = battlefield.splice(bIdx, 1)[0]; }
    }

    if (card) {
        let safeC = createSafeCardObject(card);
        safeC.isLand = isLandRow;
        let targetIdx = (battlefield || []).findIndex(c => c && String(c.uid) === String(targetUid));
        if (targetIdx !== -1) { battlefield.splice(targetIdx, 0, safeC); }
        else { battlefield.push(safeC); }
        renderPlayBoard();
    }
}

function dropToBattlefieldRow(e, isLandRow) {
    e.preventDefault();
    if (!draggedCardUid) return;

    let card = null;
    let hIdx = (hand || []).findIndex(c => c && String(c.uid) === draggedCardUid);
    if (hIdx !== -1) { card = hand.splice(hIdx, 1)[0]; if (card) card.tapped = false; }
    else {
        let bIdx = (battlefield || []).findIndex(c => c && String(c.uid) === draggedCardUid);
        if (bIdx !== -1) { card = battlefield.splice(bIdx, 1)[0]; }
    }

    if (card) { 
        let safeC = createSafeCardObject(card);
        safeC.isLand = isLandRow; 
        battlefield.push(safeC); 
        renderPlayBoard(); 
    }
}

function dropToZone(e, targetZone) {
    e.preventDefault();
    if (!draggedCardUid) return;

    let card = null;
    let hIdx = (hand || []).findIndex(c => c && String(c.uid) === draggedCardUid);
    if (hIdx !== -1) card = hand.splice(hIdx, 1)[0];

    let bIdx = (battlefield || []).findIndex(c => c && String(c.uid) === draggedCardUid);
    if (bIdx !== -1) {
        card = battlefield.splice(bIdx, 1)[0];
        clearAttachmentsOnTargetLeave(draggedCardUid);
    }

    let gIdx = (graveyard || []).findIndex(c => c && String(c.uid) === draggedCardUid);
    if (gIdx !== -1) card = graveyard.splice(gIdx, 1)[0];

    if (card) {
        let safeC = createSafeCardObject(card);
        safeC.counters = 0;
        safeC.attachedToUid = null;
        safeC.isFlipped = false;
        if (targetZone === 'hand') { 
            safeC.tapped = false; 
            if (safeC.isCommander) {
                commanderInZone = true;
            } else if (!safeC.isToken) {
                hand.push(safeC); 
            }
        }
        else if (targetZone === 'graveyard') {
            if (safeC.isCommander) { 
                commanderInZone = true; 
            } else if (!safeC.isToken) { 
                graveyard.push(safeC); 
            }
        }
    }
    renderPlayBoard();
}

function buildCardVisualHtml(safeCard, enableTokenTap = false) {
    const disp = getDisplayCardFace(safeCard);
    if (disp.imageUrl) {
        return '<img src="' + disp.imageUrl + '" draggable="false" alt="' + disp.name + '">';
    }
    if (safeCard.isToken) {
        const tapStyle = enableTokenTap ? 'cursor:pointer;' : '';
        const tapTitle = enableTokenTap ? ' title="クリックでタップ/アンタップ"' : '';
        return '<div class="token-visual-box" style="background:linear-gradient(135deg, #2c3e50, #1a252f); border-radius:6px; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; padding:6px; box-sizing:border-box; font-size:11px; color:#f1c40f; border:1px solid #f1c40f; ' + tapStyle + '"' + tapTitle + '>' +
               '<span style="font-size:9px; background:#f1c40f; color:#000; padding:1px 5px; border-radius:3px; font-weight:bold; margin-bottom:6px;">TOKEN</span>' +
               '<b style="font-size:12px; color:#fff; word-break:break-all;">' + disp.name + '</b></div>';
    }
    return '<div class="card-placeholder"><span>画像なし</span><span class="ph-name">' + disp.name + '</span></div>';
}

function createBattlefieldCardElement(safeCard, isAttachedChild = false, hostName = '') {
    const disp = getDisplayCardFace(safeCard);
    const div = document.createElement('div');
    div.className = 'card-wrapper battlefield-card ' + (safeCard.tapped ? 'tapped' : '') + (isAttachedChild ? ' attached-under-card' : '');
    div.draggable = true;
    div.addEventListener('dragstart', (e) => handleDragStart(e, safeCard.uid));
    div.addEventListener('dragend', handleDragEnd);
    div.addEventListener('dragover', (e) => handleDragOver(e, safeCard.uid));
    div.addEventListener('dragleave', handleDragLeave);
    div.addEventListener('drop', (e) => dropOnCard(e, safeCard.uid, safeCard.isLand));

    // 長押しクリックで操作ボタンを表示/トグルする処理
    let pressTimer = null;
    let longPressTriggered = false;
    let suppressNextClick = false;

    const clearPressTimer = () => {
        if (pressTimer !== null) {
            clearTimeout(pressTimer);
            pressTimer = null;
        }
    };

    div.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest('.card-mini-actions')) return;
        longPressTriggered = false;
        clearPressTimer();
        pressTimer = setTimeout(() => {
            longPressTriggered = true;
            suppressNextClick = true;
            div.classList.toggle('actions-visible');
            if (div.classList.contains('actions-visible')) {
                showToast('「' + disp.name + '」の操作ボタンを表示しました（もう一度長押しで隠す）');
            }
        }, 450);
    });

    div.addEventListener('pointerup', () => {
        clearPressTimer();
        if (longPressTriggered) {
            setTimeout(() => { suppressNextClick = false; }, 100);
        }
    });

    div.addEventListener('pointercancel', clearPressTimer);
    div.addEventListener('pointerleave', clearPressTimer);

    div.addEventListener('click', (e) => {
        if (suppressNextClick) {
            e.preventDefault();
            e.stopPropagation();
            suppressNextClick = false;
        }
    }, true);

    let imgHtml = buildCardVisualHtml(safeCard, true);

    let statusBadgesHtml = '';
    if (safeCard.isFlipped && safeCard.backFace) {
        statusBadgesHtml += '<div class="status-chip flipped">🔄 裏面表示中</div>';
    }
    if (isAttachedChild) {
        statusBadgesHtml += '<div class="status-chip attached">📎 ' + (hostName || '装着先') + 'の下</div>';
    }
    const counterBadgeHtml = safeCard.counters > 0 ? '<div class="counter-badge" title="カウンター: ' + safeCard.counters + '">' + safeCard.counters + '</div>' : '';

    div.innerHTML = '<div class="card-frame"><div class="card-visual">' + imgHtml + '</div>' + counterBadgeHtml + '<div class="card-overlay"></div></div>' +
        statusBadgesHtml +
        '<div class="card-name" title="' + String(disp.name).replace(/"/g, '&quot;') + '">' + disp.name + '</div>';
    const overlay = div.querySelector('.card-overlay');

    const imgEl = div.querySelector('img');
    if (imgEl) {
        imgEl.title = "クリックでタップ/アンタップ（長押しでボタン表示切替）";
        imgEl.addEventListener('click', (e) => { 
            e.stopPropagation(); 
            toggleTapByUid(safeCard.uid); 
        });
    }

    const tokenBoxEl = div.querySelector('.token-visual-box');
    if (tokenBoxEl) {
        tokenBoxEl.title = "クリックでタップ/アンタップ（長押しでボタン表示切替）";
        tokenBoxEl.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleTapByUid(safeCard.uid);
        });
    }

    // 裏返しボタン行（両面カードの場合に表示、未登録カードの場合は画像検索・両面登録へ誘導）
    let dfcSetupBtn = null;
    if (!safeCard.isToken) {
        const flipRow = document.createElement('div');
        flipRow.className = 'card-mini-actions';

        if (safeCard.backFace) {
            const btnFlip = document.createElement('button');
            btnFlip.className = 'mini-btn';
            btnFlip.style.background = '#f39c12';
            btnFlip.style.color = '#000';
            btnFlip.style.fontWeight = 'bold';
            btnFlip.innerText = safeCard.isFlipped ? '🔄 表面へ' : '🔄 裏返す';
            btnFlip.title = safeCard.isFlipped ? ('表面（' + safeCard.name + '）に戻す') : ('裏面（' + safeCard.backFace.name + '）に裏返す');
            btnFlip.addEventListener('click', (e) => {
                e.stopPropagation();
                flipBattlefieldCardByUid(safeCard.uid);
            });
            flipRow.appendChild(btnFlip);
        } else {
            const btnSetDfc = document.createElement('button');
            btnSetDfc.className = 'mini-btn';
            btnSetDfc.style.background = '#444';
            btnSetDfc.style.color = '#ccc';
            btnSetDfc.innerText = '🔄';
            btnSetDfc.style.flex = '0 0 26px';
            btnSetDfc.title = '両面設定：両面カードを検索して裏面データを登録します';
            btnSetDfc.addEventListener('click', (e) => {
                e.stopPropagation();
                openImageAssignModal(safeCard.name);
            });
            dfcSetupBtn = btnSetDfc;
        }
        if (flipRow.children.length > 0) overlay.appendChild(flipRow);
    }

    // カウンター増減バー
    const counterRow = document.createElement('div');
    counterRow.className = 'card-mini-actions';

    const btnCntMinus = document.createElement('button');
    btnCntMinus.className = 'mini-btn';
    btnCntMinus.innerText = '−';
    btnCntMinus.title = 'カウンターを1減らす';
    btnCntMinus.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustCardCounter(safeCard.uid, -1);
    });

    const btnCntPlus = document.createElement('button');
    btnCntPlus.className = 'mini-btn';
    btnCntPlus.style.background = '#8e44ad';
    btnCntPlus.innerText = '＋カウンター';
    btnCntPlus.style.flex = '3';
    btnCntPlus.title = 'カウンターを1増やす';
    btnCntPlus.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustCardCounter(safeCard.uid, 1);
    });

    counterRow.appendChild(btnCntMinus);
    counterRow.appendChild(btnCntPlus);
    overlay.appendChild(counterRow);

    // 装着・解除ボタン行
    const attachRow = document.createElement('div');
    attachRow.className = 'card-mini-actions';

    const btnAttach = document.createElement('button');
    btnAttach.className = 'mini-btn';
    btnAttach.style.background = '#16a085';
    btnAttach.innerText = '📎 装着';
    btnAttach.title = '他のカードにくっつける';
    btnAttach.addEventListener('click', (e) => {
        e.stopPropagation();
        openAttachModal(safeCard.uid);
    });
    attachRow.appendChild(btnAttach);

    if (safeCard.attachedToUid) {
        const btnDetach = document.createElement('button');
        btnDetach.className = 'mini-btn';
        btnDetach.style.background = '#d35400';
        btnDetach.innerText = '📎 解除';
        btnDetach.title = '装着を解除する';
        btnDetach.addEventListener('click', (e) => {
            e.stopPropagation();
            detachCard(safeCard.uid);
        });
        attachRow.appendChild(btnDetach);
    }
    if (dfcSetupBtn) attachRow.appendChild(dfcSetupBtn);
    overlay.appendChild(attachRow);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'card-mini-actions';

    if (disp.imageUrl) {
        const btnZoom = document.createElement('button');
        btnZoom.className = 'mini-btn';
        btnZoom.innerText = '🔍';
        btnZoom.title = '拡大表示';
        btnZoom.style.flex = '0 0 26px';
        btnZoom.addEventListener('click', (e) => {
            e.stopPropagation();
            openModal(disp.imageUrl, disp.name);
        });
        actionsDiv.appendChild(btnZoom);
    }

    const btnDest = document.createElement('button');
    btnDest.className = 'mini-btn';
    btnDest.innerText = safeCard.isCommander ? '統率者領域' : (safeCard.isToken ? '消滅' : '墓地');
    btnDest.addEventListener('click', (e) => {
        e.stopPropagation();
        destroyFromBattlefield(safeCard.uid);
    });

    const btnHand = document.createElement('button');
    btnHand.className = 'mini-btn';
    btnHand.innerText = safeCard.isCommander ? '領域(手札)' : (safeCard.isToken ? '消滅' : '手札');
    btnHand.addEventListener('click', (e) => {
        e.stopPropagation();
        returnToHandFromBattlefield(safeCard.uid);
    });

    actionsDiv.appendChild(btnDest);
    actionsDiv.appendChild(btnHand);
    overlay.appendChild(actionsDiv);

    return div;
}

function renderPlayBoard() {
    const cmdZone = document.getElementById('playCommanderZone');
    if (!cmdZone) return;
    cmdZone.innerHTML = '';
    
    if (masterCommander && typeof masterCommander === 'object' && commanderInZone) {
        const safeCmd = createSafeCardObject(masterCommander);
        safeCmd.isCommander = true;
        const div = document.createElement('div');
        div.className = 'card-wrapper';
        div.draggable = true;
        div.addEventListener('dragstart', (e) => handleDragStart(e, 'cmd'));
        div.addEventListener('dragend', handleDragEnd);

        let imgHtml = buildCardVisualHtml(safeCmd, false);

        div.innerHTML = '<div class="card-frame"><div class="card-visual">' + imgHtml + '</div></div>' +
            '<div class="card-name" title="' + String(safeCmd.name).replace(/"/g, '&quot;') + '">' + safeCmd.name + '</div>';
        
        const imgEl = div.querySelector('img');
        if (imgEl && safeCmd.imageUrl) imgEl.addEventListener('click', () => openModal(safeCmd.imageUrl, safeCmd.name));

        const actions = document.createElement('div');
        actions.className = 'card-mini-actions';
        const btn = document.createElement('button');
        btn.className = 'mini-btn';
        btn.innerText = '👑 戦場に出す';
        btn.addEventListener('click', castCommander);
        actions.appendChild(btn);
        div.appendChild(actions);

        cmdZone.appendChild(div);
    } else if (masterCommander) {
        cmdZone.innerHTML = '<span class="status-text">⚔️ 戦場に出ています</span>';
    }

    const nonLandZone = document.getElementById('battlefieldNonLand');
    const landZone = document.getElementById('battlefieldLand');
    if (nonLandZone) nonLandZone.innerHTML = '';
    if (landZone) landZone.innerHTML = '';

    battlefield = (battlefield || []).map(c => createSafeCardObject(c));

    // ホストごとに装着されたカード一覧をマップ化
    const childrenByHost = {};
    battlefield.forEach(c => {
        if (c.attachedToUid) {
            const key = String(c.attachedToUid);
            if (!childrenByHost[key]) childrenByHost[key] = [];
            childrenByHost[key].push(c);
        }
    });

    const existingUids = new Set(battlefield.map(c => String(c.uid)));
    const topLevelCards = battlefield.filter(c => !c.attachedToUid || !existingUids.has(String(c.attachedToUid)));

    topLevelCards.forEach((card) => {
        const safeCard = createSafeCardObject(card);
        const attachedChildren = childrenByHost[String(safeCard.uid)] || [];

        const hostEl = createBattlefieldCardElement(safeCard, false, '');

        if (attachedChildren.length > 0) {
            const stackContainer = document.createElement('div');
            stackContainer.className = 'host-stack-container';

            const totalChildren = attachedChildren.length;

            hostEl.style.position = 'relative';
            hostEl.style.zIndex = String(totalChildren + 1);
            stackContainer.appendChild(hostEl);

            attachedChildren.forEach((child, idx) => {
                const safeChild = createSafeCardObject(child);
                const childEl = createBattlefieldCardElement(safeChild, true, getDisplayCardFace(safeCard).name);
                childEl.style.position = 'relative';
                childEl.style.zIndex = String(totalChildren - idx);
                childEl.style.marginTop = '-160px';
                childEl.style.marginLeft = ((idx + 1) * 8) + 'px';
                childEl.style.borderColor = '#16a085';
                stackContainer.appendChild(childEl);
            });

            if (safeCard.isLand && landZone) landZone.appendChild(stackContainer);
            else if (nonLandZone) nonLandZone.appendChild(stackContainer);
        } else {
            if (safeCard.isLand && landZone) landZone.appendChild(hostEl);
            else if (nonLandZone) nonLandZone.appendChild(hostEl);
        }
    });

    const handZone = document.getElementById('playHandZone');
    if (handZone) {
        handZone.innerHTML = '';
        hand = (hand || []).map(c => createSafeCardObject(c));
        hand.forEach((card) => {
            const safeCard = createSafeCardObject(card);
            const div = document.createElement('div');
            div.className = 'card-wrapper';
            div.draggable = true;
            div.addEventListener('dragstart', (e) => handleDragStart(e, safeCard.uid));
            div.addEventListener('dragend', handleDragEnd);

            let imgHtml = buildCardVisualHtml(safeCard, false);

            div.innerHTML = '<div class="card-frame"><div class="card-visual">' + imgHtml + '</div><div class="card-overlay"></div></div>' +
                '<div class="card-name" title="' + String(safeCard.name).replace(/"/g, '&quot;') + '">' + safeCard.name + '</div>';
            const overlay = div.querySelector('.card-overlay');

            const imgEl = div.querySelector('img');
            if (imgEl && safeCard.imageUrl) imgEl.addEventListener('click', () => openModal(safeCard.imageUrl, safeCard.name));

            const actionsDiv = document.createElement('div');
            actionsDiv.className = 'card-mini-actions';

            const btnPlay = document.createElement('button');
            btnPlay.className = 'mini-btn';
            btnPlay.style.background = 'var(--accent)';
            btnPlay.style.fontWeight = 'bold';
            btnPlay.innerText = '▶ 戦場へ';
            btnPlay.title = safeCard.isLand ? '土地として戦場に出す' : '戦場に出す（ドラッグでも可）';
            btnPlay.addEventListener('click', () => playFromHandToBattlefield(safeCard.uid));

            const btnCast = document.createElement('button');
            btnCast.className = 'mini-btn';
            btnCast.innerText = '✨ 唱える';
            btnCast.title = '唱えて墓地へ置く（インスタント・ソーサリー向け）';
            btnCast.addEventListener('click', () => castSpellFromHand(safeCard.uid));

            actionsDiv.appendChild(btnPlay);
            actionsDiv.appendChild(btnCast);
            overlay.appendChild(actionsDiv);

            const deckReturnRow = document.createElement('div');
            deckReturnRow.className = 'card-mini-actions';

            const btnTop = document.createElement('button');
            btnTop.className = 'mini-btn';
            btnTop.style.background = '#2980b9';
            btnTop.innerText = '山札上';
            btnTop.title = '山札の一番上に戻す';
            btnTop.addEventListener('click', () => returnToLibraryTopFromHand(safeCard.uid));

            const btnBottom = document.createElement('button');
            btnBottom.className = 'mini-btn';
            btnBottom.style.background = '#8e44ad';
            btnBottom.innerText = '山札下';
            btnBottom.title = '山札の一番下に送る';
            btnBottom.addEventListener('click', () => returnToLibraryBottomFromHand(safeCard.uid));

            deckReturnRow.appendChild(btnTop);
            deckReturnRow.appendChild(btnBottom);
            overlay.appendChild(deckReturnRow);

            handZone.appendChild(div);
        });
    }

    const gyZone = document.getElementById('playGraveyardZone');
    if (gyZone) {
        gyZone.innerHTML = '';
        graveyard = (graveyard || []).map(c => createSafeCardObject(c));
        graveyard.forEach((card) => {
            const safeCard = createSafeCardObject(card);
            const div = document.createElement('div');
            div.className = 'card-wrapper';
            div.draggable = true;
            div.addEventListener('dragstart', (e) => handleDragStart(e, safeCard.uid));
            div.addEventListener('dragend', handleDragEnd);

            let imgHtml = buildCardVisualHtml(safeCard, false);

            div.innerHTML = '<div class="card-frame"><div class="card-visual">' + imgHtml + '</div><div class="card-overlay"></div></div>' +
                '<div class="card-name" title="' + String(safeCard.name).replace(/"/g, '&quot;') + '">' + safeCard.name + '</div>';
            const overlay = div.querySelector('.card-overlay');

            const imgEl = div.querySelector('img');
            if (imgEl && safeCard.imageUrl) imgEl.addEventListener('click', () => openModal(safeCard.imageUrl, safeCard.name));

            const actionsDiv = document.createElement('div');
            actionsDiv.className = 'card-mini-actions';

            const btnRet = document.createElement('button');
            btnRet.className = 'mini-btn';
            btnRet.innerText = '回収';
            btnRet.title = '「' + safeCard.name + '」を手札に戻す';
            btnRet.addEventListener('click', () => returnToHandFromGraveyard(safeCard.uid));

            actionsDiv.appendChild(btnRet);
            overlay.appendChild(actionsDiv);
            gyZone.appendChild(div);
        });
    }

    if (document.getElementById('playDeckCount')) document.getElementById('playDeckCount').innerText = '山札残り: ' + library.length + '枚';
    if (document.getElementById('battlefieldCount')) document.getElementById('battlefieldCount').innerText = '(' + battlefield.length + ')';
    if (document.getElementById('handCount')) document.getElementById('handCount').innerText = '(' + hand.length + ')';
    if (document.getElementById('graveyardCount')) document.getElementById('graveyardCount').innerText = '(' + graveyard.length + ')';
}