#!/usr/bin/env node
/**
 * Sembrado determinista del entorno DEMO local (Docker).
 *
 * Requiere:
 *   LOCAL_SUPABASE_URL=http://127.0.0.1:54321
 *   LOCAL_SERVICE_ROLE_KEY=...
 *
 * No lee ni escribe .env de produccion. Reinicia SOLO el stack local
 * (supabase db reset) y usa el service role local para crear los datos.
 *
 * Nota de bootstrap: handle_new_user() exige una invitacion incluso para el
 * service role. Para romper ese huevo/gallina se usa el psql del contenedor
 * local (docker exec) una sola vez para crear una invitacion tecnica; el resto
 * del sembrado usa exclusivamente @supabase/supabase-js. No se agregan
 * dependencias npm.
 *
 * Uso:
 *   node scripts/seed-demo.mjs
 */
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const SUPABASE_URL = process.env.LOCAL_SUPABASE_URL;
const SERVICE_KEY = process.env.LOCAL_SERVICE_ROLE_KEY;
const BUCKET = 'financial-documents';
const DEMO_EMAIL = 'demo@finanzas.local';
const DEMO_PASSWORD = 'DemoPassword2026!';
const DEMO_NAME = 'Ricardo Demo';
const BOOTSTRAP_ID = '00000000-0000-4000-8000-000000000001';
const BOOTSTRAP_INVITE = 'DEMO-SEED';
const YEAR = 2026;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Faltan LOCAL_SUPABASE_URL y/o LOCAL_SERVICE_ROLE_KEY. Ejemplo:');
  console.error('  $env:LOCAL_SUPABASE_URL="http://127.0.0.1:54321"');
  console.error('  $env:LOCAL_SERVICE_ROLE_KEY="<service_role local>"');
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const pad2 = (n) => String(n).padStart(2, '0');
const dateIso = (month, day) => YEAR + '-' + pad2(month) + '-' + pad2(day);
const daysInMonth = (month) => new Date(Date.UTC(YEAR, month, 0)).getUTCDate();
const monthCap = (month) => month === 12 ? 7 : daysInMonth(month); // datos hasta 2026-12-07
const monthName = (month) => MONTHS[month - 1];
const monthSlug = (month) => MONTHS_SHORT[month - 1];

function uuidFor(prefix, n) {
  return prefix + '-0000-4000-8000-' + String(n).padStart(12, '0');
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(0x2026DEC7);
function amount(min, max) {
  const steps = Math.floor((max - min) / 1000);
  return min + Math.floor(random() * (steps + 1)) * 1000;
}
function pickDay(month, maxOverride) {
  return 1 + Math.floor(random() * (maxOverride ?? monthCap(month)));
}

function formatGs(value) {
  return 'Gs. ' + new Intl.NumberFormat('es-PY').format(value);
}
function ascii(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/₲/g, 'Gs.')
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-');
}
function pdfEscape(value) {
  return ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/* ---------- PDF mínimo válido con texto legible ---------- */
function makePdf(title, lines) {
  const content = 'BT\n/F1 12 Tf\n48 790 Td\n(' + pdfEscape(title) + ') Tj\n' +
    lines.map((line) => '0 -20 Td\n(' + pdfEscape(line) + ') Tj\n').join('') +
    'ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + Buffer.byteLength(content, 'latin1') + ' >>\nstream\n' + content + 'endstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1');
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf = Buffer.concat([pdf, Buffer.from(String(i + 1) + ' 0 obj\n' + objects[i] + '\nendobj\n', 'latin1')]);
  }
  const xref = pdf.length;
  let tail = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) tail += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  tail += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.concat([pdf, Buffer.from(tail, 'latin1')]);
}

