<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$pdo = db();

$q = trim((string)($_GET['q'] ?? ''));
$month = trim((string)($_GET['month'] ?? ''));
if (!preg_match('/^\d{4}-\d{2}$/', $month)) {
    $month = '';
}
$vat = (string)($_GET['vat'] ?? '');
if (!in_array($vat, ['belgian_21', 'reverse_charge'], true)) {
    $vat = '';
}
$sort = (string)($_GET['sort'] ?? 'newest');
$orderSql = match ($sort) {
    'oldest'     => 'i.invoice_number ASC',
    'total_desc' => 'i.total_cents DESC, i.invoice_number DESC',
    'name_asc'   => 'COALESCE(NULLIF(o.company, ""), o.name) ASC, i.invoice_number DESC',
    default      => 'i.invoice_number DESC',
};
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 20;

$months = $pdo->query("SELECT DISTINCT DATE_FORMAT(issued_on, '%Y-%m') AS m FROM invoices ORDER BY m DESC")->fetchAll(PDO::FETCH_COLUMN);

$where = [];
$params = [];
if ($q !== '') {
    $like = '%' . $q . '%';
    $where[] = '(i.invoice_number LIKE :q1 OR o.name LIKE :q2 OR o.email LIKE :q3 OR o.company LIKE :q4 OR o.vat_number LIKE :q5)';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
    $params[':q5'] = $like;
}
if ($month !== '') {
    $where[] = "DATE_FORMAT(i.issued_on, '%Y-%m') = :month";
    $params[':month'] = $month;
}
if ($vat !== '') {
    $where[] = 'o.vat_rule = :vat';
    $params[':vat'] = $vat;
}
$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$countSt = $pdo->prepare("SELECT COUNT(*) FROM invoices i JOIN orders o ON o.id = i.order_id $whereSql");
$countSt->execute($params);
$total = (int)$countSt->fetchColumn();
$offset = ($page - 1) * $perPage;

$listSt = $pdo->prepare(
    "SELECT i.invoice_number, i.issued_on, i.total_cents, i.emailed_at, o.id AS order_id, o.name, o.email, o.company, o.vat_rule, o.plan
     FROM invoices i JOIN orders o ON o.id = i.order_id $whereSql
     ORDER BY $orderSql LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Invoices', $actor, 'invoices');
?>
<div class="card">
  <div class="split-head">
    <h1 class="h1-small">Invoices</h1>
    <span class="sub"><?= $total ?> invoices</span>
  </div>

  <form class="filter-bar" method="get" action="/admin/invoices.php" data-auto-filter>
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search invoice #, name, email, company, VAT">
    <select name="month" aria-label="Filter by month">
      <option value="">All months</option>
      <?php foreach ($months as $m): ?>
        <option value="<?= e($m) ?>"<?= $month === $m ? ' selected' : '' ?>><?= e($m) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="vat" aria-label="Filter by VAT rule">
      <option value="">All VAT rules</option>
      <option value="belgian_21"<?= $vat === 'belgian_21' ? ' selected' : '' ?>>Belgian 21%</option>
      <option value="reverse_charge"<?= $vat === 'reverse_charge' ? ' selected' : '' ?>>Reverse charge (0%)</option>
    </select>
    <select name="sort" aria-label="Sort invoices">
      <option value="newest"<?= $sort === 'newest' ? ' selected' : '' ?>>Newest first</option>
      <option value="oldest"<?= $sort === 'oldest' ? ' selected' : '' ?>>Oldest first</option>
      <option value="total_desc"<?= $sort === 'total_desc' ? ' selected' : '' ?>>Highest total</option>
      <option value="name_asc"<?= $sort === 'name_asc' ? ' selected' : '' ?>>Customer (A-Z)</option>
    </select>
    <button class="btn btn-quiet btn-sm filter-submit" type="submit">Apply</button>
    <?php if ($q !== '' || $month !== '' || $vat !== '' || $sort !== 'newest'): ?>
      <a class="link-sm" href="/admin/invoices.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No invoices match your filter.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Invoice #</th><th>Issued</th><th>Customer</th><th>Plan</th><th>VAT rule</th><th class="num">Total</th><th>Emailed</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td><strong><?= e($r['invoice_number']) ?></strong></td>
            <td><?= e(admin_fmt_date($r['issued_on'])) ?></td>
            <td><?= e($r['company'] ?: $r['name']) ?><br><span class="sub"><?= e($r['email']) ?></span></td>
            <td><?= e(PLAN_NAMES[$r['plan']] ?? $r['plan']) ?></td>
            <td><?= admin_badge($r['vat_rule']) ?></td>
            <td class="num"><?= e(eur_be((int)$r['total_cents'])) ?></td>
            <td><?= e(admin_fmt_dt($r['emailed_at'])) ?></td>
            <td class="actions">
              <a class="link-sm" href="/admin/invoice.php?n=<?= e($r['invoice_number']) ?>">Invoice</a>
              <a class="link-sm" href="/admin/order.php?id=<?= (int)$r['order_id'] ?>">Order</a>
            </td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/invoices.php', $page, $total, $perPage, ['q' => $q, 'month' => $month, 'vat' => $vat, 'sort' => $sort === 'newest' ? '' : $sort]) ?>
  <?php endif; ?>

  <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
    <details class="dev-controls">
      <summary>Admin dev tools: OGM Mod-97 calculator &amp; EU VAT invoice test</summary>
      <form class="form" method="post" action="/admin/dev.php">
        <?= csrf_field() ?>
        <input type="hidden" name="return_to" value="/admin/invoices.php">
        <div class="actions">
          <button class="btn btn-sm" type="submit" name="action" value="pay_eu_reverse">Simulate 0% EU Reverse-Charge invoice</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="ogm_calc">Test OGM reference (2026-0042)</button>
          <a class="btn btn-quiet btn-sm" href="/admin/dev.php?return_to=%2Fadmin%2Finvoices.php">Open Demo Lab &rarr;</a>
        </div>
      </form>
    </details>
  <?php endif; ?>
</div>
<?php page_end();
