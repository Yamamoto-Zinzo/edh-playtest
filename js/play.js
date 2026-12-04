// 一人回しの操作。
// ターンとステップ、マナプール、ライフ、ゲーム開始、カードの移動、ドラッグ＆ドロップ、キーボードショートカット。

function nextTurn() {
    currentStepIndex = 0;
    turnNumber++;
    updateTurnDisplay();
    showToast("第" + turnNumber + "ターンに進みました");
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
    finishDrag();
}

// ドラッグ中の表示と状態を片付ける。ドロップで盤面を描き直すと、ブラウザによっては dragend が
// 発火しないことがあるので、ドロップ側からも呼ぶ。
function finishDrag() {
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
    setTimeout(finishDrag, 0);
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
    setTimeout(finishDrag, 0);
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
    setTimeout(finishDrag, 0);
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
