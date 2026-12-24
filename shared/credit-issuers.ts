// Tabela de emissores/devedores de crédito privado da carteira, pesquisada em fontes públicas em 16/12/2026.
// Cada linha traz os ratings (agência, escala, data), a taxa que o mercado cobra hoje (ANBIMA, ref. 15/12/2026),
// fatos que pesam no risco e as fontes. O cálculo do score fica em credit-score.ts; aqui só dados.
// Nos CRI/CRA o risco é do DEVEDOR do lastro, não da securitizadora: os códigos de cada papel apontam para o devedor.
// Referências usadas para o spread: Tesouro IPCA+ 2029-2032 ≈ 7,4%, longos ≈ 7,2%; prefixado 2029-30 ≈ 13,9%,
// 2032-33 ≈ 14,4% (Tesouro Direto, 11-14/12/2026); Selic 13,75% (Copom, 09/12/2026).
// Informação, não recomendação de compra ou venda.

export const CREDIT_RESEARCH_DATE = '2026-12-16';

export interface AgencyRating {
  agency: 'S&P' | 'Fitch' | "Moody's" | "Moody's Local";
  scale: 'nacional' | 'global';
  rating: string; // como a agência escreve: brAA-, AA(bra), AA-.br, Ba1, BB+
  outlook?: string; // estável, positiva, negativa, observação negativa
  date: string; // AAAA-MM-DD ou AAAA-MM
}

export interface MarketSignal {
  code: string;
  /** indicativa: taxa ANBIMA de hoje no mercado secundário; emissão: taxa na emissão (sinal mais fraco). */
  kind: 'indicativa' | 'emissão';
  basis: 'ipca' | 'pre' | 'cdi_plus' | 'cdi_pct';
  rate: number;
  /** Diferença sobre o título público de prazo parecido (ou sobre o CDI), em pontos percentuais. */
  spread: number;
  date: string;
  source: string;
}

export interface CreditIssuer {
  id: string;
  name: string;
  kind: 'banco' | 'empresa' | 'fundo' | 'soberano' | 'plataforma';
  /** Testado contra o nome normalizado (MAIÚSCULAS, sem acento nem pontuação). */
  match?: RegExp;
  cnpj?: string[];
  /** Códigos dos papéis (CRI/CRA/debênture) cujo devedor é este. */
  codes?: string[];
  ratings: AgencyRating[];
  market?: MarketSignal[];
  /** Sem rating público: degrau estimado na escala nacional e o porquê. */
  shadow?: { notch: string; reason: string };
  /** Fato grave que fixa uma chance mínima de calote (recuperação, atraso, Basileia abaixo do mínimo). */
  floorPd?: { pd: number; reason: string };
  flags: string[];
  sources: { title: string; url: string }[];
  asOf: string;
  confidence: 'alta' | 'média' | 'baixa';
}

const D = CREDIT_RESEARCH_DATE;
const ANB = 'ANBIMA';
const anbimaCri = (c: string) => ({ title: `ANBIMA Data: ${c}`, url: `https://data.anbima.com.br/certificado-de-recebiveis/${c}/caracteristicas` });
const anbimaDeb = (c: string) => ({ title: `ANBIMA Data: ${c}`, url: `https://data.anbima.com.br/debentures/${c}/caracteristicas` });

/** CRI/CRA cujo devedor não apareceu em fonte pública aberta: ficam sem score até identificar. */
export const UNRESOLVED_CODES: Record<string, string> = {
  '21K0914380': 'CRI da True (1ª emissão, série 462): devedor não aparece em fonte pública aberta. Confira o termo de securitização na corretora.',
  '22K1418733': 'CRI da True (81ª emissão): devedor não aparece em fonte pública aberta. Confira o termo de securitização na corretora.',
  '24E1462380': 'CRI da Travessia (40ª emissão, 2ª série): o prospecto diz que os devedores são associações; não foi possível confirmar quais.',
  VERTL6: 'Debênture da Vert Securitizadora (DI + 1,75%, R$ 1,1 bi, sem garantia): o lastro não aparece em fonte pública aberta.',
};

