import { useEffect, useState, type FormEvent } from 'react';
import { ASSET_CLASSES, CATEGORIES, NON_SPENDING, type Dashboard } from '../../shared/types';
import { api, brl } from '../api';
import { BankConnections } from './BankConnections';

type Kind = 'accounts' | 'investments' | 'liabilities';

export function Settings({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(14);
  const [ipca, setIpca] = useState(4.5);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const foreign = data.investments.find((i) => i.id === 'manual:conta-internacional');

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
        <h2>Alocação-alvo da carteira</h2>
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
        <h2>Orçamento mensal por categoria</h2>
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
        <h2>Projeções de CDI e IPCA</h2>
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
        <h2>Conta internacional (US$)</h2>
        <p className="muted">
          Para a conta em dólar que não vem pelo Open Finance. Informe o saldo em dólares: o app converte pela cotação do dia e atualiza sozinho.
          {foreign && ` Hoje: US$ ${foreign.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} = ${brl(foreign.balance)}.`}
        </p>
        <form
          className="inline"
          onSubmit={(e) => {
            const o = formObj(e);
            void run(() => api.saveForeignAccount({ usd: Number(o.usd), institution: String(o.institution || ''), name: String(o.name || '') }), 'Conta internacional salva.');
          }}
        >
          <label>Instituição<input name="institution" defaultValue={foreign?.institution ?? 'XP Internacional'} style={{ width: 140 }} /></label>
          <label>Nome<input name="name" defaultValue={foreign?.name ?? 'Conta internacional (US$)'} /></label>
          <label>Saldo (US$)<input type="number" name="usd" step="0.01" min="0" required defaultValue={foreign?.quantity ?? ''} /></label>
          <button className="btn primary">{foreign ? 'Atualizar' : 'Adicionar'}</button>
        </form>
      </div>

      <div className="card">
        <h2>Importar extrato (plano B)</h2>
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
        <h2>Cadastro manual</h2>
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

        {(manual(data.accounts).length > 0 || manual(data.investments).length > 0 || manual(data.liabilities).length > 0) && (
          <>
            <h3>Itens cadastrados à mão</h3>
            <table>
              <tbody>
                {manual(data.accounts).map((a) => (
                  <tr key={a.id}><td>{a.institution} · {a.name}</td><td className="num">{brl(a.balance)}</td><td><button className="btn link" onClick={() => remove('accounts', a.id)}>Excluir</button></td></tr>
                ))}
                {manual(data.investments).map((i) => (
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
