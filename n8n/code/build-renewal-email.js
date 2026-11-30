// n8n Code node "Build renewal email" (mode: Run Once for All Items).
// Reads expiring member rows from "Fetch claimed members" and returns [{ json: { to, member_id, access_until, subject, html, text } }].
// Returns [] cleanly when zero expiring members matched, preventing downstream email/audit nodes from firing.
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatDay = (isoDate) => {
  const m = String(isoDate ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(isoDate ?? '');
};

const spectrumBar =
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>` +
  `<td width="22%" style="height:4px;background:#4285f4;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#ea4335;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#fbbc05;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#34a853;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#8b5cf6;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#f97316;font-size:0;line-height:0;">&nbsp;</td></tr></table>`;

const renewUrl = 'https://loopcasts.ddev.site/order.php?plan=yearly';
const accountUrl = 'https://loopcasts.ddev.site/members/';

const results = [];
for (const item of $input.all()) {
  const m = item.json || {};
  const email = String(m.email ?? '').trim();
  if (!email || !email.includes('@')) continue;

  const memberId = Number(m.id) || 0;
  const name = String(m.name ?? 'there').trim() || 'there';
  const accessUntilIso = String(m.access_until ?? '').slice(0, 10);
  const accessDay = formatDay(accessUntilIso);
  const daysLeft = Number.isFinite(Number(m.days_left)) ? Number(m.days_left) : 0;

  let timingPhrase = `expires in ${daysLeft} days`;
  let badgeText = `RENEWAL REMINDER &middot; ${daysLeft} DAYS LEFT`;
  if (daysLeft <= 0) {
    timingPhrase = 'expires today';
    badgeText = 'RENEWAL REMINDER &middot; EXPIRES TODAY';
  } else if (daysLeft === 1) {
    timingPhrase = 'expires tomorrow';
    badgeText = 'RENEWAL REMINDER &middot; 1 DAY LEFT';
  }

  const subject = `Your LoopCasts access ${timingPhrase} (${accessDay})`;

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#111111;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e8eaed;border-radius:14px;overflow:hidden;">
  <tr><td>${spectrumBar}</td></tr>
  <tr><td style="padding:22px 32px;border-bottom:1px solid #e8eaed;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>
        <span style="font-size:18px;font-weight:bold;color:#111111;">LoopCasts</span>
        <span style="font-size:12px;color:#5f6368;margin-left:10px;">Ghent &middot; Automation Trainings</span>
      </td>
      <td align="right" valign="middle">
        <span style="display:inline-block;background:#fef7e0;color:#b06000;font-size:11px;font-weight:bold;padding:5px 11px;border-radius:999px;">${badgeText}</span>
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px 32px 12px;">
    <h1 style="font-size:22px;line-height:1.3;margin:0 0 12px;color:#111111;">Hi ${esc(name)}, keep your automation streak going</h1>
    <p style="font-size:15px;line-height:1.65;color:#3c4043;margin:0 0 16px;">
      Your LoopCasts subscription ${esc(timingPhrase)} on <strong>${esc(accessDay)}</strong>.
      Renewing now keeps uninterrupted access to all 60+ hands-on courses, weekly new releases, and your billing archive.
    </p>
  </td></tr>
  <tr><td style="padding:4px 32px 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;border:1px solid #e8eaed;border-radius:10px;">
      <tr><td style="padding:14px 16px;font-size:14px;line-height:1.6;">
        <div style="font-size:11px;font-weight:bold;letter-spacing:0.05em;color:#5f6368;text-transform:uppercase;margin-bottom:4px;">Current subscription</div>
        <strong>Account:</strong> ${esc(email)}<br>
        <strong>Access valid until:</strong> ${esc(accessDay)}
      </td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:6px 32px 26px;">
    <a href="${renewUrl}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:13px 28px;border-radius:999px;">
      Renew my subscription &rarr;
    </a>
    <div style="margin-top:12px;font-size:13px;color:#5f6368;">
      Or view your account &amp; past invoices at <a href="${accountUrl}" style="color:#1967d2;text-decoration:none;">loopcasts.ddev.site/members/</a>
    </div>
  </td></tr>
  <tr><td style="background:#f8f9fa;border-top:1px solid #e8eaed;padding:16px 32px;text-align:center;">
    <div style="font-size:12px;color:#5f6368;">LoopCasts BV &middot; Fietsstraat 12 bus 2, 9000 Gent &middot; Reply if you have any questions.</div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    `Hi ${name},`,
    '',
    `Your LoopCasts subscription ${timingPhrase} (${accessDay}).`,
    `Renew anytime to keep access to all courses and weekly video drops:`,
    `  ${renewUrl}`,
    '',
    `View your account and invoices: ${accountUrl}`,
    '',
    'LoopCasts BV · Ghent, Belgium',
  ].join('\n');

  results.push({
    json: {
      to: email,
      member_id: memberId,
      access_until: accessUntilIso,
      days_left: daysLeft,
      subject,
      html,
      text,
    },
  });
}

return results;
