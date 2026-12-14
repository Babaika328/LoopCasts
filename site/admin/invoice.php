<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';

$actor = require_staff();
$number = (string)($_GET['n'] ?? '');
$row = preg_match('/^\d{4}-\d{4}$/', $number) ? find_invoice_by_number($number) : null;

[$backHref, $backLabel, $fromKey] = admin_back_link('/admin/invoices.php', 'Back to invoices');
$fromQs = $fromKey !== '' ? '&from=' . urlencode($fromKey) : '';

if (!$row) {
    http_response_code(404);
    admin_page_start('Invoice not found', $actor, 'invoices');
    echo '<p class="back-row"><a class="btn btn-quiet btn-sm" href="' . e($backHref) . '">&larr; ' . e($backLabel) . '</a></p>'
        . '<div class="card"><h1 class="h1-small">Invoice not found</h1><p class="sub">No invoice matches that number.</p></div>';
    page_end();
    exit;
}

admin_page_start('Invoice ' . $number, $actor, 'invoices');
echo '<p class="back-row no-print">'
    . '<a class="btn btn-quiet btn-sm" href="' . e($backHref) . '">&larr; ' . e($backLabel) . '</a>'
    . '<a class="btn btn-quiet btn-sm" href="/admin/order.php?id=' . (int)$row['order_id'] . e($fromQs) . '">View order #' . (int)$row['order_id'] . '</a>'
    . '</p>';
echo render_invoice($row);
echo '<p class="no-print actions">'
    . '<a class="btn" href="#" id="print-invoice">Print or save as PDF</a>'
    . '<a class="btn btn-quiet" href="/admin/order.php?id=' . (int)$row['order_id'] . e($fromQs) . '">View order #' . (int)$row['order_id'] . '</a>'
    . '</p>';
echo '<script src="/print.js"></script>';
page_end();