/* ---------- PNG mínimo válido (recibo sintético) ---------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function pngChunk(type, data) {
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}
function makePng(index, label) {
  const width = 320;
  const height = 200;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const header = [35 + (index * 17) % 80, 45 + (index * 11) % 60, 55 + (index * 7) % 70];
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      let rgb = [248, 248, 246];
      if (y < 28) rgb = header;
      else if (y > 40 && y < 170 && y % 18 === 0) rgb = [180, 180, 176];
      else if (y > 48 && y < 100 && x > 20 && x < 150) rgb = [220, 220, 216];
      raw[i] = rgb[0]; raw[i + 1] = rgb[1]; raw[i + 2] = rgb[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const text = Buffer.from('Title\0' + ascii(label), 'latin1');
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('tEXt', text),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- Docker / reset / bootstrap ---------- */
function dockerContainer() {
  if (process.env.LOCAL_DB_CONTAINER) return process.env.LOCAL_DB_CONTAINER;
  const names = execFileSync('docker', ['ps', '--filter', 'name=supabase_db_', '--format', '{{.Names}}'], { encoding: 'utf8' })
    .trim().split(/\r?\n/).filter(Boolean);
  if (!names.length) throw new Error('No hay contenedor supabase_db_*; ejecuta primero: npx supabase start');
  return names[0];
}
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', dockerContainer(), 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}
function psqlScalar(sql) {
  return execFileSync('docker', ['exec', '-i', dockerContainer(), 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-t', '-A', '-v', 'ON_ERROR_STOP=1'], {
    input: sql + '\n',
    encoding: 'utf8',
  }).trim();
}

async function waitForApi() {
  const base = SUPABASE_URL.replace(/\/$/, '');
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try {
      const rest = await fetch(base + '/rest/v1/', { headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY } });
      const auth = await fetch(base + '/auth/v1/health');
      if (rest.status < 500 && auth.status < 500) return;
    } catch { /* stack reiniciando */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('La API local no respondió a tiempo después del reset.');
}

async function resetLocal() {
  console.log('== Reiniciando SOLO Supabase local (supabase db reset) ==');
  execSync('npx supabase db reset', { cwd: projectRoot, stdio: 'inherit', shell: true });
  await waitForApi();
}

function bootstrapInvite() {
  console.log('== Bootstrap mínimo: usuario técnico + invitación de semilla ==');
  psql(`
ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created;
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000', '${BOOTSTRAP_ID}', 'authenticated', 'authenticated',
  'seed-bootstrap@finanzas.local', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
) ON CONFLICT (id) DO NOTHING;
ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created;
INSERT INTO public.invite_codes (code, created_by, note)
VALUES ('${BOOTSTRAP_INVITE}', '${BOOTSTRAP_ID}', 'semilla tecnica, se elimina al terminar')
ON CONFLICT (code) DO NOTHING;
`);
}

async function ensureBucket() {
  const { data: buckets, error } = await admin.storage.listBuckets();
  if (error) throw new Error('storage.listBuckets: ' + error.message);
  if (!(buckets ?? []).some((bucket) => bucket.name === BUCKET)) {
    const { error: createError } = await admin.storage.createBucket(BUCKET, {
      public: false,
      fileSizeLimit: 10485760,
      allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    });
    if (createError) throw new Error('No se pudo crear el bucket: ' + createError.message);
  }
}

async function createDemoUser() {
  console.log('== Creando usuario demo verificado ==');
  const { data, error } = await admin.auth.admin.createUser({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: DEMO_NAME, invite_code: BOOTSTRAP_INVITE },
  });
  if (error) throw new Error('auth.admin.createUser: ' + error.message);
  const user = data.user;
  if (!user) throw new Error('auth.admin.createUser no devolvió usuario');

  const { error: profileError } = await admin.from('profiles').update({
    display_name: DEMO_NAME,
    role: 'admin',
    onboarding_completed: true,
    default_monthly_income: 3185000,
    default_monthly_savings: 800000,
    ant_expense_threshold: 50000,
    tracking_start_month: '2026-01-01',
  }).eq('id', user.id);
  if (profileError) throw new Error('profiles.update: ' + profileError.message);

  await admin.from('invite_codes').delete().eq('code', BOOTSTRAP_INVITE);
  return user;
}

async function fetchRefs(userId) {
  const { data: accounts, error: accountError } = await admin.from('accounts').select('*').eq('user_id', userId).order('sort_order');
  if (accountError) throw new Error(accountError.message);
  const { data: categories, error: categoryError } = await admin.from('categories').select('*').eq('user_id', userId);
  if (categoryError) throw new Error(categoryError.message);
  const byName = (name) => categories.find((category) => category.name === name);
  const accountByName = (name) => accounts.find((account) => account.name === name);
  const bank = accountByName('Banco / QR');
  const cash = accountByName('Efectivo');
  const savings = accountByName('Alcancía');
  const needed = {
    bank, cash, savings,
    salary: byName('Sueldo'), extra: byName('Ingreso Extra'),
    food: byName('Comida'), transport: byName('Transporte / Bolt'),
    fixed: byName('Servicios / Fijos'), out: byName('Salidas'),
    gym: byName('Gym / Salud'), varios: byName('Varios'),
  };
  for (const [key, value] of Object.entries(needed)) {
    if (!value) throw new Error('Falta el seed de ' + key + ' para el usuario demo');
  }
  return needed;
}

