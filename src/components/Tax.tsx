import { useEffect, useState } from 'react';
import { Coins, Download, FileSpreadsheet, FolderOpen, Undo2 } from 'lucide-react';
import type { TaxIncome, TaxReport } from '../../shared/tax-report';
import { api, brl, dateBr } from '../api';
import { Ic } from './Ic';
import { CardTable } from './Kit';
import { todayBR } from './Valuation';

const KIND: Record<TaxIncome['kind'], string> = { isento: 'Isentos', tributado: 'Tributados na fonte', exterior: 'No exterior' };

/** Pasta do imposto de renda: os números do ano, para conferir com os informes dos bancos. */
export function Tax() {
  const now = Number(todayBR().slice(0, 4));
  const years = [now, now - 1];
  // De janeiro a maio a declaração é a do ano que passou.
  const [year, setYear] = useState(Number(todayBR().slice(5, 7)) <= 5 ? now - 1 : now);
  const [r, setR] = useState<TaxReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setR(null);
    setError(null);
    api.tax(year).then((x) => live && setR(x)).catch((e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [year, tries]);
  const sum = (k: TaxIncome['kind']) => r!.income.filter((i) => i.kind === k).reduce((s, i) => s + i.amount, 0);
  const foreign = r?.positions.filter((p) => p.foreign) ?? [];

  return (
    <div className="stack">
      <div className="spend-bar">
        <div className="period-toggle" role="group" aria-label="Ano">
          {years.map((y) => <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>{y}</button>)}
        </div>
        <a className="btn primary" href={`/api/tax/${year}.csv`} download><Download size={15} />Baixar planilha</a>
      </div>
      {error && <div className="alert" role="alert"><span>Não deu para montar a pasta: {error}</span><button className="btn" onClick={() => setTries(tries + 1)}>Tentar de novo</button></div>}
      {!r && !error && <div className="loading">Montando a pasta de {year}…</div>}
      {r && (
        <>
          <div className="notice">
            <span>
              {r.closed ? `Posições em ${dateBr(r.asOf)}${r.recorded ? ', com os valores que o app gravou naquele dia' : ', estimadas a partir da compra e do valor de hoje'}.` : `O ano ainda não fechou: estes são os números até hoje. No dia 31 de dezembro o app grava as posições sozinho.`}
              {' '}Serve para organizar e conferir. Na declaração, valem os informes de rendimentos dos bancos e corretoras.
              {r.statementSince && r.statementSince > `${year}-01-31` && ` O extrato no app começa em ${dateBr(r.statementSince)}, então o que caiu antes não aparece.`}
            </span>
          </div>
          <div className="kpis">
            <div className="card tile hero"><div className="label"><Ic icon={FolderOpen} />Aplicações pelo custo</div><div className="value">{brl(r.positions.reduce((s, p) => s + (p.cost ?? 0), 0))}</div><div className="sub">{r.positions.filter((p) => p.cost === null).length > 0 ? `${r.positions.filter((p) => p.cost === null).length} sem valor de compra, fora desta soma` : `${r.positions.length} aplicações`}</div></div>
            <div className="card tile"><div className="label"><Ic icon={Coins} tone="gold" />Rendimentos isentos</div><div className="value">{brl(sum('isento'))}</div><div className="sub">juros e aluguéis que caíram na conta</div></div>
            <div className="card tile"><div className="label"><Ic icon={Coins} tone="blue" />Tributados na fonte</div><div className="value">{brl(sum('tributado'))}</div><div className="sub">recebidos em {year}, sem contar resgates</div></div>
            <div className="card tile"><div className="label"><Ic icon={Coins} tone="navy" />No exterior</div><div className="value">{brl(foreign.reduce((s, p) => s + p.value, 0))}</div><div className="sub">{foreign.length} {foreign.length === 1 ? 'aplicação' : 'aplicações'}; ganhos pagam 15% na declaração anual</div></div>
          </div>
          <div className="card">
            <h2><Ic icon={FileSpreadsheet} size="sm" />Aplicações em {dateBr(r.asOf)}</h2>
            <CardTable>
              <thead><tr><th>Aplicação</th><th>Onde está</th><th>Comprada em</th><th className="num">Custo de compra</th><th className="num">Valor na data</th></tr></thead>
              <tbody>{r.positions.map((p) => <tr key={p.id}><td>{p.name}<div className="muted">{p.assetClass}{p.foreign ? ' · exterior' : ''}</div></td><td>{p.institution}</td><td>{p.purchaseDate ? dateBr(p.purchaseDate) : '—'}</td><td className="num">{p.cost !== null ? brl(p.cost, 2) : 'não informado'}</td><td className="num">{brl(p.value, 2)}</td></tr>)}</tbody>
            </CardTable>
            <p className="muted">Bens e aplicações entram na declaração pelo custo de compra. Contas, bens e dívidas também estão na planilha.</p>
          </div>
          <div className="card">
            <h2><Ic icon={Coins} tone="gold" size="sm" />Rendimentos recebidos em {year}</h2>
            {r.income.length === 0 ? <p className="muted">Nenhum juro, aluguel ou dividendo identificado no extrato deste ano.</p> : (
              <CardTable>
                <thead><tr><th>Aplicação</th><th>Tratamento</th><th className="num">Recebido</th></tr></thead>
                <tbody>{r.income.map((i) => <tr key={i.id}><td>{i.name}<div className="muted">{i.institution}</div></td><td>{KIND[i.kind]}<div className="muted">{i.note}</div></td><td className="num">{brl(i.amount, 2)}</td></tr>)}</tbody>
              </CardTable>
            )}
            <p className="muted">São os pagamentos reconhecidos no extrato, já líquidos do que o banco reteve. O tratamento é o usual de cada tipo; confira no informe.</p>
          </div>
          {r.redeemed.length > 0 && (
            <div className="card">
              <h2><Ic icon={Undo2} tone="blue" size="sm" />Resgates e vencimentos em {year}</h2>
              <CardTable>
                <thead><tr><th>Aplicação</th><th>Data</th><th className="num">Custo</th><th className="num">Recebido</th><th className="num">Ganho</th></tr></thead>
                <tbody>{r.redeemed.map((x) => <tr key={x.name + x.date}><td>{x.name}</td><td>{dateBr(x.date)}</td><td className="num">{x.cost !== null ? brl(x.cost, 2) : '—'}</td><td className="num">{brl(x.amount, 2)}</td><td className="num">{x.gain !== null ? brl(x.gain, 2) : '—'}</td></tr>)}</tbody>
              </CardTable>
            </div>
          )}
        </>
      )}
    </div>
  );
}
