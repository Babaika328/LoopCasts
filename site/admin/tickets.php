<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';

$actor = require_staff();
$pdo = db();

$q = trim((string)($_GET['q'] ?? ''));
$status = (string)($_GET['status'] ?? 'open');
$validStatuses = ['open', 'all', 'new', 'needs_human', 'drafted', 'approved', 'sent', 'rejected', 'closed'];
if (!in_array($status, $validStatuses, true)) {
    $status = 'open';
}
$source = (string)($_GET['source'] ?? 'all');
if (!in_array($source, ['all', 'profile', 'web', 'email'], true)) {
    $source = 'all';
}
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 20;

$where = [];
$params = [];
if ($status === 'open') {
    $where[] = "t.status IN ('new','needs_human','drafted')";
} elseif ($status !== 'all') {
    $where[] = 't.status = :status';
    $params[':status'] = $status;
}
if ($source !== 'all') {
    $where[] = 't.source = :source';
    $params[':source'] = $source;
}
if ($q !== '') {
    $like = '%' . $q . '%';
    $where[] = '(t.subject LIKE :q1 OR t.from_email LIKE :q2 OR t.body LIKE :q3 OR t.category LIKE :q4)';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
}
$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$countSt = $pdo->prepare("SELECT COUNT(*) FROM tickets t $whereSql");
$countSt->execute($params);
$total = (int)$countSt->fetchColumn();
$offset = ($page - 1) * $perPage;

$listSt = $pdo->prepare(
    "SELECT t.id, t.received_at, t.source, t.from_email, t.subject, t.category, t.language, t.confidence, t.status
     FROM tickets t $whereSql
     ORDER BY t.received_at DESC, t.id DESC LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Tickets', $actor, 'tickets');
?>
<div class="card">
  <div class="split-head">
    <div>
      <h1 class="h1-small">Support &amp; request queue</h1>
      <p class="sub">Profile cancellation/deletion requests and AI-triaged support emails waiting for human review.</p>
    </div>
    <span class="sub"><?= $total ?> tickets</span>
  </div>

  <form class="filter-bar" method="get" action="/admin/tickets.php">
    <input type="search" name="q" value="<?= e($q) ?>" placeholder="Search subject, sender, body, category">
    <select name="status" aria-label="Filter by status">
      <option value="open"<?= $status === 'open' ? ' selected' : '' ?>>Open queue (new / needs human / drafted)</option>
      <option value="all"<?= $status === 'all' ? ' selected' : '' ?>>All statuses</option>
      <?php foreach (['new', 'needs_human', 'drafted', 'approved', 'sent', 'rejected', 'closed'] as $s): ?>
        <option value="<?= e($s) ?>"<?= $status === $s ? ' selected' : '' ?>><?= e(str_replace('_', ' ', $s)) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="source" aria-label="Filter by source">
      <option value="all"<?= $source === 'all' ? ' selected' : '' ?>>All sources</option>
      <option value="profile"<?= $source === 'profile' ? ' selected' : '' ?>>Profile</option>
      <option value="web"<?= $source === 'web' ? ' selected' : '' ?>>Web contact form</option>
      <option value="email"<?= $source === 'email' ? ' selected' : '' ?>>Email</option>
    </select>
    <button class="btn btn-sm" type="submit">Filter</button>
    <?php if ($q !== '' || $status !== 'open' || $source !== 'all'): ?>
      <a class="link-sm" href="/admin/tickets.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No tickets in this view.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>#</th><th>Received</th><th>Source</th><th>From</th><th>Subject</th><th>Category</th><th>Lang</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td>#<?= (int)$r['id'] ?></td>
            <td><?= e(admin_fmt_dt($r['received_at'])) ?></td>
            <td><?= admin_badge($r['source']) ?></td>
            <td><?= e($r['from_email']) ?></td>
            <td><strong><?= e($r['subject']) ?></strong></td>
            <td><?= admin_badge($r['category']) ?></td>
            <td><?= e($r['language'] ?? '—') ?><?= $r['confidence'] !== null ? ' (' . e((string)$r['confidence']) . ')' : '' ?></td>
            <td><?= admin_badge($r['status']) ?></td>
            <td><a class="link-sm" href="/admin/ticket.php?id=<?= (int)$r['id'] ?>">Review</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/tickets.php', $page, $total, $perPage, ['q' => $q, 'status' => $status, 'source' => $source === 'all' ? '' : $source]) ?>
  <?php endif; ?>
</div>
<?php page_end();
