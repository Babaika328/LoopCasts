<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$pdo = db();

$q = trim((string)($_GET['q'] ?? ''));
$status = (string)($_GET['status'] ?? '');
$validStatuses = ['needs_attention', 'paid', 'invoiced', 'account_pending', 'account_created', 'failed'];
if (!in_array($status, $validStatuses, true)) {
    $status = '';
}
$month = trim((string)($_GET['month'] ?? ''));
if (!preg_match('/^\d{4}-\d{2}$/', $month)) {
    $month = '';
}
$sort = (string)($_GET['sort'] ?? 'newest');
$orderSql = match ($sort) {
    'oldest'     => 'o.id ASC',
    'name_asc'   => 'o.name ASC, o.id DESC',
    'total_desc' => '(o.amount_excl_cents + o.vat_cents) DESC, o.id DESC',
    default      => 'o.id DESC',
};
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 20;

$months = $pdo->query("SELECT DISTINCT DATE_FORMAT(created_at, '%Y-%m') AS m FROM orders ORDER BY m DESC")->fetchAll(PDO::FETCH_COLUMN);

$where = [];
$params = [];
if ($q !== '') {
    $like = '%' . $q . '%';
    $clauses = ['o.name LIKE :q1', 'o.email LIKE :q2', 'o.company LIKE :q3', 'o.payment_id LIKE :q4', 'i.invoice_number LIKE :q5'];
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
    $params[':q5'] = $like;
    if (ctype_digit($q)) {
        $clauses[] = 'o.id = :qid';
        $params[':qid'] = (int)$q;
    }
    $where[] = '(' . implode(' OR ', $clauses) . ')';
}
if ($status === 'needs_attention') {
    $where[] = "o.status IN ('failed','account_pending')";
} elseif ($status !== '') {
    $where[] = 'o.status = :status';
    $params[':status'] = $status;
}
if ($month !== '') {
    $where[] = "DATE_FORMAT(o.created_at, '%Y-%m') = :month";
    $params[':month'] = $month;
}
$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$countSt = $pdo->prepare("SELECT COUNT(*) FROM orders o LEFT JOIN invoices i ON i.order_id = o.id $whereSql");
$countSt->execute($params);
$total = (int)$countSt->fetchColumn();
$offset = ($page - 1) * $perPage;

$listSt = $pdo->prepare(
    "SELECT o.id, o.created_at, o.name, o.email, o.company, o.plan, o.course, o.vat_rule, o.amount_excl_cents, o.vat_cents, o.status, i.invoice_number
     FROM orders o LEFT JOIN invoices i ON i.order_id = o.id $whereSql
     ORDER BY $orderSql LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Orders', $actor, 'orders');
?>
<div class="card">
  <div class="split-head">
    <h1 class="h1-small">Orders</h1>
    <span class="sub"><?= $total ?> matching orders</span>
  </div>

  <form class="filter-bar" method="get" action="/admin/orders.php" data-auto-filter>
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search name, email, company, payment ID, invoice #">
    <select name="status" aria-label="Filter by status">
      <option value="">All statuses</option>
      <option value="needs_attention"<?= $status === 'needs_attention' ? ' selected' : '' ?>>Needs attention (failed / pending)</option>
      <?php foreach (['paid', 'invoiced', 'account_pending', 'account_created', 'failed'] as $s): ?>
        <option value="<?= e($s) ?>"<?= $status === $s ? ' selected' : '' ?>><?= e(str_replace('_', ' ', $s)) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="month" aria-label="Filter by month">
      <option value="">All months</option>
      <?php foreach ($months as $m): ?>
        <option value="<?= e($m) ?>"<?= $month === $m ? ' selected' : '' ?>><?= e($m) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="sort" aria-label="Sort orders">
      <option value="newest"<?= $sort === 'newest' ? ' selected' : '' ?>>Newest first</option>
      <option value="oldest"<?= $sort === 'oldest' ? ' selected' : '' ?>>Oldest first</option>
      <option value="name_asc"<?= $sort === 'name_asc' ? ' selected' : '' ?>>Customer (A-Z)</option>
      <option value="total_desc"<?= $sort === 'total_desc' ? ' selected' : '' ?>>Highest total</option>
    </select>
    <button class="btn btn-quiet btn-sm filter-submit" type="submit">Apply</button>
    <?php if ($q !== '' || $status !== '' || $month !== '' || $sort !== 'newest'): ?>
      <a class="link-sm" href="/admin/orders.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No orders match your filter.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Order</th><th>Date</th><th>Customer</th><th>Plan</th><th>VAT</th><th class="num">Total</th><th>Invoice</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td>#<?= (int)$r['id'] ?></td>
            <td><?= e(admin_fmt_dt($r['created_at'])) ?></td>
            <td><strong><?= e($r['name']) ?></strong><br><span class="sub"><?= e($r['email']) ?><?= $r['company'] ? ' &middot; ' . e($r['company']) : '' ?></span></td>
            <td><?= e(PLAN_NAMES[$r['plan']] ?? $r['plan']) ?><?= $r['course'] ? '<br><span class="sub">' . e($r['course']) . '</span>' : '' ?></td>
            <td><?= admin_badge($r['vat_rule']) ?></td>
            <td class="num"><?= e(eur_be((int)$r['amount_excl_cents'] + (int)$r['vat_cents'])) ?></td>
            <td><?php if ($r['invoice_number']): ?><a href="/admin/invoice.php?n=<?= e($r['invoice_number']) ?>"><?= e($r['invoice_number']) ?></a><?php else: ?>—<?php endif; ?></td>
            <td><?= admin_badge($r['status']) ?></td>
            <td><a class="link-sm" href="/admin/order.php?id=<?= (int)$r['id'] ?>">View</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/orders.php', $page, $total, $perPage, ['q' => $q, 'status' => $status, 'month' => $month, 'sort' => $sort === 'newest' ? '' : $sort]) ?>
  <?php endif; ?>

  <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
    <details class="dev-controls">
      <summary>Admin dev tools: simulate payments, VAT rules &amp; double webhooks</summary>
      <form class="form" method="post" action="/admin/dev.php">
        <?= csrf_field() ?>
        <input type="hidden" name="return_to" value="/admin/orders.php">
        <div class="actions">
          <button class="btn btn-sm" type="submit" name="action" value="pay_be_yearly">Simulate BE Yearly (21%)</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="pay_eu_reverse">Simulate EU Reverse Charge (0%)</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="pay_double_webhook">Send webhook TWICE</button>
          <button class="btn btn-warn btn-sm" type="submit" name="action" value="pay_failed">Simulate failed payment</button>
        </div>
      </form>
    </details>
  <?php endif; ?>
</div>
<?php page_end();
