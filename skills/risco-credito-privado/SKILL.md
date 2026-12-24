---
name: risco-credito-privado
description: Use ao analisar, pontuar ou revisar o risco de crédito de emissores de renda fixa privada no Brasil (bancos de CDB/LCA/LCI/RDB, debêntures, CRI, CRA, fundos de crédito, bonds e crowdfunding) e ao atualizar o score 0 a 100 do Organizador de finanças do André. Use também quando ele perguntar "esse banco é seguro?", "qual o risco desse CRI?", "o score caiu, por quê?", pedir para incluir um emissor novo, revisar ratings, conferir FGC ou checar se uma taxa alta esconde risco, mesmo sem falar em "score".
---

# Risco de crédito privado: score 0 a 100

O objetivo é uma nota **calibrada**: o número tem de corresponder a uma chance de calote que se sustenta em
dados históricos, não a uma impressão. Por isso toda nota nasce de uma probabilidade de calote (PD) e toda PD
tem fonte e data.

Regra do André: informação neutra e de qualidade. Nunca diga "compre", "venda", "resgate" ou "mantenha".
Descreva o risco, os fatos e as fontes; a decisão é dele.

**Como mostrar ao André:** a tela mostra o RISCO = 100 − nota de solidez. Risco 0 = Tesouro (mais seguro),
100 = calote (mais arriscado). Ele pediu assim (16/12/2026): número baixo tem de ser produto seguro. Internamente o
motor continua calculando a nota de solidez (`value`, 0 a 100, maior = mais sólido); converta com `riskOf`.

**Régua única do produto (pedido do André, 16/12/2026):** tudo se compara na mesma escala, Tesouro, bancos,
empresas, fundos e crowdfunding. CDB, LCA, LCI, LC e RDB dentro do FGC (R$ 250 mil por CPF por conglomerado)
ficam com risco ≈ 5. A parte acima do limite tem o risco cheio do banco, e o resultado é a média ponderada das
chances de calote (`productRisk` em credit-score.ts). Papel sem FGC tem o risco do emissor. O risco do emissor
sozinho aparece ao lado, como detalhe. Acima de R$ 1 milhão coberto somando todos os bancos, mostrar o aviso do
teto de 4 anos.

## Onde mora no app

Repositório `organizador-financas` (TypeScript). Arquitetura de base única: as telas só leem.

| Arquivo | Papel |
|---|---|
| `shared/credit-issuers.ts` | Tabela pesquisada: emissores, CNPJ, códigos (CRI/CRA/debêntures), ratings, sinal de mercado, nota-sombra, piso de PD, alertas, fontes, data. **É o que se atualiza.** |
| `shared/credit-score.ts` | Motor puro: régua rating→PD, PD de mercado, combinação, score, `creditOf` (carteira) e `scoreRadarItem` (radar de produtos). |
| `shared/model.ts` | `buildModel` anexa `credit` e `fgc` a cada posição. |
| `src/components/CreditScore.tsx` | Selo "score N" na Carteira e seção "Risco de crédito" no Relatório do ativo. |
| `shared/credit-score.test.ts` | Testes de calibração e casos reais. Rodar `npx vitest run shared/credit-score.test.ts`. |
| `shared/credit-market.ts` / `server/credit.ts` | Sinal de mercado do dia, histórico de notas e fila de análise. |
| `scripts/credit-dump.ts` | `npx tsx scripts/credit-dump.ts` lista o score de cada investimento do banco local para conferência. |

Antes de mexer em código: backup do `data/financas.db` (better-sqlite3 `db.backup`) em `data/backups/`.

## A máquina (roda sozinha a cada importação)

O score não é uma foto: ele roda de novo toda vez que entra dado novo.

- **Radar de produtos** (`server/radar.ts`, a cada 3 h e no botão atualizar): mede o sinal de mercado do dia
  (`shared/credit-market.ts`), guarda em `creditMarket` e pontua todos os produtos.
- **Carteira** (sincronização Pluggy, importação de arquivo, lançamento manual, exterior): `server/credit.ts`
  `recordCreditRun` roda de novo e grava em `credit_history` só o que mudou.
