<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$id = (int)($_GET['id'] ?? 0);
$pdo = db();

$st = $pdo->prepare('SELECT * FROM orders WHERE id = :id');
$st->execute([':id' => $id]);
$order = $st->fetch();

if (!$order) {
    http_response_code(404);
    admin_page_start('Order not found', $actor, 'orders');
    echo '<p class="back-row"><a href="/admin/orders.php">&larr; Back to orders</a></p>'
        . '<div class="card"><h1 class="h1-small">Order not found</h1><p class="sub">No order matches that ID.</p></div>';
    page_end();
    exit;
}

$paySt = $pdo->prepare('SELECT id, status, amount_cents, created_at, paid_at FROM payments WHERE id = :pid');
$paySt->execute([':pid' => $order['payment_id']]);
$payment = $paySt->fetch();

$invSt = $pdo->prepare('SELECT invoice_number, issued_on, total_cents, emailed_at FROM invoices WHERE order_id = :oid');
$invSt->execute([':oid' => $order['id']]);
$invoice = $invSt->fetch();

$memSt = $pdo->prepare('SELECT id, name, email, role, access_until FROM members WHERE email = :e');
$memSt->execute([':e' => strtolower($order['email'])]);
$member = $memSt->fetch();

$totalCents = (int)$order['amount_excl_cents'] + (int)$order['vat_cents'];

admin_page_start('Order #' . $order['id'], $actor, 'orders');
?>
<p class="back-row"><a href="/admin/orders.php">&larr; Back to orders</a></p>

<div class="split-head">
  <h1 class="h1-small">Order #<?= (int)$order['id'] ?></h1>
  <?= admin_badge($order['status']) ?>
</div>

<div class="detail-grid">
  <section class="card">
    <h2>Order details</h2>
    <dl class="facts">
      <dt>Created</dt><dd><?= e(admin_fmt_dt($order['created_at'])) ?></dd>
      <dt>Plan</dt><dd><?= e(PLAN_NAMES[$order['plan']] ?? $order['plan']) ?><?= $order['course'] ? ' (' . e($order['course']) . ')' : '' ?></dd>
      <dt>Customer</dt><dd><?= e($order['name']) ?></dd>
      <dt>Email</dt><dd><?= e($order['email']) ?></dd>
      <dt>Company</dt><dd><?= e($order['company'] ?: '—') ?></dd>
      <dt>VAT number</dt><dd><?= e($order['vat_number'] ?: '—') ?></dd>
      <dt>Country</dt><dd><?= e($order['country']) ?></dd>
      <dt>VAT rule</dt><dd><?= admin_badge($order['vat_rule']) ?></dd>
      <dt>Excl. VAT</dt><dd><?= e(eur_be((int)$order['amount_excl_cents'])) ?></dd>
      <dt>VAT</dt><dd><?= e(eur_be((int)$order['vat_cents'])) ?></dd>
      <dt>Total</dt><dd><?= e(eur_be($totalCents)) ?></dd>
      <dt>Access granted</dt><dd><?= e(admin_fmt_dt($order['access_granted_at'])) ?></dd>
    </dl>
  </section>

  <div>
    <section class="card">
      <h2>Payment</h2>
      <?php if (!$payment): ?>
        <p class="sub">Payment ID: <span class="mono"><?= e($order['payment_id']) ?></span> (no simulator row found).</p>
      <?php else: ?>
        <dl class="facts">
          <dt>Payment ID</dt><dd class="mono"><?= e($payment['id']) ?></dd>
          <dt>Status</dt><dd><?= admin_badge($payment['status']) ?></dd>
          <dt>Amount</dt><dd><?= e(eur_be((int)$payment['amount_cents'])) ?></dd>
          <dt>Paid at</dt><dd><?= e(admin_fmt_dt($payment['paid_at'])) ?></dd>
        </dl>
      <?php endif; ?>
    </section>

    <section class="card">
      <h2>Invoice</h2>
      <?php if (!$invoice): ?>
        <p class="sub">No invoice issued for this order yet.</p>
      <?php else: ?>
        <dl class="facts">
          <dt>Number</dt><dd><?= e($invoice['invoice_number']) ?></dd>
          <dt>Issued on</dt><dd><?= e(admin_fmt_date($invoice['issued_on'])) ?></dd>
          <dt>Total</dt><dd><?= e(eur_be((int)$invoice['total_cents'])) ?></dd>
          <dt>Emailed at</dt><dd><?= e(admin_fmt_dt($invoice['emailed_at'])) ?></dd>
        </dl>
        <p class="stack-top-sm"><a class="btn btn-sm" href="/admin/invoice.php?n=<?= e($invoice['invoice_number']) ?>">Open printable invoice</a></p>
      <?php endif; ?>
    </section>

    <section class="card">
      <h2>Linked member</h2>
      <?php if (!$member): ?>
        <p class="sub">No member account exists for <?= e($order['email']) ?> yet.</p>
      <?php else: ?>
        <dl class="facts">
          <dt>Name</dt><dd><?= e($member['name']) ?></dd>
          <dt>Role</dt><dd><?= admin_badge($member['role']) ?></dd>
          <dt>Access until</dt><dd><?= e(admin_fmt_date($member['access_until'])) ?></dd>
        </dl>
        <p class="stack-top-sm"><a class="link-sm" href="/admin/member.php?id=<?= (int)$member['id'] ?>">View member</a></p>
      <?php endif; ?>
    </section>
  </div>
</div>
<?php page_end();
