// 一人回しの盤面の描画。

function buildCardVisualHtml(safeCard, enableTokenTap = false) {
    const disp = getDisplayCardFace(safeCard);
    if (disp.imageUrl) {
        return '<img src="' + escapeHtml(disp.imageUrl) + '" draggable="false" alt="' + escapeHtml(disp.name) + '">';
    }
    if (safeCard.isToken) {
        const tapStyle = enableTokenTap ? 'cursor:pointer;' : '';
        const tapTitle = enableTokenTap ? ' title="クリックでタップ/アンタップ"' : '';
        return '<div class="token-visual-box" style="background:linear-gradient(135deg, #2c3e50, #1a252f); border-radius:6px; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; padding:6px; box-sizing:border-box; font-size:11px; color:#f1c40f; border:1px solid #f1c40f; ' + tapStyle + '"' + tapTitle + '>' +
               '<span style="font-size:9px; background:#f1c40f; color:#000; padding:1px 5px; border-radius:3px; font-weight:bold; margin-bottom:6px;">TOKEN</span>' +
               '<b style="font-size:12px; color:#fff; word-break:break-all;">' + escapeHtml(disp.name) + '</b></div>';
    }
    return '<div class="card-placeholder"><span>画像なし</span><span class="ph-name">' + escapeHtml(disp.name) + '</span></div>';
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
        statusBadgesHtml += '<div class="status-chip attached">📎 ' + escapeHtml(hostName || '装着先') + 'の下</div>';
    }
    const counterBadgeHtml = safeCard.counters > 0 ? '<div class="counter-badge" title="カウンター: ' + safeCard.counters + '">' + safeCard.counters + '</div>' : '';

    div.innerHTML = '<div class="card-frame"><div class="card-visual">' + imgHtml + '</div>' + counterBadgeHtml + '<div class="card-overlay"></div></div>' +
        statusBadgesHtml +
        '<div class="card-name" title="' + escapeHtml(disp.name) + '">' + escapeHtml(disp.name) + '</div>';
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
            '<div class="card-name" title="' + escapeHtml(safeCmd.name) + '">' + escapeHtml(safeCmd.name) + '</div>';
        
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
                '<div class="card-name" title="' + escapeHtml(safeCard.name) + '">' + escapeHtml(safeCard.name) + '</div>';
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
                '<div class="card-name" title="' + escapeHtml(safeCard.name) + '">' + escapeHtml(safeCard.name) + '</div>';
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
