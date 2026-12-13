// خادم بدون أي اعتماديات خارجية. التخزين في ملف JSON داخل DATA_DIR.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const ADMIN = process.env.ADMIN_PASSWORD || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

// الحقول المسموحة لكل مجموعة (ما عداها يُتجاهل) وحدّ الطول
const SCHEMA = {
  signups:  { name: 60, role: 20 },            // role: جندي | جندية
  duas:     { text: 400, kind: 20, name: 60 }, // kind: دعاء | كلمة | دعوة | custom
  heroes:   { relation: 40, branch: 40, hero: 80, name: 60 },
  messages: { text: 500, name: 60 },
  thanks:   { name: 60 },
};
let db = { seq: 0 };
for (const k in SCHEMA) db[k] = [];
try { db = Object.assign(db, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch {}

let saving = false, dirty = false;
function save() {
  dirty = true; if (saving) return; saving = true;
  setTimeout(() => {
    dirty = false;
    const tmp = FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(db), err => {
      if (!err) fs.rename(tmp, FILE, () => { saving = false; if (dirty) save(); });
      else saving = false;
    });
  }, 200);
}

const hits = new Map(); // تحديد معدل الإرسال لكل IP: 20 طلب/دقيقة
function limited(ip) {
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); hits.set(ip, a); return a.length > 20;
}
const isAdmin = req => {
  const k = String(req.headers['x-admin-key'] || '');
  if (!ADMIN || !k) return false;
  const a = Buffer.from(k), b = Buffer.from(ADMIN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
};
const body = req => new Promise(r => {
  let s = ''; req.on('data', c => { s += c; if (s.length > 10000) req.destroy(); });
  req.on('end', () => { try { r(JSON.parse(s)); } catch { r(null); } });
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

  if (p.startsWith('/api/')) {
    const [, , coll, id] = p.split('/');
    // الإدارة
    if (coll === 'admin') {
      if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
      if (req.method === 'GET' && id === 'export') return send(res, 200, db);
      const [, , , c, i] = p.split('/');
      if (SCHEMA[c] && i && req.method === 'DELETE') {
        db[c] = db[c].filter(x => String(x.id) !== i); save(); return send(res, 200, { ok: true });
      }
      if (SCHEMA[c] && i && req.method === 'PATCH') {
        const it = db[c].find(x => String(x.id) === i); if (!it) return send(res, 404, {});
        const b = await body(req); it.hidden = !!(b && b.hidden); save(); return send(res, 200, it);
      }
      return send(res, 404, {});
    }
    // العدّادات
    if (coll === 'stats' && req.method === 'GET') {
      const o = {}; for (const k in SCHEMA) o[k] = db[k].filter(x => !x.hidden).length;
      return send(res, 200, o);
    }
    if (!SCHEMA[coll]) return send(res, 404, { error: 'unknown' });
    if (req.method === 'GET') {
      const lim = Math.min(+url.searchParams.get('limit') || 100, 500);
      const items = db[coll].filter(x => !x.hidden).slice(-lim).reverse()
        .map(x => coll === 'heroes' ? { id: x.id, ts: x.ts, relation: x.relation, branch: x.branch, hero: x.hero } : x); // لا نكشف اسم الكاتب لأهالي الأبطال
      return send(res, 200, items);
    }
    if (req.method === 'POST') {
      if (limited(ip)) return send(res, 429, { error: 'slow down' });
      const b = await body(req); if (!b) return send(res, 400, { error: 'bad json' });
      const item = { id: ++db.seq, ts: Date.now() };
      for (const f in SCHEMA[coll]) item[f] = String(b[f] || '').trim().slice(0, SCHEMA[coll][f]);
      if (coll !== 'thanks' && !Object.values(item).slice(2).some(Boolean)) return send(res, 400, { error: 'empty' });
      db[coll].push(item); save(); return send(res, 201, item);
    }
    return send(res, 405, {});
  }

  // ملفات ثابتة (قائمة بيضاء فقط)
  const ST = { '/': 'index.html', '/admin': 'admin.html', '/client.js': 'client.js' };
  const f = ST[p];
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, f), (e, d) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
}).listen(PORT, () => console.log('Running on ' + PORT + (ADMIN ? '' : ' (WARNING: ADMIN_PASSWORD not set)')));
