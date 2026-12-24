import { useEffect, useState } from 'react';
import { ArchiveRestore, DatabaseBackup } from 'lucide-react';
import type { BackupFile } from '../../server/backup';
import { api } from '../api';
import { Ic } from './Ic';
import { CardTable, notify, SaveForm } from './Kit';

const KIND: Record<BackupFile['kind'], string> = { diaria: 'Automática do dia', manual: 'Feita por você', antes: 'Guardada antes de restaurar' };
const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function Backups({ reload }: { reload: () => Promise<void> }) {
  const [list, setList] = useState<BackupFile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.backups().then((l) => { setList(l); setErr(null); }).catch((e) => setErr((e as Error).message));
  useEffect(() => void load(), []);
  const restore = async (b: BackupFile) => {
    setBusy(true);
    try {
      const { safety } = await api.restoreBackup(b.name);
      await reload();
      await load();
      setAsk(null);
      notify(`Dados de ${when(b.date)} restaurados.`, { undo: async () => { await api.restoreBackup(safety); await reload(); await load(); } });
    } catch (e) {
      notify(`Não deu para restaurar: ${(e as Error).message}`, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <h2><Ic icon={DatabaseBackup} size="sm" />Cópias de segurança</h2>
      <p className="muted">O app guarda uma cópia de todos os dados por dia, neste computador (pasta <code>data/backups</code>), e mantém as últimas 30. Se o computador quebrar, elas vão junto: de vez em quando, copie a pasta para outro lugar.</p>
      <SaveForm label="Fazer uma cópia agora" save={async () => { await api.backupNow(); await load(); return 'Cópia feita.'; }} />
      {err && <p className="error">{err} <button className="btn link" onClick={() => void load()}>Tentar de novo</button></p>}
      {list && list.length === 0 && <p className="muted">Ainda não há cópias. A primeira é feita na próxima atualização.</p>}
      {list && list.length > 0 && (
        <CardTable>
          <thead><tr><th>Quando</th><th>Tipo</th><th className="num">Tamanho</th><th aria-label="Ações" /></tr></thead>
          <tbody>
            {list.map((b) => (
              <tr key={b.name}>
                <td>{when(b.date)}</td>
                <td>{KIND[b.kind]}</td>
                <td className="num">{(b.size / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB</td>
                <td className="num">
                  {ask === b.name ? (
                    <span className="act-btns">
                      <button className="btn danger" disabled={busy} onClick={() => void restore(b)}><ArchiveRestore size={14} />{busy ? 'Restaurando…' : 'Voltar para esta'}</button>
                      <button className="btn" disabled={busy} onClick={() => setAsk(null)}>Cancelar</button>
                    </span>
                  ) : <button className="btn" onClick={() => setAsk(b.name)}><ArchiveRestore size={14} />Restaurar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </CardTable>
      )}
      <p className="muted">Restaurar troca todos os dados do app pelos da cópia. Antes disso, o app guarda uma cópia de como está agora, então dá para voltar atrás.</p>
    </div>
  );
}
