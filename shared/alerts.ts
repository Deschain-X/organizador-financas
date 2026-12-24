// "O que pede atenção": fatos com prazo ou fora do lugar, para o topo do Início. Cada aviso diz para onde ir.
import type { Dashboard, NavTarget } from './types';
import { brl } from './analysis';
import { fgcCoverage, maturedItems, maturityCalendar } from './maturities';
import { detectSubscriptions } from './subscriptions';

export interface Alert {
  key: string;
  /** agora: tem prazo ou dinheiro parado; logo: nos próximos dias; saber: só para acompanhar. */
  level: 'agora' | 'logo' | 'saber';
  title: string;
  detail: string;
  target: NavTarget;
}

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const br = (d: string) => d.split('-').reverse().join('/');
const inDays = (n: number) => (n <= 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

export function buildAlerts(d: Dashboard, today: string, nowMs = Date.now()): Alert[] {
  const out: Alert[] = [];
  for (const m of maturedItems(d.investments, d.recentTransactions, today)) {
    out.push({
      key: `venceu:${m.id}`, level: 'agora', title: `${m.name} venceu em ${br(m.dueDate)}`,
      detail: m.arrived ? `Entrou um crédito de ${brl(m.arrived.amount)} em ${br(m.arrived.date)}, valor parecido. Confira se é ele; o banco ainda lista ${brl(m.value)}.` : `O banco ainda lista ${brl(m.value)}. Confira se o dinheiro caiu na conta.`,
      target: { tab: 'portfolio', sub: 'vencimentos' },
    });
  }
  for (const c of d.cards) {
    if (!c.dueDate || c.openBill < 1) continue;
    const n = days(today, c.dueDate);
    if (n >= 0 && n <= 7) out.push({ key: `fatura:${c.id}:${c.dueDate}`, level: n <= 2 ? 'agora' : 'logo', title: `Fatura ${c.institution} vence ${inDays(n)}`, detail: `${brl(c.openBill)}, em ${br(c.dueDate)}.`, target: { tab: 'cards' } });
  }
  for (const a of d.accounts) {
    if ((a.kind === 'conta' || a.kind === 'poupanca') && a.balance < -1) out.push({ key: `negativo:${a.id}`, level: 'agora', title: `Conta ${a.institution} no negativo`, detail: `Saldo de ${brl(a.balance)}: costuma gerar juros do cheque especial.`, target: { tab: 'networth' } });
  }
  const soon = maturityCalendar(d.investments, today, d.rates).filter((i) => i.days <= 30);
  if (soon.length) {
    out.push({
      key: `vence30:${soon[0].id}:${soon[0].dueDate}`, level: 'logo',
      title: soon.length === 1 ? `${soon[0].name} vence ${inDays(soon[0].days)}` : `${soon.length} aplicações vencem em até 30 dias`,
      detail: `${brl(soon.reduce((s, i) => s + (i.atMaturity ?? i.value), 0))} voltam para a conta.`, target: { tab: 'portfolio', sub: 'vencimentos' },
    });
  }
  for (const r of fgcCoverage(d.investments, today, d.rates)) {
    if (r.excess > 1) out.push({ key: `fgc:${r.id}`, level: 'saber', title: `${brl(r.excess)} acima do FGC em ${r.issuer}`, detail: `São ${brl(r.total)} no mesmo banco; o FGC garante até R$ 250 mil por CPF em cada um.`, target: { tab: 'portfolio', sub: 'vencimentos' } });
  }
  const over = d.spending.byCategory.filter((c) => c.budget !== null && c.budget > 0 && c.total > c.budget);
  if (over.length) {
    out.push({ key: `orcamento:${d.month}:${over.map((c) => c.category).sort().join()}`, level: 'saber', title: `${over.map((c) => c.category).join(', ')} acima do orçamento`, detail: over.map((c) => `${c.category}: ${brl(c.total - c.budget!)} a mais`).join('. ') + '.', target: { tab: 'spending' } });
  }
  for (const s of detectSubscriptions(d.recentTransactions, today, d.cancelledSubs ?? {})) {
    const n = days(today, s.nextCharge);
    if (s.period === 'anual' && !s.cancelled && n >= 0 && n <= 20) out.push({ key: `anual:${s.key}:${s.nextCharge}`, level: 'logo', title: `${s.name} renova ${inDays(n)}`, detail: `Cobrança anual de cerca de ${brl(s.amount)}.`, target: { tab: 'spending', sub: 'assinaturas' } });
  }
  if (d.lastSync.pluggy && nowMs - Date.parse(d.lastSync.pluggy) > 36 * 3_600_000) {
    out.push({ key: `sync:${today}`, level: 'saber', title: 'Dados dos bancos desatualizados', detail: `A última atualização foi em ${new Date(d.lastSync.pluggy).toLocaleDateString('pt-BR')}.`, target: { tab: 'settings' } });
  }
  const order = { agora: 0, logo: 1, saber: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** O que foi marcado como feito ou adiado some até a data guardada. */
export function visible<T extends { key: string }>(items: T[], state: Dashboard['dismissed'] | undefined, today: string): T[] {
  return items.filter((i) => !(state?.[i.key] && state[i.key].until > today));
}
