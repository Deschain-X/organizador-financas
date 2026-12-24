# Organizador de finanças

App de navegador para acompanhar gastos, patrimônio e investimentos, com atualização automática dos bancos e das cotações e sugestões de redução de gastos e de ajuste da carteira.

## O que ele faz

- **Visão geral:** patrimônio líquido (contas + investimentos + bens − cartão − financiamento), evolução diária, renda e gastos por mês.
- **Gastos:** categorização automática, comparação com a média dos 3 meses anteriores, orçamento por categoria, correção manual de categoria (a correção não se perde nas próximas sincronizações).
- **Carteira:** alocação atual × alocação-alvo, cálculo de onde colocar o próximo aporte sem vender nada, lista de aplicações e dívidas.
- **Sugestões:** orçamento estourado, categorias que subiram, tarifas e juros, assinaturas recorrentes, delivery acima de 15% dos gastos, taxa de poupança abaixo de 20%, reserva de emergência, rebalanceamento, concentração em um único ativo e dívidas mais caras que a renda fixa.
- **Atualização automática:** bancos via Open Finance (MeuPluggy, gratuito) a cada 6 horas; cotações da B3 a cada 15 minutos durante o pregão. A tela se atualiza sozinha a cada minuto.
- **Plano B:** importação de CSV do Nubank (conta e cartão) e OFX de qualquer banco, e cadastro manual.

Os dados ficam só no seu computador, no arquivo `data/financas.db`.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
npm install
cp .env.example .env      # no Windows: copy .env.example .env
npm run build
npm start
```

Abra http://localhost:3000.

Para conhecer as telas com dados fictícios antes de conectar os bancos: `npm run demo` (usa um banco separado, `data/demo.db`).

Para desenvolver: `npm run dev` (interface em http://localhost:5173 com recarga automática) e `npm test`.

## Conectar os bancos (MeuPluggy, gratuito)

1. Crie uma conta em [meu.pluggy.ai](https://meu.pluggy.ai) e conecte, pelo Open Finance, o Banco do Brasil, o Nubank, a XP e a Caixa.
2. Crie uma conta no [dashboard do Pluggy](https://dashboard.pluggy.ai). Em *Customization*, adicione o conector **MeuPluggy**. Em *Applications*, crie uma aplicação de desenvolvimento e copie o `client_id` e o `client_secret` para `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` no `.env`.
3. Reinicie o app (`npm start`) e abra *Contas e ajustes › Conexão com os bancos*. Clique em **Conectar banco**, escolha **MeuPluggy** e autorize. Repita **uma vez para cada banco**. O app guarda cada conexão sozinho e busca os últimos 12 meses na primeira vez.

Se a janela de conexão não abrir, use a aplicação de demonstração do dashboard do Pluggy (escolha MeuPluggy e autorize cada banco) e cole o *Item ID* que ela mostra no campo "Já tem um Item ID?". Também dá para listar os IDs em `PLUGGY_ITEM_IDS` no `.env`, separados por vírgula.

O passo a passo oficial está em [github.com/pluggyai/meu-pluggy](https://github.com/pluggyai/meu-pluggy). O MeuPluggy atualiza os dados uma vez por dia.

**O que vem de cada banco:** saldos e extratos das contas, fatura e compras do cartão, investimentos (posição e saldo) e contratos de empréstimo/financiamento com saldo devedor, parcelas e taxa. Se algum produto não vier (depende do consentimento dado no banco), cadastre à mão em *Contas e ajustes*.

**Imóvel:** o financiamento da Caixa entra como dívida automaticamente. Cadastre o imóvel em *Contas e ajustes › Conta, cartão ou bem* com o tipo *Imóvel, carro ou outro bem*, pelo valor de mercado, para o patrimônio líquido ficar correto.

## Cotações

Sem configuração, as cotações vêm do endpoint público de gráficos do Yahoo Finance. Se preferir uma fonte oficial brasileira, crie um token grátis na [brapi.dev](https://brapi.dev) e coloque em `BRAPI_TOKEN`. O plano grátis da brapi permite 1.000 consultas por mês, então o app espaça as atualizações conforme o número de ativos para não estourar o limite.

## Abrir no celular

Por segurança, sem senha o app só abre no próprio computador. Para usar no celular, defina `APP_PASSWORD` no `.env`, reinicie o app e abra `http://IP-DO-COMPUTADOR:3000` na mesma rede Wi-Fi: o navegador pede a senha (qualquer usuário).

## Cópias de segurança

O app guarda uma cópia do banco por dia em `data/backups` (as últimas 30). Para voltar a uma delas: Ajustes, aba Cópias de segurança.

## Estrutura

```
shared/   regras de negócio puras: categorias, patrimônio, alocação e sugestões (com testes)
server/   API Express, banco SQLite, sincronização Pluggy, cotações, importação de extratos
src/      interface React
scripts/  demo.ts (dados fictícios)
```

As sugestões são calculadas a partir dos seus dados e de regras gerais de finanças pessoais. Não são recomendação de investimento individual.
