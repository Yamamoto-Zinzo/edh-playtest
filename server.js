// ローカルサーバー（Node.js 18 以上。依存パッケージなし）
// 役割:
//   1. このフォルダの静的配信（index.html / css / js）
//   2. 価格調査の中継: wonder.wisdom-guild.net はブラウザから直接読めない（CORS）ため、
//      ここで HTML を取得して JSON に変換して返す
// カード情報（Scryfall）は従来どおりブラウザから直接取得する。
// 価格調査以外の機能は、このサーバーがなくても静的配信だけで動く。

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8765;
const PUBLIC_DIR = __dirname;
const UPSTREAM = 'https://wonder.wisdom-guild.net/search.php';
const USER_AGENT = 'edh-playtest-local-tool/0.1 (personal use)';

// WONDER への負荷配慮: 問い合わせは 2 秒以上間隔を空けて直列に送り、同じ検索は 10 分キャッシュする
const MIN_INTERVAL_MS = 2000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 20000; // 応答が無いまま直列キューを止めないため
const PAGE_LIMIT = 100;
const MAX_PAGES = 5;

const LANGS = new Set(['ENG', 'JPN', 'ITA', 'FRA', 'GER', 'CHI', 'ZHO', 'KOR', 'SPA', 'POR', 'RUS', 'UNKNOWN']);
const STATES = new Set(['GM', 'MT', 'NM', 'EX', 'VG', 'GD', 'PR']);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

// ---------- 上流アクセス（直列化 + キャッシュ） ----------

const upstreamCache = new Map();
let upstreamQueue = Promise.resolve();
let lastRequestAt = 0;

function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function fetchUpstream(url, opts) {
    const fresh = !!(opts && opts.fresh);
    const hit = upstreamCache.get(url);
    if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.body);

    const task = upstreamQueue.then(async () => {
        const remain = lastRequestAt + MIN_INTERVAL_MS - Date.now();
        if (remain > 0) await wait(remain);
        lastRequestAt = Date.now();
        let body;
        try {
            const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
            if (!res.ok) throw new Error('upstream HTTP ' + res.status);
            body = await res.text();
        } catch (e) {
            if (e && e.name === 'TimeoutError') throw new Error('WONDER が ' + (UPSTREAM_TIMEOUT_MS / 1000) + ' 秒以内に応答しませんでした');
            throw e;
        }
        // 期限切れのエントリをここで捨てる（読むときに TTL を見るだけだと HTML がたまり続ける）
        const now = Date.now();
        for (const [k, v] of upstreamCache) if (now - v.at >= CACHE_TTL_MS) upstreamCache.delete(k);
        upstreamCache.set(url, { at: now, body });
        return body;
    });
    // 1件失敗しても後続を止めない
    upstreamQueue = task.catch(() => {});
    return task;
}

// ---------- HTML 解析 ----------

function decodeEntities(s) {
    return s
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&quot;/g, '"')
        .replace(/&#039;|&apos;/g, '\'')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&');
}

