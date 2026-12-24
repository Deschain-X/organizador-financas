import type { AssetClass, Category } from './types';

export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Regras por palavra-chave na descrição. A primeira que casar vence.
const KEYWORD_RULES: [RegExp, Category][] = [
  [/pagamento (de )?fatura|pgto fatura|pagamento recebido/, 'Pagamento de fatura'],
  // Postos que o banco classifica como contas; conselho de medicina é despesa profissional.
  [/abastecedora|\bfauri\b|auto ?posto/, 'Carro'],
  [/cremers|conselho regional|\bcrm\b/, 'Consultório'],
  [/aplicacao|resgate|tesouro direto|\bcdb\b|\blci\b|\blca\b|\bdeb\b|debenture|\bcri\b|\bcra\b|\bntn|\blft\b|\bltn\b|cessao de cotas|cotas? de fundo|securitizadora|feeder|compra de titulo|corretora|xp invest|rico invest/, 'Investimentos'],
  [/salario|proventos|folha de pag|pro labore|rendimento|dividend/, 'Salário e renda'],
  [/financiamento|habitacional|aluguel|condominio|iptu/, 'Moradia'],
  // Antes das contas da casa: "Claro Parking" é estacionamento, não a operadora; Audible é assinatura.
  [/parking|estacionamento/, 'Carro'],
  [/audible|kindle unlimited|headspace|waking up/, 'Assinaturas'],
  [/energia|\blight\b|enel|cemig|copel|ceee|\brge\b|equatorial|cpfl|sabesp|corsan|dmae|agua|vivo|claro|\btim\b|oi fibra|internet|net servicos|gas natural|comgas/, 'Contas da casa'],
  [/netflix|spotify|disney|hbo|max\.com|prime video|amazon prime|youtube premium|apple\.com|icloud|google one|deezer|globoplay|paramount|chatgpt|openai|claude|anthropic|microsoft|adobe/, 'Assinaturas'],
  // Esporte: academia, aulas de tênis (JIM.COM, semestre parcelado no cartão) e lojas de artigos esportivos.
  [/\b040 ?assess|smart ?fit|academia|gympass|wellhub|bluefit|jim\.com|\btenis\b|beach tennis|centauro|decathlon|crossfit|pilates|natacao|quadra|corrida|maratona|ticket ?sports|ativo\.com|esportes?\b|sports? club|\bprofit porto|minhas inscricoes|strava|garmin|asics|mizuno|olympikus/, 'Esporte'],
  [/ifood|rappi|ze delivery|restaurante|lanchonete|padaria|burger|mcdonald|pizza|\bbar\b|cafe|starbucks/, 'Restaurantes e delivery'],
  [/\bgrowth\b|clean ?whey|supermercado|mercado(?! ?(livre|pago))|zaffari|carrefour|assai|atacadao|pao de acucar|hortifruti|bourbon/, 'Mercado'],
  // Carro: combustível, oficina (Mello, Wagner, Turbo), estacionamento, pedágio, IPVA. Uber, táxi e metrô ficam em Transporte.
  [/onix ?distrib|sigapay|via ?costeira|via ?sul|\bestac\b|shop moinhos|franquia|\bmello mechanic|\bmello\b(?! esportes)|\bwagner\b|\bturbo\b|posto|combustivel|shell|ipiranga|petrobras|estacionamento|sem parar|veloe|conectcar|pedagio|ipva|licenciamento|detran|oficina|auto ?pecas|pneu/, 'Carro'],
  [/uber|99app|99 pop|99\*|cabify|taxi|metro|trensurb/, 'Transporte'],
  [/farmacia|drogaria|panvel|raia|drogasil|pague menos|unimed|hospital|clinica|laborat|medic|odonto|dentist|psicolog/, 'Saúde'],
  [/escola|faculdade|universidade|curso|udemy|alura|livraria/, 'Educação'],
  [/cinescape|battle\W?net|blizzard|\briot\b|cinema|ingresso|sympla|show|teatro|steam|playstation|xbox|nintendo/, 'Lazer'],
  [/latam|gol linhas|azul linhas|hotel|airbnb|booking|decolar|123milhas/, 'Viagem'],
  [/tarifa|anuidade|juros|\biof\b|multa|encargo|cesta de servicos|mensalidade pacote/, 'Tarifas e juros'],
  [/darf|imposto|receita federal/, 'Impostos'],
  [/mercado ?pago|amazon|mercado ?livre|mercadolivre|shopee|aliexpress|magalu|magazine|americanas|renner|riachuelo|c&a|zara|shein|leroy/, 'Compras'],
  // Seguro do carro (no cartão Nubank aparece só como "bradesco").
  [/bradesco|seguro auto|porto seguro|azul seguros|tokio marine|seguro (do )?carro/, 'Carro'],
  [/\bpix\b|transferencia|\bted\b|\bdoc\b|transf/, 'Transferências'],
];

// Juros, cupons e rendimentos pagos por títulos e fundos são renda (o principal continua aplicado).
// Amortização, resgate e vencimento devolvem o próprio dinheiro aplicado: continuam como Investimentos.
export const INVESTMENT_INCOME = /pgto juros|pagamento de juros|juros (de )?(deb|cri|cra)|cupom|rendimento|dividend|\bjcp\b|juros sobre capital/;

