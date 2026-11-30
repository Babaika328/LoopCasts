<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';

$member = current_member();
if (!$member) {
    header('Location: /members/login.php');
    exit;
}

$error = null;
$done = false;
$key = 'change:' . $member['id'];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $current = (string)($_POST['current'] ?? '');
    $new = (string)($_POST['password'] ?? '');
    $again = (string)($_POST['password_again'] ?? '');

    if (!csrf_ok()) {
        http_response_code(400);
        $error = 'Your session expired. Please reload the page and try again.';
    } elseif (throttled($key)) {
        http_response_code(429);
        $error = 'Too many attempts. Wait 15 minutes and try again.';
    } else {
        $st = db()->prepare('SELECT password_hash FROM members WHERE id = :id');
        $st->execute([':id' => $member['id']]);
        $hash = (string)$st->fetchColumn();
        if (!password_verify($current, $hash)) {
            record_attempt($key);
            $error = 'Your current password is not right.';
        } elseif ($new === $current) {
            $error = 'Choose a password that is different from the current one.';
        } elseif ($new !== $again) {
            $error = 'The two passwords are not the same.';
        } elseif (($problem = password_error($new, $member['email'])) !== null) {
            $error = $problem;
        } else {
            db()->prepare('UPDATE members SET password_hash = :h WHERE id = :id')
                ->execute([':h' => password_hash($new, PASSWORD_DEFAULT), ':id' => $member['id']]);
            db()->prepare('UPDATE password_tokens SET used_at = NOW() WHERE member_id = :m AND used_at IS NULL')->execute([':m' => $member['id']]);
            clear_attempts($key);
            session_regenerate_id(true);
            $done = true;
        }
    }
}

page_start('Change your password', true, 'narrow', 'account');
account_header($member, 'password');
?>
<section class="card">
  <h2>Change your password</h2>
  <?php if ($done): ?>
    <p class="notice">Your password was changed.</p>
  <?php else: ?>
    <?php if ($error): ?><p class="notice notice-error" role="alert"><?= e($error) ?></p><?php endif; ?>
    <form class="form" method="post" action="/members/password.php">
      <?= csrf_field() ?>
      <div class="field"><label for="current">Current password</label>
        <div class="pw-wrap">
          <input id="current" name="current" type="password" autocomplete="current-password">
          <button class="pw-toggle" type="button" data-toggle-password="current" aria-pressed="false">Show</button>
        </div>
      </div>
      <div class="field"><label for="password">New password</label>
        <div class="pw-wrap">
          <input id="password" name="password" type="password" autocomplete="new-password">
          <button class="pw-toggle" type="button" data-toggle-password="password" aria-pressed="false">Show</button>
        </div>
        <ul class="pw-rules" data-pw-strength="password" aria-live="polite">
          <li data-rule="len">8+ chars</li>
          <li data-rule="case">Upper &amp; lower</li>
          <li data-rule="num">Digit</li>
          <li data-rule="sym">Symbol</li>
        </ul>
        <p class="hint">At least 8 characters, with an uppercase letter, a lowercase letter, a digit and a special character.</p></div>
      <div class="field"><label for="password_again">Repeat the new password</label>
        <div class="pw-wrap">
          <input id="password_again" name="password_again" type="password" autocomplete="new-password">
          <button class="pw-toggle" type="button" data-toggle-password="password_again" aria-pressed="false">Show</button>
        </div>
      </div>
      <div><button class="btn" type="submit">Change password</button></div>
    </form>
  <?php endif; ?>
</section>
<?php page_end();
