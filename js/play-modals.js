// 一人回しのモーダル。
// ライブラリー検索、トークン生成、カウンター、装備・エンチャントの装着、ライブラリーの上を見る操作。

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
            btn.innerHTML = '📎 <b>' + escapeHtml(dispTarget.name) + '</b>' + kindLabel + ' に装着する';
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

// source を target に装着する。盤面は装着を1段までしか描画しないので、2段以上や輪にならないようにつなぎ直す。
// 戻り値は実際の装着先（target がすでに何かに付いていれば、そのいちばん上のカード）。
function resolveAttachHost(cards, sourceCard, targetCard) {
    const byUid = (uid) => (cards || []).find(c => c && String(c.uid) === String(uid));
    let host = targetCard;
    const seen = new Set();
    while (host.attachedToUid && !seen.has(String(host.uid))) {
        seen.add(String(host.uid));
        const next = byUid(host.attachedToUid);
        if (!next) break;
        host = next;
    }
    // たどった先が source 自身なら、target を外して target を装着先にする
    if (host === sourceCard || seen.has(String(sourceCard.uid))) {
        targetCard.attachedToUid = null;
        host = targetCard;
    }
    sourceCard.attachedToUid = String(host.uid);
    // source に付いていたカードも、同じ装着先へ付け替える
    (cards || []).forEach(c => {
        if (c && c !== host && c !== sourceCard && c.attachedToUid && String(c.attachedToUid) === String(sourceCard.uid)) {
            c.attachedToUid = String(host.uid);
        }
    });
    return host;
}

function attachCardToTarget(sourceUid, targetUid) {
    const sourceCard = (battlefield || []).find(c => c && String(c.uid) === String(sourceUid));
    const targetCard = (battlefield || []).find(c => c && String(c.uid) === String(targetUid));
    if (!sourceCard || !targetCard || sourceCard === targetCard) return;

    const hostCard = resolveAttachHost(battlefield, sourceCard, targetCard);
    closeAttachModal();
    renderPlayBoard();
    showToast("「" + getDisplayCardFace(sourceCard).name + "」を「" + getDisplayCardFace(hostCard).name + "」の下に装着しました");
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
            ? '<img src="' + escapeHtml(safeCard.imageUrl) + '" alt="' + escapeHtml(safeCard.name) + '">'
            : '<div class="card-visual"><div class="card-placeholder"><span class="ph-name">' + escapeHtml(safeCard.name) + '</span></div></div>';

        wrapper.innerHTML = imgHtml +
            '<div class="card-name" style="color:#fff; font-weight:bold;" title="' + escapeHtml(safeCard.name) + '">' + (idx + 1) + '. ' + escapeHtml(safeCard.name) + '</div>';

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
