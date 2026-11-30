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
$category = trim((string)($_GET['category'] ?? ''));
$validCategories = ['login_access', 'invoice_request', 'order_status', 'content_question', 'video_problem', 'team_seats', 'cancel_or_refund', 'privacy_request', 'scam_or_spam', 'other'];
if (!in_array($category, $validCategories, true)) {
    $category = '';
}
$sort = (string)($_GET['sort'] ?? 'newest');
$orderSql = match ($sort) {
    'oldest'   => 't.received_at ASC, t.id ASC',
    'priority' => "(t.status = 'needs_human') DESC, t.received_at DESC, t.id DESC",
    default    => 't.received_at DESC, t.id DESC',
};
$page = max(1, (int)($_GET['page'] ?? 1));
$perPage = 20;

$countsByStatus = $pdo->query('SELECT status, COUNT(*) AS cnt FROM tickets GROUP BY status')->fetchAll(PDO::FETCH_KEY_PAIR);
$cNew = (int)($countsByStatus['new'] ?? 0);
$cHuman = (int)($countsByStatus['needs_human'] ?? 0);
$cDraft = (int)($countsByStatus['drafted'] ?? 0);
$cOpen = $cNew + $cHuman + $cDraft;
$cSent = (int)($countsByStatus['sent'] ?? 0);
$cAll = array_sum(array_map('intval', $countsByStatus));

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
if ($category !== '') {
    $where[] = 't.category = :category';
    $params[':category'] = $category;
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
    "SELECT t.id, t.received_at, t.source, t.from_email, t.subject, LEFT(t.body, 140) AS preview, t.category, t.language, t.confidence, t.status
     FROM tickets t $whereSql
     ORDER BY $orderSql LIMIT $perPage OFFSET $offset"
);
$listSt->execute($params);
$rows = $listSt->fetchAll();

admin_page_start('Tickets', $actor, 'tickets');
?>
<div class="card">
  <div class="split-head">
    <div>
      <h1 class="h1-small">Support &amp; request queue</h1>
      <p class="sub">Profile cancellation/deletion requests, web messages, and support emails waiting for human review.</p>
    </div>
    <div class="actions">
      <span class="sub"><?= $total ?> tickets</span>
      <a class="btn btn-quiet btn-sm" href="/admin/kanban.php">Open Kanban board</a>
    </div>
  </div>

  <div class="pill-group queue-pills" role="navigation" aria-label="Quick queue filters">
    <a class="pill-filter<?= $status === 'open' ? ' is-active' : '' ?>" href="/admin/tickets.php?status=open">Open (<?= $cOpen ?>)</a>
    <a class="pill-filter<?= $status === 'needs_human' ? ' is-active' : '' ?>" href="/admin/tickets.php?status=needs_human">Needs human (<?= $cHuman ?>)</a>
    <a class="pill-filter<?= $status === 'drafted' ? ' is-active' : '' ?>" href="/admin/tickets.php?status=drafted">AI drafted (<?= $cDraft ?>)</a>
    <a class="pill-filter<?= $status === 'sent' ? ' is-active' : '' ?>" href="/admin/tickets.php?status=sent">Sent (<?= $cSent ?>)</a>
    <a class="pill-filter<?= $status === 'all' ? ' is-active' : '' ?>" href="/admin/tickets.php?status=all">All (<?= $cAll ?>)</a>
  </div>

  <form class="filter-bar" method="get" action="/admin/tickets.php" data-auto-filter>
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
    <select name="category" aria-label="Filter by category">
      <option value="">All categories</option>
      <?php foreach ($validCategories as $cat): ?>
        <option value="<?= e($cat) ?>"<?= $category === $cat ? ' selected' : '' ?>><?= e(str_replace('_', ' ', $cat)) ?></option>
      <?php endforeach; ?>
    </select>
    <select name="sort" aria-label="Sort tickets">
      <option value="newest"<?= $sort === 'newest' ? ' selected' : '' ?>>Newest first</option>
      <option value="oldest"<?= $sort === 'oldest' ? ' selected' : '' ?>>Oldest first</option>
      <option value="priority"<?= $sort === 'priority' ? ' selected' : '' ?>>Needs human first</option>
    </select>
    <button class="btn btn-quiet btn-sm filter-submit" type="submit">Apply</button>
    <?php if ($q !== '' || $status !== 'open' || $source !== 'all' || $category !== '' || $sort !== 'newest'): ?>
      <a class="link-sm" href="/admin/tickets.php">Reset</a>
    <?php endif; ?>
  </form>

  <?php if (!$rows): ?>
    <p class="sub">No tickets in this view.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>#</th><th>Received</th><th>Source</th><th>From</th><th>Subject &amp; preview</th><th>Category</th><th>Lang</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r):
          $snippet = trim((string)preg_replace('/\s+/', ' ', (string)($r['preview'] ?? '')));
        ?>
          <tr>
            <td>#<?= (int)$r['id'] ?></td>
            <td><?= e(admin_fmt_dt($r['received_at'])) ?></td>
            <td><?= admin_badge($r['source']) ?></td>
            <td><?= e($r['from_email']) ?></td>
            <td>
              <strong><?= e($r['subject']) ?></strong>
              <?php if ($snippet !== ''): ?><div class="ticket-snippet"><?= e($snippet) ?></div><?php endif; ?>
            </td>
            <td><?= admin_badge($r['category']) ?></td>
            <td><?= e($r['language'] ?? '—') ?><?= $r['confidence'] !== null ? ' (' . e((string)$r['confidence']) . ')' : '' ?></td>
            <td><?= admin_badge($r['status']) ?></td>
            <td><a class="link-sm" href="/admin/ticket.php?id=<?= (int)$r['id'] ?>">Review</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
    <?= admin_pager('/admin/tickets.php', $page, $total, $perPage, ['q' => $q, 'status' => $status, 'source' => $source === 'all' ? '' : $source, 'category' => $category, 'sort' => $sort === 'newest' ? '' : $sort]) ?>
  <?php endif; ?>

  <?php if ($actor['role'] === 'admin' && getenv('APP_ENV') !== 'production'): ?>
    <details class="dev-controls">
      <summary>Admin dev tools: test AI triage, prompt injection &amp; MCP refusal</summary>
      <form class="form" method="post" action="/admin/dev.php">
        <?= csrf_field() ?>
        <input type="hidden" name="return_to" value="/admin/tickets.php">
        <div class="actions">
          <button class="btn btn-sm" type="submit" name="action" value="seed_support_triage">Create &amp; triage NL ticket</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="ai_test_injection">Test phishing + injection</button>
          <button class="btn btn-quiet btn-sm" type="submit" name="action" value="mcp_test_refusal">Test MCP refusal (-32601)</button>
        </div>
      </form>
    </details>
  <?php endif; ?>
</div>
<?php page_end();
