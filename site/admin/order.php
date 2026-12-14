<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';
require_once __DIR__ . '/../lib/payments.php';

$actor = require_staff();
$id = (int)($_GET['id'] ?? $_POST['id'] ?? 0);
$pdo = db();

$st = $pdo->prepare('SELECT * FROM orders WHERE id = :id');
$st->execute([':id' => $id]);
$order = $st->fetch();

[$backHref, $backLabel, $fromKey] = admin_back_link('/admin/orders.php', 'Back to orders');
$fromQs = $fromKey !== '' ? '&from=' . urlencode($fromKey) : '';

if (!$order) {
    http_response_code(404);
    admin_page_start('Order not found', $actor, 'orders');
    echo '<p class="back-row"><a class="btn btn-quiet btn-sm" href="' . e($backHref) . '">&larr; ' . e($backLabel) . '</a></p>'
        . '<div class="card"><h1 class="h1-small">Order not found</h1><p class="sub">No order matches that ID.</p></div>';
    page_end();
    exit;
}

$devNotice = null;
$devError = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['action'] ?? '') === 'dev_resend_webhook') {
    $actor = require_staff(true);
    if (!csrf_ok()) {
        http_response_code(400);
        $devError = 'Your session expired. Reload and try again.';
    } elseif (getenv('APP_ENV') === 'production') {
        $devError = 'Dev webhook tests are disabled in production.';
    } else {
        $pRow = find_payment((string)$order['payment_id']);
        if (!$pRow) {
            $devError = 'No simulator payment row found for this order.';
        } else {
            $res = send_webhook((string)$pRow['webhook_url'], (string)$pRow['id']);
            audit('dev_resend_webhook', 'payment:' . $pRow['id'], 'order_id=' . $id . '; result=' . $res);
            $devNotice = 'Resent payment webhook (' . $pRow['id'] . ') to n8n: ' . $res . ' (order/invoice count remains 1 due to idempotency).';
        }
    }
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
<p class="back-row">
  <a class="btn btn-quiet btn-sm" href="<?= e($backHref) ?>">&larr; <?= e($backLabel) ?></a>
  <?php if ($invoice): ?>
    <a class="btn btn-quiet btn-sm" href="/admin/invoice.php?n=<?= e($invoice['invoice_number']) ?><?= e($fromQs) ?>">Invoice <?= e($invoice['invoice_number']) ?></a>
  <?php endif; ?>
  <?php if ($member): ?>
    <a class="btn btn-quiet btn-sm" href="/admin/member.php?id=<?= (int)$member['id'] ?><?= e($fromQs) ?>">Member profile</a>
  <?php endif; ?>
</p>

<div class="split-head">
  <h1 class="h1-small">Order #<?= (int)$order['id'] ?></h1>
  <?= admin_badge($order['status']) ?>
</div>

<?php if ($devNotice): ?><p class="notice"><?= e($devNotice) ?></p><?php endif; ?>
<?php if ($devError): ?><p class="notice notice-error" role="alert"><?= e($devError) ?></p><?php endif; ?>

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
        <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
          <details class="dev-controls">
            <summary>Admin dev test: replay webhook</summary>
            <form class="form" method="post" action="/admin/order.php?id=<?= (int)$order['id'] ?><?= e($fromQs) ?>">
              <?= csrf_field() ?>
              <?php if ($fromKey !== ''): ?><input type="hidden" name="from" value="<?= e($fromKey) ?>"><?php endif; ?>
              <input type="hidden" name="id" value="<?= (int)$order['id'] ?>">
              <button class="btn btn-quiet btn-sm" type="submit" name="action" value="dev_resend_webhook">Resend webhook to n8n (idempotency check)</button>
            </form>
          </details>
        <?php endif; ?>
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
