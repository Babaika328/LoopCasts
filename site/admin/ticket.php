<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';

$actor = require_staff();
$id = (int)($_GET['id'] ?? $_POST['id'] ?? 0);
$pdo = db();

$loadTicket = static function (int $ticketId) use ($pdo): ?array {
    $st = $pdo->prepare('SELECT t.*, h.email AS handler_email FROM tickets t LEFT JOIN members h ON h.id = t.handled_by WHERE t.id = :id');
    $st->execute([':id' => $ticketId]);
    return $st->fetch() ?: null;
};

$ticket = $loadTicket($id);
if (!$ticket) {
    http_response_code(404);
    admin_page_start('Ticket not found', $actor, 'tickets');
    echo '<p class="back-row"><a href="/admin/tickets.php">&larr; Back to tickets</a></p>'
        . '<div class="card"><h1 class="h1-small">Ticket not found</h1><p class="sub">No ticket matches that ID.</p></div>';
    page_end();
    exit;
}

$notice = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = (string)($_POST['action'] ?? '');
    $reply = trim((string)($_POST['reply'] ?? ''));
    $note = trim((string)($_POST['note'] ?? ''));
    $note = preg_match('/^.{0,300}/su', $note, $cut) ? $cut[0] : '';

    if (!csrf_ok()) {
        http_response_code(400);
        $error = 'Your session expired. Please reload the page and try again.';
    } elseif ($action === 'approve_send') {
        if ($reply === '') {
            $error = 'Write or edit a reply before sending.';
        } elseif (!filter_var($ticket['from_email'], FILTER_VALIDATE_EMAIL)) {
            $error = 'Cannot send email because the sender address is not a valid email.';
        } else {
            $subject = str_starts_with(strtolower($ticket['subject']), 're:') ? $ticket['subject'] : ('Re: ' . $ticket['subject']);
            $html = email_html($subject, nl2br(e($reply)));
            if (!send_mail($ticket['from_email'], $subject, $reply, $html)) {
                $error = 'Sending the email failed. Check Mailpit / SMTP configuration.';
            } else {
                $pdo->prepare("UPDATE tickets SET draft_reply = :r, status = 'sent', handled_by = :hb, handled_at = NOW() WHERE id = :id")
                    ->execute([':r' => $reply, ':hb' => $actor['id'], ':id' => $id]);
                audit('ticket_sent', 'ticket:' . $id, 'to=' . $ticket['from_email']);
                $ticket = $loadTicket($id);
                $notice = 'Reply approved and sent to ' . $ticket['from_email'] . '.';
            }
        }
    } elseif ($action === 'approve') {
        if ($reply === '') {
            $error = 'Write or edit a reply before approving.';
        } else {
            $pdo->prepare("UPDATE tickets SET draft_reply = :r, status = 'approved', handled_by = :hb, handled_at = NOW() WHERE id = :id")
                ->execute([':r' => $reply, ':hb' => $actor['id'], ':id' => $id]);
            audit('ticket_approved', 'ticket:' . $id);
            $ticket = $loadTicket($id);
            $notice = 'Draft approved (not sent yet).';
        }
    } elseif ($action === 'reject') {
        $pdo->prepare("UPDATE tickets SET status = 'rejected', validation_note = COALESCE(NULLIF(:n, ''), validation_note), handled_by = :hb, handled_at = NOW() WHERE id = :id")
            ->execute([':n' => $note, ':hb' => $actor['id'], ':id' => $id]);
        audit('ticket_rejected', 'ticket:' . $id, $note !== '' ? 'note=' . $note : null);
        $ticket = $loadTicket($id);
        $notice = 'Ticket marked as rejected.';
    } elseif ($action === 'close') {
        $pdo->prepare("UPDATE tickets SET status = 'closed', validation_note = COALESCE(NULLIF(:n, ''), validation_note), handled_by = :hb, handled_at = NOW() WHERE id = :id")
            ->execute([':n' => $note, ':hb' => $actor['id'], ':id' => $id]);
        audit('ticket_closed', 'ticket:' . $id, $note !== '' ? 'note=' . $note : null);
        $ticket = $loadTicket($id);
        $notice = 'Ticket closed.';
    } else {
        $error = 'Unknown ticket action.';
    }
}

