<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';
require_once __DIR__ . '/../lib/shop.php';

$member = current_member();
if (!$member) {
    header('Location: /members/login.php');
    exit;
}

$st = db()->prepare('SELECT o.plan, o.course, o.created_at, i.invoice_number FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.email = :e ORDER BY o.id DESC');
$st->execute([':e' => $member['email']]);
$orders = $st->fetchAll();

$sSt = db()->prepare("SELECT DISTINCT course FROM orders WHERE email = :e AND plan = 'single' AND course IS NOT NULL AND status IN ('paid','invoiced','account_created')");
$sSt->execute([':e' => $member['email']]);
$ownedSingles = $sSt->fetchAll(PDO::FETCH_COLUMN);

// "Renew" goes to the order page with the plan the member bought last (a single course renews as a yearly plan).
$last = $orders[0]['plan'] ?? 'yearly';
$renewPlan = in_array($last, ['monthly', 'yearly', 'team'], true) ? $last : 'yearly';
$endsSoon = $member['access_until'] !== null && (int)$member['days_left'] <= 30;

page_start('Your account', true, 'narrow', 'account');
account_header($member, 'overview');
?>
<section class="card<?= ($member['access_until'] !== null && (int)$member['active'] === 1) ? ' card-dark-accent' : '' ?>">
  <h2>Subscription</h2>
  <?php if ($member['access_until'] === null): ?>
    <p class="notice notice-info">You have no active subscription.</p>
    <?php if ($ownedSingles): ?>
      <p class="sub">Unlocked single course<?= count($ownedSingles) === 1 ? '' : 's' ?> (lifetime access): <strong><?= e(implode(', ', $ownedSingles)) ?></strong>. Upgrade anytime to unlock all 6 courses.</p>
    <?php endif; ?>
  <?php elseif ((int)$member['active'] === 1): ?>
    <p class="notice">Your subscription is active until <?= e(date('d/m/Y', strtotime($member['access_until']))) ?>.</p>
  <?php else: ?>
    <p class="notice notice-error" role="alert">Your subscription ended on <?= e(date('d/m/Y', strtotime($member['access_until']))) ?>.</p>
  <?php endif; ?>
  <?php if ((int)$member['active'] === 1 || $endsSoon): ?>
    <div class="actions">
      <?php if ((int)$member['active'] === 1): ?>
        <a class="btn" href="/members/courses.php">Watch courses &amp; videos &rarr;</a>
      <?php endif; ?>
      <?php if ($endsSoon): ?>
        <a class="btn btn-quiet" href="/order.php?plan=<?= e($renewPlan) ?>">Renew your subscription</a>
      <?php endif; ?>
    </div>
  <?php elseif ($member['access_until'] === null): ?>
    <div class="actions">
      <?php if ($ownedSingles): ?>
        <a class="btn" href="/members/courses.php">Watch my courses &rarr;</a>
        <a class="btn btn-quiet" href="/order.php?plan=yearly">Unlock all 6 courses (Yearly)</a>
      <?php else: ?>
        <a class="btn" href="/members/courses.php">Courses &amp; videos</a>
        <a class="btn btn-quiet" href="/index.html#pricing">See plans</a>
      <?php endif; ?>
    </div>
  <?php endif; ?>
</section>

<section class="card">
  <h2>Orders and invoices</h2>
  <?php if (!$orders): ?>
    <p class="sub">No orders yet.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Product</th><th>Date</th><th>Invoice</th></tr></thead>
        <tbody>
        <?php foreach ($orders as $o): ?>
          <tr>
            <td><?= e(PLAN_NAMES[$o['plan']] ?? $o['plan']) ?><?= $o['course'] ? ': ' . e($o['course']) : '' ?></td>
            <td><?= e(date('d/m/Y', strtotime($o['created_at']))) ?></td>
            <td><?php if ($o['invoice_number']): ?><a href="/members/invoice.php?n=<?= e($o['invoice_number']) ?>">Invoice <?= e($o['invoice_number']) ?></a><?php else: ?><span class="sub">Being prepared</span><?php endif; ?></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  <?php endif; ?>
</section>
<?php page_end();
