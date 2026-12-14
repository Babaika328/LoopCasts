<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$pdo = db();

$notice = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = (string)($_POST['action'] ?? '');
    if ($action === 'dismiss_failed_payment') {
        $actor = require_staff(true);
        if (!csrf_ok()) {
            http_response_code(400);
            $error = 'Your session expired. Reload the page and try again.';
        } else {
            $pid = trim((string)($_POST['payment_id'] ?? ''));
            if (!preg_match('/^tr_[a-zA-Z0-9_-]{3,40}$/', $pid)) {
                $error = 'Invalid payment ID.';
            } else {
                $st = $pdo->prepare("UPDATE payments SET status = 'canceled' WHERE id = :id AND status IN ('failed','expired')");
                $st->execute([':id' => $pid]);
                if ($st->rowCount() > 0) {
                    audit('payment_dismissed', 'payment:' . $pid, 'Cleared from Attention Needed on Dashboard');
                    $notice = "Dismissed failed/expired payment {$pid} from Needs Attention (status set to canceled for audit history).";
                } else {
                    $error = "Payment {$pid} was already resolved or not found.";
                }
            }
        }
    }
}

// 5 core business metrics
$activeMembers = (int)$pdo->query('SELECT COUNT(*) FROM members WHERE access_until IS NOT NULL AND access_until >= CURDATE()')->fetchColumn();
$totalMembers = (int)$pdo->query('SELECT COUNT(*) FROM members')->fetchColumn();
$expiredMembers = (int)$pdo->query('SELECT COUNT(*) FROM members WHERE access_until IS NOT NULL AND access_until < CURDATE()')->fetchColumn();

$ordersMonth = (int)$pdo->query("SELECT COUNT(*) FROM orders WHERE DATE_FORMAT(created_at, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')")->fetchColumn();
$ordersTotal = (int)$pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn();

$revMonthCents = (int)$pdo->query("SELECT COALESCE(SUM(total_cents), 0) FROM invoices WHERE DATE_FORMAT(issued_on, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')")->fetchColumn();
$revTotalCents = (int)$pdo->query('SELECT COALESCE(SUM(total_cents), 0) FROM invoices')->fetchColumn();

$openTickets = (int)$pdo->query("SELECT COUNT(*) FROM tickets WHERE status IN ('new','needs_human','drafted')")->fetchColumn();
$needsHumanTickets = (int)$pdo->query("SELECT COUNT(*) FROM tickets WHERE status = 'needs_human'")->fetchColumn();

$attentionOrders = (int)$pdo->query("SELECT COUNT(*) FROM orders WHERE status IN ('failed','account_pending')")->fetchColumn();
$failedPayments = (int)$pdo->query("SELECT COUNT(*) FROM payments WHERE status IN ('failed','expired') AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)")->fetchColumn();

$attentionOrderRows = $pdo->query(
    "SELECT id, created_at, name, email, plan, amount_excl_cents, vat_cents, status
     FROM orders WHERE status IN ('failed','account_pending') ORDER BY id DESC LIMIT 10"
)->fetchAll();

$failedPaymentRows = $pdo->query(
    "SELECT id, amount_cents, description, status, created_at, metadata
     FROM payments WHERE status IN ('failed','expired') AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     ORDER BY created_at DESC LIMIT 10"
)->fetchAll();

$recentOrders = $pdo->query(
    'SELECT o.id, o.created_at, o.name, o.email, o.plan, o.amount_excl_cents, o.vat_cents, o.status, i.invoice_number
     FROM orders o LEFT JOIN invoices i ON i.order_id = o.id ORDER BY o.id DESC LIMIT 5'
)->fetchAll();

$recentTickets = $pdo->query(
    "SELECT id, received_at, source, from_email, subject, category, status
     FROM tickets WHERE status IN ('new','needs_human','drafted') ORDER BY received_at DESC, id DESC LIMIT 5"
)->fetchAll();

admin_page_start('Dashboard', $actor, 'dashboard');
?>
<div class="split-head">
  <div>
    <h1 class="h1-small">Dashboard</h1>
    <p class="sub">Subscriptions, orders, revenue, the support queue and anything that needs attention.</p>
  </div>
  <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
    <div class="actions">
      <a class="btn btn-quiet btn-sm" href="https://loopcasts.ddev.site:8026" target="_blank" rel="noopener">Mailpit &nearr;</a>
      <a class="btn btn-quiet btn-sm" href="https://loopcasts.ddev.site:8037" target="_blank" rel="noopener">Database &nearr;</a>
      <a class="btn btn-quiet btn-sm" href="http://localhost:5678" target="_blank" rel="noopener">n8n &nearr;</a>
      <a class="btn btn-quiet btn-sm" href="http://127.0.0.1:9119" target="_blank" rel="noopener">Hermes &nearr;</a>
      <a class="btn btn-sm" href="/admin/dev.php">Live Demo Studio &rarr;</a>
    </div>
  <?php endif; ?>
</div>