export const CREDIT_ISSUERS: CreditIssuer[] = [
  // ---------------- Soberano ----------------
  {
    id: 'tesouro', name: 'Tesouro Nacional', kind: 'soberano', match: /TESOURO|\bNTN ?[BF]\b|\bLTN\b|\bLFT\b/,
    ratings: [{ agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'estável', date: '2025-06' }],
    flags: ['Referência sem risco de crédito para quem investe em reais'], asOf: D, confidence: 'alta',
    sources: [{ title: 'Tesouro Nacional: rating soberano', url: 'https://www.gov.br/tesouronacional/en/federal-public-debt/about-federal-public-debt/sovereign-rating' }],
  },
  // ---------------- Bancos ----------------
  {
    id: 'c6', name: 'Banco C6', kind: 'banco', match: /\bC6\b/, cnpj: ['31872495000172'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAA-', outlook: 'estável', date: '2026-01-15' },
      { agency: 'Fitch', scale: 'nacional', rating: 'A+(bra)', date: '2026-02' },
    ],
    flags: ['S&P subiu a nota três vezes em 2025 citando melhora de rentabilidade', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [
      { title: 'S&P Brasil: Banco C6 S.A.', url: 'https://brazil.ratings.spglobal.com/ratings/pt/regulatory/org-details/sectorCode/FI/entityId/1000096' },
      { title: 'C6 Bank: o que é rating (cita Fitch A+(bra))', url: 'https://www.c6bank.com.br/blog/o-que-e-rating' },
    ],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'digimais', name: 'Banco Digimais', kind: 'banco', match: /DIGIMAIS/, cnpj: ['92874270000140'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'CCC(bra)', outlook: 'retirado', date: '2026-06-22' }],
    floorPd: { pd: 0.2612, reason: 'Basileia abaixo do mínimo e prejuízo de R$ 581 mi no 1º semestre de 2026' },
    flags: [
      'Prejuízo de R$ 581,4 mi no 1º semestre de 2026 (IF.data do Banco Central)',
      'Índice de Basileia abaixo do mínimo regulatório em jun/2026; aporte de R$ 1,7 bi do controlador depende de aprovação do BC',
      'Fitch rebaixou para CCC(bra) e depois retirou os ratings (jun/2026); Operação Miragem da PF (23/06/2026)',
      'Venda ao BTG assinada em abr/2026, pendente de BC e Cade',
      'FGC: até R$ 250 mil por CPF neste banco',
    ],
    sources: [
      { title: 'Jornal Grande Bahia: prejuízo e Basileia negativa (set/2026)', url: 'https://jornalgrandebahia.com.br/2026/09/banco-digimais-de-edir-macedo-tem-prejuizo-de-r-5814-milhoes-basileia-negativa-e-venda-ao-btg-segue-indefinida/' },
      { title: 'EBC: aporte de R$ 1,7 bi', url: 'https://www.ebc.com/pt/forex/banco-digimais-o-que-muda-com-o-aporte-de-r-1-7-bi' },
      { title: 'Money Times: BTG fecha acordo para comprar o Digimais', url: 'https://www.moneytimes.com.br/btg-pactual-bpac11-fecha-acordo-para-comprar-digimais/' },
    ],
    asOf: D, confidence: 'média',
  },
  {
    id: 'pine', name: 'Banco Pine', kind: 'banco', match: /\bPINE\b/, cnpj: ['62144175000120'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brA+', date: '2026' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'A+.br', outlook: 'positiva', date: '2026-03-31' },
    ],
    flags: ['Basileia 12,8% no 3T26 (14,3% em jun/2026), queda pelo crescimento da carteira', 'Lucro de R$ 185 mi no 3T26, ROAE 40,4%', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [
      { title: "Moody's Local: relatório de crédito do Pine (abr/2026)", url: 'https://moodyslocal.com.br/wp-content/uploads/2026/04/RelatoriodeCredito_Pine_Abr26_MLBR.pdf' },
      { title: 'Visno: lucro do Pine no 3T26', url: 'https://visnoinvest.com.br/news/16411/banco-pine-pine4-registra-lucro-de-r-185-mi-no-3t26-alta-de-79' },
    ],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'picpay', name: 'PicPay Bank', kind: 'banco', match: /PICPAY/, cnpj: ['09516419000175'],
    ratings: [{ agency: "Moody's Local", scale: 'nacional', rating: 'AA-.br', outlook: 'estável', date: '2026-05-14' }],
    flags: ['Capital reforçado após o IPO de jan/2026', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: "Moody's Local: relatório PicPay (jul/2026)", url: 'https://moodyslocal.com.br/wp-content/uploads/2026/07/Relatorio_PicPay_Jul26_MLBR.pdf' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'agibank', name: 'Agibank', kind: 'banco', match: /AGIBANK|AGIPLAN/, cnpj: ['10664513000150'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAA', outlook: 'estável', date: '2026-08-20' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AA.br', outlook: 'estável', date: '2026-06' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AA(bra)', outlook: 'estável', date: '2026-07' },
    ],
    flags: ['Nota AA nas três agências em 2026', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'S&P eleva o Agibank para brAA', url: 'https://www.nasdaq.com/press-release/sp-upgrades-agibanks-credit-rating-braa-2026-08-21' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'fibra', name: 'Banco Fibra', kind: 'banco', match: /\bFIBRA\b/, cnpj: ['58616418000108'],
    ratings: [{ agency: 'Fitch', scale: 'global', rating: 'B+', outlook: 'estável', date: '2025-10-09' }],
    flags: ['Última ação de rating encontrada é de out/2025', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'Cbonds: Fitch afirma Banco Fibra em B+', url: 'https://cbonds.com/news/3629137/' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'bradesco', name: 'Bradesco', kind: 'banco', match: /BRADESCO|\bBRADES\b/, cnpj: ['60746948000112'],
    ratings: [{ agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'estável', date: '2025' }],
    flags: ['Nota global limitada pelo rating do Brasil (BB)'], sources: [], asOf: D, confidence: 'média',
  },
  {
    id: 'bb', name: 'Banco do Brasil', kind: 'banco', match: /BANCO DO BRASIL/, cnpj: ['00000000000191'],
    ratings: [{ agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'estável', date: '2025' }],
    flags: ['Controlado pela União; nota global limitada pelo rating do Brasil (BB)'], sources: [], asOf: D, confidence: 'média',
  },
  // Bancos mais ofertados no radar (pesquisa 16/12/2026). FGC: até R$ 250 mil por CPF em cada conglomerado.
  {
    id: 'xp', name: 'Banco XP', kind: 'banco', match: /BANCO XP\b|^XP$/, cnpj: ['33264668000103', '02332886000104'],
    ratings: [
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2025' },
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2023' },
    ],
    flags: ['Fitch vê perspectiva negativa para capital e alavancagem da XP Inc.', 'FGC: até R$ 250 mil por CPF neste conglomerado'],
    sources: [
      { title: 'Monitor Mercantil: Fitch e os ratings nacionais do Banco XP', url: 'https://monitormercantil.com.br/fitch-idrs-bb-da-xp-inc-e-ratings-nacionais-do-banco-xp/' },
      { title: 'XP: Arena de crédito privado com a Fitch (2026)', url: 'https://conteudos.xpi.com.br/renda-fixa/relatorios/arena-xp-credito-privado-em-2026-com-fitch-ratings/' },
    ],
    asOf: D, confidence: 'média',
  },
  {
    id: 'btg', name: 'Banco BTG Pactual', kind: 'banco', match: /\bBTG\b|\bBTGP\b/, cnpj: ['30306294000145', '59281253000123'],
    ratings: [
      { agency: "Moody's Local", scale: 'nacional', rating: 'AAA.br', outlook: 'estável', date: '2026-05-14' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2023' },
    ],
    flags: ['Maior banco de investimento da América Latina', 'Comprou o Banco Digimais (abr/2026), pendente de aprovação', 'FGC: até R$ 250 mil por CPF neste conglomerado'],
    sources: [{ title: "Moody's Local: BTG Pactual", url: 'https://moodyslocal.com.br/?p=63966' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'nubank', name: 'Nubank', kind: 'banco', match: /NUBANK|\bNU (PAGAMENTOS|FINANCEIRA)\b/, cnpj: ['18236120000158', '30680829000143'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2026-06' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AAA.br', outlook: 'estável', date: '2026-01' },
    ],
    flags: ['LCA e CDB são emitidos pela Nu Financeira/Nu Pagamentos', 'FGC: até R$ 250 mil por CPF neste conglomerado'],
    sources: [
      { title: "Moody's Local: Nubank, jan/2026", url: 'https://moodyslocal.com.br/wp-content/uploads/2026/01/ComunicadodeAcaodeRating_Nubank_Jan26_MLBR.pdf' },
      { title: 'Nubank: S&P eleva para brAAA', url: 'https://international.nubank.com.br/pt-br/companhia/sp-eleva-nubank-brasil-para-bb-em-escala-global-e-grau-de-investimento-braaa-em-escala-local/' },
    ],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'abc', name: 'Banco ABC Brasil', kind: 'banco', match: /BANCO ABC|ABC BRASIL|^ABC$/, cnpj: ['28195667000106'],
    ratings: [
      { agency: "Moody's Local", scale: 'nacional', rating: 'AAA.br', outlook: 'estável', date: '2025-11' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2023' },
    ],
    flags: ['Controlado pelo Arab Banking Corporation (Bahrein); foco em empresas', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'Fitch afirma ratings do ABC Brasil', url: 'https://marketscreener.com/quote/stock/BANCO-ABC-BRASIL-S-A-6499832/news/Fitch-Affirms-Banco-ABC-Brasil-s-IDR-at-BB-and-National-Rating-at-AAA-bra-Outlook-Stable-44638070' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'santander', name: 'Santander Brasil', kind: 'banco', match: /SANTANDER/, cnpj: ['90400888000142'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2025' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2025' },
    ],
    flags: ['Um dos cinco maiores bancos do país; controlado pelo Santander espanhol', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [], asOf: D, confidence: 'média',
  },
  {
    id: 'bmg', name: 'Banco BMG', kind: 'banco', match: /\bBMG\b/, cnpj: ['61186680000174'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'A(bra)', outlook: 'positiva', date: '2026-07-30' }],
    flags: ['Foco em consignado e cartão consignado', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'Banco BMG tem rating da Fitch reafirmado (jul/2026)', url: 'https://visnoinvest.com.br/news/14471/banco-bmg-bmgb4-registra-reafirmacao-de-rating-da-fitch' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'original', name: 'Banco Original', kind: 'banco', match: /BANCO ORIGINAL/, cnpj: ['92894922000108'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brBBB', outlook: 'estável', date: '2023-12' },
      { agency: 'Fitch', scale: 'nacional', rating: 'BBB+(bra)', outlook: 'estável', date: '2023' },
    ],
    flags: ['Ratings mais recentes encontrados são de 2023: podem estar desatualizados', 'Controlado pela J&F', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'S&P: análise detalhada do Banco Original (dez/2023)', url: 'https://WWW.ORIGINAL.COM.BR/docs/relations/ratings/Analise_Detalhada_Banco_Original_S.A_Dezembro_2023.pdf' }],
    asOf: D, confidence: 'baixa',
  },
  {
    id: 'inter', name: 'Banco Inter', kind: 'banco', match: /BANCO INTER\b|^INTER$/, cnpj: ['00416968000101'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAA+', outlook: 'estável', date: '2024-05' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AA+.br', outlook: 'positiva', date: '2025-10-03' },
    ],
    flags: ['FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: "Moody's Local: Inter com perspectiva positiva", url: 'https://www.barchart.com/story/news/35239122/inter-cos-banco-inter-receives-positive-outlook-from-moodys' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'bv', name: 'Banco BV (Votorantim)', kind: 'banco', match: /BANCO VOTORANTIM|BANCO BV\b|^BV$/, cnpj: ['59588111000103'],
    ratings: [{ agency: "Moody's Local", scale: 'nacional', rating: 'AA+.br', outlook: 'estável', date: '2026-07-10' }],
    flags: ['Controle dividido entre Votorantim e Banco do Brasil', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: "Moody's Local: relatório de crédito do BV (jul/2026)", url: 'https://moodyslocal.com.br/wp-content/uploads/2026/07/RelatoriodeCredito_BV_Jul26_MLBR-.pdf' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'daycoval', name: 'Banco Daycoval', kind: 'banco', match: /DAYCOVAL/, cnpj: ['62232889000190'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAA+', outlook: 'positiva', date: '2026-06' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AA+(bra)', outlook: 'estável', date: '2026-03' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AA+.br', outlook: 'estável', date: '2026-01' },
    ],
    flags: ['FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'Daycoval RI: ratings', url: 'https://ri.daycoval.com.br/en/financial-information/risk-classification-ratings' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'rodobens', name: 'Banco Rodobens', kind: 'banco', match: /RODOBENS/, cnpj: ['33603457000140'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'AA+(bra)', outlook: 'estável', date: '2025-08-22' }],
    flags: ['Nota apoiada no controlador Rodobens S.A. (AA+(bra), jun/2026)', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: 'Fitch: Banco Rodobens', url: 'https://api.mziq.com/mzfilemanager/v2/d/86bf7d7c-9cad-4e96-ae3b-92cb5c700199/7702f38d-8836-cf4b-442c-75baea4c7cc6?origin=2' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'bib', name: 'Banco Industrial do Brasil', kind: 'banco', match: /BANCO INDUSTRIAL/, cnpj: ['31895683000116'],
    ratings: [{ agency: "Moody's Local", scale: 'nacional', rating: 'AA-.br', outlook: 'estável', date: '2025-04' }],
    flags: ['Banco médio focado em crédito a empresas', 'FGC: até R$ 250 mil por CPF neste banco'],
    sources: [{ title: "Moody's Local: Banco Industrial do Brasil", url: 'https://moodyslocal.com.br/wp-content/uploads/2025/04/PR-BIB-vf.pdf' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'itau', name: 'Itaú Unibanco', kind: 'banco', match: /ITAU/, cnpj: ['60701190000104', '60872504000123'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2025' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2025' },
    ],
    flags: ['Maior banco privado do país; nota global limitada pelo rating do Brasil', 'FGC: até R$ 250 mil por CPF neste conglomerado'],
    sources: [{ title: 'Itaú Unibanco RI: ratings', url: 'https://www.itau.com.br/relacoes-com-investidores/' }],
    asOf: D, confidence: 'média',
  },
  // ---------------- Fundos de crédito ----------------
  {
    id: 'arx-fuji', name: 'ARX Fuji FIC FIF RF CP', kind: 'fundo', match: /ARX FUJI/,
    ratings: [], shadow: { notch: 'AA+', reason: 'fundo de crédito de R$ 9,7 bi, pulverizado, preponderância de títulos bancários e públicos, classificação ANBIMA "Duração Baixa Grau de Investimento"' },
    flags: ['Carteira diversificada: um calote isolado pesa pouco'],
    sources: [{ title: 'ARX: página do fundo', url: 'https://www.arxinvestimentos.com.br/pt/fundos/corporate-debt/arx-fuji-fic-firf-cp.html' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'az-axs', name: 'AZ-AXS Energia FIP-IE (cota sênior)', kind: 'fundo', match: /AZ AXS/,
    ratings: [], shadow: { notch: 'BBB-', reason: 'FIP sem rating; cota sênior de geração solar distribuída (354 MWp), LTV ≈ 57%, ilíquido' },
    market: [{ code: 'Sênior A1', kind: 'emissão', basis: 'ipca', rate: 12, spread: 4.7, date: '2026', source: 'relatório mensal' }],
    flags: ['Rentabilidade-alvo IPCA + 12%: prêmio alto, sem liquidez diária'],
    sources: [{ title: 'Relatório mensal AZ-AXS', url: 'https://api.mziq.com/mzfilemanager/v2/d/d5a77fa7-34cc-45f6-8663-d91753b955c5/a1d41b07-c268-3806-30e5-cd0fdcefc941?origin=2' }],
    asOf: D, confidence: 'baixa',
  },
  {
    id: 'recovery-gpa', name: 'Recovery GPA/CBD II (créditos do GPA)', kind: 'fundo', match: /RECOVERY GPA|RECOVERY/,
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'CCC(bra)', date: '2026-03-02' }],
    floorPd: { pd: 0.4, reason: 'GPA em recuperação extrajudicial desde mar/2026' },
    flags: ['GPA pediu recuperação extrajudicial em 10/03/2026 (dívidas sem garantia de ≈ R$ 4,5 bi)', 'Cota já vale ≈ 36% do aplicado'],
    sources: [
      { title: 'Agência Brasil: Justiça aceita a recuperação extrajudicial do GPA', url: 'https://agenciabrasil.ebc.com.br/economia/noticia/2026-03/justica-aceita-pedido-de-recuperacao-extrajudicial-do-pao-de-acucar' },
      { title: 'XP: acompanhamento da recuperação do GPA', url: 'https://conteudos.xpi.com.br/renda-fixa/relatorios/gpa-cbd-acompanhe-aqui-a-recuperacao-extrajudicial/' },
    ],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'jpm-ghy', name: 'JPMorgan Global High Yield Bond', kind: 'fundo', match: /GLOBAL HIGH YIELD/,
    ratings: [], shadow: { notch: 'AA-', reason: 'fundo global de high yield muito diversificado (média BB-/B+ global); o calote de um emissor dilui-se na carteira' },
    flags: ['Em dólar: o valor em reais também varia com o câmbio'], sources: [], asOf: D, confidence: 'média',
  },
  // ---------------- Empresas (debêntures e bonds) ----------------
  {
    id: 'localiza', name: 'Localiza', kind: 'empresa', match: /LOCALIZA/, codes: ['RENTD1'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', date: '2026-08' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2026-09' },
      { agency: 'Fitch', scale: 'global', rating: 'BB+', outlook: 'estável', date: '2026-09' },
    ],
    market: [{ code: 'RENTD1', kind: 'indicativa', basis: 'ipca', rate: 9.316, spread: 1.8, date: '2026-12-15', source: ANB }],
    flags: [], sources: [anbimaDeb('RENTD1'), { title: 'Monitor Mercantil: Fitch BB+ e AAA da Localiza', url: 'https://monitormercantil.com.br/fitch-bb-e-aaa-da-localiza-locadora-de-veiculos/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'movida', name: 'Movida', kind: 'empresa', match: /MOVIDA/, codes: ['MOVI37'],
    ratings: [
      { agency: 'Fitch', scale: 'nacional', rating: 'AA(bra)', outlook: 'estável', date: '2026-06-01' },
      { agency: 'Fitch', scale: 'global', rating: 'BB-', outlook: 'estável', date: '2026-06-01' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AA+.br', date: '2026-09-22' },
    ],
    market: [{ code: 'MOVI37', kind: 'indicativa', basis: 'ipca', rate: 15.684, spread: 8.2, date: '2026-12-15', source: ANB }],
    flags: ['Dívida líquida/EBITDA 2,56x no 3T26 (2,74x no 2T26)', 'O mercado cobra muito mais do que o rating sugere: o papel negocia a ≈ 79% do valor na curva'],
    sources: [anbimaDeb('MOVI37'), { title: 'Fitch afirma Movida em BB-/AA(bra) (jun/2026)', url: 'https://api.mziq.com/mzfilemanager/v2/d/437bf607-6e35-4ac9-973f-608b2497e42d/15c774cf-58fd-d691-39e1-a2effb066b19?origin=2' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'vamos', name: 'Vamos', kind: 'empresa', match: /\bVAMOS\b/, codes: ['VAMO34'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'AA+(bra)', date: '2026' }],
    market: [{ code: 'VAMO34', kind: 'indicativa', basis: 'ipca', rate: 13.437, spread: 5.9, date: '2026-12-15', source: ANB }],
    flags: ['Alavancagem ≈ 2,9-3,0x (2T26), em queda', 'Rating AA+ nacional citado por uma única fonte'],
    sources: [anbimaDeb('VAMO34'), { title: 'O Petróleo: Vamos, operação melhora mas dívida pesa', url: 'https://opetroleo.com.br/vamos-vamo3-volta-ao-radar-operacao-melhora-mas-divida-ainda-cobra-seu-preco/' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'coelba', name: 'Coelba (Neoenergia Bahia)', kind: 'empresa', match: /COELBA|ELETRICIDADE DO ESTADO DA BAHIA/, codes: ['CEEBD1'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2026-04-24' },
      { agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'estável', date: '2026-03-17' },
    ],
    market: [{ code: 'CEEBD1', kind: 'indicativa', basis: 'pre', rate: 14.388, spread: 0, date: '2026-12-15', source: ANB }],
    flags: ['Distribuidora de energia regulada, controlada pela Neoenergia (Iberdrola)'],
    sources: [anbimaDeb('CEEBD1'), { title: 'Neoenergia RI: ratings', url: 'https://ri.neoenergia.com/en/results/rating/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'celpe', name: 'Celpe (Neoenergia Pernambuco)', kind: 'empresa', match: /CELPE|ENERGETICA DE PERNAMBUCO/, codes: ['CEPEB8'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2025-04' },
      { agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'estável', date: '2026-03-17' },
    ],
    flags: ['Concessão renovada por mais 30 anos em set/2025', 'Sem taxa indicativa da ANBIMA para o CEPEB8'],
    sources: [anbimaDeb('CEPEB8'), { title: 'Neoenergia RI: ratings', url: 'https://ri.neoenergia.com/en/results/rating/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'via-brasil', name: 'Via Brasil BR-163', kind: 'empresa', match: /VIA BRASIL|BR ?163/, codes: ['VBRR11'],
    ratings: [{ agency: "Moody's Local", scale: 'nacional', rating: 'A-.br', outlook: 'negativa', date: '2025-07-28' }],
    market: [{ code: 'VBRR11', kind: 'indicativa', basis: 'ipca', rate: 12.829, spread: 5.4, date: '2026-12-15', source: ANB }],
    flags: ['Garantia real e fiança da controladora Conasa', "Moody's Local estimou necessidade de aportes de ≈ R$ 350 mi entre 2025 e 2027", 'Nenhuma ação de rating de 2026 encontrada'],
    sources: [anbimaDeb('VBRR11'), { title: "Moody's Local: Via Brasil BR-163 (jul/2025)", url: 'https://moodyslocal.com.br/wp-content/uploads/2025/07/MLBR_ComunicadodeAcaodeRating_ViaBrasil163_28072025-1.pdf' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'cvc', name: 'CVC Corp', kind: 'empresa', match: /\bCVC\b/, codes: ['CVCB14'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'BBB(bra)', date: '2026-09' }],
    market: [{ code: 'CVCB14', kind: 'indicativa', basis: 'cdi_plus', rate: 7.514, spread: 7.5, date: '2026-12-15', source: ANB }],
    flags: ['Trocou 86% das debêntures da 4ª e 5ª emissões por uma 7ª emissão com prazo maior (set/2026)', 'Amortizações semestrais do CVCB14 até out/2028'],
    sources: [anbimaDeb('CVCB14'), { title: 'Investing: CVC 3T26', url: 'https://za.investing.com/news/stock-market-news/cvc-corp-q3-2026-slides-bookings-rise-profitability-returns-93CH-4571358' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'brava', name: 'Brava Energia', kind: 'empresa', match: /BRAVA|ENAUTA|3R PETROLEUM/, codes: ['ENAT23'],
    ratings: [
      { agency: 'Fitch', scale: 'global', rating: 'BB', outlook: 'estável', date: '2026-08-25' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AA+(bra)', outlook: 'estável', date: '2026-08-25' },
      { agency: 'S&P', scale: 'global', rating: 'B+', outlook: 'estável', date: '2026-01-27' },
      { agency: 'S&P', scale: 'nacional', rating: 'brAA', date: '2026-09-01' },
    ],
    market: [{ code: 'ENAT23', kind: 'indicativa', basis: 'pre', rate: 15.549, spread: 1.7, date: '2026-12-15', source: ANB }],
    flags: ['Ecopetrol assumiu o controle em 2026', 'Fitch projeta dívida líquida/EBITDA de 1,3x em 2026'],
    sources: [anbimaDeb('ENAT23'), { title: 'XP: Fitch eleva a Brava para BB e AA+(bra)', url: 'https://conteudos.xpi.com.br/renda-fixa/relatorios/fitch-eleva-rating-da-brava-para-bb-e-aabra/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'anima', name: 'Ânima Educação', kind: 'empresa', match: /ANIMA/, codes: ['22L1465644'],
    ratings: [{ agency: 'Fitch', scale: 'nacional', rating: 'AA(bra)', outlook: 'estável', date: '2026-07-24' }],
    market: [{ code: '22L1465644', kind: 'indicativa', basis: 'cdi_plus', rate: 2.415, spread: 2.4, date: '2026-12-15', source: ANB }],
    flags: ['Dívida líquida/EBITDA 2,18x no 3T26; compra da FMU deve levar a ≈ 2,7-3,0x'],
    sources: [anbimaCri('22L1465644'), { title: 'Fitch afirma Ânima em AA(bra) (jul/2026)', url: 'https://investidor10.com.br/acoes/link_comunicado/ANIM3/46144/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'patrimar', name: 'Patrimar Engenharia', kind: 'empresa', match: /PATRIMAR/, codes: ['24D2688432'],
    ratings: [], shadow: { notch: 'BBB', reason: 'incorporadora média de BH sem rating público encontrado' },
    market: [{ code: '24D2688432', kind: 'emissão', basis: 'cdi_pct', rate: 114, spread: 1.9, date: '2024-04', source: ANB }],
    flags: ['Sem taxa indicativa da ANBIMA; só a taxa de emissão (114% do CDI)'],
    sources: [anbimaCri('24D2688432')], asOf: D, confidence: 'baixa',
  },
  {
    id: 'arena-mrv', name: 'Arena MRV (Atlético Mineiro)', kind: 'empresa', match: /ARENA MRV/, codes: ['21L0823062'],
    ratings: [], shadow: { notch: 'BB', reason: 'CRI lastreado em receitas da arena (cadeiras e camarotes); clube com dívida total de ≈ R$ 1,7 bi' },
    market: [{ code: '21L0823062', kind: 'emissão', basis: 'cdi_plus', rate: 4, spread: 4, date: '2021-12', source: 'Empiricus' }],
    flags: ['Dívida do CRI da arena ≈ R$ 383 mi no balanço de 2025 do clube', 'SAF iniciou aportes para reduzir dívida bancária (abr/2026)'],
    sources: [
      { title: 'Clube FII: CRI 21L0823062 (Arena MRV I)', url: 'https://www.clubefii.com.br/cri/21L0823062' },
      { title: 'Itatiaia: Atlético detalha dívida de R$ 1,7 bi', url: 'https://www.itatiaia.com.br/esportes/futebol/futebol-nacional/futebol-mineiro/atletico/atletico-detalha-divida-de-r-17-bilhao-e-vive-expectativa-por-reducao-de-juros/' },
    ],
    asOf: D, confidence: 'baixa',
  },
  {
    id: 'mrv', name: 'MRV Engenharia', kind: 'empresa', match: /\bMRV\b(?! I\b)/, codes: ['22E1095521', '24I1419236'],
    ratings: [{ agency: 'S&P', scale: 'nacional', rating: 'brA+', outlook: 'estável', date: '2026-04-28' }],
    flags: ['Baixas contábeis na Resia (EUA) no 2T26; venda de ativos para reduzir a dívida', 'CRI MRV Flex: lastro em recebíveis pulverizados de clientes da MRV'],
    sources: [
      { title: 'S&P Brasil: MRV', url: 'https://brazil.ratings.spglobal.com/ratings/pt/regulatory/org-details/sectorCode/CORP/entityId/1001453' },
      { title: 'Clube FII: CRI 24I1419236 (MRV Flex II)', url: 'https://www.clubefii.com.br/cri/24I1419236' },
    ],
    asOf: D, confidence: 'média',
  },
  {
    id: 'fs', name: 'FS (biocombustíveis)', kind: 'empresa', match: /\bFS (BIO|AGRI|IND|FLORESTAL)/, codes: ['CRA022001E2', 'CRA022004SD', 'CRA024000B8', 'CRA02300SPD', 'CRA0240066D'],
    ratings: [
      { agency: "Moody's", scale: 'global', rating: 'B1', outlook: 'estável', date: '2026-07-08' },
      { agency: 'Fitch', scale: 'global', rating: 'B+', outlook: 'estável', date: '2026-07-10' },
      { agency: 'S&P', scale: 'nacional', rating: 'brAA-', outlook: 'negativa', date: '2026-07-28' },
    ],
    market: [
      { code: 'CRA022001E2', kind: 'indicativa', basis: 'ipca', rate: 12.609, spread: 5.2, date: '2026-12-15', source: ANB },
      { code: 'CRA022004SD', kind: 'indicativa', basis: 'ipca', rate: 11.388, spread: 4.0, date: '2026-12-15', source: ANB },
      { code: 'CRA024000B8', kind: 'indicativa', basis: 'pre', rate: 18.324, spread: 4.4, date: '2026-12-15', source: ANB },
      { code: 'CRA02300SPD', kind: 'indicativa', basis: 'pre', rate: 19.069, spread: 5.2, date: '2026-12-15', source: ANB },
      { code: 'CRA0240066D', kind: 'indicativa', basis: 'pre', rate: 19.232, spread: 5.3, date: '2026-12-15', source: ANB },
    ],
    flags: ["Rebaixada por Moody's e Fitch em jul/2026", 'Alavancagem deve chegar a ≈ 4,5x com a 4ª e 5ª usinas; acima de 4x é gatilho de rebaixamento', 'Inclui FS Agrisolutions, FS Indústria e FS Florestal (mesmo grupo)'],
    sources: [
      anbimaCri('CRA022001E2'),
      { title: 'FS: ratings', url: 'https://www.fs.agr.br/en/investors/financial-information/ratings/' },
      { title: "SanCap: rebaixamento da FS (jul/2026)", url: 'https://portfolio-strategy.apsec.com/2026/07/10/downgrade-of-fs-bioenergia/' },
    ],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'mbrf', name: 'MBRF (BRF + Marfrig)', kind: 'empresa', match: /MARFRIG|\bBRF\b|MBRF/, codes: ['CRA0250020D', 'CRA024009Q5'],
    ratings: [
      { agency: 'Fitch', scale: 'global', rating: 'BB+', outlook: 'estável', date: '2026-09' },
      { agency: 'S&P', scale: 'global', rating: 'BB+', date: '2026-09' },
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', date: '2026-04' },
    ],
    market: [
      { code: 'CRA0250020D', kind: 'indicativa', basis: 'ipca', rate: 16.249, spread: 9.0, date: '2026-12-15', source: ANB },
      { code: 'CRA024009Q5', kind: 'indicativa', basis: 'ipca', rate: 16.222, spread: 9.0, date: '2026-12-15', source: ANB },
    ],
    flags: ['Fitch elevou a projeção de dívida bruta/EBITDA de 2026 para 5,7x (era 4,8x); desalavancagem adiada para 2027', 'Os dois CRAs são longos (2039-2040) e negociam a ≈ 57-60% do valor na curva'],
    sources: [anbimaCri('CRA0250020D'), anbimaCri('CRA024009Q5'), { title: 'Santander: risco de crédito MBRF (abr/2026)', url: 'https://cms.santander.com.br/sites/WPS/documentos/arq-MBRF/26-04-20_143018_20260416-mbrf.pdf' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'minerva', name: 'Minerva Foods', kind: 'empresa', match: /MINERVA/, codes: ['CRA024002S2'],
    ratings: [
      { agency: 'S&P', scale: 'nacional', rating: 'brAAA', outlook: 'estável', date: '2026' },
      { agency: 'Fitch', scale: 'nacional', rating: 'AAA(bra)', outlook: 'estável', date: '2026' },
    ],
    market: [{ code: 'CRA024002S2', kind: 'indicativa', basis: 'pre', rate: 20.343, spread: 6.5, date: '2026-12-15', source: ANB }],
    flags: ['Dívida líquida/EBITDA 3,2x no 3T26 (2,9x no 2T26)', 'Empresa avisou margens menores na carne bovina em 2026'],
    sources: [anbimaCri('CRA024002S2'), { title: 'Acionista: Minerva, dívida e exportações', url: 'https://acionista.com.br/minerva-beef3-divida-e-exportacoes-estao-no-radar-para-2027/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'seara', name: 'Seara (JBS)', kind: 'empresa', match: /SEARA/, codes: ['CRA0240086L'],
    ratings: [
      { agency: 'Fitch', scale: 'global', rating: 'BBB-', outlook: 'estável', date: '2026' },
      { agency: "Moody's Local", scale: 'nacional', rating: 'AAA.br', outlook: 'estável', date: '2026-04-30' },
    ],
    market: [{ code: 'CRA0240086L', kind: 'indicativa', basis: 'ipca', rate: 9.991, spread: 2.8, date: '2026-12-15', source: ANB }],
    flags: ['Ratings da JBS, controladora (grau de investimento na escala global)'],
    sources: [anbimaCri('CRA0240086L'), { title: 'Investidor10: Fitch BBB- para a JBS', url: 'https://investidor10.com.br/noticias/fitch-atribui-rating-bbb-aos-novos-bonds-da-jbs-com-ebitda-em-us-6-4-bi-para-2026-119521/' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'caramuru', name: 'Caramuru Alimentos', kind: 'empresa', match: /CARAMURU/, codes: ['CRA022006BU'],
    ratings: [], shadow: { notch: 'A', reason: 'sem rating público encontrado; dívida líquida/EBITDA 1,5x no 4T25 (BTG), a menor desde 2018' },
    market: [{ code: 'CRA022006BU', kind: 'indicativa', basis: 'ipca', rate: 10.897, spread: 3.5, date: '2026-12-15', source: ANB }],
    flags: [], sources: [anbimaCri('CRA022006BU'), { title: 'BTG: credit pack Caramuru (abr/2026)', url: 'https://content.btgpactual.com/research/files/file/pt-BR/2026-04-06T093426.293_Credit_Pack___Caramuru_e_Cereal___2026_04.pdf' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'cerradao', name: 'Usina Cerradão', kind: 'empresa', match: /CERRADAO/, codes: ['CRA022004XY'],
    ratings: [], shadow: { notch: 'BBB', reason: 'usina de açúcar e etanol sem rating público encontrado' },
    market: [{ code: 'CRA022004XY', kind: 'indicativa', basis: 'ipca', rate: 9.765, spread: 2.5, date: '2026-12-15', source: ANB }],
    flags: ['Projeta subir a moagem de 5,2 para ≈ 7,5 mi t em 2026'], sources: [anbimaCri('CRA022004XY')], asOf: D, confidence: 'baixa',
  },
  {
    id: 'cocal', name: 'Cocal (açúcar e etanol)', kind: 'empresa', match: /COCAL/, codes: ['CRA022007KI'],
    ratings: [{ agency: 'S&P', scale: 'nacional', rating: 'brAA+', date: '2025-08' }],
    market: [{ code: 'CRA022007KI', kind: 'indicativa', basis: 'ipca', rate: 11.53, spread: 4.1, date: '2026-12-15', source: ANB }],
    flags: ['Rating citado em tabela do BTG de ago/2025; nenhuma ação de 2026 encontrada'],
    sources: [anbimaCri('CRA022007KI'), { title: 'BTG: setorial açúcar e etanol (ago/2025)', url: 'https://content.btgpactual.com/research/files/file/pt-BR/2025-08-21T101630.053_Setorial___A__car_e_Etanol___2025.pdf' }],
    asOf: D, confidence: 'média',
  },
  {
    id: 'olfar', name: 'Olfar (óleos e biodiesel)', kind: 'empresa', match: /OLFAR/, codes: ['CRA023003JY'],
    ratings: [], shadow: { notch: 'BBB', reason: 'sem rating público encontrado' },
    market: [{ code: 'CRA023003JY', kind: 'indicativa', basis: 'ipca', rate: 10.4, spread: 3.0, date: '2026-12-15', source: ANB }],
    flags: [], sources: [anbimaCri('CRA023003JY')], asOf: D, confidence: 'baixa',
  },
  {
    id: 'lar', name: 'Lar Cooperativa Agroindustrial', kind: 'empresa', match: /\bLAR COOPERATIVA/, codes: ['CRA026001JL'],
    ratings: [], shadow: { notch: 'BBB', reason: 'cooperativa agroindustrial do PR sem rating público encontrado' },
    market: [{ code: 'CRA026001JL', kind: 'emissão', basis: 'cdi_pct', rate: 106.5, spread: 0.9, date: '2026', source: ANB }],
    flags: ['Sem taxa indicativa da ANBIMA; só a taxa de emissão (106,5% do CDI, baixa: sinal de crédito bem visto na emissão)'],
    sources: [anbimaCri('CRA026001JL')], asOf: D, confidence: 'baixa',
  },
  {
    id: 'agroinsumos', name: 'Agroinsumos Comercial Agrícola', kind: 'empresa', match: /AGROINSUMOS/, codes: ['CRA0220060P'],
    ratings: [], shadow: { notch: 'BBB-', reason: 'revenda de insumos agrícolas sem rating público encontrado; setor com aumento de recuperações judiciais' },
    market: [{ code: 'CRA0220060P', kind: 'emissão', basis: 'ipca', rate: 9.793, spread: 4.2, date: '2022', source: ANB }],
    flags: ['Sem taxa indicativa da ANBIMA; só a taxa de emissão'], sources: [anbimaCri('CRA0220060P')], asOf: D, confidence: 'baixa',
  },
  // ---------------- Bonds no exterior ----------------
  {
    id: 'aegea', name: 'Aegea Saneamento', kind: 'empresa', match: /AEGEA/,
    ratings: [
      { agency: 'S&P', scale: 'global', rating: 'B+', outlook: 'observação negativa', date: '2026-04-01' },
      { agency: 'Fitch', scale: 'global', rating: 'BB-', outlook: 'observação negativa', date: '2026-04-02' },
      { agency: "Moody's", scale: 'global', rating: 'B2', outlook: 'em revisão para rebaixamento', date: '2026-05-05' },
    ],
    flags: ['Atraso na publicação das demonstrações financeiras em 2026', 'Três agências rebaixaram em abr-mai/2026'],
    sources: [{ title: 'XP: Aegea, atraso nas demonstrações financeiras', url: 'https://conteudos.xpi.com.br/renda-fixa/relatorios/aegea-atraso-nas-demonstracoes-financeiras-e-desdobramentos/' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'dow', name: 'Dow Chemical', kind: 'empresa', match: /\bDOW\b/,
    ratings: [
      { agency: 'S&P', scale: 'global', rating: 'BBB-', outlook: 'estável', date: '2026-07-30' },
      { agency: "Moody's", scale: 'global', rating: 'Baa3', outlook: 'negativa', date: '2026-02-27' },
      { agency: 'Fitch', scale: 'global', rating: 'BBB', outlook: 'estável', date: '2026-03-16' },
    ],
    flags: ['Grau de investimento, mas rebaixada por S&P e Moody\'s em fev/2026'], sources: [{ title: 'Dow 10-Q (3T26)', url: 'https://www.sec.gov/Archives/edgar/data/0001751788/000175178826000160/dow-20260930.htm' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'klabin', name: 'Klabin', kind: 'empresa', match: /KLABIN/,
    ratings: [
      { agency: 'Fitch', scale: 'global', rating: 'BB+', outlook: 'positiva', date: '2026-03' },
      { agency: "Moody's", scale: 'global', rating: 'Ba1', outlook: 'estável', date: '2026-01-28' },
    ],
    flags: [], sources: [{ title: "Moody's afirma Klabin em Ba1 (jan/2026)", url: 'https://filemanager-cdn.mziq.com/published/1c41fa99-efe7-4e72-81dd-5b571f5aa376/f6f25f34-5588-412f-b87a-a39bee3f0803_rating_action_moodys_ratings_affirms_klabins_28jan2026_pr_518783.pdf' }],
    asOf: D, confidence: 'alta',
  },
  {
    id: 'natura', name: 'Natura', kind: 'empresa', match: /NATURA/,
    ratings: [
      { agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'negativa', date: '2026-07-27' },
      { agency: 'Fitch', scale: 'global', rating: 'BB+', outlook: 'estável', date: '2026-03-09' },
      { agency: "Moody's", scale: 'global', rating: 'Ba2', outlook: 'negativa', date: '2026-10-08' },
    ],
    flags: ["S&P e Moody's com perspectiva negativa: recuperação mais lenta que o previsto"],
    sources: [{ title: 'Natura RI: ratings', url: 'https://ri.natura.com.br/en/capital-markets/credit-ratings/' }], asOf: D, confidence: 'alta',
  },
  {
    id: 'rede-dor', name: "Rede D'Or", kind: 'empresa', match: /REDE D ?OR/,
    ratings: [
      { agency: 'Fitch', scale: 'global', rating: 'BB+', date: '2026-04-20' },
      { agency: 'S&P', scale: 'global', rating: 'BB+', date: '2026-04-20' },
    ],
    flags: [], sources: [{ title: "Rede D'Or RI: renda fixa", url: 'https://ri.rededorsaoluiz.com.br/en/published-documents/fixed-income/' }], asOf: D, confidence: 'alta',
  },
  {
    id: 'tupy', name: 'Tupy', kind: 'empresa', match: /TUPY/,
    ratings: [{ agency: 'S&P', scale: 'global', rating: 'BB', outlook: 'negativa', date: '2026-03' }],
    flags: ['S&P rebaixou de BB+ para BB em mar/2026'], sources: [], asOf: D, confidence: 'média',
  },
  {
    id: 'xp-inc', name: 'XP Inc', kind: 'empresa', match: /XP INC/,
    ratings: [{ agency: 'Fitch', scale: 'global', rating: 'BB', outlook: 'estável', date: '2026' }],
    flags: [], sources: [{ title: 'XP Inc RI: ratings', url: 'https://investors.xpinc.com/en/financials/ratings/' }], asOf: D, confidence: 'alta',
  },
  // ---------------- Crowdfunding imobiliário ----------------
  {
    id: 'ideale', name: 'Ideale Morato (crowdfunding)', kind: 'plataforma', match: /IDEALE/,
    ratings: [], shadow: { notch: 'B', reason: 'empréstimo a incorporadora via plataforma; nota de risco D da própria plataforma' },
    floorPd: { pd: 0.4, reason: 'pagamento em atraso' },
    flags: ['Pagamento em atraso', 'Sem FGC e sem mercado secundário'], sources: [], asOf: D, confidence: 'média',
  },
  {
    id: 'five-senses', name: 'Five Senses Palmas (crowdfunding)', kind: 'plataforma', match: /FIVE SENSES/,
    ratings: [], shadow: { notch: 'BB', reason: 'empréstimo a incorporadora via plataforma; nota de risco B da própria plataforma' },
    floorPd: { pd: 0.2612, reason: 'pagamento em atraso' },
    flags: ['Pagamento em atraso', 'Sem FGC e sem mercado secundário'], sources: [], asOf: D, confidence: 'média',
  },
  {
    id: 'upper-west', name: 'Upper West Butantã (crowdfunding)', kind: 'plataforma', match: /UPPER WEST/,
    ratings: [], shadow: { notch: 'BB', reason: 'empréstimo a incorporadora via plataforma; nota de risco B da própria plataforma' },
    flags: ['Juros mensais em dia até a última atualização', 'Sem FGC e sem mercado secundário'], sources: [], asOf: D, confidence: 'baixa',
  },
  {
    id: 'liv', name: 'Liv (crowdfunding)', kind: 'plataforma', match: /^LIV\b/,
    ratings: [], shadow: { notch: 'BB', reason: 'empréstimo a incorporadora via plataforma; nota de risco B da própria plataforma' },
    flags: ['Sem FGC e sem mercado secundário'], sources: [], asOf: D, confidence: 'baixa',
  },
  {
    id: 'simples-sec', name: 'Simples Securitizadora (crowdfunding)', kind: 'plataforma', match: /SIMPLES SECURITIZADORA/,
    ratings: [], shadow: { notch: 'B+', reason: 'operação via plataforma; nota de risco C da própria plataforma' },
    flags: ['Sem FGC e sem mercado secundário'], sources: [], asOf: D, confidence: 'baixa',
  },
];
