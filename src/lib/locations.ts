import data from '../../data/locations.json';
import { t } from './i18n';

export interface Location { slug: string; name: string; city: string; address: string | null; maps_url: string | null; verified: boolean }
export const locations = data.locations as Location[];

/** Direktlink aus den Daten, sonst eine Google-Maps-Suche nach Name und Stadt (ungeprüft). */
export function mapsUrl(l: Location): string {
  if (l.maps_url) return l.maps_url;
  const q = l.address ? `${l.name}, ${l.address}` : `${l.name} ${l.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function locationItem(l: Location, withCity = false): HTMLLIElement {
  const li = document.createElement('li');
  const info = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = l.name;
  info.append(name);
  const sub = document.createElement('span');
  sub.textContent = l.address ?? (withCity ? '' : l.city);
  if (sub.textContent) info.append(sub);
  if (!l.verified && !l.address) li.dataset.unverified = '1';
  const a = document.createElement('a');
  a.href = mapsUrl(l);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.className = 'maps-link';
  a.setAttribute('aria-label', t('loc.maps.aria', { name: l.name }));
  a.dataset.name = l.name;
  a.textContent = t('loc.maps');
  li.append(info, a);
  return li;
}

/** Aktualisiert Beschriftungen nach Sprachwechsel. */
export function relabelLocations(root: ParentNode): void {
  root.querySelectorAll<HTMLAnchorElement>('a.maps-link').forEach((a) => {
    a.textContent = t('loc.maps');
    a.setAttribute('aria-label', t('loc.maps.aria', { name: a.dataset.name ?? '' }));
  });
}
