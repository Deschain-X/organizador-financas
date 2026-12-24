// Fichas neutras por emissor/fundo da carteira: o que é, garantias, indicadores, ratings e notícias datadas.
// Só informação com fonte e data; nenhuma recomendação de compra ou venda.
// Pesquisa feita em 12/12/2026. Ratings e números mudam: confira a data de cada item.
import type { Investment } from './types';

export interface Fact {
  label: string;
  value: string;
}

export interface NewsItem {
  date: string; // DD/MM/AAAA ou MM/AAAA
  text: string;
  source: string;
}

export interface IssuerProfile {
  id: string;
  match: RegExp;
  issuer: string;
  kind: string;
  sector: string;
  /** Coberto pelo FGC quando o papel é CDB/LCI/LCA/LC/RDB. */
  fgc: boolean;
  about: string;
  facts: Fact[];
  news: NewsItem[];
  /** Pontos que o mercado acompanha nesse emissor (fatos, não conselhos). */
  watch?: string[];
}

export const ISSUER_PROFILES: IssuerProfile[] = [
  // ---------- Bancos (CDB/LCI/LCA, com FGC) ----------
  {
    id: 'digimais',
    match: /digimais/i,
    issuer: 'Banco Digimais',
    kind: 'Banco médio',
    sector: 'Financiamento de veículos e crédito pessoal',
    fgc: true,
    about: 'Banco médio de São Paulo, antigo Banco Renner, focado em financiamento de veículos. Capta via CDB distribuído em plataformas.',
    facts: [
      { label: 'Rating Fitch', value: 'rebaixado para CCC(bra) após a operação da PF; depois a Fitch retirou os ratings (jun/2026)' },
      { label: 'Situação', value: 'sem liquidação ou intervenção do Banco Central decretada até as últimas notícias encontradas (jul/2026)' },
      { label: 'FGC', value: 'cobre até R$ 250 mil por CPF somando todos os papéis do banco (principal + juros)' },
    ],
    news: [
      { date: '23/06/2026', text: 'Polícia Federal deflagra a Operação Miragem, que investiga o banco e controladores.', source: 'CNN Brasil, 24/06/2026' },
      { date: '06/2026', text: 'Fitch rebaixa o banco para CCC(bra), cita "risco real de quebra" e depois retira os ratings.', source: 'Fitch / Meelion' },
    ],
    watch: ['Comunicados do Banco Central (intervenção, RAET ou liquidação acionam o FGC)', 'Prazo do papel frente ao limite do FGC'],
  },
  {
    id: 'c6',
    match: /\bc6\b|c6 ?bank|banco c6/i,
    issuer: 'C6 Bank',
    kind: 'Banco digital',
    sector: 'Banco de varejo digital (controle de fundadores, JPMorgan com ~46%)',
    fgc: true,
    about: 'Banco digital fundado em 2019, com dezenas de milhões de clientes. Sócio relevante: JPMorgan Chase.',
    facts: [
      { label: 'Resultado', value: 'lucro de R$ 1,3 bi no 1º semestre de 2026; provisões para calote mais que dobraram no período' },
      { label: 'Porte regulatório', value: 'promovido ao segmento S2 pelo Banco Central (jun/2026), regras de capital mais rígidas' },
      { label: 'Reclamações', value: 'lidera o ranking de reclamações do BC no 1º tri/2026' },
      { label: 'FGC', value: 'cobre até R$ 250 mil por CPF no conglomerado; o que passar disso fica sem garantia' },
    ],
    news: [
      { date: '12/06/2026', text: 'BC enquadra o C6 no segmento S2, junto com bancos de médio-grande porte.', source: 'Mobile Time, 12/06/2026' },
      { date: '08/2026', text: 'Balanço do 1º semestre: lucro de R$ 1,3 bi e alta forte das provisões.', source: 'Demonstrações do C6 / imprensa' },
    ],
  },
  {
    id: 'pine',
    match: /\bpine\b/i,
    issuer: 'Banco Pine',
    kind: 'Banco médio',
    sector: 'Crédito para empresas (corporate) e mercado de capitais',
    fgc: true,
    about: 'Banco médio listado na B3 (PINE4), voltado a crédito para grandes e médias empresas.',
    facts: [
      { label: 'Moody\'s Local', value: 'elevou o rating, perspectiva positiva (mar/2026)' },
      { label: 'S&P', value: 'elevou o rating (set/2025)' },
    ],
    news: [{ date: '03/2026', text: 'Moody\'s Local eleva o rating do Pine com perspectiva positiva.', source: 'Moody\'s Local Brasil' }],
  },
  {
    id: 'picpay',
    match: /picpay/i,
    issuer: 'PicPay (Banco PicPay)',
    kind: 'Banco digital',
    sector: 'Pagamentos e banco digital (grupo J&F)',
    fgc: true,
    about: 'Carteira digital e banco do grupo J&F. Abriu capital nos EUA em 2026.',
    facts: [
      { label: 'Resultado', value: 'primeiro balanço após o IPO: lucro +136% na comparação anual' },
      { label: 'Rating', value: 'relatório da Moody\'s Local de jul/2026' },
      { label: 'Grupo', value: 'J&F levantou ~US$ 1 bi no exterior em abr/2026; JBS tem grau de investimento (BBB-/BBB)' },
    ],
    news: [{ date: '2026', text: 'IPO nos EUA; primeiro resultado como empresa aberta com lucro +136%.', source: 'Imprensa econômica' }],
  },
  {
    id: 'agibank',
    match: /agibank|agiplan/i,
    issuer: 'Agibank',
    kind: 'Banco médio',
    sector: 'Crédito consignado e pessoal para aposentados (INSS)',
    fgc: true,
    about: 'Banco gaúcho focado em consignado e crédito pessoal para aposentados e pensionistas do INSS.',
    facts: [
      { label: 'Fitch', value: 'elevou para AA(bra) em 30/07/2026' },
      { label: 'Moody\'s Local', value: 'AA.br (jun/2026)' },
      { label: 'Resultado', value: 'lucro do 1º tri/2026 caiu 47,7% na comparação anual' },
    ],
    news: [{ date: '2026', text: 'IPO na NYSE precificado no piso da faixa, com a oferta reduzida em 65%.', source: 'Imprensa econômica' }],
  },
  {
    id: 'fibra',
    match: /\bfibra\b/i,
    issuer: 'Banco Fibra',
    kind: 'Banco médio',
    sector: 'Crédito para empresas',
    fgc: true,
    about: 'Banco médio de São Paulo (grupo Vicunha), voltado a crédito para empresas.',
    facts: [{ label: 'Notícias recentes', value: 'nenhuma notícia relevante encontrada em 2026' }],
    news: [],
  },
  {
    id: 'nu',
    match: /nu financeira|nubank|\bnu pagamentos|\brdb\b.*\bnu\b/i,
    issuer: 'Nu Financeira (Nubank)',
    kind: 'Banco digital',
    sector: 'Banco digital (Nu Holdings, listada na NYSE)',
    fgc: true,
    about: 'RDB e caixinhas do Nubank são emitidos pela Nu Financeira, coberta pelo FGC.',
    facts: [{ label: 'Controladora', value: 'Nu Holdings (NYSE: NU), maior banco digital da América Latina' }],
    news: [],
  },

  // ---------- Fundos ----------
  {
    id: 'arx-fuji',
    match: /arx fuji|52\.?286\.?231|52\.?286\.?268/i,
    issuer: 'ARX Fuji (ARX Investimentos / BNY Mellon)',
    kind: 'Fundo de renda fixa crédito privado',
    sector: 'Títulos de bancos (letras financeiras, CDBs) e títulos públicos',
    fgc: false,
    about: 'Fundo de crédito privado de baixa volatilidade. Investe num fundo master que compra principalmente dívida de bancos grandes e médios.',
    facts: [
      { label: 'Patrimônio', value: 'R$ 9,57 bi; 114.476 cotistas' },
      { label: 'Rentabilidade 12 meses', value: '+14,23%' },
      { label: 'Contra o CDI', value: '101,2% do CDI em 2026; 104,9% em 2025' },
      { label: 'Volatilidade', value: '0,08% ao ano (muito baixa)' },
      { label: 'Taxa de administração', value: '0,60% ao ano' },
      { label: 'Composição do master (ago/2026)', value: 'letras financeiras de bancos 67,97%; LFT 15,65%; CDB 9,92%; DPGE 1,96%; fundos de liquidez 2,7%' },
      { label: 'Resgate', value: 'D+1; come-cotas em maio e novembro' },
    ],
    news: [],
  },
  {
    id: 'bgr',
    match: /bgr galp|62\.?883\.?138/i,
    issuer: 'BGR Galpões Feeder FII (BGR Investimentos)',
    kind: 'Fundo imobiliário (FII)',
    sector: 'Galpões logísticos',
    fgc: false,
    about: 'Fundo imobiliário que compra galpões logísticos e distribui o aluguel mensalmente, isento de IR para pessoa física.',
    facts: [
      { label: 'Patrimônio', value: 'R$ 266 mi; 6.901 cotistas' },
      { label: 'Início', value: 'primeira cota em 27/11/2025' },
      { label: 'Administrador / gestor', value: 'XP / BGR' },
      { label: 'Setor', value: 'vacância de galpões logísticos em mínimas históricas no Brasil (2026)' },
    ],
    news: [],
  },
  {
    id: 'kapitalo',
    match: /kapitalo|33\.?520\.?968/i,
    issuer: 'Kapitalo K10 Advisory FIC FIM',
    kind: 'Fundo multimercado macro',
    sector: 'Juros, câmbio, bolsa e commodities (Brasil e exterior)',
    fgc: false,
    about: 'Multimercado macro de alta volatilidade da Kapitalo Investimentos.',
    facts: [
      { label: 'Patrimônio', value: 'R$ 1,23 bi; 32.556 cotistas' },
      { label: '12 meses', value: '+4,94% (CDI no período: 13,23%)' },
      { label: 'Por ano', value: '2026: +1,87%; 2025: +20,58%' },
      { label: 'Volatilidade', value: '11,49% ao ano' },
      { label: 'Maior queda', value: '−9,54%' },
      { label: 'Índice de Sharpe (12m)', value: '−0,68' },
      { label: 'Resgate', value: 'sem carência; normal: cota em D+30 corridos e pagamento D+1 útil; rápido: cota D+1, pagamento D+2, com taxa de saída de 5%' },
      { label: 'Taxas', value: 'taxa global 1,5% a.a. (máx. 2,2%); performance 20% do que passar do CDI, cobrada em junho e dezembro com marca d\'água' },
      { label: 'Onde está (master, CVM nov/2026)', value: '~31% títulos públicos e ~15% compromissadas como caixa/garantia; as apostas (juros, moedas, bolsas, commodities no mundo) são feitas com derivativos' },
      { label: 'Imposto', value: 'come-cotas em maio e novembro; tabela de longo prazo (15% após 2 anos); prejuízo pode compensar ganhos futuros em fundos do mesmo administrador e classificação' },
    ],
    news: [{ date: '02/2026', text: 'Carta do K10: compra de iene, lira turca, peso chileno e rand; compra de ouro e alumínio; venda de café e milho; compra de bolsas dos EUA e Argentina.', source: 'Relatório mensal Kapitalo K10' }],
  },
  {
    id: 'az-axs',
    match: /az.?axs|61\.?258\.?419/i,
    issuer: 'AZ Quest AXS Energia FIP-IE',
    kind: 'Fundo de infraestrutura (FIP-IE)',
    sector: 'Geração distribuída solar',
    fgc: false,
    about: 'Fundo de participações em infraestrutura que financia usinas solares de geração distribuída da AXS Energia. Rendimentos isentos de IR para pessoa física.',
    facts: [
      { label: 'Captação', value: 'AZ Quest e AXS levantaram R$ 850 mi para o programa' },
      { label: 'Liquidez', value: 'fechado, sem resgate até o fim do fundo' },
    ],
    news: [],
  },
  {
    id: 'recovery-gpa',
    match: /recovery|67\.?258\.?207/i,
    issuer: 'Fundo Recovery GPA (CBD II)',
    kind: 'Fundo de recuperação de crédito',
    sector: 'Varejo alimentar (GPA / Pão de Açúcar)',
    fgc: false,
    about: 'Veículo que recebe os créditos das debêntures do GPA reestruturadas na recuperação extrajudicial.',
    facts: [
      { label: 'Plano', value: 'recuperação extrajudicial de R$ 4,5 bi homologada em 07/10/2026' },
      { label: 'Adesões', value: 'Opção A teve 88,4% dos créditos; Opção C tem deságio de 70% com pagamento em 2036' },
      { label: 'Como as cotas chegaram', value: 'não foi compra em dinheiro: em 06/07/2026 o CRI GPA (23B0004401, venc. fev/2028) foi trocado por estas cotas. O "aplicado" é o valor de face do CRI; a diferença para o valor de hoje é a perda de marcação do crédito do GPA' },
    ],
    news: [{ date: '07/10/2026', text: 'Justiça homologa a recuperação extrajudicial do GPA.', source: 'Capital Aberto' }],
  },
  {
    id: 'jpm-ghy',
    match: /global high yield|lu0344579056/i,
    issuer: 'JPMorgan Funds – Global High Yield Bond',
    kind: 'Fundo de títulos high yield (exterior)',
    sector: 'Dívida corporativa abaixo do grau de investimento, maioria EUA',
    fgc: false,
    about: 'Fundo luxemburguês da JPMorgan que compra títulos de empresas com rating abaixo de BBB, em dólar.',
    facts: [
      { label: 'Classe', value: 'dados da classe A acc USD (LU0344579056); a classe exata da sua cota ainda não foi confirmada' },
      { label: 'Custo', value: '≈ 1,12% ao ano' },
      { label: 'Duration', value: '2,76 anos' },
      { label: 'Crédito', value: '91% abaixo de BBB' },
      { label: 'Retorno anual (USD)', value: '2025: 8,49%; 2024: 8,82%; 2023: 10,48%' },
      { label: 'Juros EUA', value: 'Fed subiu a taxa para 4,00–4,25% (2026)' },
    ],
    news: [],
  },
  {
    id: 'wellington',
    match: /wellington|0p0000x6hz/i,
    issuer: 'Wellington Strategic European Equity (classe USD sem hedge)',
    kind: 'Fundo de ações (exterior)',
    sector: 'Ações europeias',
    fgc: false,
    about: 'Fundo de ações europeias com ~65 empresas, gestão ativa da Wellington. Exposto ao euro/libra contra o dólar.',
    facts: [
      { label: 'Tamanho', value: '≈ € 5,1 bi; ~65 ações' },
      { label: 'Custo', value: 'taxa de gestão 0,70%; custo total (OCF) 1,69%' },
      { label: 'Maiores posições', value: 'BAT, Unilever, Bunzl, Erste' },
      { label: 'No ano (até jun)', value: '−1,1% contra +7,8% do índice' },
      { label: '1 ano', value: '6,1% contra 18,6% do índice' },
      { label: '3 anos (a.a.)', value: '19,8% contra 16,2% do índice' },
      { label: '5 e 10 anos (a.a.)', value: '11,8% e 11,3%' },
    ],
    news: [],
  },
  {
    id: 'gld',
    match: /^gld\b|spdr gold/i,
    issuer: 'SPDR Gold Shares (GLD)',
    kind: 'ETF de ouro (exterior)',
    sector: 'Ouro físico',
    fgc: false,
    about: 'ETF americano lastreado em ouro físico; acompanha o preço do ouro em dólar. Não paga rendimento.',
    facts: [{ label: 'Custo', value: '0,40% ao ano' }],
    news: [],
  },

  // ---------- Securitizadoras (CRI/CRA) ----------
  {
    id: 'virgo',
    match: /virgo/i,
    issuer: 'Virgo Securitizadora',
    kind: 'Securitizadora (CRI/CRA)',
    sector: 'Securitização imobiliária e do agro',
    fgc: false,
    about: 'A Virgo estrutura os CRIs/CRAs, mas quem paga é o devedor de cada operação (empresa ou carteira de recebíveis). O risco real é o desse devedor e das garantias.',
    facts: [{ label: 'Governança', value: 'caso do fundo de reserva do CRI Oncoclínicas (ago/2025) levantou discussão sobre a gestão de reservas pela securitizadora' }],
    news: [{ date: '08/2025', text: 'Investidores questionam uso do fundo de reserva no CRI Oncoclínicas.', source: 'Imprensa de mercado de capitais' }],
    watch: ['Quem é o devedor de cada CRI/CRA e quais as garantias (alienação fiduciária, cessão de recebíveis)', 'Relatórios mensais do agente fiduciário'],
  },
  {
    id: 'eco-sec',
    match: /\beco\b.*securit|eco securit|ecoagro/i,
    issuer: 'Eco Securitizadora (Ecoagro)',
    kind: 'Securitizadora (CRA)',
    sector: 'Securitização do agronegócio',
    fgc: false,
    about: 'Maior securitizadora de CRA do país. Como em todo CRA, o risco é o do devedor da operação (usina, frigorífico, trading etc.).',
    facts: [],
    news: [],
    watch: ['Devedor e garantias de cada CRA'],
  },

  // ---------- Outras securitizadoras e bonds ----------
  {
    id: 'true-sec',
    match: /\btrue\b/i,
    issuer: 'True Securitizadora',
    kind: 'Securitizadora (CRI/CRA)',
    sector: 'Securitização imobiliária e do agro',
    fgc: false,
    about: 'A True estrutura o CRI, mas quem paga é o devedor da operação (construtora, empresa ou carteira de recebíveis). O risco real é o desse devedor e das garantias.',
    facts: [],
    news: [],
    watch: ['Quem é o devedor de cada CRI e quais as garantias', 'Relatórios mensais do agente fiduciário'],
  },
  {
    id: 'vert-sec',
    match: /\bvert\b/i,
    issuer: 'Vert Securitizadora',
    kind: 'Securitizadora',
    sector: 'Securitização de recebíveis',
    fgc: false,
    about: 'A Vert estrutura o título; o risco é o do devedor da operação. Nesta posição o devedor é do grupo J&F.',
    facts: [{ label: 'Grupo devedor', value: 'J&F levantou ~US$ 1 bi no exterior em abr/2026; JBS tem grau de investimento (BBB-/BBB)' }],
    news: [],
    watch: ['Devedor e garantias da operação'],
  },
  {
    id: 'travessia',
    match: /travessia/i,
    issuer: 'Travessia Securitizadora',
    kind: 'Securitizadora (CRI)',
    sector: 'Securitização imobiliária',
    fgc: false,
    about: 'A Travessia estrutura o CRI; o risco é o do devedor e das garantias da operação.',
    facts: [],
    news: [],
    watch: ['Devedor e garantias do CRI'],
  },
  {
    id: 'bradesco',
    match: /bradesco|\bbrades\b/i,
    issuer: 'Banco Bradesco (bond no exterior)',
    kind: 'Banco grande',
    sector: 'Banco de varejo',
    fgc: false,
    about: 'Segundo maior banco privado do país. Bond em dólar emitido no exterior: não tem FGC; o risco é o do banco e do câmbio.',
    facts: [{ label: 'Teto soberano', value: 'bancos brasileiros costumam ter rating global no nível do Brasil (BB)' }],
    news: [],
  },
  {
    id: 'bb',
    match: /banco do brasil|\bbb\b/i,
    issuer: 'Banco do Brasil (bond no exterior)',
    kind: 'Banco grande (controle estatal)',
    sector: 'Banco de varejo e agro',
    fgc: false,
    about: 'Banco controlado pela União. Bond em dólar emitido no exterior: não tem FGC; o risco é o do banco e do câmbio.',
    facts: [{ label: 'Teto soberano', value: 'rating global no nível do Brasil (BB)' }],
    news: [],
  },
  {
    id: 'dow',
    match: /\bdow\b/i,
    issuer: 'Dow Inc (bond)',
    kind: 'Empresa americana',
    sector: 'Química',
    fgc: false,
    about: 'Uma das maiores químicas do mundo, com grau de investimento nos EUA. O setor químico global passa por ciclo de margens fracas desde 2024.',
    facts: [],
    news: [],
  },

  // ---------- Empresas (debêntures, CRA/CRI de devedor único) ----------
  {
    id: 'fs',
    match: /\bfs\b|fs bioenergia|fs agrisolutions/i,
    issuer: 'FS Bioenergia',
    kind: 'Empresa',
    sector: 'Etanol de milho (MT)',
    fgc: false,
    about: 'Produtora de etanol de milho e DDG em Mato Grosso, com várias usinas e uma 5ª em construção.',
    facts: [
      { label: 'Fitch', value: 'rebaixou para B+ (global) e A(bra) (nacional) em 10/07/2026, citando alavancagem e a 5ª usina' },
      { label: 'S&P', value: 'perspectiva negativa' },
    ],
    news: [{ date: '10/07/2026', text: 'Fitch rebaixa a FS por alavancagem maior com a construção da 5ª planta.', source: 'Fitch Ratings' }],
  },
  {
    id: 'mbrf',
    match: /marfrig|\bbrf\b|mbrf/i,
    issuer: 'MBRF (Marfrig + BRF)',
    kind: 'Empresa',
    sector: 'Proteínas (carne bovina, aves, suínos)',
    fgc: false,
    about: 'Companhia resultante da fusão de Marfrig e BRF, uma das maiores de proteína do mundo.',
    facts: [
      { label: 'S&P', value: 'brAAA, perspectiva negativa' },
      { label: 'Fitch', value: 'AAA(bra), perspectiva estável' },
      { label: 'Alavancagem', value: '3,45x dívida líquida/EBITDA no 3º tri/2026; limite (covenant) de 4,75x' },
    ],
    news: [{ date: '11/2026', text: 'Resultado do 3º tri mostra alavancagem de 3,45x.', source: 'O Acionista, nov/2026' }],
  },
  {
    id: 'minerva',
    match: /minerva/i,
    issuer: 'Minerva Foods',
    kind: 'Empresa',
    sector: 'Carne bovina (exportação)',
    fgc: false,
    about: 'Maior exportadora de carne bovina da América do Sul.',
    facts: [
      { label: 'Alavancagem', value: '2,9x no 2º tri/2026; redução da dívida é prioridade declarada' },
      { label: 'Ações', value: '−24% no ano até agosto/2026' },
    ],
    news: [{ date: '28/08/2026', text: 'Minerva prioriza desalavancagem; ações acumulam queda de 24% no ano.', source: 'Bloomberg Línea' }],
  },
  {
    id: 'neoenergia',
    match: /coelba|celpe|neoenergia|cosern|elektro|energ[eé]tica de pernambuco|eletricidade do estado da bahia/i,
    issuer: 'Neoenergia (Coelba / Celpe)',
    kind: 'Empresa',
    sector: 'Distribuição de energia (regulado)',
    fgc: false,
    about: 'Distribuidoras de energia da Bahia (Coelba) e Pernambuco (Celpe), controladas pela Neoenergia (grupo Iberdrola).',
    facts: [
      { label: 'S&P', value: 'brAAA reafirmado em 07/12/2026; global BB (30/11/2026)' },
    ],
    news: [{ date: '07/12/2026', text: 'S&P reafirma brAAA das distribuidoras da Neoenergia.', source: 'S&P Global Ratings' }],
  },
  {
    id: 'vamos',
    match: /vamos/i,
    issuer: 'Vamos (grupo Simpar)',
    kind: 'Empresa',
    sector: 'Locação de caminhões e máquinas',
    fgc: false,
    about: 'Locadora de caminhões, máquinas e equipamentos do grupo Simpar.',
    facts: [
      { label: 'Moody\'s Local', value: 'AA+.br, estável (15/09/2026)' },
      { label: 'Alavancagem', value: '3,8x; cobertura de juros 1,3x' },
      { label: 'Vencimentos', value: 'R$ 4,3 bi de dívida vencendo em 2028' },
    ],
    news: [],
  },
  {
    id: 'movida',
    match: /movida/i,
    issuer: 'Movida (grupo Simpar)',
    kind: 'Empresa',
    sector: 'Aluguel de carros e frotas',
    fgc: false,
    about: 'Locadora de veículos do grupo Simpar.',
    facts: [{ label: 'Moody\'s Local', value: 'AA+.br, estável (set/2026)' }],
    news: [],
  },
  {
    id: 'localiza',
    match: /localiza/i,
    issuer: 'Localiza',
    kind: 'Empresa',
    sector: 'Aluguel de carros e frotas',
    fgc: false,
    about: 'Maior locadora de veículos da América Latina.',
    facts: [
      { label: 'Fitch', value: 'BB+ (global) / AAA(bra)' },
      { label: 'Moody\'s Local', value: 'AAA.br' },
    ],
    news: [],
  },
  {
    id: 'cvc',
    match: /\bcvc\b/i,
    issuer: 'CVC Brasil',
    kind: 'Empresa',
    sector: 'Turismo (agência de viagens)',
    fgc: false,
    about: 'Maior operadora de turismo do país; as debêntures negociam com desconto grande no mercado secundário.',
    facts: [{ label: 'Renegociação', value: '~R$ 400 mi em debêntures: taxa de CDI+4,5% para CDI+3,9% e vencimentos empurrados para 2029' }],
    news: [{ date: '06/09/2026', text: 'CVC renegocia debêntures, alongando prazos até 2029.', source: 'InfoMoney, 06/09/2026' }],
  },
  {
    id: 'via-brasil',
    match: /via brasil|br-?163/i,
    issuer: 'Via Brasil BR-163',
    kind: 'Empresa (concessão rodoviária)',
    sector: 'Rodovia BR-163 (MT/PA)',
    fgc: false,
    about: 'Concessionária da BR-163 entre Mato Grosso e Pará, controlada pela Conasa.',
    facts: [
      { label: 'Moody\'s Local', value: 'A-.br, em revisão para rebaixamento (abr/2026)' },
      { label: 'Concessão', value: 'acordo com ANTT e TCU; relicitação na B3 em 12/11/2026 vencida pela própria Conasa com 0,01% de desconto' },
    ],
    news: [{ date: '12/11/2026', text: 'Leilão da BR-163 na B3: Conasa vence com desconto de 0,01%.', source: 'Imprensa de infraestrutura' }],
  },
  {
    id: 'aegea',
    match: /aegea|corsan|aguas do rio|águas do rio/i,
    issuer: 'Aegea Saneamento',
    kind: 'Empresa',
    sector: 'Saneamento (Corsan, Águas do Rio e outras)',
    fgc: false,
    about: 'Maior empresa privada de saneamento do país, dona da Corsan (RS) e da Águas do Rio.',
    facts: [
      { label: 'Fitch', value: 'rebaixou de BB- para B+ em 10/06/2026' },
      { label: 'S&P', value: 'rebaixou para BB / brAA, em CreditWatch negativo' },
    ],
    news: [{ date: '04/2026', text: 'Atraso na divulgação do balanço derruba os bonds da Aegea.', source: 'Imprensa econômica' }],
  },
  {
    id: 'brava',
    match: /brava|3r petroleum|enauta/i,
    issuer: 'Brava Energia',
    kind: 'Empresa',
    sector: 'Petróleo e gás',
    fgc: false,
    about: 'Petroleira independente resultante da fusão de 3R e Enauta.',
    facts: [{ label: 'Fitch', value: 'BB, perspectiva elevada para positiva (28/01/2026)' }],
    news: [],
  },
  {
    id: 'natura',
    match: /natura/i,
    issuer: 'Natura',
    kind: 'Empresa',
    sector: 'Cosméticos',
    fgc: false,
    about: 'Fabricante de cosméticos com venda direta (Natura, Avon).',
    facts: [
      { label: 'S&P', value: 'BB, perspectiva negativa (jul/2026)' },
      { label: 'Fitch', value: 'BB+, estável' },
    ],
    news: [],
  },
  {
    id: 'tupy',
    match: /tupy/i,
    issuer: 'Tupy',
    kind: 'Empresa',
    sector: 'Metalurgia (blocos de motor)',
    fgc: false,
    about: 'Fundição de blocos e cabeçotes de motores para caminhões e máquinas.',
    facts: [
      { label: 'Fitch', value: 'BB (rebaixado anteriormente)' },
      { label: 'S&P', value: 'rebaixou com perspectiva negativa (mar/2026)' },
    ],
    news: [],
  },
  {
    id: 'rede-dor',
    match: /rede d.?or/i,
    issuer: 'Rede D\'Or',
    kind: 'Empresa',
    sector: 'Hospitais',
    fgc: false,
    about: 'Maior rede de hospitais privados do país.',
    facts: [{ label: 'Fitch', value: 'AAA(bra)' }],
    news: [],
  },
  {
    id: 'klabin',
    match: /klabin/i,
    issuer: 'Klabin',
    kind: 'Empresa',
    sector: 'Papel e celulose',
    fgc: false,
    about: 'Maior produtora de papéis para embalagens do país.',
    facts: [{ label: 'Fitch', value: 'BB+, perspectiva positiva' }],
    news: [],
  },
  {
    id: 'xp-inc',
    match: /xp inc|xp investimentos s\.?a|\bbanco xp\b/i,
    issuer: 'XP Inc / Banco XP',
    kind: 'Instituição financeira',
    sector: 'Corretora e banco de investimentos',
    fgc: true,
    about: 'Grupo da corretora XP (NASDAQ: XP). CDBs do Banco XP têm FGC.',
    facts: [{ label: 'Fitch', value: 'BB, estável' }],
    news: [],
  },
  {
    id: 'mrv',
    match: /\bmrv\b/i,
    issuer: 'MRV Engenharia',
    kind: 'Empresa',
    sector: 'Construção residencial (Minha Casa Minha Vida)',
    fgc: false,
    about: 'Maior construtora residencial do país, focada em moradia popular.',
    facts: [{ label: 'S&P', value: 'brA reafirmado' }],
    news: [],
  },
  {
    id: 'tesouro',
    match: /tesouro|\bntn-?[bf]\b|\bltn\b|\blft\b|manual:ntnb/i,
    issuer: 'Tesouro Nacional',
    kind: 'Título público federal',
    sector: 'Governo federal',
    fgc: false,
    about: 'Dívida do governo federal: o menor risco de crédito em reais. Não tem FGC (não precisa). Antes do vencimento oscila a mercado.',
    facts: [
      { label: 'Rating soberano', value: 'BB (S&P e Fitch)' },
      { label: 'Taxas de referência (11/12/2026)', value: 'IPCA+ 2032: 7,53%; IPCA+ 2040: 7,16%; Pré 2029: 13,83%; Pré 2032: 14,36%' },
      { label: 'Focus (07/12/2026)', value: 'IPCA 5,18% (2026), 5,32% (2027); Selic 13% no fim de 2027' },
    ],
    news: [{ date: '09/12/2026', text: 'Copom mantém a Selic em 13,75%.', source: 'Banco Central' }],
  },
  {
    id: 'inco',
    match: /\binco\b|ideale|five senses/i,
    issuer: 'Inco (crowdfunding imobiliário)',
    kind: 'Plataforma de crowdlending',
    sector: 'Empréstimos para incorporações imobiliárias',
    fgc: false,
    about: 'Empréstimos para incorporadoras via plataforma regulada pela CVM (Resolução 88). Sem FGC e sem mercado secundário; o retorno depende de cada obra.',
    facts: [{ label: 'Situação', value: 'Ideale Morato e Five Senses com pagamentos em atraso (print de 12/12/2026)' }],
    news: [],
  },
];

