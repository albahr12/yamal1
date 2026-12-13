// ضعيه في موقعك: <script src="/client.js"></script>
// Az.add('messages',{text,name}) · Az.list('duas',50) · Az.stats()
window.Az = {
  async add(c, data) { const r = await fetch('/api/' + c, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!r.ok) throw new Error(r.status); return r.json(); },
  async list(c, limit = 100) { const r = await fetch('/api/' + c + '?limit=' + limit); return r.ok ? r.json() : []; },
  async stats() { const r = await fetch('/api/stats'); return r.ok ? r.json() : {}; }
};
