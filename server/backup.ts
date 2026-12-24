// Cópias de segurança do banco de dados: uma por dia, na pasta backups ao lado do banco, e a volta a uma cópia pelo app.
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db';

/** Quantas cópias diárias ficam guardadas (as feitas antes de restaurar ficam até 5). */
const KEEP_DAILY = 30;
const KEEP_SAFETY = 5;

export interface BackupFile { name: string; date: string; size: number; kind: 'diaria' | 'manual' | 'antes' }

const place = (db: DB) => {
  const file = db.raw.name;
  if (!file || file === ':memory:') return null;
  return { dir: path.join(path.dirname(path.resolve(file)), 'backups'), base: path.basename(file, path.extname(file)) };
};

export function listBackups(db: DB): BackupFile[] {
  const at = place(db);
  if (!at || !fs.existsSync(at.dir)) return [];
  return fs.readdirSync(at.dir)
    .filter((n) => n.startsWith(`${at.base}-`) && n.endsWith('.db'))
    .map((name) => {
      const st = fs.statSync(path.join(at.dir, name));
      const kind: BackupFile['kind'] = name.includes('-antes-') ? 'antes' : name.includes('-manual-') ? 'manual' : 'diaria';
      return { name, date: st.mtime.toISOString(), size: st.size, kind };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

async function save(db: DB, name: string) {
  const at = place(db)!;
  fs.mkdirSync(at.dir, { recursive: true });
  // Grava com outro nome e só depois troca: uma cópia pela metade nunca aparece na lista.
  const tmp = path.join(at.dir, `${name}.tmp`);
  await db.raw.backup(tmp);
  fs.renameSync(tmp, path.join(at.dir, name));
  return name;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23);

/** Faz a cópia do dia se ainda não existe e apaga as mais antigas. */
export async function dailyBackup(db: DB, today: string): Promise<string | null> {
  const at = place(db);
  if (!at) return null;
  const name = `${at.base}-${today}.db`;
  if (fs.existsSync(path.join(at.dir, name))) return null;
  await save(db, name);
  const files = listBackups(db);
  const old = [...files.filter((f) => f.kind === 'diaria').slice(KEEP_DAILY), ...files.filter((f) => f.kind === 'antes').slice(KEEP_SAFETY)];
  for (const f of old) fs.rmSync(path.join(at.dir, f.name), { force: true });
  return name;
}

export async function manualBackup(db: DB): Promise<string> {
  const at = place(db);
  if (!at) throw new Error('Este banco de dados não fica em arquivo.');
  return save(db, `${at.base}-manual-${stamp()}.db`);
}

/** Volta os dados para uma cópia. Antes, guarda uma cópia do estado atual, para poder voltar atrás. */
export async function restoreBackup(db: DB, name: string): Promise<{ safety: string }> {
  const at = place(db);
  if (!at || !listBackups(db).some((f) => f.name === name)) throw new Error('Cópia não encontrada.');
  const safety = await save(db, `${at.base}-antes-${stamp()}.db`);
  const raw = db.raw;
  raw.prepare('ATTACH DATABASE ? AS copia').run(path.join(at.dir, name));
  try {
    const ok = raw.prepare('PRAGMA copia.quick_check').get() as { quick_check: string };
    if (ok.quick_check !== 'ok') throw new Error('Esta cópia está danificada.');
    const tables = (schema: string) => (raw.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map((t) => t.name);
    const cols = (schema: string, t: string) => (raw.prepare(`PRAGMA ${schema}.table_info("${t}")`).all() as { name: string }[]).map((c) => c.name);
    const inCopy = new Set(tables('copia'));
    if (!inCopy.has('settings') || !inCopy.has('transactions')) throw new Error('Este arquivo não é uma cópia do app.');
    raw.transaction(() => {
      for (const t of tables('main')) {
        raw.prepare(`DELETE FROM main."${t}"`).run();
        if (!inCopy.has(t)) continue;
        // Cópia de uma versão antiga pode ter menos colunas: copia as que existem nas duas.
        const old = new Set(cols('copia', t));
        const both = cols('main', t).filter((c) => old.has(c)).map((c) => `"${c}"`).join(', ');
        if (both) raw.prepare(`INSERT INTO main."${t}" (${both}) SELECT ${both} FROM copia."${t}"`).run();
      }
    })();
  } finally {
    raw.prepare('DETACH DATABASE copia').run();
  }
  return { safety };
}
