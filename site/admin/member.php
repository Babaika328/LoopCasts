<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';

$actor = require_staff();
$id = (int)($_GET['id'] ?? $_POST['id'] ?? 0);
$pdo = db();

$loadMember = static function (int $memberId) use ($pdo): ?array {
    $st = $pdo->prepare('SELECT id, email, name, role, access_until, created_at, last_login_at, (access_until IS NOT NULL AND access_until >= CURDATE()) AS is_active FROM members WHERE id = :id');
    $st->execute([':id' => $memberId]);
    return $st->fetch() ?: null;
};

[$backHref, $backLabel, $fromKey] = admin_back_link('/admin/members.php', 'Back to members');
$fromQs = $fromKey !== '' ? '&from=' . urlencode($fromKey) : '';

$member = $loadMember($id);
if (!$member) {
    http_response_code(404);
    admin_page_start('Member not found', $actor, 'members');
    echo '<p class="back-row"><a class="btn btn-quiet btn-sm" href="' . e($backHref) . '">&larr; ' . e($backLabel) . '</a></p>'
        . '<div class="card"><h1 class="h1-small">Member not found</h1><p class="sub">No member matches that ID.</p></div>';
    page_end();
    exit;
}

$notice = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $actor = require_staff(true); // Only admins may modify access or send reset links.
    $action = (string)($_POST['action'] ?? '');
    $reason = trim((string)($_POST['reason'] ?? ''));
    $reason = preg_match('/^.{0,300}/su', $reason, $cut) ? $cut[0] : '';

    if (!csrf_ok()) {
        http_response_code(400);
        $error = 'Your session expired. Please reload the page and try again.';
    } elseif ($reason === '') {
        $error = 'A reason is required for every admin action.';
    } elseif ($action === 'extend') {
        $durations = ['1_month' => '1 MONTH', '3_months' => '3 MONTH', '6_months' => '6 MONTH', '1_year' => '1 YEAR'];
        $durKey = (string)($_POST['duration'] ?? '');
        if (!isset($durations[$durKey])) {
            $error = 'Choose a valid extension period.';
        } else {
            $interval = $durations[$durKey];
            $pdo->prepare("UPDATE members SET access_until = DATE_ADD(GREATEST(CURDATE(), COALESCE(access_until, CURDATE())), INTERVAL $interval) WHERE id = :id")
                ->execute([':id' => $id]);
            $member = $loadMember($id);
            audit('member_extend', 'member:' . $id, 'duration=' . $durKey . '; until=' . $member['access_until'] . '; reason=' . $reason);
            $notice = 'Subscription extended until ' . admin_fmt_date($member['access_until']) . '.';
        }
    } elseif ($action === 'revoke') {
        $prev = $member['access_until'] ?? 'none';
        $pdo->prepare('UPDATE members SET access_until = DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id = :id')
            ->execute([':id' => $id]);
        $member = $loadMember($id);
        audit('member_revoke', 'member:' . $id, 'prev_until=' . $prev . '; reason=' . $reason);
        $notice = 'Access revoked. Subscription ended yesterday (' . admin_fmt_date($member['access_until']) . ').';
    } elseif ($action === 'reset_link') {
        if (!filter_var($member['email'], FILTER_VALIDATE_EMAIL)) {
            $error = 'Cannot send a reset email because this account does not use an email address.';
        } else {
            $token = new_token($id, 'reset');
            [$subject, $text, $html] = reset_email(site_url() . '/members/set-password.php?token=' . $token);
            if (send_mail($member['email'], $subject, $text, $html)) {
                audit('member_reset_link', 'member:' . $id, 'reason=' . $reason);
                $notice = 'Password reset link sent to ' . $member['email'] . '.';
            } else {
                $error = 'Failed to send the reset email.';
            }
        }
    } elseif ($action === 'dev_expiring') {
        if (getenv('APP_ENV') === 'production') {
            $error = 'Dev test actions are disabled in production.';
        } else {
            $pdo->prepare('UPDATE members SET access_until = DATE_ADD(CURDATE(), INTERVAL 5 DAY), renewal_reminded_until = NULL, renewal_claim_execution = NULL WHERE id = :id')
                ->execute([':id' => $id]);
            $member = $loadMember($id);
            audit('dev_set_expiring', 'member:' . $id, 'access_until=' . $member['access_until'] . '; reason=' . $reason);
            $notice = 'Set expiry to +5 days (' . admin_fmt_date($member['access_until']) . ') and cleared reminder claim for n8n renewal testing.';
        }
    } else {
        $error = 'Unknown action.';
    }
}

