<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';

$actor = require_staff();
$pdo = db();

$q = trim((string)($_GET['q'] ?? ''));
$filter = (string)($_GET['filter'] ?? 'all');
if (!in_array($filter, ['all', 'active', 'expired', 'no_sub', 'staff_admin'], true)) {
    $filter = 'all';
}
$sort = (string)($_GET['sort'] ?? 'newest');
$orderSql = match ($sort) {
    'name_asc'    => 'name ASC, id DESC',
    'expiry_soon' => '(access_until IS NULL) ASC, access_until ASC, id DESC',
    default       => 'id DESC',
};
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 20;

$where = [];
$params = [];
if ($q !== '') {
    $like = '%' . $q . '%';
    $where[] = '(name LIKE :q1 OR email LIKE :q2)';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
}
if ($filter === 'active') {
    $where[] = 'access_until IS NOT NULL AND access_until >= CURDATE()';
} elseif ($filter === 'expired') {
    $where[] = 'access_until IS NOT NULL AND access_until < CURDATE()';
} elseif ($filter === 'no_sub') {
    $where[] = 'access_until IS NULL';
} elseif ($filter === 'staff_admin') {
    $where[] = "role IN ('staff','admin')";
}
$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$countSt = $pdo->prepare("SELECT COUNT(*) FROM members $whereSql");
$countSt->execute($params);
$total = (int)$countSt->fetchColumn();
$offset = ($page - 1) * $perPage;

$listSt = $pdo->prepare(
    "SELECT id, name, email, role, access_until, created_at, last_login_at,
            (access_until IS NOT NULL AND access_until >= CURDATE()) AS is_active
     FROM members $whereSql ORDER BY $orderSql LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Members', $actor, 'members');
?>
<div class="card">
  <div class="split-head">
    <h1 class="h1-small">Members</h1>
    <span class="sub"><?= $total ?> accounts</span>
  </div>

  <form class="filter-bar" method="get" action="/admin/members.php" data-auto-filter>
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search by name or email/login">
    <select name="filter" aria-label="Filter members">
      <option value="all"<?= $filter === 'all' ? ' selected' : '' ?>>All members</option>
      <option value="active"<?= $filter === 'active' ? ' selected' : '' ?>>Active subscription</option>
      <option value="expired"<?= $filter === 'expired' ? ' selected' : '' ?>>Expired subscription</option>
      <option value="no_sub"<?= $filter === 'no_sub' ? ' selected' : '' ?>>No subscription</option>
      <option value="staff_admin"<?= $filter === 'staff_admin' ? ' selected' : '' ?>>Staff &amp; admins</option>
    </select>
    <select name="sort" aria-label="Sort members">
      <option value="newest"<?= $sort === 'newest' ? ' selected' : '' ?>>Newest joined</option>
      <option value="name_asc"<?= $sort === 'name_asc' ? ' selected' : '' ?>>Name (A-Z)</option>
      <option value="expiry_soon"<?= $sort === 'expiry_soon' ? ' selected' : '' ?>>Expiring soonest</option>
    </select>
    <button class="btn btn-quiet btn-sm filter-submit" type="submit">Apply</button>
    <?php if ($q !== '' || $filter !== 'all' || $sort !== 'newest'): ?>
      <a class="link-sm" href="/admin/members.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No members match your filter.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>ID</th><th>Name</th><th>Email / login</th><th>Role</th><th>Subscription</th><th>Last login</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td>#<?= (int)$r['id'] ?></td>
            <td><strong><?= e($r['name']) ?></strong></td>
            <td><?= e($r['email']) ?></td>
            <td><?= admin_badge($r['role']) ?></td>
            <td>
              <?php if ($r['access_until'] === null): ?>
                <?= admin_badge('no_subscription') ?>
              <?php elseif ((int)$r['is_active'] === 1): ?>
                <?= admin_badge('active') ?> <span class="sub">until <?= e(admin_fmt_date($r['access_until'])) ?></span>
              <?php else: ?>
                <?= admin_badge('expired') ?> <span class="sub"><?= e(admin_fmt_date($r['access_until'])) ?></span>
              <?php endif; ?>
            </td>
            <td><?= e(admin_fmt_dt($r['last_login_at'])) ?></td>
            <td><a class="link-sm" href="/admin/member.php?id=<?= (int)$r['id'] ?>">View</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/members.php', $page, $total, $perPage, ['q' => $q, 'filter' => $filter === 'all' ? '' : $filter, 'sort' => $sort === 'newest' ? '' : $sort]) ?>
  <?php endif; ?>

  <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
    <details class="dev-controls">
      <summary>Admin dev tools: seed test learners &amp; check renewals</summary>
      <form class="form" method="post" action="/admin/dev.php">
        <?= csrf_field() ?>
        <input type="hidden" name="return_to" value="/admin/members.php">
        <div class="actions">
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="seed_expiring">Create +5d expiring learner</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="seed_single_buyer">Create single-course buyer</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="check_renewals">Preview due renewals (14d)</button>
        </div>
      </form>
    </details>
  <?php endif; ?>
</div>
<?php page_end();
