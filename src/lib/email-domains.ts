/**
 * Reserved / documentation domains (RFC 2606, RFC 6761): example.com,
 * example.org, example.net, and the .example, .test, .invalid and .localhost
 * TLDs.
 *
 * Resend refuses to send a broadcast when the audience contains any contact
 * at @example.com, so one test signup silently blocked every Shielded Sol
 * flow-alert broadcast (293 rejected sends, 7–18 Dec 2026). Signups from
 * these domains are rejected before a contact is created.
 */
const RESERVED_DOMAIN =
  /(^|\.)(example\.com|example\.org|example\.net|example|test|invalid|localhost)$/i;

export function isReservedEmailDomain(email: string): boolean {
  const at = email.lastIndexOf('@');
  if (at < 0) return false;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/\.+$/, '');
  return RESERVED_DOMAIN.test(domain);
}
