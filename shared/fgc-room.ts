// Quanto ainda cabe no limite do FGC em cada banco, para mostrar ao lado das ofertas do Radar.
import { issuerProfile } from './asset-reports';
import { normalize } from './categorize';
import { FGC_LIMIT, type FgcRow } from './maturities';
import type { RadarItem } from './radar';

const clean = (s: string) => normalize(s).replace(/\b(banco|bco|s\.?a\.?|multiplo|do brasil|brasil|instituicao de pagamento|financeira)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const COVERED = new Set<RadarItem['kind']>(['CDB', 'LCI', 'LCA', 'RDB'] as RadarItem['kind'][]);

export interface FgcRoom { /** Já aplicado no banco (bruto). */ used: number; /** Quanto ainda cabe até R$ 250 mil. */ room: number }

/** null = produto sem FGC. */
export function fgcRoom(rows: FgcRow[]): (item: Pick<RadarItem, 'kind' | 'issuer' | 'name'>) => FgcRoom | null {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const byName = new Map(rows.map((r) => [clean(r.issuer), r]));
  const cache = new Map<string, number>();
  return (item) => {
    if (!COVERED.has(item.kind)) return null;
    let used = cache.get(item.issuer);
    if (used === undefined) {
      const prof = issuerProfile({ name: `CDB ${item.issuer}`, institution: '', code: null, id: '' });
      const name = clean(item.issuer);
      used = ((prof && byId.get(prof.id)) || (name ? byName.get(name) : undefined))?.total ?? 0;
      cache.set(item.issuer, used);
    }
    return { used, room: Math.max(0, FGC_LIMIT - used) };
  };
}
