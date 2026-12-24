import { useEffect, useState } from 'react';
import { ASSET_CLASSES, CATEGORIES, NON_SPENDING, type Dashboard } from '../../shared/types';
import { api, brl, usd } from '../api';
import { BankConnections } from './BankConnections';
import { Download, Globe, ListChecks, PenLine, Percent, Target } from 'lucide-react';
import { Ic } from './Ic';
import { Backups } from './Backups';
import { CardTable, removeWithUndo, SaveForm, SidePanel } from './Kit';
import type { Account, Investment, Liability } from '../../shared/types';

type Kind = 'accounts' | 'investments' | 'liabilities';

export function Settings({ data, reload, sub }: { data: Dashboard; reload: () => Promise<void>; sub: string }) {
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(14);
  const [ipca, setIpca] = useState(4.5);
  const [auto, setAuto] = useState(true);
  const [source, setSource] = useState<{ cdi: string; ipca: string } | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const foreign = data.investments.filter((i) => i.currency === 'USD');
  const [fKind, setFKind] = useState('ticker');

  const load = () => api.settings().then((s) => {
    setTargets(s.targets);
    setBudgets(s.budgets);
    setRate(s.referenceRate);
    setIpca(s.ipcaProjection);
    setAuto(s.ratesAuto);
    setSource(s.ratesSource);
    setLoadErr(null);
  }).catch((e) => setLoadErr((e as Error).message));
  useEffect(() => void load(), []);
  /** Salva e atualiza a tela; o erro aparece ao lado do botão e o que foi digitado fica no formulário. */
  const run = async (fn: () => Promise<unknown>, ok: string) => { await fn(); await reload(); return ok; };

  const targetSum = Object.values(targets).reduce((s, v) => s + (Number(v) || 0), 0);
  const remove = (kind: Kind, id: string, name: string) => removeWithUndo(kind, id, name, reload);
  const manual = <T extends { source: string }>(items: T[]) => items.filter((i) => i.source !== 'pluggy');

  return (
    <div className="stack">
      {loadErr && <div className="alert" role="alert"><span>Não deu para carregar os ajustes: {loadErr}</span><button className="btn" onClick={() => void load()}>Tentar de novo</button></div>}

      {sub === 'copias' && <Backups reload={reload} />}
      {sub === 'bancos' && <BankConnections reload={reload} />}
      {sub === 'metas' && <>

      <div className="card">
        <h2><Ic icon={Target} tone="gold" size="sm" />Alocação-alvo da carteira</h2>
        <p className="muted">Quanto da carteira você quer em cada classe. Precisa somar 100%.</p>
        <SaveForm label="Salvar" save={() => run(() => api.saveSettings({ targets }), 'Alocação salva.')} extra={<span className={Math.abs(targetSum - 100) < 0.5 || targetSum === 0 ? 'muted' : 'error'}>Total: {targetSum}%</span>}>
          {ASSET_CLASSES.map((c) => (
            <label key={c}>{c} (%)
              <input type="number" min="0" max="100" step="1" value={targets[c] ?? ''} onChange={(e) => setTargets({ ...targets, [c]: Number(e.target.value) })} style={{ width: 90 }} />
            </label>
          ))}
        </SaveForm>
      </div>

      <div className="card">
        <h2><Ic icon={ListChecks} tone="gold" size="sm" />Orçamento mensal por categoria</h2>
        <p className="muted">Deixe em branco as categorias sem limite.</p>
        <SaveForm label="Salvar" save={() => run(() => api.saveSettings({ budgets }), 'Orçamentos salvos.')}>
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
        </SaveForm>
      </div>

      <div className="card">
        <h2><Ic icon={Percent} tone="blue" size="sm" />Projeções de CDI e IPCA</h2>
        <p className="muted">Usadas para estimar quanto cada título vale no vencimento e nas projeções.</p>
        <div className="period-toggle" role="group" aria-label="Origem das taxas">
          <button type="button" aria-pressed={auto} onClick={() => void run(() => api.saveSettings({ ratesAuto: true }), '').then(load).catch((e) => setLoadErr((e as Error).message))}>Automático</button>
          <button type="button" aria-pressed={!auto} onClick={() => setAuto(false)}>À mão</button>
        </div>
        {auto ? (
          <p>CDI de <b>{rate.toLocaleString('pt-BR')}%</b> ao ano <span className="muted">({source?.cdi})</span><br />IPCA de <b>{ipca.toLocaleString('pt-BR')}%</b> ao ano <span className="muted">({source?.ipca})</span></p>
        ) : (
          <SaveForm label="Salvar" save={() => run(() => api.saveSettings({ referenceRate: rate, ipcaProjection: ipca, ratesAuto: false }), 'Taxas salvas.')}>
            <label>CDI (% a.a.)<input type="number" step="0.01" min="0" max="99" required value={rate} onChange={(e) => setRate(Number(e.target.value))} /></label>
            <label>IPCA (% a.a.)<input type="number" step="0.01" min="0" max="99" required value={ipca} onChange={(e) => setIpca(Number(e.target.value))} /></label>
          </SaveForm>
        )}
      </div>
      </>}

      {sub === 'cadastro' && <>
      <div className="card">
        <h2><Ic icon={Globe} tone="gold" size="sm" />Conta internacional (XP Global)</h2>
        <p className="muted">
          Ela não vem pelo Open Finance: cadastre cada ativo uma vez. Ações, ETFs e REITs pelo ticker e quantidade: o preço em dólar se atualiza
          sozinho. Bonds e fundos pelo saldo e valor aplicado que aparecem no app da XP: atualize de vez em quando salvando de novo com o mesmo nome.
          Tudo é convertido para reais pela cotação do dólar do dia.
        </p>
        <SaveForm
          label="Salvar"
          clear
          save={(o) => {
            const n = (v: unknown) => (v === '' || v === undefined ? null : Number(v));
            const kind = String(o.kind);
            const body =
              kind === 'ticker'
                ? { ticker: String(o.ticker || ''), quantity: Number(o.quantity), avgPrice: n(o.avgPrice), purchaseFx: n(o.purchaseFx) }
                : kind === 'cash'
                  ? { value: Number(o.value) }
                  : { kind, name: String(o.name || ''), value: Number(o.value), invested: n(o.invested), rate: n(o.rate), dueDate: String(o.dueDate || '') || undefined, purchaseFx: n(o.purchaseFx) };
            return run(() => api.saveForeignPosition(body), 'Posição salva.');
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
        </SaveForm>
        {foreign.length > 0 && (
          <CardTable>
            <thead><tr><th>Ativo</th><th className="num">Cotas / aplicado</th><th className="num">Preço (US$)</th><th className="num">Valor (US$)</th><th className="num">Valor (R$)</th><th /></tr></thead>
            <tbody>
              {foreign.map((i) => (
                <tr key={i.id}>
                  <td>{i.code ?? i.name}</td>
                  <td className="num">{i.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</td>
                  <td className="num">{i.code ? usd(i.price ?? 0) : i.dueDate ? `vence ${i.dueDate.split('-').reverse().join('/')}` : '—'}</td>
                  <td className="num">{usd((i.quantity ?? 0) * (i.price ?? 1))}</td>
                  <td className="num">{brl(i.balance)}</td>
                  <td><button className="btn link" onClick={() => remove('investments', i.id, i.code ?? i.name)}>Excluir</button></td>
                </tr>
              ))}
            </tbody>
          </CardTable>
        )}
      </div>

      </>}
      {sub === 'bancos' && <ImportStatement data={data} reload={reload} />}
      {sub === 'cadastro' && <div className="card">
        <h2><Ic icon={PenLine} tone="navy" size="sm" />Cadastro manual</h2>
        <p className="muted">Para o que a conexão automática não trouxer. Itens vindos dos bancos aparecem sozinhos e não precisam de cadastro.</p>

        <h3>Conta, cartão ou bem</h3>
        <p className="muted">Cadastre o imóvel financiado pelo valor de mercado: assim o patrimônio considera o bem, e não só a dívida.</p>
        <SaveForm label="Adicionar" primary={false} clear save={(o) => run(() => api.addAccount(o), 'Conta salva.')}>
          <label>Banco<input name="institution" required placeholder="Banco do Brasil" /></label>
          <label>Nome<input name="name" required placeholder="Conta corrente" /></label>
          <label>Tipo<select name="kind"><option value="conta">Conta</option><option value="poupanca">Poupança</option><option value="cartao">Cartão (fatura)</option><option value="bem">Imóvel, carro ou outro bem</option></select></label>
          <label>Saldo ou valor (R$)<input type="number" name="balance" step="0.01" required /></label>
        </SaveForm>

        <h3>Investimento</h3>
        <SaveForm label="Adicionar" primary={false} clear save={(o) => run(() => api.addInvestment(o), 'Investimento salvo.')}>
          <label>Ticker (se for bolsa)<input name="code" placeholder="PETR4" style={{ width: 100 }} /></label>
          <label>Nome<input name="name" placeholder="CDB Banco X 2028" /></label>
          <label>Classe<select name="assetClass"><option value="">Automática pelo ticker</option>{ASSET_CLASSES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Instituição<input name="institution" defaultValue="XP" style={{ width: 100 }} /></label>
          <label>Quantidade<input type="number" name="quantity" step="any" /></label>
          <label>Saldo (R$, se não for bolsa)<input type="number" name="balance" step="0.01" /></label>
        </SaveForm>

        <h3>Financiamento ou empréstimo</h3>
        <SaveForm label="Adicionar" primary={false} clear save={(o) => run(() => api.addLiability(o), 'Dívida salva.')}>
          <label>Nome<input name="name" defaultValue="Financiamento imobiliário" /></label>
          <label>Banco<input name="institution" defaultValue="Caixa" style={{ width: 100 }} /></label>
          <label>Saldo devedor (R$)<input type="number" name="outstanding" step="0.01" required /></label>
          <label>Parcela (R$)<input type="number" name="installment" step="0.01" /></label>
          <label>Parcelas restantes<input type="number" name="remainingInstallments" /></label>
          <label>Juros (% a.a.)<input type="number" name="annualRate" step="0.01" /></label>
        </SaveForm>

        {(manual(data.accounts).length > 0 || manual(data.investments.filter((i) => i.currency !== 'USD')).length > 0 || manual(data.liabilities).length > 0) && (
          <>
            <h3>Itens cadastrados à mão</h3>
            <CardTable className="manual-table">
              <tbody>
                {manual(data.accounts).map((a) => (
                  <tr key={a.id}><td>{a.institution} · {a.name}</td><td className="num">{brl(a.balance)}</td><td className="num"><button className="btn link" onClick={() => setEditing({ kind: 'accounts', item: a })}>Editar</button> <button className="btn link" onClick={() => remove('accounts', a.id, a.name)}>Excluir</button></td></tr>
                ))}
                {manual(data.investments.filter((i) => i.currency !== 'USD')).map((i) => (
                  <tr key={i.id}><td>{i.code ?? i.name} · {i.assetClass}</td><td className="num">{brl(i.balance)}</td><td className="num"><button className="btn link" onClick={() => setEditing({ kind: 'investments', item: i })}>Editar</button> <button className="btn link" onClick={() => remove('investments', i.id, i.code ?? i.name)}>Excluir</button></td></tr>
                ))}
                {manual(data.liabilities).map((l) => (
                  <tr key={l.id}><td>{l.institution} · {l.name}</td><td className="num">{brl(l.outstanding)}</td><td className="num"><button className="btn link" onClick={() => setEditing({ kind: 'liabilities', item: l })}>Editar</button> <button className="btn link" onClick={() => remove('liabilities', l.id, l.name)}>Excluir</button></td></tr>
                ))}
              </tbody>
            </CardTable>
          </>
        )}
      </div>
      }
      {editing && <EditItem editing={editing} close={() => setEditing(null)} save={(fn) => run(fn, 'Alteração salva.')} />}
    </div>
  );
}

type Editing = { kind: 'accounts'; item: Account } | { kind: 'investments'; item: Investment } | { kind: 'liabilities'; item: Liability };

/** Editar um item cadastrado à mão, no painel lateral. */
function EditItem({ editing, close, save }: { editing: Editing; close: () => void; save: (fn: () => Promise<unknown>) => Promise<string> }) {
  const num = (name: string, label: string, v: number | null | undefined, required = false) => <label>{label}<input type="number" step="any" name={name} defaultValue={v ?? ''} required={required} /></label>;
  const { kind, item } = editing;
  const submit = async (o: Record<string, string>) => {
    await save(() => (kind === 'accounts' ? api.addAccount({ ...item, ...o }) : kind === 'investments' ? api.addInvestment({ ...item, ...o, purchaseDate: o.purchaseDate || null, dueDate: o.dueDate || null, balance: (item as Investment).code ? null : o.balance }) : api.addLiability({ ...item, ...o })));
    close();
  };
  return (
    <SidePanel title={`Editar ${item.name}`} onClose={close}>
      <SaveForm label="Salvar" save={submit} className="inline stacked">
        <label>Nome<input name="name" defaultValue={item.name} required /></label>
        <label>{kind === 'accounts' ? 'Banco ou tipo' : 'Instituição'}<input name="institution" defaultValue={item.institution} required /></label>
        {editing.kind === 'accounts' && num('balance', 'Saldo ou valor (R$)', editing.item.balance, true)}
        {editing.kind === 'investments' && (editing.item.code ? num('quantity', 'Quantidade', editing.item.quantity, true) : num('balance', 'Saldo (R$)', editing.item.balance, true))}
        {editing.kind === 'investments' && <>
          {num('amountOriginal', 'Valor aplicado (R$)', editing.item.amountOriginal)}
          <label>Data da compra<input type="date" name="purchaseDate" defaultValue={editing.item.purchaseDate ?? ''} /></label>
          <label>Vencimento<input type="date" name="dueDate" defaultValue={editing.item.dueDate ?? ''} /></label>
        </>}
        {editing.kind === 'liabilities' && <>
          {num('outstanding', 'Saldo devedor (R$)', editing.item.outstanding, true)}
          {num('installment', 'Parcela (R$)', editing.item.installment)}
          {num('remainingInstallments', 'Parcelas restantes', editing.item.remainingInstallments)}
          {num('annualRate', 'Juros (% a.a.)', editing.item.annualRate)}
        </>}
      </SaveForm>
    </SidePanel>
  );
}

function ImportStatement({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  return (
    <div className="card">
      <h2><Ic icon={Download} size="sm" />Importar extrato (plano B)</h2>
      <p className="muted">CSV da conta ou do cartão do Nubank, ou OFX de qualquer banco (BB, Caixa, XP). Lançamentos repetidos não são duplicados.</p>
      <SaveForm
        label="Importar"
        save={async (v, form) => {
          const file = new FormData(form).get('file') as File;
          const r = await api.importStatement(v.account, await file.text());
          await reload();
          if (r.imported === 0) throw new Error('não achei lançamentos neste arquivo.');
          return `${r.imported} lançamentos importados.`;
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
      </SaveForm>
    </div>
  );
}