async function seedData(user) {
  const userId = user.id;
  const refs = await fetchRefs(userId);

  await admin.from('accounts').update({ initial_balance: 1200000 }).eq('id', refs.bank.id);
  await admin.from('accounts').update({ initial_balance: 150000 }).eq('id', refs.cash.id);
  await admin.from('accounts').update({ initial_balance: 0 }).eq('id', refs.savings.id);

  const goalId = uuidFor('90000000', 1);
  const { error: goalError } = await admin.from('savings_goals').insert({
    id: goalId, user_id: userId, title: 'Xiaomi POCO F8 Pro', target_amount: 3200000,
    target_date: '2027-03-01', status: 'active',
  });
  if (goalError) throw new Error('savings_goals: ' + goalError.message);

  const recurring = [
    { id: uuidFor('40000000', 1), title: 'Internet Fibra', amount: 165000, due_day: 2, category_id: refs.fixed.id },
    { id: uuidFor('40000000', 2), title: 'Plan Celular', amount: 95000, due_day: 4, category_id: refs.fixed.id },
    { id: uuidFor('40000000', 3), title: 'Gimnasio', amount: 180000, due_day: 15, category_id: refs.gym.id },
    { id: uuidFor('40000000', 4), title: 'Streaming / Nube', amount: 65000, due_day: 18, category_id: refs.fixed.id },
  ].map((item) => ({ ...item, user_id: userId, account_id: refs.bank.id, is_active: true }));
  const { error: recurringError } = await admin.from('recurring_expenses').insert(recurring);
  if (recurringError) throw new Error('recurring_expenses: ' + recurringError.message);

  const txRows = [];
  let txSeq = 0;
  function addTx(input) {
    const row = {
      id: uuidFor('a1b2c3d4', ++txSeq),
      user_id: userId,
      type: input.type,
      amount: input.amount,
      occurred_on: input.date,
      account_id: input.account,
      destination_account_id: input.destination ?? null,
      category_id: input.category ?? null,
      savings_goal_id: input.goal ?? null,
      recurring_expense_id: input.recurring ?? null,
      receivable_id: input.receivable ?? null,
      note: input.note,
      tags: input.tags ?? [],
      is_monthly_salary: Boolean(input.salary),
      // Fechas históricas: el seed no debe consumir las ventanas de rate limit
      // del día en que se ejecuta (302 movimientos se reparten por 2026).
      created_at: input.date + 'T12:00:00.000Z',
      updated_at: input.date + 'T12:00:00.000Z',
    };
    txRows.push(row);
    return row;
  }

  const salaryTxByMonth = {};
  const salaryDays = [2, 1, 3, 2, 4, 1, 3, 2, 1, 4, 3, 2];
  for (let month = 1; month <= 12; month++) {
    const row = addTx({
      type: 'income', amount: 3185000, date: dateIso(month, salaryDays[month - 1]),
      account: refs.bank.id, category: refs.salary.id,
      note: 'Sueldo ' + monthName(month) + ' 2026', tags: ['sueldo'], salary: true,
    });
    salaryTxByMonth[month] = row;
  }

  const extraMonths = [3, 6, 9, 11];
  const extraAmounts = [850000, 620000, 450000, 750000];
  extraMonths.forEach((month, index) => {
    addTx({
      type: 'income', amount: extraAmounts[index], date: dateIso(month, 18),
      account: refs.bank.id, category: refs.extra.id,
      note: 'Ingreso extra ' + monthName(month) + ' 2026', tags: ['extra'],
    });
  });

  const paidDec = new Set([1, 2]);
  for (const item of recurring) {
    for (let month = 1; month <= 12; month++) {
      if (month === 12 && !paidDec.has(Number(item.id.slice(-1)))) continue;
      addTx({
        type: 'expense', amount: item.amount, date: dateIso(month, item.due_day),
        account: refs.bank.id, category: item.category_id,
        recurring: item.id, note: item.title, tags: ['fijo'],
      });
    }
  }

  for (let month = 1; month <= 11; month++) {
    addTx({
      type: 'transfer', amount: 800000, date: dateIso(month, 6),
      account: refs.bank.id, destination: refs.savings.id,
      note: 'Ahorro mensual ' + monthName(month), tags: ['ahorro'],
    });
  }

  [1, 3, 5, 7, 9].forEach((month, index) => {
    addTx({
      type: 'savings_contribution', amount: 500000, date: dateIso(month, 20),
      account: refs.bank.id, destination: refs.savings.id, goal: goalId,
      note: 'Aporte meta POCO ' + monthName(month), tags: ['meta', 'ahorro'],
    });
  });

  for (let month = 1; month <= 12; month++) {
    addTx({
      type: 'transfer', amount: 350000 + (month % 3) * 50000, date: dateIso(month, 7),
      account: refs.bank.id, destination: refs.cash.id,
      note: 'Retiro efectivo ' + monthName(month), tags: ['efectivo'],
    });
  }

  const invoiceCandidates = [];
  const receiptCandidates = [];
  for (let month = 1; month <= 12; month++) {
    const maxDay = monthCap(month);
    const push = (note, amountValue, category, account, tags) => {
      const row = addTx({
        type: 'expense', amount: amountValue, date: dateIso(month, pickDay(month, maxDay)),
        account, category, note, tags,
      });
      return row;
    };

    for (let i = 0; i < 5; i++) {
      push(i % 2 === 0 ? 'Almuerzo' : 'Almuerzo oficina', amount(25000, 35000), refs.food.id, refs.cash.id, ['oficina']);
    }
    for (let i = 0; i < 4; i++) {
      push(i % 2 === 0 ? 'Café' : 'Merienda', amount(15000, 22000), refs.food.id, refs.cash.id, ['oficina']);
    }
    for (let i = 0; i < 4; i++) {
      push('Bolt', amount(18000, 32000), refs.transport.id, refs.bank.id, ['oficina', 'movilidad']);
    }

    const superAccount = month % 4 === 0 ? refs.cash.id : refs.bank.id;
    invoiceCandidates.push(push('Supermercado', amount(220000, 410000), refs.food.id, superAccount, ['super']));

    receiptCandidates.push(push('Salida fin de semana', amount(90000, 180000), refs.out.id, refs.bank.id, ['finde']));

    push(month % 2 === 0 ? 'Farmacia' : 'Gimnasio', amount(30000, 90000), refs.gym.id, refs.bank.id, ['salud']);

    if (month % 3 === 0) {
      push('Combustible', amount(80000, 220000), refs.transport.id, refs.bank.id, ['auto']);
    } else {
      push('Varios', amount(50000, 150000), refs.varios.id, refs.cash.id, ['varios']);
    }
  }

  const receivables = [
    { id: uuidFor('50000000', 1), debtor_name: 'Ana', description: 'Cena compartida', amount: 160000, occurred_on: '2026-02-12', status: 'settled', settled_on: '2026-02-20', settled_account_id: refs.bank.id },
    { id: uuidFor('50000000', 2), debtor_name: 'Luis', description: 'Entradas de cine', amount: 95000, occurred_on: '2026-05-18', status: 'settled', settled_on: '2026-05-26', settled_account_id: refs.bank.id },
    { id: uuidFor('50000000', 3), debtor_name: 'Maria', description: 'Asado del finde', amount: 120000, occurred_on: '2026-08-22', status: 'settled', settled_on: '2026-08-30', settled_account_id: refs.bank.id },
    { id: uuidFor('50000000', 4), debtor_name: 'Sofia', description: 'Regalo compartido', amount: 85000, occurred_on: '2026-12-02', status: 'pending', settled_on: null, settled_account_id: null },
    { id: uuidFor('50000000', 5), debtor_name: 'Diego', description: 'Delivery del viernes', amount: 140000, occurred_on: '2026-12-05', status: 'pending', settled_on: null, settled_account_id: null },
  ].map((row) => ({ ...row, user_id: userId }));
  const { error: receivableError } = await admin.from('receivables').insert(receivables);
  if (receivableError) throw new Error('receivables: ' + receivableError.message);

  for (const item of receivables) {
    addTx({
      type: 'receivable_outflow', amount: item.amount, date: item.occurred_on,
      account: refs.bank.id, receivable: item.id,
      note: 'Gasto compartido: ' + item.description, tags: ['compartido'],
    });
    if (item.status === 'settled') {
      addTx({
        type: 'receivable_repayment', amount: item.amount, date: item.settled_on,
        account: item.settled_account_id, receivable: item.id,
        note: 'Cobro de ' + item.debtor_name, tags: ['cobro'],
      });
    }
  }

  console.log('== Insertando ' + txRows.length + ' transacciones deterministas ==');
  for (let i = 0; i < txRows.length; i += 100) {
    const chunk = txRows.slice(i, i + 100);
    const { error } = await admin.from('transactions').insert(chunk);
    if (error) throw new Error('transactions: ' + error.message);
  }

  const pickedInvoices = [1, 3, 5, 7, 9].map((month) => invoiceCandidates[month - 1]).filter(Boolean);
  const pickedReceipts = [2, 4, 6, 8, 10].map((month) => receiptCandidates[month - 1]).filter(Boolean);
  if (pickedInvoices.length !== 5 || pickedReceipts.length !== 5) {
    throw new Error('No se pudieron seleccionar los 10 comprobantes de gasto');
  }

  console.log('== Generando y subiendo bóveda documental ==');
  let docSeq = 0;
  const uploadDoc = async ({ docType, title, issuer, ruc, date, total, iva10, iva5, bytes, mime, extension, transactionId, notes }) => {
    const docId = uuidFor('d0c00000', ++docSeq);
    const storagePath = userId + '/' + date.slice(0, 7) + '/' + docId + '.' + extension;
    const fileName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) + '.' + extension;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, bytes, {
      contentType: mime, cacheControl: '3600', upsert: false,
    });
    if (uploadError) throw new Error('Storage upload ' + storagePath + ': ' + uploadError.message);
    const row = {
      id: docId, user_id: userId, transaction_id: transactionId ?? null, doc_type: docType,
      title, issuer_name: issuer ?? null, issuer_ruc: ruc ?? null, document_date: date,
      total_amount: total ?? null, iva_10_amount: iva10 ?? null, iva_5_amount: iva5 ?? null,
      storage_path: storagePath, file_name: fileName, mime_type: mime, file_size_bytes: bytes.length,
      sha256_hex: sha256, notes: notes ?? null,
      // Alinear la creación con la fecha del comprobante: no agota la cuota
      // diaria/minuto del demo al ejecutar el seed.
      created_at: date + 'T12:00:00.000Z',
      updated_at: date + 'T12:00:00.000Z',
    };
    const { error: dbError } = await admin.from('documents').insert(row);
    if (dbError) {
      await admin.storage.from(BUCKET).remove([storagePath]);
      throw new Error('documents insert ' + title + ': ' + dbError.message);
    }
  };

  for (let month = 1; month <= 12; month++) {
    const salaryTx = salaryTxByMonth[month];
    const title = 'Liquidación de sueldo - ' + monthName(month).replace(/^./, (c) => c.toUpperCase()) + ' 2026';
    const date = salaryTx.occurred_on;
    const pdf = makePdf('LIQUIDACION DE SUELDO', [
      'Periodo: ' + monthName(month) + ' 2026',
      'Empleado: ' + DEMO_NAME,
      'Concepto: Sueldo mensual',
      'Monto neto: ' + formatGs(3185000),
      'Documento sintetico de demostracion.',
    ]);
    await uploadDoc({
      docType: 'pay_stub', title, issuer: 'Empresa SA', ruc: '80098765-4', date,
      total: 3185000, iva10: null, iva5: null, bytes: pdf, mime: 'application/pdf',
      extension: 'pdf', transactionId: salaryTx.id, notes: 'Liquidación de sueldo ' + monthName(month) + ' 2026',
    });
  }

  const invoiceIssuers = ['Supermercado Central', 'Comercia del Este', 'Supermercado del Barrio', 'Almacen Familiar', 'Mercado San Jose'];
  for (let i = 0; i < 5; i++) {
    const tx = pickedInvoices[i];
    const issuer = invoiceIssuers[i];
    const ruc = i % 2 === 0 ? '80012345-6' : '80098765-4';
    const total = tx.amount;
    const iva10 = Math.round(total / 11);
    const month = Number(tx.occurred_on.slice(5, 7));
    const title = 'Factura ' + issuer + ' - ' + monthName(month).replace(/^./, (c) => c.toUpperCase()) + ' 2026';
    const pdf = makePdf('FACTURA', [
      'Comercio: ' + issuer,
      'RUC: ' + ruc,
      'Fecha: ' + tx.occurred_on,
      'Total: ' + formatGs(total),
      'IVA 10 incluido: ' + formatGs(iva10),
      'Documento sintetico de demostracion.',
    ]);
    await uploadDoc({
      docType: 'invoice', title, issuer, ruc, date: tx.occurred_on,
      total, iva10, iva5: 0, bytes: pdf, mime: 'application/pdf', extension: 'pdf',
      transactionId: tx.id, notes: 'Factura vinculada a ' + tx.note,
    });
  }

  const receiptIssuers = ['Restaurante La Terraza', 'Bar El Patio', 'Cafe del Centro', 'Pizzeria Napoli', 'Peña del Sur'];
  for (let i = 0; i < 5; i++) {
    const tx = pickedReceipts[i];
    const issuer = receiptIssuers[i];
    const ruc = i % 2 === 0 ? '80098765-4' : '80012345-6';
    const total = tx.amount;
    const iva5 = Math.round(total / 21);
    const month = Number(tx.occurred_on.slice(5, 7));
    const title = 'Recibo ' + issuer + ' - ' + monthName(month).replace(/^./, (c) => c.toUpperCase()) + ' 2026';
    const png = makePng(i, title + ' | ' + formatGs(total));
    await uploadDoc({
      docType: 'receipt', title, issuer, ruc, date: tx.occurred_on,
      total, iva10: 0, iva5, bytes: png, mime: 'image/png', extension: 'png',
      transactionId: tx.id, notes: 'Recibo sintetico de ' + tx.note,
    });
  }

  const inviteRows = [
    { code: 'DEMO-2026', created_by: userId, note: 'Invitación activa del entorno demo' },
    { code: 'INVITE-01', created_by: userId, note: 'Segunda invitación activa' },
    { code: 'USED-2025', created_by: userId, note: 'Invitación usada para mostrar el historial', used_by: userId, used_at: '2025-12-15T12:00:00.000Z' },
  ];
  const { error: inviteError } = await admin.from('invite_codes').insert(inviteRows);
  if (inviteError) throw new Error('invite_codes: ' + inviteError.message);

  return { userId, goalId, txRows };
}

