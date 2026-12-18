/** Seed / test addresses that must never be mailed (RFC 2606 reserved names). */
export function isUndeliverable(to: string): boolean {
  return /@example\.(com|net|org)$/i.test(to) || /\.(test|example|invalid|localhost)$/i.test(to);
}