- **Sinal de mercado automático**: para cada grupo de pares (mesmo tipo de taxa, mesma isenção de IR, prazo
  parecido, mercado secundário separado de prateleira de banco) a régua do dia é o 10º percentil. Excesso do
  emissor = mediana de quanto os produtos dele pagam acima da régua. PD = (excesso − 0,6 p.p.) ÷ 60%, mínimo 0,3%.
- **Emissor pesquisado**: rating + taxa ANBIMA do dia (se o papel guardado na pesquisa for específico, como um
  CRA, os dois sinais contam pela metade). Banco pesquisado não usa a taxa de prateleira (o FGC distorce).
- **Emissor novo sem pesquisa**: nota estimada só pela taxa, teto 75, marcada com * e "estimado pela taxa".
  Entra na **fila de análise** (`GET /api/credit`, painel no fim da Carteira): primeiro o que está na carteira,
  depois os mais ofertados. `npx tsx scripts/credit-run.ts` roda tudo na hora e lista a fila.

**Trabalho recorrente com esta skill**: pegar o topo da fila, pesquisar (passos abaixo), incluir em
`credit-issuers.ts` com CNPJ (casa pela raiz de 8 dígitos), rodar testes e `credit-run`. A nota passa de
estimada para pesquisada na próxima importação.

## Método

1. **Quem paga?** Identifique o devedor real.
   - CDB/LCA/LCI/RDB/LC: o banco emissor. Coberto pelo FGC.
   - Debênture: a empresa emissora.
   - CRI/CRA: o **devedor do lastro**, nunca a securitizadora (True, Opea, Virgo, Eco, Vert são só veículos).
     Ache pelo código em ANBIMA Data (`data.anbima.com.br/certificado-de-recebiveis/<CÓDIGO>/caracteristicas`)
     ou pelo título da emissão (Clube FII, prospecto). Se não achar em fonte pública, **não invente**: ponha o
     código em `UNRESOLVED_CODES` e o app mostra "score ?" com o motivo.
   - Fundo de crédito: carteira do fundo; sem rating, use nota-sombra pela política e pelo histórico.
   - Crowdfunding imobiliário: SPE do projeto, normalmente sem rating; piso de PD alto se houver atraso.

2. **Rating → PD em 1 ano.** Use a escala e a agência da nota mais recente.

   Escala global (S&P, médias 1981-2024, PD 1 ano): AAA 0,00% · AA 0,02% · A 0,05% · BBB 0,14% · BB 0,56% ·
   B 2,93% · CCC/C 26,12%. Degraus intermediários interpolados em log. 5 anos: BBB 1,36%, BB 5,75%,
   B 15,6%, CCC 46,5%.

   Escala nacional (brAAA, AAA(bra), AAA.br): brAAA ≈ BB global (o Brasil é BB/Ba1 e a tabela de
   correspondência da S&P põe brAAA a partir de BB+ global). Desce até brCCC ≈ CCC global.
   Valores usados: AAA 0,56% · AA 0,85% · A 1,8% · BBB 3,5% · BB 8% · B 16% · CCC 26,1%.

   Moody's convertida (Aa3→AA-, Ba1→BB+, B1→B+...). Duas notas: vale a pior. Três ou mais: a mediana.
   Perspectiva ou observação negativa: PD × 1,3.

3. **Mercado → PD implícita.** Spread sobre o título público de prazo parecido (IPCA+ contra NTN-B,
   prefixado contra LTN/NTN-F, CDI+ contra zero):
   `PD = max(0,3%; (spread − 1,5 p.p. de liquidez) ÷ 60% de perda)`.
   Use a taxa indicativa ANBIMA quando houver (é negociação real); taxa de emissão vale menos.
   Taxa muito acima dos pares é o alerta mais rápido que existe: o mercado costuma enxergar antes da agência.

4. **Combinar.** Com rating e mercado: média geométrica das duas PDs. Com uma só fonte: ela.
   Sem rating público: nota-sombra em escala nacional com o motivo escrito (porte, alavancagem, setor,
   controlador), e confiança "baixa".

