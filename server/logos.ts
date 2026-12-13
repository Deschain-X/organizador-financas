// Logo de marcas sem arquivo no app: busca o ícone no site oficial da empresa (uma vez) e guarda em data/logos.
// O domínio vem sempre do catálogo (shared/brands.ts), nunca do navegador.
import fs from 'node:fs';
import path from 'node:path';
import { brandById } from '../shared/brands';

const DIR = path.resolve(process.env.LOGO_DIR ?? 'data/logos');
// Depois de uma falha, tenta de novo no dia seguinte. Falhas gravadas por uma versão antiga da busca não contam.
const RETRY_MS = 86_400_000;
const MISS_VERSION = '2';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const TYPES: Record<string, string> = { png: 'image/png', ico: 'image/x-icon', svg: 'image/svg+xml', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

/** Endereços de ícone citados na página, do melhor para o pior (apple-touch-icon e tamanhos maiores primeiro). */
export function pickIcons(html: string, base: string): string[] {
  const found: { url: string; score: number }[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (n: string) => tag.match(new RegExp(`\\b${n}\\s*=\\s*["']?([^"'>]+)`, 'i'))?.[1]?.trim() ?? '';
    const rel = attr('rel').toLowerCase();
    const href = attr('href');
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel) || href.startsWith('data:')) continue;
    const size = Number(attr('sizes').match(/(\d+)/)?.[1] ?? 0);
    let score = /apple-touch-icon/.test(rel) ? 180 : size || 16;
    if (/\.svg(\?|$)/i.test(href)) score = 150;
    if (score > 512) score = 100; // imagens enormes pesam à toa
    try { found.push({ url: new URL(href, base).toString(), score }); } catch { /* endereço inválido */ }
  }
  const urls = found.sort((a, b) => b.score - a.score).map((f) => f.url);
  for (const p of ['/apple-touch-icon.png', '/favicon.ico']) urls.push(new URL(p, base).toString());
  return [...new Set(urls)].filter((u) => u.startsWith('https://'));
}

async function get(url: string, fetcher: typeof fetch) {
  const res = await fetcher(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

const extOf = (type: string, url: string) =>
  Object.entries(TYPES).find(([, t]) => type.startsWith(t))?.[0] ?? (type.includes('icon') ? 'ico' : url.match(/\.(png|ico|svg|jpe?g|webp|gif)(\?|$)/i)?.[1]?.toLowerCase().replace('jpeg', 'jpg'));

const inFlight = new Map<string, Promise<{ file: string; type: string } | null>>();

/** Arquivo do logo da marca (do cache, ou buscado agora no site dela). null se a marca não tem domínio ou a busca falhou. */
export function brandLogo(id: string, fetcher: typeof fetch = fetch): Promise<{ file: string; type: string } | null> {
  const brand = brandById(id);
  if (!brand?.domain) return Promise.resolve(null);
  const cached = Object.keys(TYPES).map((e) => path.join(DIR, `${brand.id}.${e}`)).find((f) => fs.existsSync(f));
  if (cached) return Promise.resolve({ file: cached, type: TYPES[path.extname(cached).slice(1)] });
  const miss = path.join(DIR, `${brand.id}.miss`);
  if (fs.existsSync(miss) && Date.now() - fs.statSync(miss).mtimeMs < RETRY_MS && fs.readFileSync(miss, 'utf8') === MISS_VERSION) return Promise.resolve(null);
  const running = inFlight.get(brand.id);
  if (running) return running;

  const job = (async () => {
    fs.mkdirSync(DIR, { recursive: true });
    const base = `https://${brand.domain}/`;
    let candidates = [`${base}apple-touch-icon.png`, `${base}favicon.ico`];
    try {
      const page = await get(base, fetcher);
      candidates = pickIcons((await page.text()).slice(0, 400_000), page.url || base);
    } catch { /* site fora do ar ou bloqueando: tenta os endereços padrão */ }
    for (const url of candidates.slice(0, 6)) {
      try {
        const res = await get(url, fetcher);
        const type = (res.headers.get('content-type') ?? '').toLowerCase();
        const ext = extOf(type, url);
        const body = Buffer.from(await res.arrayBuffer());
        if (!ext || type.includes('html') || body.length < 100 || body.length > 600_000) continue;
        // SVG de terceiros só é servido como imagem (sem script): recusa os que tentam trazer código.
        if (ext === 'svg' && /<script|\son\w+\s*=|javascript:/i.test(body.toString('utf8'))) continue;
        const file = path.join(DIR, `${brand.id}.${ext}`);
        fs.writeFileSync(file, body);
        return { file, type: TYPES[ext] };
      } catch { /* tenta o próximo */ }
    }
    fs.writeFileSync(miss, MISS_VERSION);
    return null;
  })().finally(() => inFlight.delete(brand.id));
  inFlight.set(brand.id, job);
  return job;
}
