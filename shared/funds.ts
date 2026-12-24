// Fichas dos fundos da carteira: o que cada um é e uma rentabilidade possível (estimativa, não promessa).
// Fontes: lâminas e páginas públicas dos fundos (dez/2026). Taxas em % ao ano, na moeda do fundo.
import type { Investment } from './types';

export interface FundProfile {
  match: RegExp;
  /** O que o fundo faz, em uma ou duas frases. */
  description: string;
  /** Rentabilidade possível por ano (%), usada nas projeções. */
  expectedRate: number;
  /** Como chegamos nessa taxa. */
  basis: string;
  risk: 'baixo' | 'médio' | 'alto';
  liquidity: string;
}

export const FUND_PROFILES: FundProfile[] = [
  {
    match: /arx fuji|52\.?286\.?231/i,
    description: 'Renda fixa de crédito privado da ARX, quase toda em títulos de bancos. Busca render um pouco acima do CDI.',
    expectedRate: 14.5,
    basis: '≈ CDI + 0,5% (rendeu 14,1% em 12 meses)',
    risk: 'baixo',
    liquidity: 'resgate em 1 dia útil',
  },
  {
    match: /bgr galp|62\.?883\.?138/i,
    description: 'Fundo imobiliário da BGR que compra galpões logísticos e paga aluguel todo mês, isento de IR.',
    expectedRate: 12,
    basis: 'rendimento mensal de galpões (~11% a.a. isento) + correção dos aluguéis',
    risk: 'médio',
    liquidity: 'sem resgate; só vendendo a cota no balcão da B3 (prazo de 5 anos)',
  },
  {
    match: /kapitalo|33\.?520\.?968/i,
    description: 'Multimercado macro da Kapitalo: aposta em juros, câmbio, bolsa e commodities no Brasil e no exterior.',
    expectedRate: 13,
    basis: 'perto do CDI no longo prazo (36 meses: ~11,8% a.a.); oscila bastante',
    risk: 'alto',
    liquidity: 'resgate em ~31 dias',
  },
  {
    match: /az.?axs|61\.?258\.?419/i,
    description: 'Fundo de infraestrutura (FIP-IE) da AZ Quest com a AXS Energia, em usinas solares de geração distribuída. Sua cota é da subclasse sênior, que recebe primeiro.',
    expectedRate: 14,
    basis: 'estimativa de IPCA + 9% para a cota sênior, isento de IR (a lâmina não traz a taxa)',
    risk: 'médio',
    liquidity: 'sem resgate até o fim do fundo (~6 anos)',
  },
  {
    match: /recovery|67\.?258\.?207/i,
    description: 'Fundo criado pela XP para receber o que sobrou das debêntures do GPA (Pão de Açúcar) na recuperação extrajudicial. Vale o que for recuperado.',
    expectedRate: 0,
    basis: 'sem rentabilidade prevista: depende do que o GPA pagar',
    risk: 'alto',
    liquidity: 'sem resgate; recebe conforme o GPA pagar',
  },
  {
    match: /global high yield/i,
    description: 'JP Morgan: títulos de dívida de empresas de alto rendimento (high yield), quase todas americanas, em dólar.',
    expectedRate: 7,
    basis: 'taxa da carteira de 8,1% em dólar menos 1,15% de custos',
    risk: 'médio',
    liquidity: 'resgate diário',
  },
  {
    match: /wellington.*europ/i,
    description: 'Wellington: ações de empresas europeias com lucro crescendo acima da média, sem proteção cambial.',
    expectedRate: 8,
    basis: 'média de longo prazo de ações europeias em dólar (10 anos do fundo: 11,3% a.a.)',
    risk: 'alto',
    liquidity: 'resgate diário',
  },
  {
    match: /^gld\b|spdr gold/i,
    description: 'ETF de ouro (SPDR Gold): acompanha o preço do ouro em dólar. Não paga rendimento.',
    expectedRate: 5,
    basis: 'valorização média de longo prazo do ouro',
    risk: 'médio',
    liquidity: 'diária (bolsa americana)',
  },
];

export function fundProfile(i: Pick<Investment, 'name'> & { code?: string | null }): FundProfile | null {
  const text = `${i.name} ${i.code ?? ''}`;
  return FUND_PROFILES.find((p) => p.match.test(text) || p.match.test(i.code ?? '')) ?? null;
}
