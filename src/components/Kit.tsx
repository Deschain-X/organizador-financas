// Peças de interface usadas em várias telas: subabas, painel lateral, avisos com "Desfazer", formulários e tabelas que viram cartões no celular.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { api } from '../api';
import { navigate, SUBS, type Route } from '../nav';

export function Subtabs({ route }: { route: Route }) {
  const subs = SUBS[route.tab];
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [route.tab, route.sub]);
  if (!subs) return null;
  return (
    <nav className="subtabs" aria-label="Partes desta tela" ref={ref}>
      {subs.map(([id, label]) => (
        <button key={id} data-sub={id} aria-current={route.sub === id ? 'page' : undefined} onClick={() => navigate({ tab: route.tab, sub: id })}>{label}</button>
      ))}
    </nav>
  );
}

/** Painel que abre ao lado, por cima da tela. Fecha no X, clicando fora ou com Esc, e devolve o foco a quem abriu. */
export function SidePanel({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      // O Tab circula dentro do painel enquanto ele está aberto.
      const all = [...box.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary')].filter((el) => !el.hasAttribute('disabled') && el.offsetParent);
      if (!all.length) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === all[0] || at === box.current)) { e.preventDefault(); all[all.length - 1].focus(); }
      else if (!e.shiftKey && at === all[all.length - 1]) { e.preventDefault(); all[0].focus(); }
    };
    document.addEventListener('keydown', on);
    document.body.classList.add('panel-open');
    return () => {
      document.removeEventListener('keydown', on);
      document.body.classList.remove('panel-open');
      before?.focus?.();
    };
  }, []);
  return createPortal(
    <div className="panel-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="side-panel" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} tabIndex={-1} ref={box}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Fechar" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="side-panel-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

interface Toast { id: number; text: string; tone: 'ok' | 'error'; undo?: () => Promise<unknown> }
let push: ((t: Toast) => void) | null = null;
let seq = 0;

/** Aviso curto no rodapé; com undo, mostra o botão "Desfazer" por 10 segundos. */
export function notify(text: string, opts: { tone?: Toast['tone']; undo?: () => Promise<unknown> } = {}) {
  push?.({ id: ++seq, text, tone: opts.tone ?? 'ok', undo: opts.undo });
}

export function Toaster() {
  const [t, setT] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    push = (x) => { setT(x); setBusy(false); };
    return () => { push = null; };
  }, []);
  useEffect(() => {
    if (!t || busy) return;
    const id = setTimeout(() => setT(null), t.undo ? 10_000 : 5000);
    return () => clearTimeout(id);
  }, [t, busy]);
  const undo = async () => {
    if (!t?.undo) return;
    setBusy(true);
    try {
      await t.undo();
      notify('Desfeito.');
    } catch (e) {
      notify(`Não deu para desfazer: ${(e as Error).message}`, { tone: 'error' });
    }
  };
  return (
    <div className="toast-area" role="status" aria-live="polite">
      {t && (
        <div className={`toast ${t.tone}`} key={t.id}>
          {t.tone === 'ok' ? <Check size={16} /> : <TriangleAlert size={16} />}
          <span>{t.text}</span>
          {t.undo && <button className="btn" disabled={busy} onClick={undo}><RotateCcw size={14} />Desfazer</button>}
          <button className="icon-btn sm" aria-label="Fechar aviso" onClick={() => setT(null)}><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

/** Exclui um item cadastrado à mão e oferece desfazer. */
export async function removeWithUndo(kind: Parameters<typeof api.remove>[0], id: string, name: string, reload: () => Promise<void>) {
  try {
    const r = await api.remove(kind, id);
    await reload();
    notify(`${name}: excluído.`, r.undo ? { undo: async () => { await api.undo(r.undo!); await reload(); } } : {});
  } catch (e) {
    notify(`Não deu para excluir: ${(e as Error).message}`, { tone: 'error' });
  }
}

type FormProps = Omit<ComponentProps<'form'>, 'onSubmit' | 'action'> & {
  /** Salva os valores; devolve o texto de sucesso (padrão "Salvo."). */
  save: (values: Record<string, string>, form: HTMLFormElement) => Promise<string | void>;
  label: ReactNode;
  primary?: boolean;
  /** Limpa os campos depois de salvar (e só depois). */
  clear?: boolean;
  extra?: ReactNode;
};

/** Formulário que responde ao lado do botão e só limpa o que foi digitado depois de salvar de verdade. */
export function SaveForm({ save, label, primary = true, clear, extra, children, className = 'inline', ...rest }: FormProps) {
  const [state, setState] = useState<{ busy: boolean; ok?: string; err?: string }>({ busy: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    clearTimeout(timer.current);
    setState({ busy: true });
    try {
      const ok = (await save(values, form)) || 'Salvo.';
      if (clear) form.reset();
      setState({ busy: false, ok });
      timer.current = setTimeout(() => setState({ busy: false }), 6000);
    } catch (er) {
      setState({ busy: false, err: (er as Error).message });
    }
  };
  return (
    <form className={className} onSubmit={submit} {...rest}>
      {children}
      <button className={`btn ${primary ? 'primary' : ''}`} disabled={state.busy}>{state.busy ? 'Salvando…' : label}</button>
      {extra}
      <span className="form-state" role="status">
        {state.ok && <span className="ok"><Check size={14} />{state.ok}</span>}
        {state.err && <span className="error"><TriangleAlert size={14} />Não salvou: {state.err}</span>}
      </span>
    </form>
  );
}

/** Tabela que vira cartões no celular: cada célula leva o nome da coluna. */
export function CardTable({ className = '', children, ...rest }: ComponentProps<'table'>) {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    const heads = [...(t.tHead?.rows[0]?.cells ?? [])].map((c) => c.textContent?.trim() ?? '');
    for (const row of [...t.tBodies].flatMap((b) => [...b.rows]).concat([...(t.tFoot?.rows ?? [])])) {
      let at = 0;
      for (const c of row.cells) {
        c.dataset.label = c.colSpan > 1 ? '' : heads[at] ?? '';
        at += c.colSpan;
      }
    }
  });
  return <div className="table-scroll"><table ref={ref} className={`cards-sm ${className}`} {...rest}>{children}</table></div>;
}
