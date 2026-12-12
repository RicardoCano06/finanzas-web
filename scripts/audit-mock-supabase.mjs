// Mock mínimo de Supabase (auth + PostgREST + Storage) para auditoría local.
// Uso: node scripts/audit-mock-supabase.mjs 54321
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.argv[2] ?? 54321);
const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(here, 'audit-seed.json'), 'utf8'));
const USER = seed.USER;
const db = JSON.parse(JSON.stringify({ profiles: seed.profiles, accounts: seed.accounts, categories: seed.categories, savings_goals: seed.savings_goals, recurring_expenses: seed.recurring_expenses, quick_shortcuts: seed.quick_shortcuts, receivables: seed.receivables, transactions: seed.transactions, invite_codes: seed.invite_codes, documents: seed.documents }));
let idCounter = 9000;
const nextId = () => 'f' + (idCounter++).toString().padStart(12, '0') + '-0000-4000-8000-000000000001';

const user = {
  id: USER, aud: 'authenticated', role: 'authenticated', email: 'demo@wenovank.example',
  email_confirmed_at: '2026-01-01T00:00:00Z', phone: '', confirmed_at: '2026-01-01T00:00:00Z',
  last_sign_in_at: '2026-12-05T12:00:00Z', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { display_name: 'Ale' }, identities: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-12-05T12:00:00Z',
};
const session = () => ({
  access_token: 'mock-access-token', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'mock-refresh-token', user,
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS, HEAD',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile',
  'Access-Control-Expose-Headers': 'Content-Range, X-Total-Count',
};

function send(res, status, body, type = 'application/json') {
  const data = type === 'application/json' ? JSON.stringify(body) : body;
  res.writeHead(status, { ...CORS, 'Content-Type': type });
  res.end(data);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }

  // ---- auth ----
  if (path === '/auth/v1/token') {
    return send(res, 200, session());
  }
  if (path === '/auth/v1/user') return send(res, 200, user);
  if (path === '/auth/v1/logout') { res.writeHead(204, CORS); res.end(); return; }
  if (path === '/auth/v1/signup') return send(res, 200, session());
  if (path === '/auth/v1/settings') return send(res, 200, { disable_signup: false, mailer_autoconfirm: true, phone_autoconfirm: false, external: {} });

  // ---- storage ----
  if (path.startsWith('/storage/v1/object/list/')) return send(res, 200, []);
  if (path.startsWith('/storage/v1/object/')) {
    if (req.method === 'POST' || req.method === 'PUT') return send(res, 200, { Key: path });
    if (req.method === 'GET') { res.writeHead(200, { ...CORS, 'Content-Type': 'image/png' }); res.end(Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001od0a2db40000000049454e44ae426082', 'hex')); return; }
    if (req.method === 'DELETE') { res.writeHead(200, CORS); res.end('[]'); return; }
  }

  // ---- rpc ----
  const rpcMatch = path.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
  if (rpcMatch && req.method === 'POST') {
    const fn = rpcMatch[1];
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (fn === 'validate_invite_code') return send(res, 200, true);
      if (fn === 'create_shared_expense') {
        const t = { id: nextId(), user_id: USER, type: 'receivable_outflow', amount: 100000, occurred_on: '2026-12-11', account_id: db.accounts[1].id, destination_account_id: null, category_id: db.categories[2].id, savings_goal_id: null, recurring_expense_id: null, receivable_id: null, note: 'Gasto compartido', tags: [], is_monthly_salary: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        db.transactions.push(t);
        return send(res, 200, t);
      }
      if (fn === 'settle_receivable') return res.writeHead(204, CORS).end();
      return res.writeHead(204, CORS).end();
    });
    return;
  }

  // ---- PostgREST ----
  const restMatch = path.match(/^\/rest\/v1\/([a-z_]+)$/);
  if (restMatch) {
    const table = restMatch[1];
    const rows = db[table];
    if (!Array.isArray(rows)) return send(res, 404, { message: 'tabla no encontrada: ' + table });
    const wantsObject = String(req.headers.accept ?? '').includes('vnd.pgrst.object');
    const headOnly = req.method === 'HEAD';

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (headOnly) {
        res.writeHead(200, { ...CORS, 'Content-Range': '0-' + Math.max(0, rows.length - 1) + '/' + rows.length });
        res.end(); return;
      }
      if (wantsObject) return send(res, rows.length ? 200 : 406, rows[0] ?? null);
      return send(res, 200, rows);
    }
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let payload = {};
      try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = {}; }
      const params = url.searchParams;
      const idEq = params.get('id')?.startsWith('eq.') ? params.get('id').slice(3) : null;

      if (req.method === 'POST') {
        const created = Array.isArray(payload) ? payload : [payload];
        const out = created.map((item) => ({ id: nextId(), ...item, user_id: item.user_id ?? USER }));
        rows.push(...out);
        return send(res, 201, wantsObject ? out[0] : out);
      }
      if (req.method === 'PATCH') {
        const targets = rows.filter((r) => (idEq ? r.id === idEq : true));
        for (const t of targets) Object.assign(t, payload);
        if (table === 'savings_goals' && payload.is_primary === true) for (const g of rows) if (!targets.includes(g)) g.is_primary = false;
        return send(res, 200, wantsObject ? targets[0] ?? null : targets);
      }
      if (req.method === 'DELETE') {
        const keep = rows.filter((r) => (idEq ? r.id !== idEq : false));
        db[table] = keep;
        return res.writeHead(204, CORS).end();
      }
      return send(res, 405, { message: 'método no soportado' });
    });
    return;
  }

  return send(res, 404, { message: 'no encontrado: ' + path });
});

server.listen(PORT, '0.0.0.0', () => console.log('mock supabase on :' + PORT));