$ordersSt = $pdo->prepare('SELECT o.id, o.created_at, o.plan, o.course, o.amount_excl_cents, o.vat_cents, o.status, i.invoice_number FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.email = :e ORDER BY o.id DESC');
$ordersSt->execute([':e' => $member['email']]);
$orders = $ordersSt->fetchAll();

$ticketsSt = $pdo->prepare('SELECT id, received_at, subject, category, status FROM tickets WHERE member_id = :id OR from_email = :e ORDER BY id DESC LIMIT 10');
$ticketsSt->execute([':id' => $id, ':e' => $member['email']]);
$tickets = $ticketsSt->fetchAll();

$auditSt = $pdo->prepare('SELECT created_at, actor_email, action, details FROM audit_log WHERE target = :t ORDER BY id DESC LIMIT 15');
$auditSt->execute([':t' => 'member:' . $id]);
$logs = $auditSt->fetchAll();

admin_page_start('Member: ' . $member['name'], $actor, 'members');
?>
<p class="back-row">
  <a class="btn btn-quiet btn-sm" href="<?= e($backHref) ?>">&larr; <?= e($backLabel) ?></a>
  <a class="btn btn-quiet btn-sm" href="/admin/orders.php?q=<?= urlencode($member['email']) ?><?= e($fromQs) ?>">Member orders</a>
</p>

<div class="split-head">
  <div>
    <h1 class="h1-small"><?= e($member['name']) ?></h1>
    <p class="sub"><?= e($member['email']) ?> &middot; <?= admin_badge($member['role']) ?></p>
  </div>
  <?php if ($member['access_until'] === null): ?>
    <?= admin_badge('no_subscription') ?>
  <?php elseif ((int)$member['is_active'] === 1): ?>
    <?= admin_badge('active') ?>
  <?php else: ?>
    <?= admin_badge('expired') ?>
  <?php endif; ?>
</div>

<?php if ($notice): ?><p class="notice"><?= e($notice) ?></p><?php endif; ?>
<?php if ($error): ?><p class="notice notice-error" role="alert"><?= e($error) ?></p><?php endif; ?>

<div class="detail-grid">
  <section class="card">
    <h2>Profile &amp; subscription</h2>
    <dl class="facts">
      <dt>Member ID</dt><dd>#<?= (int)$member['id'] ?></dd>
      <dt>Name</dt><dd><?= e($member['name']) ?></dd>
      <dt>Email / login</dt><dd><?= e($member['email']) ?></dd>
      <dt>Role</dt><dd><?= admin_badge($member['role']) ?></dd>
      <dt>Access until</dt><dd><?= e(admin_fmt_date($member['access_until'])) ?></dd>
      <dt>Created</dt><dd><?= e(admin_fmt_dt($member['created_at'])) ?></dd>
      <dt>Last login</dt><dd><?= e(admin_fmt_dt($member['last_login_at'])) ?></dd>
    </dl>
  </section>

  <div>
    <?php if ($actor['role'] !== 'admin'): ?>
      <section class="card">
        <h2>Subscription actions</h2>
        <p class="notice notice-info">Staff accounts have read-only access to members. Only an <strong>admin</strong> can extend, revoke, or send reset links.</p>
      </section>
    <?php else: ?>
      <section class="card">
        <h2>Extend subscription</h2>
        <form class="form" method="post" action="/admin/member.php?id=<?= (int)$member['id'] ?>">
          <?= csrf_field() ?>
          <input type="hidden" name="id" value="<?= (int)$member['id'] ?>">
          <input type="hidden" name="action" value="extend">
          <div class="field">
            <label for="duration">Extension period</label>
            <select id="duration" name="duration">
              <option value="1_month">+1 month</option>
              <option value="3_months">+3 months</option>
              <option value="6_months">+6 months</option>
              <option value="1_year">+1 year</option>
            </select>
          </div>
          <div class="field">
            <label for="extend-reason">Reason (required, logged to audit log)</label>
            <input id="extend-reason" name="reason" type="text" maxlength="300" required placeholder="e.g. Manual bank transfer verified">
          </div>
          <div><button class="btn btn-sm" type="submit">Extend subscription</button></div>
        </form>
      </section>

      <section class="card">
        <h2>Send password reset link</h2>
        <form class="form" method="post" action="/admin/member.php?id=<?= (int)$member['id'] ?>">
          <?= csrf_field() ?>
          <input type="hidden" name="id" value="<?= (int)$member['id'] ?>">
          <input type="hidden" name="action" value="reset_link">
          <div class="field">
            <label for="reset-reason">Reason (required)</label>
            <input id="reset-reason" name="reason" type="text" maxlength="300" required placeholder="e.g. Customer verified via support ticket">
          </div>
          <div><button class="btn btn-quiet btn-sm" type="submit">Send reset link</button></div>
        </form>
        <?php if (getenv('APP_ENV') !== 'production'): ?>
          <details class="dev-controls">
            <summary>Admin dev test: renewal window</summary>
            <form class="form" method="post" action="/admin/member.php?id=<?= (int)$member['id'] ?>">
              <?= csrf_field() ?>
              <input type="hidden" name="id" value="<?= (int)$member['id'] ?>">
              <input type="hidden" name="reason" value="Dev renewal reminder test">
              <button class="btn btn-quiet btn-sm" type="submit" name="action" value="dev_expiring">Set expiry to +5 days (reset reminder claim)</button>
            </form>
          </details>
        <?php endif; ?>
      </section>

      <section class="card card-danger">
        <h2>Revoke access</h2>
        <p class="sub">Immediately ends subscription access as of yesterday. Requires a mandatory reason.</p>
        <form class="form" method="post" action="/admin/member.php?id=<?= (int)$member['id'] ?>" data-confirm="Immediately revoke this member's active subscription?" data-confirm-danger="1">
          <?= csrf_field() ?>
          <input type="hidden" name="id" value="<?= (int)$member['id'] ?>">
          <input type="hidden" name="action" value="revoke">
          <div class="field">
            <label for="revoke-reason">Reason (required)</label>
            <input id="revoke-reason" name="reason" type="text" maxlength="300" required placeholder="e.g. Refund approved by Marieke">
          </div>
          <div><button class="btn btn-danger btn-sm" type="submit">Revoke access</button></div>
        </form>
      </section>
    <?php endif; ?>
  </div>
