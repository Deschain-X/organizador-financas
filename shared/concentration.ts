// Quanto da carteira depende de cada devedor e de cada setor. Nos CRI e CRA conta o devedor do lastro, não a securitizadora.
import type { Model, Position } from './model';
import type { CreditView } from './credit-score';
import { issuerProfile } from './asset-reports';
import { issuerName } from './maturities';

const SECTOR: [string, string[]][] = [
  ['Bancos', ['c6', 'digimais', 'pine', 'picpay', 'agibank', 'fibra', 'bradesco', 'bb', 'xp', 'btg', 'nubank', 'nu', 'abc', 'santander', 'bmg', 'original', 'inter', 'bv', 'daycoval', 'rodobens', 'bib', 'itau', 'xp-inc']],
  ['Fundos de crédito', ['arx-fuji']],
  ['Aluguel de veículos', ['localiza', 'movida', 'vamos']],
  ['Energia elétrica', ['coelba', 'celpe', 'neoenergia', 'az-axs']],
  ['Concessões e saneamento', ['via-brasil', 'aegea']],
  ['Petróleo', ['brava']],
  ['Agro e alimentos', ['fs', 'mbrf', 'minerva', 'seara', 'caramuru', 'cerradao', 'cocal', 'olfar', 'lar', 'agroinsumos', 'eco-sec']],
  ['Imobiliário', ['patrimar', 'mrv', 'arena-mrv', 'ideale', 'five-senses', 'upper-west', 'liv', 'simples-sec', 'inco', 'bgr', 'travessia']],
  ['Varejo e turismo', ['cvc', 'recovery-gpa', 'natura']],
  ['Educação e saúde', ['anima', 'rede-dor']],
  ['Indústria', ['dow', 'klabin', 'tupy']],
  ['Governo', ['tesouro']],
  ['Bolsa e fundos no exterior', ['jpm-ghy', 'wellington', 'gld']],
];
const SECTOR_OF = new Map(SECTOR.flatMap(([s, ids]) => ids.map((id) => [id, s] as [string, string])));

export function debtorOf(p: Position): { id: string; name: string; sector: string } {
  const c = p.credit && p.credit.value !== null ? (p.credit as CreditView) : null;
  const prof = issuerProfile(p.inv);
  if (c) return { id: c.issuerId, name: c.issuerName, sector: SECTOR_OF.get(c.issuerId) ?? (p.inv.assetClass === 'Fundos' ? 'Fundos de crédito' : c.kind === 'banco' ? 'Bancos' : c.kind === 'soberano' ? 'Governo' : 'Outros setores') };
  // Sem devedor identificado: não dá para somar com ninguém, então fica pelo nome do próprio papel.
  if (p.credit) return { id: `?${p.id}`, name: p.inv.name, sector: /^\s*(cdb|rdb|lci|lca|lc)\b/i.test(p.inv.name) ? 'Bancos' : 'Devedor não identificado' };
  if (prof) return { id: prof.id, name: prof.issuer, sector: SECTOR_OF.get(prof.id) ?? 'Outros setores' };
  const i = p.inv;
  const sector = i.currency === 'USD' || i.assetClass === 'Exterior' ? 'Bolsa e fundos no exterior' : i.assetClass === 'Ações' ? 'Bolsa brasileira' : i.assetClass === 'FIIs' ? 'Imobiliário' : i.assetClass === 'Fundos' ? 'Fundos diversos' : 'Outros setores';
  return { id: `n:${issuerName(i).toLowerCase()}`, name: i.code ?? issuerName(i), sector };
}

export interface ShareRow { key: string; name: string; sector?: string; value: number; pct: number; count: number; items: string[] }

export function concentration(model: Model): { debtors: ShareRow[]; sectors: ShareRow[]; top5: number } {
  const total = model.positions.reduce((s, p) => s + p.value, 0);
  const debtors = new Map<string, ShareRow>();
  const sectors = new Map<string, ShareRow>();
  const put = (map: Map<string, ShareRow>, key: string, name: string, p: Position, sector?: string) => {
    const r = map.get(key) ?? { key, name, sector, value: 0, pct: 0, count: 0, items: [] };
    r.value += p.value;
    r.count += 1;
    r.items.push(p.inv.code ?? p.inv.name);
    map.set(key, r);
  };
  for (const p of model.positions) {
    if (p.value <= 0) continue;
    const d = debtorOf(p);
    put(debtors, d.id, d.name, p, d.sector);
    put(sectors, d.sector, d.sector, p);
  }
  const done = (m: Map<string, ShareRow>) => [...m.values()].map((r) => ({ ...r, pct: total > 0 ? (r.value / total) * 100 : 0 })).sort((a, b) => b.value - a.value);
  const list = done(debtors);
  return { debtors: list, sectors: done(sectors), top5: list.slice(0, 5).reduce((s, r) => s + r.pct, 0) };
}