// Categorias do Pluggy (em inglês) para as nossas.
const PLUGGY_RULES: [RegExp, Category][] = [
  [/credit card payment/, 'Pagamento de fatura'],
  [/investment|fixed income|stocks|pension/, 'Investimentos'],
  [/salary|income|retirement|government aid|non-recurring income|interests received|dividends/, 'Salário e renda'],
  [/rent|housing|mortgage|condominium|home financing/, 'Moradia'],
  [/electricity|water|utilities|gas|telecommunication|internet|mobile|landline|tv/, 'Contas da casa'],
  [/gym|sports/, 'Esporte'],
  [/streaming|digital services|software|subscription/, 'Assinaturas'],
  [/eating out|food delivery|restaurant/, 'Restaurantes e delivery'],
  [/groceries|supermarket/, 'Mercado'],
  [/gas station|parking|tolls|automotive|vehicle/, 'Carro'],
  [/transport|taxi|ride/, 'Transporte'],
  [/health|pharmacy|hospital|dentist|optometry|wellness/, 'Saúde'],
  [/education|school|university|courses|books/, 'Educação'],
  [/leisure|entertainment|tickets|games|culture/, 'Lazer'],
  [/travel|accommodation|airport|airlines|tourism/, 'Viagem'],
  [/bank fees|interests charged|late payment|account fees|credit card fees/, 'Tarifas e juros'],
  [/taxes|tax on|income taxes|vehicle tax/, 'Impostos'],
  [/shopping|clothing|electronics|houseware|bookstore|pet/, 'Compras'],
  [/transfer|same person|pix|ted|doc/, 'Transferências'],
];

// Estorno, reembolso ou crédito no cartão: devolve um gasto, então abate a categoria do gasto original.
const REFUND = /estorno|estornad|reembolso|devolucao|cancelamento|cancelad|chargeback|ajuste a credito|credito de anuidade|anuidade diferenciada|isencao|cashback|credito promocional/;

/**
 * @param isCard true para lançamentos de cartão de crédito: ali, toda entrada que não é pagamento
 *   da fatura é estorno/crédito e abate gasto, nunca é renda.
 */
export function categorize(description: string, amount: number, providerCategory?: string | null, isCard = false): Category {
  const desc = normalize(description);
  if (amount > 0 && INVESTMENT_INCOME.test(desc) && !isCard) return 'Salário e renda';
  const refund = amount > 0 && (isCard || REFUND.test(desc));
  // Clube (Grêmio Náutico União): título e mensalidade são Esporte; consumo no cartão é bar/restaurante.
  if (/gremio nautico|nautico uniao/.test(desc)) return fixDirection(isCard ? 'Restaurantes e delivery' : 'Esporte', amount, refund);
  for (const [re, cat] of KEYWORD_RULES) if (re.test(desc)) return fixDirection(cat, amount, refund);
  if (providerCategory) {
    const pc = normalize(providerCategory);
    for (const [re, cat] of PLUGGY_RULES) if (re.test(pc)) return fixDirection(cat, amount, refund);
  }
  if (refund) return 'Outros gastos';
  return amount > 0 ? 'Salário e renda' : 'Outros gastos';
}

// Entrada de dinheiro: estorno fica na categoria do gasto (com valor positivo, abatendo); o resto é renda.
function fixDirection(cat: Category, amount: number, refund = false): Category {
  if (refund) return cat === 'Salário e renda' ? 'Outros gastos' : cat;
  if (amount > 0 && cat !== 'Transferências' && cat !== 'Investimentos' && cat !== 'Pagamento de fatura') {
    return 'Salário e renda';
  }
  return cat;
}

/** Classe de ativo a partir do tipo/subtipo do Pluggy (Open Finance). */
export function assetClassFromPluggy(type: string, subtype: string | null, name = ''): AssetClass {
  const n = normalize(name);
  if (/exterior|global|usd|dolar|bdr|ivvb|s&p/.test(n) || subtype === 'BDR' || subtype === 'OFFSHORE_FUND') return 'Exterior';
  switch (subtype) {
    case 'TREASURY':
      return 'Tesouro Direto';
    case 'REAL_ESTATE_FUND':
      return 'FIIs';
    case 'STOCK':
    case 'STOCK_FUND':
    case 'OPTION':
    case 'DERIVATIVES':
      return 'Ações';
    case 'ETF':
    case 'ETF_FUND':
      return 'Ações';
    case 'RETIREMENT':
      return 'Previdência';
  }
  switch (type) {
    case 'FIXED_INCOME':
      return 'Renda fixa';
    case 'EQUITY':
    case 'ETF':
      return 'Ações';
    case 'MUTUAL_FUND':
      return 'Fundos';
    case 'SECURITY':
      return 'Previdência';
    case 'COE':
      return 'Outros';
  }
  return 'Outros';
}

/** Classe pelo ticker (para cadastro manual): final 11 em geral é FII ou ETF. */
export function assetClassFromTicker(code: string): AssetClass {
  const c = code.toUpperCase();
  if (/^(BOVA|IVVB|SMAL|HASH|DIVO|BOVV|XINA|NASD|SPXI)11$/.test(c)) return c.startsWith('IVVB') || c.startsWith('NASD') || c.startsWith('SPXI') || c.startsWith('XINA') ? 'Exterior' : 'Ações';
  if (/^[A-Z]{4}3[2-5]$/.test(c)) return 'Exterior'; // BDRs
  if (/^[A-Z]{4}11$/.test(c)) return 'FIIs';
  if (/^[A-Z]{4}\d{1,2}$/.test(c)) return 'Ações';
  return 'Outros';
}
