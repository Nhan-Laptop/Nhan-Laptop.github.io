/* Shared ref-counted inert manager: overlapping UI modes (mobile menu, Sky View)
   can claim an element without clearing another mode's claim when they close. */
const reasonsByEl = new WeakMap<Element, Set<string>>();

export function setInertReason(el: Element | null | undefined, reason: string, active: boolean): void {
  if (!el) return;
  let reasons = reasonsByEl.get(el);
  if (!reasons) {
    reasons = new Set<string>();
    reasonsByEl.set(el, reasons);
  }
  if (active) reasons.add(reason);
  else reasons.delete(reason);
  const inert = reasons.size > 0;
  const target = el as Element & { inert?: boolean };
  if (target.inert !== inert) target.inert = inert;
}