<?php if ($notice): ?><p class="notice"><?= e($notice) ?></p><?php endif; ?>
<?php if ($error): ?><p class="notice notice-error" role="alert"><?= e($error) ?></p><?php endif; ?>

<section class="kpi-grid stagger-grid" aria-label="Key business metrics">
  <a class="kpi-card kpi-link" href="/admin/members.php?filter=active">
    <div class="kpi-label">Active members</div>
    <div class="kpi-value" data-count-to="<?= $activeMembers ?>"><?= $activeMembers ?></div>
    <p class="kpi-sub"><?= $totalMembers ?> total &middot; <?= $expiredMembers ?> expired &rarr;</p>
  </a>
  <a class="kpi-card kpi-link" href="/admin/orders.php?month=<?= e(date('Y-m')) ?>">
    <div class="kpi-label">Orders this month</div>
    <div class="kpi-value" data-count-to="<?= $ordersMonth ?>"><?= $ordersMonth ?></div>
    <p class="kpi-sub"><?= $ordersTotal ?> orders all time &rarr;</p>
  </a>
  <a class="kpi-card kpi-link" href="/admin/revenue.php">
    <div class="kpi-label">Revenue this month</div>
    <div class="kpi-value"><?= e(eur_be($revMonthCents)) ?></div>
    <p class="kpi-sub"><?= e(eur_be($revTotalCents)) ?> invoiced all time &rarr;</p>
  </a>
  <a class="kpi-card kpi-card-warn kpi-link" href="/admin/tickets.php?status=open">
    <div class="kpi-label">Open tickets</div>
    <div class="kpi-value" data-count-to="<?= $openTickets ?>"><?= $openTickets ?></div>
    <p class="kpi-sub"><?= $needsHumanTickets ?> waiting for human review &rarr;</p>
  </a>
  <a class="kpi-card kpi-card-danger kpi-link" href="#attention">
    <div class="kpi-label">Attention needed</div>
    <div class="kpi-value" data-count-to="<?= $attentionOrders + $failedPayments ?>"><?= $attentionOrders + $failedPayments ?></div>
    <p class="kpi-sub"><?= $attentionOrders ?> pending/failed orders &middot; <?= $failedPayments ?> failed payments (30d) &darr;</p>
  </a>
</section>

<section class="card<?= ($attentionOrders + $failedPayments) > 0 ? ' card-danger' : '' ?>" id="attention">
  <div class="split-head">
    <div>
      <h2>Needs attention</h2>
      <p class="sub">Actionable issues below: click any order, payment checkout, or ticket to inspect and resolve it directly.</p>
    </div>
    <div class="actions">
      <?php if ($needsHumanTickets > 0): ?>
        <a class="btn btn-quiet btn-sm" href="/admin/kanban.php">Review <?= $needsHumanTickets ?> ticket(s) &rarr;</a>
      <?php endif; ?>
      <?php if ($attentionOrders > 0): ?>
        <a class="btn btn-quiet btn-sm" href="/admin/orders.php?status=needs_attention">Order issues &rarr;</a>
      <?php endif; ?>
    </div>
  </div>
  <?php if (!$attentionOrderRows && !$failedPaymentRows): ?>
    <p class="notice">Everything is healthy: zero stuck orders and zero failed payments in the last 30 days.</p>
  <?php else: ?>
    <?php if ($attentionOrderRows): ?>
      <h3>Pending or failed orders</h3>
      <p class="attention-hint">These orders started processing after checkout but have not completed access provisioning. Inspect the order and resend its n8n webhook if needed.</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Plan</th><th class="num">Total</th><th>Status &amp; next step</th><th>Action</th></tr></thead>
          <tbody>
          <?php foreach ($attentionOrderRows as $o):
            $stepHint = $o['status'] === 'account_pending'
                ? 'Invoiced, waiting for member account provisioning.'
                : 'Order processing failed — inspect payment & replay webhook.';
          ?>
            <tr>
              <td><a href="/admin/order.php?id=<?= (int)$o['id'] ?>"><strong>#<?= (int)$o['id'] ?></strong></a></td>
              <td><?= e($o['name']) ?><br><span class="sub"><?= e($o['email']) ?></span></td>
              <td><?= e(PLAN_NAMES[$o['plan']] ?? $o['plan']) ?></td>
              <td class="num"><?= e(eur_be((int)$o['amount_excl_cents'] + (int)$o['vat_cents'])) ?></td>
              <td>
                <?= admin_badge($o['status']) ?>
                <div class="attention-hint"><?= e($stepHint) ?></div>
              </td>
              <td><a class="btn btn-quiet btn-sm" href="/admin/order.php?id=<?= (int)$o['id'] ?>">Inspect order &rarr;</a></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
    <?php if ($failedPaymentRows): ?>
      <h3<?= $attentionOrderRows ? ' class="stack-top"' : '' ?>>Failed or expired payments (last 30 days)</h3>
      <p class="attention-hint">Zero order or invoice was created for these abandoned/failed checkouts. Inspect the payment simulator state, verify whether the customer completed a later order, or dismiss resolved/test items.</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Payment ID</th><th>Date</th><th>Customer</th><th>Description</th><th class="num">Amount</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
          <?php foreach ($failedPaymentRows as $fp):
            $meta = json_decode((string)($fp['metadata'] ?? ''), true);
            $fpEmail = is_array($meta) && !empty($meta['email']) ? (string)$meta['email'] : '';
          ?>
            <tr>
              <td class="mono"><a href="/pay/checkout.php?id=<?= urlencode((string)$fp['id']) ?>"><?= e($fp['id']) ?></a></td>
              <td><?= e(admin_fmt_dt($fp['created_at'])) ?></td>
              <td><?= e($fpEmail !== '' ? $fpEmail : '—') ?></td>
              <td><?= e($fp['description']) ?></td>
              <td class="num"><?= e(eur_be((int)$fp['amount_cents'])) ?></td>
              <td><?= admin_badge($fp['status']) ?></td>
              <td>
                <div class="actions">
                  <a class="btn btn-quiet btn-sm" href="/pay/checkout.php?id=<?= urlencode((string)$fp['id']) ?>">Inspect checkout</a>
                  <?php if ($fpEmail !== ''): ?>
                    <a class="btn btn-quiet btn-sm" href="/admin/orders.php?q=<?= urlencode($fpEmail) ?>">Check orders</a>
                  <?php endif; ?>
                  <?php if ($actor['role'] === 'admin'): ?>
                    <form class="inline-form" method="post" action="/admin/index.php#attention">
                      <?= csrf_field() ?>
                      <input type="hidden" name="payment_id" value="<?= e($fp['id']) ?>">
                      <button class="btn btn-warn btn-sm" type="submit" name="action" value="dismiss_failed_payment">Dismiss</button>
                    </form>
                  <?php endif; ?>
                </div>
              </td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  <?php endif; ?>
