<?php
declare(strict_types=1);
require __DIR__ . '/lib/members.php';
require __DIR__ . '/lib/layout.php';
require __DIR__ . '/lib/audit.php';

$member = has_session_cookie() ? current_member() : null;
$categories = [
    'login_access'     => 'Login or account access',
    'invoice_request'  => 'Invoice or VAT question',
    'order_status'     => 'Order status',
    'content_question' => 'Course content question',
    'video_problem'    => 'Video playback issue',
    'team_seats'       => 'Team licence seats',
    'other'            => 'Other question',
];

$v = [
    'name'     => $member['name'] ?? '',
    'email'    => ($member && filter_var($member['email'], FILTER_VALIDATE_EMAIL)) ? $member['email'] : '',
    'category' => 'other',
    'subject'  => '',
    'message'  => '',
];
$errors = [];
$ticketId = null;
$limited = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    start_session();
    if (!csrf_ok()) {
        http_response_code(400);
        $errors['form'] = 'Your session expired. Please reload the page and try again.';
    } elseif (rate_limited('contact:' . client_ip(), 10)) {
        $limited = true;
        http_response_code(429);
    } else {
        $v['name'] = trim((string)($_POST['name'] ?? ''));
        $v['email'] = strtolower(trim((string)($_POST['email'] ?? '')));
        $v['category'] = (string)($_POST['category'] ?? 'other');
        $v['subject'] = trim((string)($_POST['subject'] ?? ''));
        $v['message'] = trim((string)($_POST['message'] ?? ''));

        if ($v['name'] === '') {
            $errors['name'] = 'Enter your name.';
        }
        if (!filter_var($v['email'], FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Enter a valid email address.';
        }
        if (!isset($categories[$v['category']])) {
            $v['category'] = 'other';
        }
        if ($v['subject'] === '') {
            $errors['subject'] = 'Enter a short subject.';
        }
        if ($v['message'] === '') {
            $errors['message'] = 'Enter your message.';
        }

        if ($errors === []) {
            $subCut = preg_match('/^.{0,200}/su', $v['subject'], $m1) ? $m1[0] : '';
            $bodyCut = preg_match('/^.{0,2000}/su', $v['message'], $m2) ? $m2[0] : '';
            $fullBody = "From: {$v['name']} <{$v['email']}>\n\n{$bodyCut}";

            $pdo = db();
            $pdo->prepare(
                "INSERT INTO tickets (source, member_id, from_email, subject, body, category, needs_human, status)
                 VALUES ('web', :m, :e, :s, :b, :c, 1, 'new')"
            )->execute([
                ':m' => $member['id'] ?? null,
                ':e' => $v['email'],
                ':s' => $subCut,
                ':b' => $fullBody,
                ':c' => $v['category'],
            ]);
            $ticketId = (int)$pdo->lastInsertId();
            record_attempt('contact:' . client_ip());
            audit('web_ticket', 'ticket:' . $ticketId, 'category=' . $v['category']);

            // Best-effort instant webhook wake-up to n8n Support Triage (non-blocking, 1s timeout)
            $hookUrl = local_env('N8N_TICKET_WEBHOOK_URL', 'http://n8n:5678/webhook/ticket-created');
            $ctx = stream_context_create([
                'http' => [
                    'method'        => 'POST',
                    'header'        => "Content-Type: application/json\r\n",
                    'content'       => json_encode(['ticket_id' => $ticketId]),
                    'timeout'       => 1,
                    'ignore_errors' => true,
                ],
            ]);
            @file_get_contents($hookUrl, false, $ctx);
        }
    }
}

$attr = static fn (string $k): string => isset($errors[$k]) ? ' aria-invalid="true" aria-describedby="err-' . $k . '"' : '';
$err = static fn (string $k): string => isset($errors[$k]) ? '<p class="field-error" id="err-' . $k . '">' . e($errors[$k]) . '</p>' : '';

page_start('Support', true, 'narrow', 'support');
?>
<div class="page-head">
  <h1>Contact support</h1>
  <p>Questions about an order, VAT invoice, team seats or courses? Send a message directly to our Ghent team.</p>
</div>
<div class="mini-dark-banner"><span class="term-dot" aria-hidden="true"></span><span>Ghent support team &middot; Human-reviewed replies &middot; Tracked directly in our queue</span></div>

<?php if ($ticketId !== null): ?>
  <div class="card">
    <p class="notice"><strong>Message received (Ticket #<?= $ticketId ?>).</strong> Our team will review your request and reply by email to <strong><?= e($v['email']) ?></strong>.</p>
    <div class="actions">
      <a class="btn" href="/index.html">Back to home</a>
      <a class="btn btn-quiet" href="/contact.php">Send another message</a>
    </div>
  </div>
<?php else: ?>
  <?php if ($limited): ?>
    <p class="notice notice-error" role="alert">Too many messages from this address. Please try again in 15 minutes.</p>
  <?php endif; ?>
  <?php if (!empty($errors['form'])): ?>
    <p class="notice notice-error" role="alert"><?= e($errors['form']) ?></p>
  <?php elseif ($errors): ?>
    <p class="notice notice-error" role="alert">Check the highlighted fields and try again.</p>
  <?php endif; ?>

  <div class="card">
    <form class="form" method="post" action="/contact.php" novalidate>
      <?= csrf_field() ?>
      <div class="field">
        <label for="name">Your name</label>
        <input id="name" name="name" type="text" autocomplete="name" value="<?= e($v['name']) ?>"<?= $attr('name') ?>>
        <?= $err('name') ?>
      </div>
      <div class="field">
        <label for="email">Email address</label>
        <input id="email" name="email" type="email" autocomplete="email" value="<?= e($v['email']) ?>"<?= $attr('email') ?>>
        <?= $err('email') ?>
      </div>
      <div class="field">
        <label for="category">Topic</label>
        <select id="category" name="category">
          <?php foreach ($categories as $key => $label): ?>
            <option value="<?= e($key) ?>"<?= $v['category'] === $key ? ' selected' : '' ?>><?= e($label) ?></option>
          <?php endforeach; ?>
        </select>
      </div>
      <div class="field">
        <label for="subject">Subject</label>
        <input id="subject" name="subject" type="text" maxlength="200" value="<?= e($v['subject']) ?>"<?= $attr('subject') ?>>
        <?= $err('subject') ?>
      </div>
      <div class="field">
        <label for="message">Message</label>
        <textarea id="message" name="message" rows="5" maxlength="2000" data-char-count="2000"<?= $attr('message') ?>><?= e($v['message']) ?></textarea>
        <p class="hint char-counter" id="message-count">0 / 2000 characters</p>
        <?= $err('message') ?>
      </div>
      <div class="actions">
        <button class="btn" type="submit">Send message</button>
        <a class="btn btn-quiet" href="/index.html">Cancel</a>
      </div>
    </form>
  </div>
<?php endif; ?>
<?php page_end();
