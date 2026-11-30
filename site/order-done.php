<?php
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/payments.php';
require_once __DIR__ . '/lib/members.php';
require __DIR__ . '/lib/layout.php';

$p = find_payment((string)($_GET['id'] ?? ''));
if ($p === null) {
    http_response_code(404);
}
$order = null;
if ($p !== null && $p['status'] === 'paid') {
    $st = db()->prepare('SELECT o.id, o.status, i.invoice_number FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.payment_id = :pid');
    $st->execute([':pid' => $p['id']]);
    $order = $st->fetch() ?: null;
}

page_start('Your order', false, 'narrow', 'pricing');
echo checkout_steps($p !== null && $p['status'] === 'paid' ? 3 : 2);
?>
<div class="card">
<?php if ($p === null): ?>
  <h1 class="h1-small">We could not find this order</h1>
  <p class="sub">The payment reference does not exist.</p>
  <a class="btn btn-quiet" href="/index.html#pricing">Back to the plans</a>
<?php elseif ($p['status'] === 'paid'): ?>
  <h1 class="h1-small">Thank you, your payment was received</h1>
  <p><?= e($p['description']) ?>, <strong><?= e(euro((int)$p['amount_cents'])) ?></strong> including VAT.</p>
  <?php if ($order && !empty($order['invoice_number'])): ?>
    <p class="notice">Order #<?= (int)$order['id'] ?> is confirmed and invoice <strong><?= e($order['invoice_number']) ?></strong> has been issued. Check your inbox for your invoice and login link.</p>
  <?php else: ?>
    <p class="notice notice-info" data-poll-reload="2500">Your payment is confirmed and being processed automatically by our order workflow. Your invoice and login email will arrive shortly.</p>
  <?php endif; ?>
  <a class="btn" href="/members/">Go to my account</a>
<?php elseif ($p['status'] === 'open'): ?>
  <h1 class="h1-small">Your payment is not finished</h1>
  <p class="sub">Complete payment at checkout to activate your order.</p>
  <a class="btn" href="/pay/checkout.php?id=<?= e($p['id']) ?>">Continue to payment</a>
<?php else: ?>
  <h1 class="h1-small">The payment did not go through</h1>
  <p class="notice notice-error">Nothing was charged.</p>
  <a class="btn" href="/index.html#pricing">Choose a plan and try again</a>
<?php endif; ?>
</div>
<?php page_end();