async function queryCount(table, filter = null) {
  let query = admin.from(table).select('*', { count: 'exact', head: true });
  if (filter) query = query.eq(filter.column, filter.value);
  const { count, error } = await query;
  if (error) throw new Error('count ' + table + ': ' + error.message);
  return count ?? 0;
}

async function main() {
  await resetLocal();
  bootstrapInvite();
  const user = await createDemoUser();
  await ensureBucket();
  const { userId } = await seedData(user);

  psql("DELETE FROM auth.users WHERE id = '" + BOOTSTRAP_ID + "';\n");

  const counts = {
    transactions: await queryCount('transactions', { column: 'user_id', value: userId }),
    pay_stubs: await queryCount('documents', { column: 'doc_type', value: 'pay_stub' }),
    invoices: await queryCount('documents', { column: 'doc_type', value: 'invoice' }),
    receipts: await queryCount('documents', { column: 'doc_type', value: 'receipt' }),
    documents: await queryCount('documents', { column: 'user_id', value: userId }),
    goals: await queryCount('savings_goals', { column: 'user_id', value: userId }),
    receivables: await queryCount('receivables', { column: 'user_id', value: userId }),
    recurring_expenses: await queryCount('recurring_expenses', { column: 'user_id', value: userId }),
    invite_codes: await queryCount('invite_codes', { column: 'created_by', value: userId }),
  };

  const storageObjects = Number(psqlScalar("SELECT count(*) FROM storage.objects WHERE bucket_id = '" + BUCKET + "' AND name LIKE '" + userId + "/%';\n"));
  const byType = {};
  for (const type of ['income', 'expense', 'transfer', 'savings_contribution', 'receivable_outflow', 'receivable_repayment']) {
    const { count, error } = await admin.from('transactions').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('type', type);
    if (error) throw new Error(error.message);
    byType[type] = count ?? 0;
  }

  console.log('\n=== SEED DEMO COMPLETADO ===');
  console.log(JSON.stringify({
    demo_user: { email: DEMO_EMAIL, password: DEMO_PASSWORD, id: userId },
    counts: { ...counts, storage_objects: storageObjects, transactions_by_type: byType },
    checks: {
      goal_target: 3200000,
      goal_saved: 2500000,
      saldo_esperado_meta: '78.1%',
      isolation: 'solo Supabase local',
    },
  }, null, 2));
}

main().catch((error) => {
  console.error('\nSEED FALLIDO:', error.message);
  process.exitCode = 1;
});
