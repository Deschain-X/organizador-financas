import { useState } from 'react';
import { brandOf, type Brand } from '../../shared/brands';
import type { Account, Category } from '../../shared/types';
import { CatIcon } from '../categories';

/** Imagem do logo de uma marca; se não carregar, mostra a inicial na cor da marca. */
export function BrandMark({ brand, size = 32 }: { brand: Brand; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = brand.logo ? `/logos/${brand.id}.svg` : brand.domain ? `/api/logo/${brand.id}` : null;
  if (!src || failed) {
    return (
      <span className="brand-logo mono" title={brand.name} style={{ width: size, height: size, fontSize: size * 0.46, '--c': brand.color } as React.CSSProperties} aria-hidden>
        {brand.name[0]}
      </span>
    );
  }
  return <img className="brand-logo" src={src} alt="" title={brand.name} width={size} height={size} loading="lazy" onError={() => setFailed(true)} />;
}

/** Logo da empresa quando a descrição é reconhecida; senão, o selo da categoria. */
export function BrandLogo({ text, category, size = 32 }: { text: string; category?: Category; size?: number }) {
  const brand = brandOf(text);
  if (brand) return <BrandMark brand={brand} size={size} />;
  return category ? <CatIcon category={category} size={size} /> : null;
}

/** Nome curto de uma conta ("Nubank · cartão"), com o logo do banco. */
export function AccountTag({ accounts, id, size = 20 }: { accounts: Account[]; id: string; size?: number }) {
  const a = accounts.find((x) => x.id === id);
  if (!a) return <span className="muted">{id.startsWith('manual') ? 'Lançado à mão' : '—'}</span>;
  const brand = brandOf(a.institution);
  const kind = a.kind === 'cartao' ? 'cartão' : a.kind === 'poupanca' ? 'poupança' : 'conta';
  return (
    <span className="acct-tag">
      {brand && <BrandMark brand={brand} size={size} />}
      <span>{brand?.name ?? a.institution}<small> · {kind}</small></span>
    </span>
  );
}

/** Nome de exibição: o da marca quando reconhecida ("EBW*Spotify" vira "Spotify"). */
export const displayName = (text: string) => brandOf(text)?.name ?? text;