export function issuerProfile(i: Pick<Investment, 'name' | 'institution'> & { code?: string | null; id?: string }): IssuerProfile | null {
  const text = `${i.name} ${i.code ?? ''} ${i.id ?? ''}`;
  return ISSUER_PROFILES.find((p) => p.match.test(text)) ?? ISSUER_PROFILES.find((p) => p.id === 'inco' && /inco/i.test(i.institution)) ?? null;
}

/** O que é o tipo de papel: garantia, IR, liquidez. Neutro e genérico. */
export function instrumentNotes(i: Pick<Investment, 'name' | 'assetClass' | 'currency'>): Fact[] {
  const n = i.name;
  const out: Fact[] = [];
  const add = (label: string, value: string) => out.push({ label, value });
  if (/\b(cdb|rdb|lc)\b/i.test(n)) {
    add('Tipo', 'CDB/RDB: empréstimo ao banco');
    add('Garantia', 'FGC até R$ 250 mil por CPF por instituição (teto de R$ 1 mi a cada 4 anos)');
    add('IR', 'tabela regressiva: 22,5% até 180 dias, 15% acima de 2 anos');
  } else if (/\b(lci|lca)\b/i.test(n)) {
    add('Tipo', 'LCI/LCA: título de banco lastreado em crédito imobiliário/agro');
    add('Garantia', 'FGC até R$ 250 mil por CPF por instituição');
    add('IR', 'isento para pessoa física no que foi emitido até 31/12/2026; emissões a partir de 01/01/2027 pagam 5% (Lei 15.588/2026)');
  } else if (/\bcri\b/i.test(n)) {
    add('Tipo', 'CRI: título de securitização lastreado em recebíveis imobiliários');
    add('Garantia', 'sem FGC; depende do devedor e das garantias da operação');
    add('IR', 'isento para pessoa física no que foi emitido até 31/12/2026; emissões a partir de 01/01/2027 pagam 5% (Lei 15.588/2026)');
  } else if (/\bcra\b/i.test(n)) {
    add('Tipo', 'CRA: título de securitização lastreado em recebíveis do agro');
    add('Garantia', 'sem FGC; depende do devedor e das garantias da operação');
    add('IR', 'isento para pessoa física no que foi emitido até 31/12/2026; emissões a partir de 01/01/2027 pagam 5% (Lei 15.588/2026)');
  } else if (/deb[eê]nture|\bdeb\b/i.test(n)) {
    add('Tipo', 'Debênture: empréstimo direto à empresa');
    add('Garantia', 'sem FGC; em geral sem garantia real (quirografária), salvo indicação na escritura');
    add('IR', 'incentivadas (infraestrutura) são isentas; as demais seguem a tabela regressiva');
  } else if (/tesouro|ntn|ltn|lft/i.test(n)) {
    add('Tipo', 'Título público federal');
    add('IR', 'tabela regressiva; custódia B3 de 0,20% a.a. acima de R$ 10 mil');
  }
  if (i.currency === 'USD') add('Moeda', 'em dólar: o valor em reais também varia com o câmbio');
  return out;
}