</div>

<section class="card">
  <h2>Orders (<?= count($orders) ?>)</h2>
  <?php if (!$orders): ?>
    <p class="sub">No orders for this member.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Order</th><th>Date</th><th>Plan</th><th class="num">Total</th><th>Invoice</th><th>Status</th><th></th></tr></thead>
        <tbody>
        <?php foreach ($orders as $o): ?>
          <tr>
            <td>#<?= (int)$o['id'] ?></td>
            <td><?= e(admin_fmt_dt($o['created_at'])) ?></td>
            <td><?= e(PLAN_NAMES[$o['plan']] ?? $o['plan']) ?><?= $o['course'] ? ': ' . e($o['course']) : '' ?></td>
            <td class="num"><?= e(eur_be((int)$o['amount_excl_cents'] + (int)$o['vat_cents'])) ?></td>
            <td><?php if ($o['invoice_number']): ?><a href="/admin/invoice.php?n=<?= e($o['invoice_number']) ?>"><?= e($o['invoice_number']) ?></a><?php else: ?>—<?php endif; ?></td>
            <td><?= admin_badge($o['status']) ?></td>
            <td><a class="link-sm" href="/admin/order.php?id=<?= (int)$o['id'] ?>">View</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  <?php endif; ?>
</section>

<div class="detail-grid">
  <section class="card">
    <h2>Support &amp; profile requests</h2>
    <?php if (!$tickets): ?>
      <p class="sub">No tickets for this member.</p>
    <?php else: ?>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Subject</th><th>Category</th><th>Status</th><th></th></tr></thead>
          <tbody>
          <?php foreach ($tickets as $t): ?>
            <tr>
              <td><?= e(admin_fmt_dt($t['received_at'])) ?></td>
              <td><?= e($t['subject']) ?></td>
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

  <section class="card">
    <h2>Member audit history</h2>
    <?php if (!$logs): ?>
      <p class="sub">No audit entries for this member yet.</p>
    <?php else: ?>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
          <?php foreach ($logs as $l): ?>
            <tr>
              <td><?= e(admin_fmt_dt($l['created_at'])) ?></td>
              <td><?= e($l['actor_email']) ?></td>
              <td><span class="mono"><?= e($l['action']) ?></span></td>
              <td><?= e($l['details'] ?? '—') ?></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php endif; ?>
  </section>
</div>
<?php page_end();
