// Tipo de cada aplicação dentro da classe: renda fixa (bancários com FGC, CRI, CRA, debêntures...), fundos por estratégia,
// exterior pelo que é cada coisa. Entra na base única (Position.subclass) e a Carteira agrupa por ele.
import type { Investment } from './types';
import { FGC_ELIGIBLE } from './report';

const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Ordem de exibição dentro de cada classe. */
export const SUBCLASS_ORDER = [
  'Bancários com FGC', 'Debêntures', 'CRI', 'CRA', 'Crédito privado (outros)', 'Crowdfunding imobiliário',
  'Crédito privado', 'Multimercado', 'Imobiliário (FII)', 'Direitos creditórios (FIDC)', 'Participações (FIP)', 'Ações', 'Outros fundos',
  'Fundos no exterior', 'Bonds', 'ETFs', 'Ações no exterior', 'Caixa em dólar',
];

export function subclassOf(i: Investment): string | null {
  const name = n(`${i.name} ${i.code ?? ''}`);
  if (i.currency === 'USD' || i.assetClass === 'Exterior') {
    if (/caixa|cash/.test(name) && !i.dueDate) return 'Caixa em dólar';
    if (i.dueDate) return 'Bonds';
    if (/\b(gld|ivv|voo|spy|qqq|vt|vti|bnd|iau|etf)\b/.test(name)) return 'ETFs';
    if (i.code && /^[a-z.\-]{1,6}$/i.test(i.code) && !/^0p/i.test(i.code)) return 'Ações no exterior';
    return 'Fundos no exterior';
  }
  if (i.assetClass === 'Renda fixa') {
    if (i.institution === 'Inco' || /\binco\b/.test(name)) return 'Crowdfunding imobiliário';
    if (FGC_ELIGIBLE.test(i.name)) return 'Bancários com FGC';
    if (/\bcri\b/.test(name)) return 'CRI';
    if (/\bcra\b/.test(name)) return 'CRA';
    if (/\bdeb|debenture|[a-z]{4}1\d\b/.test(name)) return 'Debêntures';
    return 'Crédito privado (outros)';
  }
  if (i.assetClass === 'Fundos' || i.assetClass === 'FIIs') {
    if (/\bfii\b|imobiliari|galp/.test(name)) return 'Imobiliário (FII)';
    if (/\bfip\b|participac|az.?axs/.test(name)) return 'Participações (FIP)';
    if (/fidc|direitos credit|recovery/.test(name)) return 'Direitos creditórios (FIDC)';
    if (/\bcp\b|credito privado|fuji|\bfif\b.*rf|renda fixa/.test(name)) return 'Crédito privado';
    if (/multimercado|\bfim\b|macro|kapitalo/.test(name)) return 'Multimercado';
    if (/acoes|\bfia\b/.test(name)) return 'Ações';
    return 'Outros fundos';
  }
  return null;
}

export const INDEXER_ORDER = ['Pós-fixado (CDI)', 'Inflação (IPCA+)', 'Prefixado', 'Indexador não informado'];

/** Indexador da renda fixa e do Tesouro: atrelado ao CDI/Selic, à inflação (IPCA+, IGP-M) ou prefixado (só taxa fixa). */
export function indexerOf(i: Investment): string | null {
  if (i.assetClass !== 'Renda fixa' && i.assetClass !== 'Tesouro Direto') return null;
  const t = (i.rateType ?? '').toUpperCase();
  const name = n(i.name);
  if (t === 'CDI' || t === 'SELIC' || /\bcdi\b|selic|\blft\b/.test(name)) return 'Pós-fixado (CDI)';
  if (t.includes('IPCA') || t.includes('IGP') || t.includes('INPC') || /ipca|ntn-?b|igp/.test(name)) return 'Inflação (IPCA+)';
  if (t.startsWith('PRE') || t === 'LTN' || (!t && i.fixedRate != null) || /prefixad|\bpre\b|\bltn\b|ntn-?f/.test(name)) return 'Prefixado';
  return 'Indexador não informado';
}
