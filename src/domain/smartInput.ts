/** Entrada inteligente: "28k almuerzo qr #oficina" -> { amount: 28000, ... }. */
import type { Account, AccountKind, Category } from './types.ts';

export interface ParsedSmartEntry {
  raw: string;
  amount: number | null;
  note: string;
  tags: string[];
  accountId: string | null;
  accountKind: AccountKind | null;
  categoryId: string | null;
  categoryName: string | null;
  type: 'expense' | 'income';
}

/** minúsculas + sin acentos; NO colapsa espacios (preserva longitud e índices). */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** token de monto: miles con punto, decimal con coma o punto, sufijo mil/k/m. */
const AMOUNT_RE =
  /(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?|\d+)\s*(mil|[kKmM])?/;

const WALLET_KEYWORDS: { kind: AccountKind; words: string[] }[] = [
  { kind: 'bank_qr', words: ['qr', 'banco', 'transf', 'transferencia', 'bancario', 'debito', 'cuenta'] },
  { kind: 'cash', words: ['efectivo', 'cash'] },
  { kind: 'savings', words: ['alcancia', 'alcancía'] },
];

const TAG_RE = /#([\p{L}\p{N}_-]+)/gu;

function parseAmountCore(numPart: string, suffix: string | null): number | null {
  let s = numPart.trim();
  if (s === '') return null;
  // quita separadores de miles si patrón exacto \d{1,3}(\.\d{3})+
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.'); // coma decimal -> punto
  let n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return null;
  if (suffix) {
    const k = suffix.toLowerCase();
    if (k === 'k' || k === 'mil') n *= 1000;
    else if (k === 'm') n *= 1_000_000;
  }
  return Math.round(n);
}

function findWallet(haystackShadow: string, raw: string): { kind: AccountKind; match: string; index: number } | null {
  for (const { kind, words } of WALLET_KEYWORDS) {
    for (const w of words) {
      const normW = normalizeText(w);
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(normW)})(?=$|[^\\p{L}\\p{N}])`, 'u');
      const m = re.exec(haystackShadow);
      if (m && m.index !== undefined) {
        const lead = m[1] ?? '';
        const word = m[2] ?? normW;
        const start = m.index + lead.length;
        return { kind, match: raw.slice(start, start + word.length), index: start };
      }
    }
  }
  return null;
}

/** elimina 'len' chars en 'index' de 'original', con índices de la versión normalizada (misma longitud). */
function removeAtNormalizedIndex(original: string, index: number, len: number): string {
  return original.slice(0, index) + ' ' + original.slice(index + len);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseSmartEntry(raw: string, categories: Category[], accounts: Account[]): ParsedSmartEntry {
  const original = raw ?? '';
  let working = original;

  // 1) tags #x en minúsculas
  const tags: string[] = [];
  working = working.replace(TAG_RE, (_full, tag: string) => {
    const t = tag.toLowerCase();
    if (!tags.includes(t)) tags.push(t);
    return ' ';
  });

  // 2) monto (primero)
  let amount: number | null = null;
  const amountMatch = AMOUNT_RE.exec(working);
  if (amountMatch) {
    amount = parseAmountCore(amountMatch[1] ?? '', amountMatch[2] ?? null);
    working = working.slice(0, amountMatch.index) + ' ' + working.slice(amountMatch.index + amountMatch[0].length);
  }

  // 3) billetera
  let accountKind: AccountKind | null = null;
  const shadow1 = normalizeText(working);
  const wallet = findWallet(shadow1, working);
  if (wallet) {
    accountKind = wallet.kind;
    working = working.slice(0, wallet.index) + ' ' + working.slice(wallet.index + wallet.match.length);
  }

  // 4) categoría sin acentos (empareja la más larga)
  let categoryId: string | null = null;
  let categoryName: string | null = null;
  let type: 'expense' | 'income' = 'expense';
  const shadow2 = normalizeText(working);
  const usable = categories.filter((c) => !c.is_archived);
  const sorted = [...usable].sort((a, b) => b.name.length - a.name.length);
  for (const cat of sorted) {
    const normName = normalizeText(cat.name).trim();
    if (normName === '') continue;
    // empareja nombre completo O cualquier palabra de la categoría, sin acentos
    let matchToken: string | null = null;
    if (shadow2.indexOf(normName) !== -1) matchToken = normName;
    else {
      const words = normName.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
      for (const w of words) {
        const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(w)})(?=$|[^\\p{L}\\p{N}])`, 'u');
        if (re.test(shadow2)) { matchToken = w; break; }
      }
    }
    if (matchToken) {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(matchToken)})(?=$|[^\\p{L}\\p{N}])`, 'u');
      const m = re.exec(shadow2);
      categoryId = cat.id;
      categoryName = cat.name;
      type = cat.kind === 'income' ? 'income' : 'expense';
      if (m && m.index !== undefined) {
        const lead = m[1] ?? '';
        const start = m.index + lead.length;
        // el matchToken viene de 'shadow2'; localizar en 'working' por índice equivalente
        working = removeAtNormalizedIndex(working, start, matchToken.length);
      }
      break;
    }
  }

  // 5) resto como nota
  const note = working.replace(/\s+/g, ' ').trim();

  // 6) emparejar billetera concreta
  let accountId: string | null = null;
  const activeAccounts = accounts.filter((a) => !a.is_archived);
  if (accountKind) {
    const byKind = activeAccounts.find((a) => a.kind === accountKind);
    accountId = byKind ? byKind.id : null;
  }
  if (!accountId) {
    const shadowNote = normalizeText(note);
    const byName = activeAccounts.find((a) => shadowNote.includes(normalizeText(a.name)));
    accountId = byName ? byName.id : null;
  }

  return { raw: original, amount, note, tags, accountId, accountKind, categoryId, categoryName, type };
}