5. **Pisos para fatos graves.** Recuperação judicial ou extrajudicial, atraso de pagamento, troca forçada de
   dívida, Basileia abaixo do mínimo, intervenção/venda forçada, operação policial: `floorPd` com o motivo.
   Referências: CCC 26,12%; inadimplente ou em RJ 40% ou mais.

6. **Score.** `score = clamp(round(153 − 38,9 × log10(PD em pontos-base)), 0, 95)`; Tesouro = 100.
   Pontos de calibração: brAAA/BB ≈ 85 · BB- ≈ 75 · B ≈ 57 · CCC ≈ 20 · calote = 0.
   Faixas de texto: ≥95 muito baixo · ≥80 baixo · ≥70 baixo a moderado · ≥60 moderado · ≥45 elevado ·
   ≥25 alto · abaixo muito alto.

7. **Prazo.** PD até o vencimento = `1 − (1 − PD)^anos`. Mostre as duas (1 ano e até o vencimento).

8. **FGC.** R$ 250 mil por CPF por conglomerado (somando CDB, LCA, LCI, RDB, LC do mesmo grupo) e teto de
   R$ 1 milhão a cada 4 anos. Acima do limite, o excedente tem o risco cheio do banco: o app marca
   `fgc.overLimit`. Debênture, CRI, CRA e fundo não têm FGC.

## Conferência de calibração (backtest)

Casos que o método tem de pegar com antecedência, usados para checar se a régua não está frouxa:
- **Americanas (jan/2023)**: rating brAAA e spreads baixos até a véspera; nenhum dos dois sinais pegou. Lição: o score é
  probabilístico, fraude contábil não aparece em PD; registre em `flags` qualquer dúvida de auditoria.
- **Light (2023)**: spreads abriram meses antes da RJ; a PD de mercado teria levado a nota abaixo de 45.
- **GPA / fundos de recuperação**: rating CCC(bra) e piso de 40%; score de um dígito a ~20 é o esperado.
Se um caso desses sair acima de 60, a régua está errada, não o caso.

## Fontes, em ordem de preferência

1. Agências: S&P (`disclosure.spglobal.com`), Fitch (`fitchratings.com`), Moody's Local (`moodyslocal.com.br`).
   Data da ação de rating sempre anotada.
2. ANBIMA Data: características e taxa indicativa de debêntures, CRI e CRA.
3. Banco Central: IF.data (Basileia, lucro, inadimplência por banco), comunicados de intervenção/liquidação.
4. Fatos relevantes na CVM / RI da empresa: RJ, reperfilamento, troca de dívida, venda de controle.
5. Tesouro Direto: taxas de referência do dia para o spread.
6. Imprensa econômica só para achar o fato; a fonte citada deve ser a primária.

Páginas da S&P e de algumas corretoras bloqueiam leitura automática; use as fontes secundárias que
reproduzem a tabela de default e cite as duas.

## Como incluir ou atualizar um emissor

1. Ache devedor, CNPJ e códigos. 2. Leia ratings e taxa indicativa com data. 3. Preencha a entrada em
`credit-issuers.ts` (`ratings`, `market`, `shadow` se faltar rating, `floorPd` se houver fato grave, `flags`,
`sources` com URL, `asOf`, `confidence`). 4. Atualize `CREDIT_RESEARCH_DATE`. 5. Rode os testes e o
`credit-dump`, e compare com a nota anterior: mudança de mais de 10 pontos precisa de um fato que a explique.
6. Sem fonte pública, deixe sem score e explique; um "?" honesto vale mais que um número inventado.

## Como reportar ao André

Curto e neutro: "Banco X, score 70 (risco baixo a moderado). Chance de calote em 1 ano ≈ 1,4%, até o
vencimento ≈ 3%. Base: brAA- S&P de 15/01/2026 e taxa de mercado em linha com os pares. Fora do FGC: R$ 112 mil."
Sem recomendação de compra ou venda.
