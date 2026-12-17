export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} fehlt`);
  return el as T;
};

/** Zeigt genau eine Ansicht und setzt den Fokus auf deren Überschrift (Screenreader-freundlich). */
export function showView(viewId: string, all: readonly string[], focus = true): void {
  for (const id of all) $(id).hidden = id !== viewId;
  const view = $(viewId);
  view.setAttribute('aria-busy', 'false');
  window.scrollTo({ top: 0 });
  if (focus) view.querySelector<HTMLElement>('h1[tabindex="-1"]')?.focus({ preventScroll: true });
}

/** Button in Ladezustand versetzen. Verhindert Doppelklicks, ohne den Fokus zu verlieren. */
export function setBusy(btn: HTMLButtonElement, busy: boolean, labelKey?: string): void {
  btn.classList.toggle('is-busy', busy);
  btn.setAttribute('aria-disabled', String(busy));
  btn.dataset.busy = busy ? '1' : '';
  if (labelKey) btn.querySelector<HTMLElement>('.btn__label')?.setAttribute('data-i18n', labelKey);
}
export const isBusy = (btn: HTMLElement): boolean => btn.dataset.busy === '1';

export function mailLink(address: string, cls = ''): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = `mailto:${address}`;
  a.textContent = address;
  if (cls) a.className = cls;
  return a;
}
