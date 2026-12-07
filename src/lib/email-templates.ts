import { SITE_NAME, SITE_URL } from '@/lib/constants';

const LOGO_URL = `${SITE_URL}/logo.png`;
const PURPLE = '#9945FF';
const BG = '#0a0a0a';
const TEXT = '#ededed';
const MUTED = '#a3a3a3';

function baseLayout(opts: {
  preheader: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaHref?: string;
  footerHtml?: string;
}): string {
  const cta =
    opts.ctaLabel && opts.ctaHref
      ? `<tr>
          <td align="center" style="padding:8px 0 28px;">
            <a href="${opts.ctaHref}"
               style="display:inline-block;background:${PURPLE};color:#fff;text-decoration:none;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;padding:12px 22px;border-radius:10px;">
              ${opts.ctaLabel}
            </a>
          </td>
        </tr>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${opts.title}</title>
  <!--[if mso]><style>table,td{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body style="margin:0;padding:0;background:${BG};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${opts.preheader}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#111111;border:1px solid #262626;border-radius:16px;overflow:hidden;">
          <tr>
            <td align="center" style="padding:32px 28px 12px;background:radial-gradient(ellipse at top, rgba(153,69,255,0.22), transparent 70%);">
              <img src="${LOGO_URL}" width="72" height="72" alt="${SITE_NAME}"
                   style="display:block;width:72px;height:72px;border:0;outline:none;" />
              <div style="font-family:Inter,Helvetica,Arial,sans-serif;font-size:20px;font-weight:700;color:${TEXT};margin-top:14px;letter-spacing:-0.02em;">
                ${SITE_NAME}
              </div>
              <div style="font-family:JetBrains Mono,ui-monospace,monospace;font-size:12px;color:${PURPLE};margin-top:6px;">
                Solana privacy pool TVL
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 8px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:${TEXT};">
              ${opts.bodyHtml}
            </td>
          </tr>
          ${cta}
          <tr>
            <td style="padding:0 28px 28px;font-family:JetBrains Mono,ui-monospace,monospace;font-size:11px;color:${MUTED};text-align:center;">
              <a href="${SITE_URL}" style="color:${PURPLE};text-decoration:none;">shieldedsol.com</a>
              &nbsp;·&nbsp;
              <a href="https://x.com/shieldedsol" style="color:${MUTED};text-decoration:none;">@shieldedsol</a>
              <div style="margin-top:10px;color:#525252;">Made by Milysec</div>
              ${opts.footerHtml || ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function welcomeSubscriberEmail(email: string): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `You're in — ${SITE_NAME} TVL alerts`;
  const html = baseLayout({
    preheader: 'Subscribed to Solana privacy pool TVL alerts.',
    title: subject,
    bodyHtml: `
      <p style="margin:0 0 14px;">Hey — thanks for subscribing.</p>
      <p style="margin:0 0 14px;color:${MUTED};">
        We'll email when Solana privacy pool TVL moves in a meaningful way.
        Track live balances anytime on the dashboard.
      </p>
      <p style="margin:0;color:${MUTED};font-size:13px;">
        Confirmed for <strong style="color:${TEXT};">${email}</strong>
      </p>
    `,
    ctaLabel: 'Open dashboard',
    ctaHref: SITE_URL,
  });
  const text = [
    `You're subscribed to ${SITE_NAME} TVL alerts.`,
    '',
    'Track live: ' + SITE_URL,
    'X: https://x.com/shieldedsol',
    '',
    `Confirmed for ${email}`,
  ].join('\n');
  return { subject, html, text };
}

export function adminNewSubscriberEmail(email: string): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `New subscriber: ${email}`;
  const html = baseLayout({
    preheader: `New Shielded Sol subscriber ${email}`,
    title: subject,
    bodyHtml: `
      <p style="margin:0 0 14px;">New dashboard subscriber</p>
      <p style="margin:0;font-family:JetBrains Mono,ui-monospace,monospace;font-size:14px;color:${PURPLE};word-break:break-all;">
        ${email}
      </p>
    `,
    ctaLabel: 'Open site',
    ctaHref: SITE_URL,
  });
  const text = `New Shielded Sol subscriber: ${email}\n${SITE_URL}`;
  return { subject, html, text };
}


