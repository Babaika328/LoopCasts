<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';

$actor = require_staff();
$pdo = db();

$q = trim((string)($_GET['q'] ?? ''));
$actionFilter = trim((string)($_GET['action'] ?? ''));
$days = (string)($_GET['days'] ?? '');
if (!in_array($days, ['today', '7', '30'], true)) {
    $days = '';
}
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 30;

$actions = $pdo->query('SELECT DISTINCT action FROM audit_log ORDER BY action')->fetchAll(PDO::FETCH_COLUMN);

$where = [];
$params = [];
if ($q !== '') {
    $like = '%' . $q . '%';
    $where[] = '(actor_email LIKE :q1 OR action LIKE :q2 OR target LIKE :q3 OR details LIKE :q4 OR ip LIKE :q5)';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
    $params[':q5'] = $like;
}
if ($actionFilter !== '') {
    $where[] = 'action = :action';
    $params[':action'] = $actionFilter;
}
if ($days === 'today') {
    $where[] = 'DATE(created_at) = CURDATE()';
} elseif ($days === '7') {
    $where[] = 'created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
} elseif ($days === '30') {
    $where[] = 'created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)';
}
$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$countSt = $pdo->prepare("SELECT COUNT(*) FROM audit_log $whereSql");
$countSt->execute($params);
$total = (int)$countSt->fetchColumn();
$offset = ($page - 1) * $perPage;

$listSt = $pdo->prepare(
    "SELECT id, created_at, actor_email, action, target, details, ip
     FROM audit_log $whereSql
     ORDER BY id DESC LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Audit log', $actor, 'audit');
?>
<div class="card">
  <div class="split-head">
    <div>
      <h1 class="h1-small">Audit log</h1>
      <p class="sub">Every admin action, GDPR export, and ticket approval is recorded here.</p>
    </div>
    <span class="sub"><?= $total ?> entries</span>
  </div>

  <form class="filter-bar" method="get" action="/admin/audit.php" data-auto-filter>
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search actor, action, target, details, IP">
    <select name="action" aria-label="Filter by action">
      <option value="">All actions</option>
      <?php foreach ($actions as $act): ?>
        <option value="<?= e($act) ?>"<?= $actionFilter === $act ? ' selected' : '' ?>><?= e($act) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="days" aria-label="Filter by date range">
      <option value="">All dates</option>
      <option value="today"<?= $days === 'today' ? ' selected' : '' ?>>Today</option>
      <option value="7"<?= $days === '7' ? ' selected' : '' ?>>Last 7 days</option>
      <option value="30"<?= $days === '30' ? ' selected' : '' ?>>Last 30 days</option>
    </select>
    <button class="btn btn-quiet btn-sm filter-submit" type="submit">Apply</button>
    <?php if ($q !== '' || $actionFilter !== '' || $days !== ''): ?>
      <a class="link-sm" href="/admin/audit.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No audit entries match your filter.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th><th>IP</th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td><?= e(admin_fmt_dt($r['created_at'])) ?></td>
            <td><?= e($r['actor_email']) ?></td>
            <td><span class="mono"><?= e($r['action']) ?></span></td>
            <td><span class="mono"><?= e($r['target'] ?? '—') ?></span></td>
            <td><?= e($r['details'] ?? '—') ?></td>
            <td><span class="mono"><?= e($r['ip'] ?? '—') ?></span></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/audit.php', $page, $total, $perPage, ['q' => $q, 'action' => $actionFilter, 'days' => $days]) ?>
  <?php endif; ?>
</div>
<?php page_end();
