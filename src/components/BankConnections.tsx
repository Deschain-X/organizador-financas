import { useEffect, useState } from 'react';
import { CardTable, notify, SaveForm } from './Kit';
import { api } from '../api';
import { Plug } from 'lucide-react';
import { Ic } from './Ic';

type Item = { id: string; name: string | null; status: string | null };

export function BankConnections({ reload }: { reload: () => Promise<void> }) {
  const [state, setState] = useState<{ configured: boolean; items: Item[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const refresh = () => api.pluggy().then(setState).catch((e) => setErr((e as Error).message));
  useEffect(() => void refresh(), []);

  const saved = async (itemId: string) => {
    await api.addItem(itemId);
    setMsg('Banco conectado. Buscando os dados (pode levar alguns minutos na primeira vez)…');
    await refresh();
    setTimeout(() => void reload(), 15000);
  };

  const connect = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { accessToken } = await api.connectToken();
      const { PluggyConnect } = await import('pluggy-connect-sdk');
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const widget = new PluggyConnect({
        connectToken: accessToken,
        language: 'pt',
        theme: dark ? 'dark' : 'light',
        onSuccess: async ({ item }) => {
          await saved(item.id);
          await widget.destroy();
        },
        onError: (e) => {
          if (e.data?.item?.id) void saved(e.data.item.id);
          else setErr(e.code === 'CONNECT_EMBED_ORIGIN_NOT_ALLOWED'
            ? 'O Pluggy não liberou a janela de conexão neste endereço. Use a demonstração do dashboard e cole o Item ID abaixo.'
            : `Falha na conexão: ${e.message}`);
        },
        onClose: () => setBusy(false),
      });
      await widget.init();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const removeItem = async (i: Item) => {
    try {
      await api.removeItem(i.id);
      await refresh();
      notify(`${i.name ?? 'Conexão'}: removida. Os dados já baixados continuam no app.`, { undo: async () => { await api.addItem(i.id); await refresh(); } });
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="card">
      <h2><Ic icon={Plug} size="sm" />Conexão com os bancos</h2>
      {state && !state.configured ? (
        <p className="muted">Preencha <code>PLUGGY_CLIENT_ID</code> e <code>PLUGGY_CLIENT_SECRET</code> no arquivo <code>.env</code> e reinicie o app.</p>
      ) : (
        <>
          <p className="muted">
            Clique em Conectar banco, escolha <b>MeuPluggy</b> e autorize. Repita para cada banco (Banco do Brasil, Nubank, XP e Caixa).
          </p>
          <button className="btn primary" onClick={connect} disabled={busy || !state}>
            {busy ? 'Janela de conexão aberta…' : 'Conectar banco'}
          </button>
        </>
      )}
      {msg && <p className="pos">{msg}</p>}
      {err && <p className="error">{err}</p>}
      {state && state.items.length > 0 && (
        <CardTable>
          <tbody>
            {state.items.map((i) => (
              <tr key={i.id}>
                <td>{i.name ?? 'Conexão'}<div className="muted">{i.id}</div></td>
                <td className="muted">{i.status}</td>
                <td>
                  <button className="btn link" onClick={() => void removeItem(i)}>Remover</button>
                </td>
              </tr>
            ))}
          </tbody>
        </CardTable>
      )}
      <h3>Já tem um Item ID?</h3>
      <SaveForm label="Adicionar" primary={false} clear save={async (v) => { await saved(v.itemId); return 'Conexão adicionada.'; }}>
        <label>Item ID<input name="itemId" placeholder="cole o Item ID aqui" required style={{ minWidth: 240 }} /></label>
      </SaveForm>
    </div>
  );
}