function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function row(label: string, value: string): string {
  const body = value.trim()
    ? escapeHtml(value).replace(/\n/g, '<br />')
    : '<span style="color:#525252;">—</span>';
  return `<tr>
    <td style="padding:8px 0;vertical-align:top;width:148px;font-family:JetBrains Mono,ui-monospace,monospace;font-size:11px;letter-spacing:0.04em;text-transform:uppercase;color:${MUTED};">
      ${escapeHtml(label)}
    </td>
    <td style="padding:8px 0;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:${TEXT};word-break:break-word;">
      ${body}
    </td>
  </tr>`;
}

export function addProtocolSubmissionEmail(fields: {
  name: string;
  website: string;
  xHandle: string;
  description: string;
  privacyMethodLabel: string;
  programIds: string;
  dataSource: string;
  contactName: string;
  contactEmail: string;
  notes: string;
}): { subject: string; html: string; text: string } {
  const subject = `New protocol submission: ${fields.name}`;
  const xLine = fields.xHandle ? `@${fields.xHandle}` : '';
  const html = baseLayout({
    preheader: `New add-protocol submission: ${fields.name}`,
    title: subject,
    bodyHtml: `
      <p style="margin:0 0 18px;">Someone submitted a protocol to add on ${SITE_NAME}.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        ${row('Protocol', fields.name)}
        ${row('Website', fields.website)}
        ${row('X handle', xLine)}
        ${row('Description', fields.description)}
        ${row('Privacy method', fields.privacyMethodLabel)}
        ${row('Program IDs', fields.programIds)}
        ${row('TVL / data source', fields.dataSource)}
        ${row('Contact name', fields.contactName)}
        ${row('Contact email', fields.contactEmail)}
        ${row('Anything else', fields.notes)}
      </table>
    `,
    ctaLabel: 'Open dashboard',
    ctaHref: SITE_URL,
  });
  const text = [
    `New protocol submission on ${SITE_NAME}`,
    '',
    `Protocol: ${fields.name}`,
    `Website: ${fields.website || '—'}`,
    `X handle: ${xLine || '—'}`,
    `Description: ${fields.description || '—'}`,
    `Privacy method: ${fields.privacyMethodLabel}`,
    `Program IDs: ${fields.programIds || '—'}`,
    `TVL / data source: ${fields.dataSource || '—'}`,
    `Contact name: ${fields.contactName || '—'}`,
    `Contact email: ${fields.contactEmail}`,
    `Anything else: ${fields.notes || '—'}`,
    '',
    SITE_URL,
  ].join('\n');
  return { subject, html, text };
}

/**
 * Flow-alert digest for the subscriber audience (Resend broadcast).
 * {{{RESEND_UNSUBSCRIBE_URL}}} is filled per recipient by Resend.
 */
export function flowAlertDigestEmail(
  events: { title: string; body: string; slug?: string | null }[],
  opts?: { test?: boolean }
): { subject: string; html: string; text: string } {
  const test = !!opts?.test;
  const subject =
    (test ? 'TEST (admin only, not sent to subscribers): ' : '') +
    (events.length === 1
      ? events[0].title
      : `${events[0].title} (+${events.length - 1} more)`);
  const items = events
    .map((e) => {
      const href = e.slug ? `${SITE_URL}/p/${e.slug}` : SITE_URL;
      return `<p style="margin:0 0 14px;"><a href="${href}" style="color:${TEXT};font-weight:600;text-decoration:none;">${e.title}</a><br/><span style="color:${MUTED};">${e.body}</span></p>`;
    })
    .join('');
  const html = baseLayout({
    preheader: events.map((e) => e.title).join(' · '),
    title: subject,
    bodyHtml: items,
    ctaLabel: 'See all flow alerts',
    ctaHref: `${SITE_URL}/alerts`,
    footerHtml: test
      ? `<div style="margin-top:10px;color:${MUTED};">One-off delivery check to the site admin. The subscriber list was not emailed.</div>`
      : `<div style="margin-top:10px;"><a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:${MUTED};">Unsubscribe</a> · you get at most 3 alert emails a day</div>`,
  });
  const text = [
    ...(test ? ['TEST (admin only, not sent to subscribers).', ''] : []),
    ...events.map((e) => `${e.title}\n${e.body}\n`),
    `All alerts: ${SITE_URL}/alerts`,
    '',
    test
      ? 'This was a one-off delivery check. The subscriber list was not emailed.'
      : 'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
  ].join('\n');
  return { subject, html, text };
}
