<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$pdo = db();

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
<h1 class="h1-small">Dashboard</h1>
<p class="sub">Subscriptions, orders, revenue, the support queue and anything that needs attention.</p>

<section class="kpi-grid stagger-grid" aria-label="Key business metrics">
  <article class="kpi-card">
    <div class="kpi-label">Active members</div>
    <div class="kpi-value" data-count-to="<?= $activeMembers ?>"><?= $activeMembers ?></div>
    <p class="kpi-sub"><?= $totalMembers ?> total &middot; <?= $expiredMembers ?> expired</p>
  </article>
  <article class="kpi-card">
    <div class="kpi-label">Orders this month</div>
    <div class="kpi-value" data-count-to="<?= $ordersMonth ?>"><?= $ordersMonth ?></div>
    <p class="kpi-sub"><?= $ordersTotal ?> orders all time</p>
  </article>
  <article class="kpi-card">
    <div class="kpi-label">Revenue this month</div>
    <div class="kpi-value"><?= e(eur_be($revMonthCents)) ?></div>
    <p class="kpi-sub"><?= e(eur_be($revTotalCents)) ?> invoiced all time</p>
  </article>
  <article class="kpi-card kpi-card-warn">
    <div class="kpi-label">Open tickets</div>
    <div class="kpi-value" data-count-to="<?= $openTickets ?>"><?= $openTickets ?></div>
    <p class="kpi-sub"><?= $needsHumanTickets ?> waiting for human review</p>
  </article>
  <article class="kpi-card kpi-card-danger">
    <div class="kpi-label">Attention needed</div>
    <div class="kpi-value" data-count-to="<?= $attentionOrders + $failedPayments ?>"><?= $attentionOrders + $failedPayments ?></div>
    <p class="kpi-sub"><?= $attentionOrders ?> pending/failed orders &middot; <?= $failedPayments ?> failed payments (30d)</p>
  </article>
</section>

<div class="detail-grid">
  <section class="card">
    <div class="split-head">
      <h2>Recent orders</h2>
      <a class="link-sm" href="/admin/orders.php">All orders</a>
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
      <a class="link-sm" href="/admin/tickets.php">All tickets</a>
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
<?php page_end();
