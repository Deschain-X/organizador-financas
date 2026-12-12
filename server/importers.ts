import crypto from 'node:crypto';
import { categorize } from '../shared/categorize';
import type { Transaction } from '../shared/types';

// Plano B: importar extrato à mão quando a conexão automática não trouxer algo.

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if ((c === ',' || c === ';') && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const toIso = (d: string) => {
  const br = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : d.slice(0, 10);
};

const toNumber = (v: string) => {
  const s = v.replace(/[R$\s]/g, '');
  // "1.234,56" (BR) ou "1234.56"
  return Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
};

const hashId = (accountId: string, ...parts: (string | number)[]) =>
  'import:' + crypto.createHash('sha1').update([accountId, ...parts].join('|')).digest('hex').slice(0, 16);

const mk = (accountId: string, date: string, description: string, amount: number, extId?: string, isCard = false): Transaction => ({
  id: extId ? `import:${accountId}:${extId}` : hashId(accountId, date, description, amount),
  accountId,
  date,
  description,
  amount,
  category: categorize(description, amount, null, isCard),
  source: 'import',
});

/**
 * Detecta o formato e devolve as transações.
 * - Nubank conta:  Data,Valor,Identificador,Descrição   (valor com sinal)
 * - Nubank cartão: date,title,amount                    (positivo = compra)
 * - Genérico:      data;descrição;valor                 (valor com sinal)
 * - OFX (BB, Caixa, Nubank, XP)
 */
export function parseStatement(content: string, accountId: string): Transaction[] {
  const text = content.replace(/^﻿/, '');
  if (/<OFX>|OFXHEADER/i.test(text)) return parseOfx(text, accountId);

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const rows = lines.slice(1).map(parseCsvLine);

  if (header[0] === 'date' && header.includes('title') && header.includes('amount')) {
    const [di, ti, ai] = ['date', 'title', 'amount'].map((k) => header.indexOf(k));
    return rows.map((r) => mk(accountId, toIso(r[di]), r[ti], -toNumber(r[ai]), undefined, true));
  }
  if (header[0] === 'data' && header.includes('valor')) {
    const vi = header.indexOf('valor');
    const ii = header.indexOf('identificador');
    const de = header.findIndex((h) => h.startsWith('descri'));
    return rows.map((r) => mk(accountId, toIso(r[0]), r[de], toNumber(r[vi]), ii >= 0 ? r[ii] : undefined));
  }
  // Genérico: a primeira coluna com data, a última numérica é o valor, a mais longa é a descrição.
  return rows
    .filter((r) => /^\d{2}\/\d{2}\/\d{4}$|^\d{4}-\d{2}-\d{2}/.test(r[0]))
    .map((r) => {
      const amount = toNumber(r[r.length - 1]);
      const description = r.slice(1, -1).sort((a, b) => b.length - a.length)[0] ?? '';
      return mk(accountId, toIso(r[0]), description, amount);
    })
    .filter((t) => Number.isFinite(t.amount));
}

function parseOfx(text: string, accountId: string): Transaction[] {
  const out: Transaction[] = [];
  const tag = (block: string, name: string) => block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? '';
  for (const m of text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const b = m[1];
    const d = tag(b, 'DTPOSTED');
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const amount = toNumber(tag(b, 'TRNAMT'));
    const description = tag(b, 'MEMO') || tag(b, 'NAME');
    out.push(mk(accountId, date, description, amount, tag(b, 'FITID') || undefined));
  }
  return out;
}
