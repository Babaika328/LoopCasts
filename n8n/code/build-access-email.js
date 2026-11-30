// n8n Code node "Build access email" (mode: Run Once for All Items).
// Input: the answer of the node "Grant access" (the members API of the site).
// Returns { to, subject, html, text } for the Send Email node. The link comes from our own site and is only shown once:
// it is never stored in plain text, so if this email is lost the customer uses "Forgot your password?".
const a = $input.first().json;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Europe/Brussels' });

// Never send a broken or foreign link.
if (!/^https?:\/\/[^\s"'<>]+\/members\/set-password\.php\?token=[0-9a-f]{64}$/.test(String(a.setup_url ?? ''))) {
  throw new Error('The members API did not return a valid password link');
}

const untilText = a.access_until
  ? `Your subscription is active until ${day(a.access_until)}.`
  : 'Your course is ready for you.';

const untilBox = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background:#e6f4ea;border:1px solid #b7e1c4;border-radius:10px;"><tr><td style="padding:12px 16px;font-size:14px;color:#137333;"><strong>Access active:</strong> ${esc(untilText)}</td></tr></table>`;

const spectrumBar = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>` +
  `<td width="22%" style="height:4px;background:#4285f4;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#ea4335;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#fbbc05;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#34a853;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#8b5cf6;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#f97316;font-size:0;line-height:0;">&nbsp;</td></tr></table>`;

const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#111111;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e8eaed;border-radius:14px;overflow:hidden;">
  <tr><td>${spectrumBar}</td></tr>
  <tr><td style="padding:22px 32px;border-bottom:1px solid #e8eaed;">
    <span style="font-size:18px;font-weight:bold;color:#111111;">LoopCasts</span>
    <span style="font-size:12px;color:#5f6368;margin-left:10px;">Ghent, Belgium</span>
  </td></tr>
  <tr><td style="padding:26px 32px 6px;">
    <div style="font-size:11px;font-weight:bold;letter-spacing:0.06em;color:#1a73e8;text-transform:uppercase;">Account Ready</div>
    <div style="font-size:25px;font-weight:bold;color:#111111;margin-top:4px;letter-spacing:-0.02em;">Welcome, ${esc(a.name)}</div>
  </td></tr>
  <tr><td style="padding:10px 32px 26px;font-size:15px;line-height:1.65;color:#202124;">
    <p style="margin:0 0 12px;">Thank you for your order. Your LoopCasts account is ready—choose a password below to sign in.</p>
    ${untilBox}
    <p style="margin:26px 0;"><a href="${esc(a.setup_url)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 28px;border-radius:999px;">Choose your password</a></p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;background:#f8f9fa;border:1px solid #e8eaed;border-radius:10px;">
      <tr><td style="padding:13px 16px;color:#5f6368;font-size:13px;line-height:1.55;">
        This link works for <strong>7 days</strong> and only once. If it expires, use &ldquo;Forgot your password?&rdquo; on the login page. We will never ask for your password by email.
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="background:#f8f9fa;border-top:1px solid #e8eaed;padding:16px 32px;font-size:12px;color:#5f6368;">
    <strong style="color:#111111;">LoopCasts BV</strong> &middot; Fietsstraat 12 bus 2, 9000 Gent &middot; VAT BE 0712.345.678
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

const text = `Welcome to LoopCasts, ${a.name}!\n\n` +
  `Thank you for your order. ${untilText}\n\n` +
  `Choose your password here (works for 7 days, once):\n${a.setup_url}\n\n` +
  `We will never ask for your password by email.\nLoopCasts BV, Ghent\n`;

return [{ json: { to: a.email, subject: 'Welcome to LoopCasts: choose your password', html, text } }];
