// n8n Code node "Build invoice email" (mode: Run Once for All Items).
// Reads the nodes "Get order" and "Get invoice" and returns { to, subject, html, text } for the Send Email node.
// The workflow JSON is the source of truth; this copy is here so the code can be read, reviewed and tested.
const order = $('Get order').first().json;
const inv = $('Get invoice').first().json;

// Everything that came from a customer is escaped, so it can never inject HTML into the email.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const eur = (cents) => '€ ' + (Number(cents) / 100).toFixed(2).replace('.', ',');
const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Europe/Brussels' });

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
  `<tr style="${highlight ? 'background:#edf8f3;' : ''}">` +
  `<td style="padding:11px 12px;border-top:1px solid #e4ddd3;${highlight ? 'font-weight:bold;color:#13382b;' : 'color:#1c1917;'}">${label}</td>` +
  `<td align="right" style="padding:11px 12px;border-top:1px solid #e4ddd3;white-space:nowrap;${highlight ? 'font-weight:bold;color:#1f7a5c;font-size:15px;' : 'color:#1c1917;'}">${value}</td></tr>`;

const vatLabel = reverse ? 'VAT 0% (VAT reverse charged)' : 'VAT 21%';

const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#faf8f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf8f4;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e4ddd3;border-radius:12px;overflow:hidden;">
  <tr><td style="background:#13382b;padding:22px 32px;border-bottom:4px solid #1f7a5c;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>
        <div style="font-size:21px;font-weight:bold;color:#ffffff;">LoopCasts</div>
        <div style="font-size:12px;color:#a7d7c2;margin-top:3px;">LoopCasts BV &middot; Gent &middot; VAT BE 0712.345.678</div>
      </td>
      <td align="right" valign="middle">
        <span style="display:inline-block;background:#d6f0e4;color:#13382b;font-size:11px;font-weight:bold;padding:5px 10px;border-radius:999px;letter-spacing:0.04em;">PAID ONLINE</span>
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:26px 32px 12px;">
    <div style="font-size:12px;font-weight:bold;letter-spacing:0.06em;color:#1f7a5c;text-transform:uppercase;">Tax Invoice</div>
    <div style="font-size:26px;font-weight:bold;color:#13382b;margin-top:4px;">Invoice ${esc(inv.invoice_number)}</div>
    <div style="font-size:14px;color:#57534e;margin-top:4px;">Issued on ${esc(day(inv.issued_on))}</div>
  </td></tr>
  <tr><td style="padding:8px 32px 18px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf8f4;border:1px solid #e4ddd3;border-radius:8px;">
      <tr><td style="padding:14px 16px;font-size:14px;line-height:1.6;">
        <div style="font-size:11px;font-weight:bold;letter-spacing:0.05em;color:#57534e;text-transform:uppercase;margin-bottom:4px;">Billed to</div>
        <strong>${esc(order.company || order.name)}</strong><br>${order.company ? esc(order.name) + '<br>' : ''}${order.vat_number ? 'VAT ' + esc(order.vat_number) + '<br>' : ''}${esc(order.email)}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border:1px solid #e4ddd3;border-radius:8px;overflow:hidden;">
      <tr style="background:#f2ede6;"><td style="padding:9px 12px;color:#57534e;font-size:12px;font-weight:bold;text-transform:uppercase;">Description</td><td align="right" style="padding:9px 12px;color:#57534e;font-size:12px;font-weight:bold;text-transform:uppercase;">Amount (EUR)</td></tr>
      ${row(esc(description), eur(order.amount_excl_cents), false)}
      ${row(vatLabel, eur(order.vat_cents), false)}
      ${row('Total paid', eur(total), true)}
    </table>
  </td></tr>
  <tr><td style="padding:6px 32px 26px;font-size:14px;line-height:1.6;color:#57534e;">
    Paid online. You can also view or print this invoice anytime in your LoopCasts account. Thank you for learning with LoopCasts!
  </td></tr>
  <tr><td style="background:#f2ede6;border-top:1px solid #e4ddd3;padding:16px 32px;font-size:12px;color:#57534e;">
    <strong style="color:#1c1917;">LoopCasts BV</strong> &middot; Fietsstraat 12 bus 2, 9000 Gent &middot; VAT BE 0712.345.678
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

const text = `LoopCasts BV — Invoice ${inv.invoice_number}\n` +
  `Date: ${day(inv.issued_on)}\n\n` +
  `To: ${order.company || order.name} (${order.email})\n` +
  `${description}: ${eur(order.amount_excl_cents)}\n` +
  `${vatLabel}: ${eur(order.vat_cents)}\n` +
  `Total paid: ${eur(total)}\n\n` +
  `Paid online. Thank you for learning with LoopCasts!\n`;

return [{ json: { to: order.email, subject: `Your LoopCasts invoice ${inv.invoice_number}`, html, text } }];
