import { boot } from './lib/common';
import { onLocaleChange } from './lib/i18n';
import { locationItem, locations, relabelLocations } from './lib/locations';
import { $ } from './lib/dom';

boot();
const root = $('loc-groups');
const cities = [...new Set(locations.map((l) => l.city))];
for (const city of cities) {
  const h = document.createElement('h2');
  h.textContent = city;
  const ul = document.createElement('ul');
  ul.className = 'loc-list loc-list--page';
  for (const l of locations.filter((x) => x.city === city)) ul.append(locationItem(l, true));
  root.append(h, ul);
}
onLocaleChange(() => relabelLocations(root));
