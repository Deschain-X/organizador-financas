import { useEffect, useState, type FormEvent } from 'react';
import { ASSET_CLASSES, CATEGORIES, NON_SPENDING, type Dashboard } from '../../shared/types';
import { api, brl, usd } from '../api';
import { BankConnections } from './BankConnections';
import { Download, Globe, ListChecks, PenLine, Percent, Target } from 'lucide-react';
import { Ic } from './Ic';

type Kind = 'accounts' | 'investments' | 'liabilities';

export function Settings({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(14);
  const [ipca, setIpca] = useState(4.5);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const foreign = data.investments.filter((i) => i.currency === 'USD');
  const [fKind, setFKind] = useState('ticker');

  useEffect(() => {
    void api.settings().then((s) => {
      setTargets(s.targets);
      setBudgets(s.budgets);
      setRate(s.referenceRate);
      setIpca(s.ipcaProjection);
    });
  }, []);

  const flash = (m: string) => {
    setMsg(m);
    setErr(null);
    setTimeout(() => setMsg(null), 3000);
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      flash(ok);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const targetSum = Object.values(targets).reduce((s, v) => s + (Number(v) || 0), 0);
  const formObj = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const o = Object.fromEntries(new FormData(e.currentTarget));
    e.currentTarget.reset();
    return o;
  };

  const remove = (kind: Kind, id: string) => run(() => api.remove(kind, id), 'Removido.');
  const manual = <T extends { source: string }>(items: T[]) => items.filter((i) => i.source !== 'pluggy');

  return (
    <div className="stack">
      {msg && <p className="pos">{msg}</p>}
      {err && <p className="error">{err}</p>}

      <BankConnections reload={reload} />

      <div className="card">
        <h2><Ic icon={Target} tone="gold" size="sm" />Alocação-alvo da carteira</h2>
        <p className="muted">Quanto da carteira você quer em cada classe. Precisa somar 100%.</p>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(() => api.saveSettings({ targets }), 'Metas salvas.'); }}>
          {ASSET_CLASSES.map((c) => (
            <label key={c}>{c} (%)
              <input type="number" min="0" max="100" step="1" value={targets[c] ?? ''} onChange={(e) => setTargets({ ...targets, [c]: Number(e.target.value) })} style={{ width: 90 }} />
            </label>
          ))}
          <button className="btn primary">Salvar</button>
          <span className={targetSum === 100 || targetSum === 0 ? 'muted' : 'error'}>Total: {targetSum}%</span>
        </form>
      </div>

      <div className="card">
        <h2><Ic icon={ListChecks} tone="gold" size="sm" />Orçamento mensal por categoria</h2>
        <p className="muted">Deixe em branco as categorias sem limite.</p>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(() => api.saveSettings({ budgets }), 'Orçamentos salvos.'); }}>
          {CATEGORIES.filter((c) => !NON_SPENDING.has(c)).map((c) => (
            <label key={c}>{c}
              <input
                type="number" min="0" step="10" value={budgets[c] ?? ''}
                onChange={(e) => {
                  const next = { ...budgets };
                  if (e.target.value === '') delete next[c];
                  else next[c] = Number(e.target.value);
                  setBudgets(next);
                }}
              />
            </label>
          ))}
          <button className="btn primary">Salvar</button>
        </form>
      </div>

      <div className="card">
        <h2><Ic icon={Percent} tone="blue" size="sm" />Projeções de CDI e IPCA</h2>
        <p className="muted">
          Usadas para calcular quanto cada título vale no vencimento e para dizer se vale mais amortizar uma dívida ou investir. Use a média que você
          espera até os vencimentos e atualize de vez em quando.
        </p>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(() => api.saveSettings({ referenceRate: rate, ipcaProjection: ipca }), 'Projeções salvas.'); }}>
          <label>CDI (% a.a.)<input type="number" step="0.01" value={rate} onChange={(e) => setRate(Number(e.target.value))} /></label>
          <label>IPCA (% a.a.)<input type="number" step="0.01" value={ipca} onChange={(e) => setIpca(Number(e.target.value))} /></label>
          <button className="btn primary">Salvar</button>
        </form>
      </div>

      <div className="card">
        <h2><Ic icon={Globe} tone="gold" size="sm" />Conta internacional (XP Global)</h2>
        <p className="muted">
          Ela não vem pelo Open Finance: cadastre cada ativo uma vez. Ações, ETFs e REITs pelo ticker e quantidade: o preço em dólar se atualiza
          sozinho. Bonds e fundos pelo saldo e valor aplicado que aparecem no app da XP: atualize de vez em quando salvando de novo com o mesmo nome.
          Tudo é convertido para reais pela cotação do dólar do dia.
        </p>
        <form
          className="inline"
          onSubmit={(e) => {
            const o = formObj(e);
            const n = (v: unknown) => (v === '' || v === undefined ? null : Number(v));
            const kind = String(o.kind);
            const body =
              kind === 'ticker'
                ? { ticker: String(o.ticker || ''), quantity: Number(o.quantity), avgPrice: n(o.avgPrice), purchaseFx: n(o.purchaseFx) }
                : kind === 'cash'
                  ? { value: Number(o.value) }
                  : { kind, name: String(o.name || ''), value: Number(o.value), invested: n(o.invested), rate: n(o.rate), dueDate: String(o.dueDate || '') || undefined, purchaseFx: n(o.purchaseFx) };
            void run(() => api.saveForeignPosition(body), 'Posição salva.');
          }}
        >
          <label>Tipo
            <select name="kind" value={fKind} onChange={(e) => setFKind(e.target.value)}>
              <option value="ticker">Ação, ETF ou REIT</option>
              <option value="bond">Bond (renda fixa)</option>
              <option value="fund">Fundo</option>
              <option value="cash">Caixa em US$</option>
            </select>
          </label>
          {fKind === 'ticker' && (
            <>
              <label>Ticker<input name="ticker" placeholder="VOO" required style={{ width: 90 }} /></label>
              <label>Cotas<input type="number" name="quantity" step="any" min="0" required style={{ width: 110 }} /></label>
              <label>Preço médio (US$)<input type="number" name="avgPrice" step="any" min="0" style={{ width: 110 }} /></label>
            </>
          )}
          {(fKind === 'bond' || fKind === 'fund') && <label>Nome<input name="name" required placeholder={fKind === 'bond' ? 'Klabin SA' : 'JP Morgan Global High Yield'} /></label>}
          {fKind !== 'ticker' && <label>Saldo hoje (US$)<input type="number" name="value" step="any" min="0" required style={{ width: 110 }} /></label>}
          {(fKind === 'bond' || fKind === 'fund') && <label>Valor aplicado (US$)<input type="number" name="invested" step="any" min="0" style={{ width: 110 }} /></label>}
          {fKind === 'bond' && (
            <>
              <label>Rentab. anual mínima (%)<input type="number" name="rate" step="any" style={{ width: 80 }} /></label>
              <label>Vencimento<input type="date" name="dueDate" required /></label>
            </>
          )}
          {fKind !== 'cash' && <label>Dólar na compra (R$)<input type="number" name="purchaseFx" step="any" min="0" style={{ width: 90 }} /></label>}
          <button className="btn primary">Salvar</button>
        </form>
        {foreign.length > 0 && (
          <table style={{ marginTop: 12 }}>
            <thead><tr><th>Ativo</th><th className="num">Cotas / aplicado</th><th className="num">Preço (US$)</th><th className="num">Valor (US$)</th><th className="num">Valor (R$)</th><th /></tr></thead>
            <tbody>
              {foreign.map((i) => (
                <tr key={i.id}>
                  <td>{i.code ?? i.name}</td>
                  <td className="num">{i.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                  <td className="num">{i.code ? usd(i.price ?? 0) : i.dueDate ? `vence ${i.dueDate.split('-').reverse().join('/')}` : '—'}</td>
                  <td className="num">{usd((i.quantity ?? 0) * (i.price ?? 1))}</td>
                  <td className="num">{brl(i.balance)}</td>
                  <td><button className="btn link" onClick={() => remove('investments', i.id)}>Excluir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2><Ic icon={Download} size="sm" />Importar extrato (plano B)</h2>
        <p className="muted">CSV da conta ou do cartão do Nubank, ou OFX de qualquer banco (BB, Caixa, XP). Lançamentos repetidos não são duplicados.</p>
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const file = f.get('file') as File;
            void run(async () => {
              const r = await api.importStatement(String(f.get('account')), await file.text());
              flash(`${r.imported} lançamentos importados.`);
            }, 'Importado.');
          }}
        >
          <label>Conta
            <select name="account">
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.institution} {a.name}</option>)}
              <option value="import:nubank-conta">Nubank conta</option>
              <option value="import:nubank-cartao">Nubank cartão</option>
              <option value="import:bb">Banco do Brasil</option>
              <option value="import:caixa">Caixa</option>
              <option value="import:xp">XP</option>
            </select>
          </label>
          <label>Arquivo<input type="file" name="file" accept=".csv,.ofx,.txt" required /></label>
          <button className="btn primary">Importar</button>
        </form>
      </div>

      <div className="card">
        <h2><Ic icon={PenLine} tone="navy" size="sm" />Cadastro manual</h2>
        <p className="muted">Para o que a conexão automática não trouxer. Itens vindos dos bancos aparecem sozinhos e não precisam de cadastro.</p>

        <h3>Conta, cartão ou bem</h3>
        <p className="muted">Cadastre o imóvel financiado pelo valor de mercado: assim o patrimônio considera o bem, e não só a dívida.</p>
        <form className="inline" onSubmit={(e) => { const o = formObj(e); void run(() => api.addAccount(o), 'Conta salva.'); }}>
          <label>Banco<input name="institution" required placeholder="Banco do Brasil" /></label>
          <label>Nome<input name="name" required placeholder="Conta corrente" /></label>
          <label>Tipo<select name="kind"><option value="conta">Conta</option><option value="poupanca">Poupança</option><option value="cartao">Cartão (fatura)</option><option value="bem">Imóvel, carro ou outro bem</option></select></label>
          <label>Saldo ou valor (R$)<input type="number" name="balance" step="0.01" required /></label>
          <button className="btn">Adicionar</button>
        </form>

        <h3>Investimento</h3>
        <form className="inline" onSubmit={(e) => { const o = formObj(e); void run(() => api.addInvestment(o), 'Investimento salvo.'); }}>
          <label>Ticker (se for bolsa)<input name="code" placeholder="PETR4" style={{ width: 100 }} /></label>
          <label>Nome<input name="name" placeholder="CDB Banco X 2028" /></label>
          <label>Classe<select name="assetClass"><option value="">Automática pelo ticker</option>{ASSET_CLASSES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Instituição<input name="institution" defaultValue="XP" style={{ width: 100 }} /></label>
          <label>Quantidade<input type="number" name="quantity" step="any" /></label>
          <label>Saldo (R$, se não for bolsa)<input type="number" name="balance" step="0.01" /></label>
          <button className="btn">Adicionar</button>
        </form>

        <h3>Financiamento ou empréstimo</h3>
        <form className="inline" onSubmit={(e) => { const o = formObj(e); void run(() => api.addLiability(o), 'Dívida salva.'); }}>
          <label>Nome<input name="name" defaultValue="Financiamento imobiliário" /></label>
          <label>Banco<input name="institution" defaultValue="Caixa" style={{ width: 100 }} /></label>
          <label>Saldo devedor (R$)<input type="number" name="outstanding" step="0.01" required /></label>
          <label>Parcela (R$)<input type="number" name="installment" step="0.01" /></label>
          <label>Parcelas restantes<input type="number" name="remainingInstallments" /></label>
          <label>Juros (% a.a.)<input type="number" name="annualRate" step="0.01" /></label>
          <button className="btn">Adicionar</button>
        </form>

        {(manual(data.accounts).length > 0 || manual(data.investments.filter((i) => i.currency !== 'USD')).length > 0 || manual(data.liabilities).length > 0) && (
          <>
            <h3>Itens cadastrados à mão</h3>
            <table>
              <tbody>
                {manual(data.accounts).map((a) => (
                  <tr key={a.id}><td>{a.institution} · {a.name}</td><td className="num">{brl(a.balance)}</td><td><button className="btn link" onClick={() => remove('accounts', a.id)}>Excluir</button></td></tr>
                ))}
                {manual(data.investments.filter((i) => i.currency !== 'USD')).map((i) => (
                  <tr key={i.id}><td>{i.code ?? i.name} · {i.assetClass}</td><td className="num">{brl(i.balance)}</td><td><button className="btn link" onClick={() => remove('investments', i.id)}>Excluir</button></td></tr>
                ))}
                {manual(data.liabilities).map((l) => (
                  <tr key={l.id}><td>{l.institution} · {l.name}</td><td className="num">{brl(l.outstanding)}</td><td><button className="btn link" onClick={() => remove('liabilities', l.id)}>Excluir</button></td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
