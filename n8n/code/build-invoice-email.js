// n8n Code node "Build invoice email" (mode: Run Once for All Items).
// Reads the nodes "Get order" and "Get invoice" and returns { to, subject, html, text } for the Send Email node.
// The workflow JSON is the source of truth; this copy is here so the code can be read, reviewed and tested.
const order = $('Get order').first().json;
const inv = $('Get invoice').first().json;

// Everything that came from a customer is escaped, so it can never inject HTML into the email.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const eur = (cents) => '€ ' + (Number(cents) / 100).toFixed(2).replace('.', ',');
const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Europe/Brussels' });

// Belgian structured payment reference (OGM/VCS Mod-97) matching ogm_reference() and easter-egg/ogm-mod97.moo
function ogmRef(invoiceNumber) {
  const m = String(invoiceNumber ?? '').match(/^(\d{4})-(\d{1,6})$/);
  if (!m) return '';
  const base = m[1] + m[2].padStart(6, '0');
  let rem = 0;
  for (let i = 0; i < 10; i += 2) {
    rem = (rem * 100 + Number(base.slice(i, i + 2))) % 97;
  }
  if (rem === 0) rem = 97;
  return `+++${base.slice(0, 3)}/${base.slice(3, 7)}/${base.slice(7)}${String(rem).padStart(2, '0')}+++`;
}

const names = {
  monthly: 'Monthly subscription LoopCasts',
  yearly: 'Yearly subscription LoopCasts',
  team: 'Team licence LoopCasts (5 seats)',
  single: 'Single course: ' + (order.course || ''),
};
const description = names[order.plan] || 'LoopCasts';
const reverse = order.vat_rule === 'reverse_charge';
const total = Number(inv.total_cents);

// Never send an invoice whose lines do not add up to its total.
if (Number(order.amount_excl_cents) + Number(order.vat_cents) !== total) {
  throw new Error(`Invoice ${inv.invoice_number}: lines (${order.amount_excl_cents} + ${order.vat_cents}) do not add up to the total ${total}`);
}

const row = (label, value, highlight) =>
  `<tr style="${highlight ? 'background:#f8f9fa;' : ''}">` +
  `<td style="padding:11px 14px;border-top:1px solid #e8eaed;${highlight ? 'font-weight:bold;color:#111111;' : 'color:#202124;'}">${label}</td>` +
  `<td align="right" style="padding:11px 14px;border-top:1px solid #e8eaed;white-space:nowrap;${highlight ? 'font-weight:bold;color:#111111;font-size:15px;' : 'color:#202124;'}">${value}</td></tr>`;

const vatLabel = reverse ? 'VAT 0% (VAT reverse charged)' : 'VAT 21%';
const ogm = ogmRef(inv.invoice_number);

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
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>
        <span style="font-size:18px;font-weight:bold;color:#111111;">LoopCasts</span>
        <span style="font-size:12px;color:#5f6368;margin-left:10px;">Gent &middot; VAT BE 0712.345.678</span>
      </td>
      <td align="right" valign="middle">
        <span style="display:inline-block;background:#e6f4ea;color:#137333;font-size:11px;font-weight:bold;padding:5px 11px;border-radius:999px;">PAID ONLINE</span>
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:26px 32px 12px;">
    <div style="font-size:11px;font-weight:bold;letter-spacing:0.06em;color:#5f6368;text-transform:uppercase;">Tax Invoice</div>
    <div style="font-size:26px;font-weight:bold;color:#111111;margin-top:4px;letter-spacing:-0.02em;">Invoice ${esc(inv.invoice_number)}</div>
    <div style="font-size:13px;color:#5f6368;margin-top:4px;">Issued on ${esc(day(inv.issued_on))}${ogm ? ` &middot; Ref: <span style="font-family:monospace;color:#111111;">${esc(ogm)}</span>` : ''}</div>
  </td></tr>
  <tr><td style="padding:8px 32px 18px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;border:1px solid #e8eaed;border-radius:10px;">
      <tr><td style="padding:14px 16px;font-size:14px;line-height:1.6;">
        <div style="font-size:11px;font-weight:bold;letter-spacing:0.05em;color:#5f6368;text-transform:uppercase;margin-bottom:4px;">Billed to</div>
        <strong>${esc(order.company || order.name)}</strong><br>${order.company ? esc(order.name) + '<br>' : ''}${order.vat_number ? 'VAT ' + esc(order.vat_number) + '<br>' : ''}${esc(order.email)}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border:1px solid #e8eaed;border-radius:10px;overflow:hidden;">
      <tr style="background:#f8f9fa;"><td style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Description</td><td align="right" style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Amount (EUR)</td></tr>
      ${row(esc(description), eur(order.amount_excl_cents), false)}
      ${row(vatLabel, eur(order.vat_cents), false)}
      ${row('Total paid', eur(total), true)}
    </table>
  </td></tr>
  <tr><td style="padding:6px 32px 26px;font-size:14px;line-height:1.6;color:#5f6368;">
    Paid online. You can view or print this invoice anytime in your LoopCasts account. Thank you for learning with LoopCasts!
  </td></tr>
  <tr><td style="background:#f8f9fa;border-top:1px solid #e8eaed;padding:16px 32px;font-size:12px;color:#5f6368;">
    <strong style="color:#111111;">LoopCasts BV</strong> &middot; Fietsstraat 12 bus 2, 9000 Gent &middot; VAT BE 0712.345.678
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

const text = `LoopCasts BV — Invoice ${inv.invoice_number}\n` +
  `Date: ${day(inv.issued_on)}${ogm ? `\nStructured reference (OGM/VCS): ${ogm}` : ''}\n\n` +
  `To: ${order.company || order.name} (${order.email})\n` +
  `${description}: ${eur(order.amount_excl_cents)}\n` +
  `${vatLabel}: ${eur(order.vat_cents)}\n` +
  `Total paid: ${eur(total)}\n\n` +
  `Paid online. Thank you for learning with LoopCasts!\n`;

return [{ json: { to: order.email, subject: `Your LoopCasts invoice ${inv.invoice_number}`, html, text } }];
