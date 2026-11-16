export function clampedPopupLeft(anchor: HTMLDetailsElement): number {
  const bounds = anchor.getBoundingClientRect();
  const width = anchor.querySelector('summary + div')?.getBoundingClientRect().width || 0;
  const viewport = document.documentElement.clientWidth;
  return Math.max(16, Math.min(bounds.left, viewport - width - 16)) - bounds.left;
}