admin_page_start('Ticket #' . $ticket['id'], $actor, 'tickets');
?>
<p class="back-row"><a href="/admin/tickets.php">&larr; Back to tickets</a></p>

<div class="split-head">
  <div>
    <h1 class="h1-small">Ticket #<?= (int)$ticket['id'] ?>: <?= e($ticket['subject']) ?></h1>
    <p class="sub">From <?= e($ticket['from_email']) ?> &middot; <?= e(admin_fmt_dt($ticket['received_at'])) ?></p>
  </div>
  <div class="actions">
    <?= admin_badge($ticket['category']) ?>
    <?= admin_badge($ticket['status']) ?>
  </div>
</div>

<?php if ($notice): ?><p class="notice"><?= e($notice) ?></p><?php endif; ?>
<?php if ($error): ?><p class="notice notice-error" role="alert"><?= e($error) ?></p><?php endif; ?>
<?php if ($ticket['category'] === 'scam_or_spam'): ?>
  <p class="notice notice-warn">Flagged as <strong>scam or spam</strong>. Verify carefully before sending anything.</p>
<?php endif; ?>

<div class="detail-grid">
  <section class="card">
    <h2>Incoming message</h2>
    <dl class="facts">
      <dt>Source</dt><dd><?= admin_badge($ticket['source']) ?></dd>
      <dt>Category</dt><dd><?= admin_badge($ticket['category']) ?></dd>
      <dt>Language</dt><dd><?= e($ticket['language'] ?? '—') ?></dd>
      <dt>Confidence</dt><dd><?= $ticket['confidence'] !== null ? e((string)$ticket['confidence']) : '—' ?></dd>
      <dt>Validation</dt><dd><?= e($ticket['validation_note'] ?: '—') ?></dd>
      <dt>Handled by</dt><dd><?= e($ticket['handler_email'] ?? '—') ?><?= $ticket['handled_at'] ? ' (' . e(admin_fmt_dt($ticket['handled_at'])) . ')' : '' ?></dd>
      <dt>Linked member</dt>
      <dd>
        <?php if ($ticket['member_id']): ?>
          <a class="link-sm" href="/admin/member.php?id=<?= (int)$ticket['member_id'] ?>">Member #<?= (int)$ticket['member_id'] ?></a>
        <?php else: ?>
          —
        <?php endif; ?>
      </dd>
    </dl>
    <h3 class="stack-top">Message text</h3>
    <div class="ticket-body"><?= e($ticket['body']) ?></div>
  </section>

  <section class="card">
    <h2>Human review &amp; reply</h2>
    <p class="sub">AI drafts never leave the system without human approval here.</p>
    <form class="form" method="post" action="/admin/ticket.php?id=<?= (int)$ticket['id'] ?>">
      <?= csrf_field() ?>
      <input type="hidden" name="id" value="<?= (int)$ticket['id'] ?>">
      <div class="field">
        <label for="reply">Reply text</label>
        <textarea id="reply" name="reply" rows="9"><?= e((string)($ticket['draft_reply'] ?? '')) ?></textarea>
      </div>
      <div class="field">
        <label for="note">Internal note (optional, used when rejecting/closing)</label>
        <input id="note" name="note" type="text" maxlength="300" placeholder="e.g. Phishing attempt, or handled directly by Marieke">
      </div>
      <div class="actions">
        <button class="btn" type="submit" name="action" value="approve_send">Approve &amp; send email</button>
        <button class="btn btn-quiet" type="submit" name="action" value="approve">Approve draft only</button>
        <button class="btn btn-quiet" type="submit" name="action" value="close">Mark closed</button>
        <button class="btn btn-danger" type="submit" name="action" value="reject" data-confirm="Mark this support ticket as rejected?" data-confirm-danger="1">Reject</button>
      </div>
    </form>
  </section>
</div>
<?php page_end();
