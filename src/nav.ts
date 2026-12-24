// Aba e subaba no endereço (ex.: #/carteira/vencimentos): recarregar mantém a tela e o botão voltar do navegador funciona.
import { useEffect, useState } from 'react';
import type { NavTarget } from '../shared/types';

export type Tab = NavTarget['tab'];

const SLUG: Record<Tab, string> = {
  home: 'inicio', networth: 'patrimonio', spending: 'gastos', cards: 'cartoes', portfolio: 'carteira', projection: 'projecoes', radar: 'radar', settings: 'ajustes',
};
/** Subabas de cada aba; a primeira é a que abre por padrão. */
export const SUBS: Partial<Record<Tab, readonly (readonly [string, string])[]>> = {
  networth: [['resumo', 'Resumo'], ['mes-a-mes', 'Mês a mês'], ['dividas', 'Dívidas'], ['metas', 'Metas']],
  spending: [['movimentacoes', 'Gastos'], ['custo', 'Custo e ganhos'], ['assinaturas', 'Assinaturas']],
  portfolio: [['aplicacoes', 'Aplicações'], ['desempenho', 'Desempenho'], ['vencimentos', 'Vencimentos e FGC'], ['risco', 'Risco e concentração'], ['simular', 'Simular'], ['imposto', 'Imposto de renda']],
  projection: [['futuro', 'Futuro'], ['agenda', 'Agenda de 12 meses'], ['aplicacoes', 'Cada aplicação']],
  settings: [['bancos', 'Bancos'], ['metas', 'Metas e taxas'], ['cadastro', 'Cadastro à mão'], ['copias', 'Cópias de segurança']],
};

export interface Route { tab: Tab; sub: string }

export function parseRoute(hash: string): Route {
  const [slug, sub] = hash.replace(/^#\/?/, '').split('/');
  const tab = (Object.keys(SLUG) as Tab[]).find((t) => SLUG[t] === slug) ?? 'home';
  const subs = SUBS[tab];
  return { tab, sub: subs?.some(([s]) => s === sub) ? sub : subs?.[0][0] ?? '' };
}

export function hrefOf(t: NavTarget): string {
  const first = SUBS[t.tab]?.[0][0];
  return `#/${SLUG[t.tab]}${t.sub && t.sub !== first ? `/${t.sub}` : ''}`;
}

/** Vai para uma aba (e subaba) e volta ao topo da página. */
export function navigate(t: NavTarget) {
  const next = hrefOf(t);
  if (window.location.hash !== next) window.location.hash = next;
  window.scrollTo({ top: 0 });
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
