<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';
require __DIR__ . '/../lib/invoice.php';

$member = current_member();
if (!$member) {
    header('Location: /members/login.php');
    exit;
}
$number = (string)($_GET['n'] ?? '');
$row = preg_match('/^\d{4}-\d{4}$/', $number) ? find_invoice_for($number, $member['email']) : null;
if (!$row) {
    http_response_code(404);   // the same answer for "does not exist" and "belongs to someone else"
    page_start('Invoice not found', true, 'narrow', 'account');
    account_header($member, 'overview');
    echo '<p class="back-row no-print"><a class="btn btn-quiet btn-sm" href="/members/">&larr; Back to your orders</a></p>'
        . '<section class="card"><h2>Invoice not found</h2><p class="sub">No invoice matches that number for your account.</p></section>';
    page_end();
    exit;
}
page_start('Invoice ' . $number, true, 'narrow', 'account');
echo '<p class="back-row no-print"><a class="btn btn-quiet btn-sm" href="/members/">&larr; Back to your orders</a></p>';
echo render_invoice($row);
echo '<p class="no-print"><a class="btn" href="#" id="print-invoice">Print or save as PDF</a></p>';
echo '<script src="/print.js"></script>';
page_end();
