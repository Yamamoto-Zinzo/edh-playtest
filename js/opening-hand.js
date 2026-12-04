// 初手7枚の確認と、初手を何度も引いて集計する検証。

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
