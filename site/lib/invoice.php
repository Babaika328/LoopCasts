<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/qr.php';
if (!function_exists('brand_mark_svg')) {
    require_once __DIR__ . '/layout.php';
}

function eur_be(int $cents): string
{
    return '€ ' . number_format($cents / 100, 2, ',', '');
}

// Belgian structured payment reference (OGM/VCS): +++XXX/XXXX/XXXCC+++ using Mod-97 (00 -> 97).
function ogm_reference(string $invoiceNumber): string
{
    if (!preg_match('/^(\d{4})-(\d{1,6})$/', $invoiceNumber, $m)) {
        return '';
    }
    $base = $m[1] . str_pad($m[2], 6, '0', STR_PAD_LEFT); // 10 digits: YYYY + 6-digit seq
    $rem = 0;
    for ($i = 0; $i < 10; $i += 2) {
        $rem = ($rem * 100 + (int)substr($base, $i, 2)) % 97;
    }
    if ($rem === 0) {
        $rem = 97;
    }
    return sprintf('+++%s/%s/%s%02d+++', substr($base, 0, 3), substr($base, 3, 4), substr($base, 7, 3), $rem);
}

// An invoice, but only for the member it belongs to (matched on the order's email). Anything else is "not found".
function find_invoice_for(string $number, string $email): ?array
{
    $st = db()->prepare('SELECT i.invoice_number, i.issued_on, i.total_cents, o.id AS order_id, o.plan, o.course, o.name, o.email, o.company, o.vat_number,
                                o.country, o.amount_excl_cents, o.vat_cents, o.vat_rule
                         FROM invoices i JOIN orders o ON o.id = i.order_id WHERE i.invoice_number = :n AND o.email = :e');
    $st->execute([':n' => $number, ':e' => $email]);
    return $st->fetch() ?: null;
}

// Staff/admin lookup by invoice number across all customers.
function find_invoice_by_number(string $number): ?array
{
    $st = db()->prepare('SELECT i.invoice_number, i.issued_on, i.total_cents, i.emailed_at, o.id AS order_id, o.plan, o.course, o.name, o.email, o.company, o.vat_number,
                                o.country, o.amount_excl_cents, o.vat_cents, o.vat_rule
                         FROM invoices i JOIN orders o ON o.id = i.order_id WHERE i.invoice_number = :n');
    $st->execute([':n' => $number]);
    return $st->fetch() ?: null;
}

// The invoice as an HTML fragment. Everything that came from a customer is escaped.
function render_invoice(array $r): string
{
    $lines = ['monthly' => 'Monthly subscription LoopCasts', 'yearly' => 'Yearly subscription LoopCasts',
              'team' => 'Team licence LoopCasts (5 seats)', 'single' => 'Single course: ' . ($r['course'] ?? '')];
    $reverse = $r['vat_rule'] === 'reverse_charge';
    $to = '<strong>' . e($r['company'] ?: $r['name']) . '</strong><br>'
        . ($r['company'] ? e($r['name']) . '<br>' : '')
        . ($r['vat_number'] ? 'VAT ' . e($r['vat_number']) . '<br>' : '')
        . e($r['email'])
        . (!empty($r['country']) ? '<br><span class="invoice-country">Country: ' . e((string)$r['country']) . '</span>' : '');
    $ogm = ogm_reference((string)$r['invoice_number']);
    $issuedDate = e(date('d/m/Y', strtotime($r['issued_on'])));
    $vatBadge = $reverse ? 'VAT 0% (VAT reverse charged)' : 'Belgian VAT 21%';
    $epcBlock = '';
    if ($ogm !== '') {
        $epcPayload = epc_sepa_payload((int)$r['total_cents'], $ogm);
        $qrSvg = render_qr_svg($epcPayload, 'Belgian SEPA EPC QR for invoice ' . $r['invoice_number'] . ' (' . $ogm . ')');
        $epcBlock = '<div class="invoice-epc-panel">'
            . '<div class="invoice-epc-qr">' . $qrSvg . '</div>'
            . '<div class="invoice-epc-info">'
            . '<span class="invoice-box-label">Belgian SEPA EPC QR &middot; Bank transfer / audit verification</span>'
            . '<p class="invoice-epc-desc">Scan with any Belgian banking app (KBC, Belfius, ING, Payconiq) to verify IBAN, exact EUR total, and Mod-97 structured reference. Already settled online.</p>'
            . '<p class="invoice-epc-meta mono">IBAN BE68 5390 0754 7034 &middot; BIC KREDBEBB &middot; ' . e($ogm) . '</p>'
            . '</div>'
            . '</div>';
    }

    return '<article class="invoice invoice-pro">'
        . '<div class="invoice-spectrum" aria-hidden="true">'
        . '<span class="seg-b"></span><span class="seg-r"></span><span class="seg-y"></span>'
        . '<span class="seg-g"></span><span class="seg-p"></span><span class="seg-o"></span>'
        . '</div>'
        . '<div class="invoice-body">'
        . '<div class="invoice-head">'
        . '<div class="invoice-seller">'
        . '<div class="invoice-brand-row">' . brand_mark_svg('lc-grad-inv') . '<span class="invoice-brand-name">LoopCasts</span></div>'
        . '<strong>LoopCasts BV</strong><br>Fietsstraat 12 bus 2, 9000 Gent<br>Belgium &middot; VAT BE 0712.345.678 &middot; invoices@loopcasts.be'
        . '</div>'
        . '<div class="invoice-head-meta">'
        . '<span class="badge badge-ok">PAID ONLINE</span>'
        . '<h1 class="h1-small invoice-title">Invoice ' . e($r['invoice_number']) . '</h1>'
        . '<p class="sub">Issued ' . $issuedDate . '</p>'
        . '</div>'
        . '</div>'
        . '<div class="invoice-meta-grid">'
        . '<div class="invoice-box"><span class="invoice-box-label">Billed to</span><p class="invoice-to">' . $to . '</p></div>'
        . '<div class="invoice-box"><span class="invoice-box-label">Payment &amp; VAT summary</span>'
        . '<dl class="facts"><dt>Invoice #</dt><dd class="mono">' . e($r['invoice_number']) . '</dd>'
        . '<dt>Date</dt><dd>' . $issuedDate . '</dd>'
        . '<dt>VAT regime</dt><dd>' . $vatBadge . '</dd>'
        . ($ogm !== '' ? '<dt>Structured ref</dt><dd class="mono">' . e($ogm) . '</dd>' : '')
        . '<dt>Status</dt><dd>Paid online</dd></dl></div>'
        . '</div>'
        . '<table class="invoice-table"><thead><tr><th scope="col">Description</th><th scope="col" class="num">Amount (EUR)</th></tr></thead><tbody>'
        . '<tr><td>' . e($lines[$r['plan']] ?? 'LoopCasts') . '</td><td class="num">' . e(eur_be((int)$r['amount_excl_cents'])) . '</td></tr>'
        . '<tr><td>' . ($reverse ? 'VAT 0% (VAT reverse charged)' : 'VAT 21%') . '</td><td class="num">' . e(eur_be((int)$r['vat_cents'])) . '</td></tr>'
        . '<tr class="total"><td>Total (incl. VAT)</td><td class="num">' . e(eur_be((int)$r['total_cents'])) . '</td></tr></tbody></table>'
        . $epcBlock
        . '<div class="invoice-foot-bar">'
        . '<p class="invoice-foot sub">Paid online &middot; No further payment required. Thank you for learning with LoopCasts! Archived for 7 years under Belgian accounting law.</p>'
        . '<p class="invoice-bank mono">IBAN BE68 5390 0754 7034 &middot; RPR Gent</p>'
        . '</div>'
        . '</div></article>';
}