function stripTags(s) {
    return decodeEntities(s.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

function attr(html, re) {
    const m = html.match(re);
    return m ? decodeEntities(m[1]) : '';
}

// ブラウザで href に使う URL は http(s) だけにする（javascript: などは捨てる）
function httpUrlOnly(url) {
    try {
        const u = new URL(url);
        return (u.protocol === 'http:' || u.protocol === 'https:') ? u.toString() : '';
    } catch (e) {
        return '';
    }
}

// WONDER のショップ価格サーチ（mode=shop）の結果ページを出品の配列に変換する
function parseResultPage(html) {
    const result = { total: 0, rows: [] };
    const h1 = html.match(/<h1>\s*([\d,]+)\s*件のデータがヒットしました/);
    if (h1) result.total = Number(h1[1].replace(/,/g, ''));

    const trRe = /<tr class="col[12]">([\s\S]*?)<\/tr>/g;
    let m;
    while ((m = trRe.exec(html))) {
        const tds = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1]);
        if (tds.length < 10) continue;

        const head = tds[0];
        const shopUrl = httpUrlOnly(attr(head, /class="shopname"><a href="([^"]+)"/));
        const shopName = stripTags(attr(head, /class="shopname">([\s\S]*?)<\/span>/) || '');
        const cardUrl = httpUrlOnly(attr(head, /class="cardname"><a href="([^"]+)"/));
        const cardLabel = stripTags(attr(head, /class="cardname">([\s\S]*?)<\/span>/) || '');
        // 「日本語名/英語名」を単独の '/' で分ける（分割カードの '//' は区切りではない）
        const parts = cardLabel.split(/(?<!\/)\/(?!\/)/);
        const nameJa = parts.length === 2 ? parts[0] : '';
        const nameEn = parts.length === 2 ? parts[1] : cardLabel;

        const priceText = stripTags(tds[1]).replace(/[^\d]/g, '');
        const stockText = stripTags(tds[4]);
        const stockNum = stockText.match(/(\d+)/);
        const icons = [...tds[5].matchAll(/title="([^"]*)"/g)].map(x => decodeEntities(x[1]));

        result.rows.push({
            shop: shopName,
            shopId: (shopUrl.match(/\/shop\/(\d+)\//) || [])[1] || '',
            shopUrl,
            cardUrl,
            nameJa,
            nameEn,
            price: priceText ? Number(priceText) : null,
            set: stripTags(tds[2]),
            lang: stripTags(tds[3]),
            stock: stockNum ? Number(stockNum[1]) : 0,
            stockText,
            foil: icons.includes('FOIL'),
            played: icons.includes('プレイド'),
            special: icons.includes('限定仕様'),
            icons,
            state: stripTags(tds[6]),
            buyUrl: httpUrlOnly(attr(tds[7], /href="([^"]+)"/)),
            updatedAt: stripTags(tds[8]),
            checkedAt: stripTags(tds[9])
        });
    }
    return result;
}

// ---------- API: /api/search ----------

function buildUpstreamUrl(q, page) {
    const p = new URLSearchParams();
    p.set('mode', 'shop');
    p.set('card', q.card);
    for (const l of q.langs) p.append('lang[]', l);
    if (q.stateGt) p.set('state_gt', q.stateGt);
    if (q.stateLt) p.set('state_lt', q.stateLt);
    if (q.stateEx) p.set('state_ex', '1');
    if (q.stockOnly) p.set('stock_gt', '1');
    p.set('sort', 'price');
    p.set('sort_op', 'asc');
    p.set('limit', String(PAGE_LIMIT));
    p.set('page', String(page));
    return UPSTREAM + '?' + p.toString();
}

// クエリ文字列を検証して検索条件にする（不正な値は捨てる）
function parseSearchQuery(sp) {
    return {
        card: (sp.get('card') || '').trim(),
        langs: (sp.get('lang') || '').split(',').map(s => s.trim()).filter(s => LANGS.has(s)),
        stateGt: STATES.has(sp.get('state_gt')) ? sp.get('state_gt') : '',
        stateLt: STATES.has(sp.get('state_lt')) ? sp.get('state_lt') : '',
        stateEx: sp.get('state_ex') === '1',
        stockOnly: sp.get('stock_only') !== '0'
    };
}

async function handleSearch(url, res) {
    const sp = url.searchParams;
    const q = parseSearchQuery(sp);
    if (!q.card) return sendJson(res, 400, { error: 'card is required' });

    const maxPages = Math.min(MAX_PAGES, Math.max(1, Number(sp.get('max_pages')) || MAX_PAGES));
    const fresh = sp.get('fresh') === '1'; // キャッシュを使わず取得し直す

    try {
        const first = parseResultPage(await fetchUpstream(buildUpstreamUrl(q, 1), { fresh }));
        const rows = first.rows;
        const totalPages = Math.ceil(first.total / PAGE_LIMIT);
        const pagesToFetch = Math.min(totalPages, maxPages);
        for (let page = 2; page <= pagesToFetch; page++) {
            const more = parseResultPage(await fetchUpstream(buildUpstreamUrl(q, page), { fresh }));
            rows.push(...more.rows);
        }
        sendJson(res, 200, {
            query: q,
            fetchedAt: Date.now(),
            total: first.total,
            fetched: rows.length,
            truncated: totalPages > pagesToFetch,
            sourceUrl: buildUpstreamUrl(q, 1),
            rows
        });
    } catch (e) {
        sendJson(res, 502, { error: String(e.message || e) });
    }
}

// ---------- API: /api/resolve（売り場リンクの解決） ----------
// WONDER の「売り場」リンクは link.cloud-strix.com のリダイレクトを経由する。
// ショップのページへ直接リンクできるよう、リダイレクト先を辿って返す。
// ショップのサイト自体には触れず、リダイレクトの Location を読むだけ。

const REDIRECT_HOST = 'link.cloud-strix.com';
const RESOLVE_MAX_HOPS = 6;
const RESOLVE_CONCURRENCY = 4;
const RESOLVE_MAX_URLS = 300;
const resolveCache = new Map();

async function resolveOne(src) {
    if (resolveCache.has(src)) return resolveCache.get(src);
    let cur = src;
    let result = null;
    try {
        for (let hop = 0; hop < RESOLVE_MAX_HOPS; hop++) {
            const r = await fetch(cur, {
                method: 'GET',
                redirect: 'manual',
                headers: { 'User-Agent': USER_AGENT },
                signal: AbortSignal.timeout(10000)
            });
            const loc = r.headers.get('location');
            try { if (r.body) await r.body.cancel(); } catch (e) { /* 読み捨てに失敗しても続ける */ }
            if (r.status < 300 || r.status >= 400 || !loc) break;
            const next = new URL(loc, cur);
            if (next.hostname !== REDIRECT_HOST) { result = httpUrlOnly(next.toString()) || null; break; }
            cur = next.toString();
        }
    } catch (e) {
        result = null;
    }
    if (result) resolveCache.set(src, result);
    return result;
}

async function handleResolve(req, res) {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST only' });
    let body = '';
    try {
        // チャンク境界でマルチバイト文字が壊れないよう、文字列として読む
        req.setEncoding('utf8');
        for await (const chunk of req) {
            body += chunk;
            if (body.length > 256 * 1024) return sendJson(res, 413, { error: 'too large' });
        }
    } catch (e) {
        // 途中で切断された場合など。応答できれば 400 を返し、できなければ何もしない
        if (!res.headersSent) sendJson(res, 400, { error: 'request aborted' });
        return;
    }
    let urls;
    try { urls = JSON.parse(body).urls; } catch (e) { return sendJson(res, 400, { error: 'invalid json' }); }
    if (!Array.isArray(urls)) return sendJson(res, 400, { error: 'urls must be an array' });
    const targets = [...new Set(urls.filter(u => {
        try { return new URL(u).hostname === REDIRECT_HOST; } catch (e) { return false; }
    }))].slice(0, RESOLVE_MAX_URLS);

    const out = {};
    let i = 0;
    const worker = async () => {
        while (i < targets.length) {
            const u = targets[i++];
            out[u] = await resolveOne(u);
        }
    };
    await Promise.all(Array.from({ length: Math.min(RESOLVE_CONCURRENCY, targets.length) }, worker));
    sendJson(res, 200, { urls: out });
}

// ---------- 静的配信 ----------

function sendJson(res, status, obj) {
    res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
}

function serveStatic(url, res) {
    let rel;
    try {
        rel = decodeURIComponent(url.pathname);
    } catch (e) {
        // 「/%」のような壊れたパス
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Bad Request');
    }
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    // フォルダの外と、.git などの隠しファイルは配信しない
    const inside = file.startsWith(PUBLIC_DIR + path.sep);
    const hidden = path.relative(PUBLIC_DIR, file).split(path.sep).some(seg => seg.startsWith('.'));
    if (!inside || hidden) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Forbidden');
    }
    fs.readFile(file, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('Not Found');
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        res.end(data);
    });
}

// 1つのリクエストで例外が出てもサーバーを落とさない（同期の例外も、async の reject も）
function handleRequest(req, res) {
    let url;
    try {
        url = new URL(req.url, 'http://localhost');
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Bad Request');
    }
    if (url.pathname === '/api/search') return handleSearch(url, res);
    if (url.pathname === '/api/resolve') return handleResolve(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(url, res);
}

function createServer() {
    return http.createServer((req, res) => {
        Promise.resolve()
            .then(() => handleRequest(req, res))
            .catch(err => {
                console.error('リクエストの処理に失敗:', err);
                if (!res.headersSent) sendJson(res, 500, { error: 'internal error' });
                else res.end();
            });
    });
}

if (require.main === module) {
    createServer().listen(PORT, '127.0.0.1', () => {
        console.log('EDH デッキ構築 ＆ 一人回し: http://127.0.0.1:' + PORT + '/index.html');
    });
}

// テストから HTML 解析と URL 組み立てを確認できるようにする
module.exports = { parseResultPage, buildUpstreamUrl, parseSearchQuery, decodeEntities, stripTags, httpUrlOnly, createServer };
