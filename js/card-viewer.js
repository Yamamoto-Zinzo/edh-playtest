// カード画像の拡大ビューア（1枚ずつ見る）。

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