</section>

<div class="detail-grid">
  <section class="card">
    <div class="split-head">
      <h2>Recent orders</h2>
      <a class="btn btn-quiet btn-sm" href="/admin/orders.php">All orders &rarr;</a>
    </div>
    <?php if (!$recentOrders): ?>
      <p class="sub">No orders yet.</p>
    <?php else: ?>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>#</th><th>Customer</th><th>Plan</th><th class="num">Total</th><th>Status</th><th></th></tr></thead>
          <tbody>
          <?php foreach ($recentOrders as $o): ?>
            <tr>
              <td>#<?= (int)$o['id'] ?></td>
              <td><?= e($o['name']) ?><br><span class="sub"><?= e($o['email']) ?></span></td>
              <td><?= e(PLAN_NAMES[$o['plan']] ?? $o['plan']) ?></td>
              <td class="num"><?= e(eur_be((int)$o['amount_excl_cents'] + (int)$o['vat_cents'])) ?></td>
              <td><?= admin_badge($o['status']) ?></td>
              <td><a class="link-sm" href="/admin/order.php?id=<?= (int)$o['id'] ?>">View</a></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  </section>

  <section class="card">
    <div class="split-head">
      <h2>Open tickets</h2>
      <div class="actions">
        <a class="btn btn-quiet btn-sm" href="/admin/kanban.php">Kanban</a>
        <a class="btn btn-quiet btn-sm" href="/admin/tickets.php">All tickets &rarr;</a>
      </div>
    </div>
    <?php if (!$recentTickets): ?>
      <p class="sub">No open tickets right now.</p>
    <?php else: ?>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Subject</th><th>From</th><th>Category</th><th>Status</th><th></th></tr></thead>
          <tbody>
          <?php foreach ($recentTickets as $t): ?>
            <tr>
              <td><?= e($t['subject']) ?></td>
              <td><?= e($t['from_email']) ?></td>
              <td><?= admin_badge($t['category']) ?></td>
              <td><?= admin_badge($t['status']) ?></td>
              <td><a class="link-sm" href="/admin/ticket.php?id=<?= (int)$t['id'] ?>">Review</a></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  </section>
</div>

<?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
  <section class="card">
    <details class="dev-controls">
      <summary>Admin dev tools: quick live simulations &amp; health checks</summary>
      <form class="form" method="post" action="/admin/dev.php">
        <?= csrf_field() ?>
        <input type="hidden" name="return_to" value="/admin/">
        <div class="actions">
          <button class="btn btn-sm" type="submit" name="action" value="pay_be_yearly">Simulate BE Yearly (21% VAT)</button>
          <button class="btn btn-warn btn-sm" type="submit" name="action" value="pay_failed">Simulate failed payment</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="check_renewals">Preview due renewals</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="check_versions">Check runtime versions</button>
          <a class="btn btn-quiet btn-sm" href="/admin/dev.php">Open full Demo Lab &rarr;</a>
        </div>
      </form>
    </details>
  </section>
<?php endif; ?>
<?php page_end();
