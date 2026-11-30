<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';

start_session();
if (current_member()) {
    header('Location: /members/');
    exit;
}

$error = null;
$email = '';
$noticeKey = (string)($_GET['notice'] ?? '');
$notice = match ($noticeKey) {
    'password-set'    => ['class' => 'notice',      'text' => 'Your password is set. You can log in now.'],
    'session-timeout' => ['class' => 'notice notice-warn', 'text' => 'Your admin session timed out after inactivity. Please log in again.'],
    default           => null,
};

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $email = strtolower(trim((string)($_POST['email'] ?? '')));
    $password = (string)($_POST['password'] ?? '');

    if (!csrf_ok()) {
        http_response_code(400);
        $error = 'Your session expired. Please try again.';
    } elseif (throttled($email)) {
        http_response_code(429);
        $error = 'Too many attempts. Wait 15 minutes and try again.';
    } else {
        $st = db()->prepare('SELECT id, password_hash FROM members WHERE email = :e');
        $st->execute([':e' => $email]);
        $row = $st->fetch();
        // Always run one password check, also for unknown emails or members without a password yet.
        $valid = password_verify($password, $row['password_hash'] ?? DUMMY_HASH);
        if ($row && $row['password_hash'] !== null && $valid) {
            session_regenerate_id(true);
            $_SESSION['member_id'] = (int)$row['id'];
            $_SESSION['admin_last_active'] = time();
            db()->prepare('UPDATE members SET last_login_at = NOW() WHERE id = :id')->execute([':id' => $row['id']]);
            clear_attempts($email);
            header('Location: /members/');
            exit;
        }
        record_attempt($email);
        $error = 'Wrong email or password.';   // the same text for an unknown email and a wrong password
    }
}

page_start('Log in', false, '', 'login');
?>
<div class="auth-stage">
  <canvas class="sparkle-canvas sparkle-subtle" data-theme="light" aria-hidden="true"></canvas>
  <div class="auth">
    <div class="card">
      <h1>Log in to LoopCasts</h1>
      <p class="sub">Welcome back. Use the email address you ordered with.</p>
      <?php if ($notice): ?><p class="<?= e($notice['class']) ?>"><?= e($notice['text']) ?></p><?php endif; ?>
      <?php if ($error): ?><p class="notice notice-error" role="alert"><?= e($error) ?></p><?php endif; ?>
      <form class="form" method="post" action="/members/login.php">
        <?= csrf_field() ?>
        <div class="field"><label for="email">Email</label>
          <input id="email" name="email" type="text" autocomplete="username" value="<?= e($email) ?>"></div>
        <div class="field"><label for="password">Password</label>
          <div class="pw-wrap">
            <input id="password" name="password" type="password" autocomplete="current-password">
            <button class="pw-toggle" type="button" data-toggle-password="password" aria-pressed="false">Show</button>
          </div>
        </div>
        <button class="btn btn-block" type="submit">Log in</button>
      </form>
      <a class="btn btn-quiet btn-block stack-top-sm" href="/members/forgot.php">Forgot your password?</a>
    </div>
    <p class="auth-foot">No account yet? You get one automatically when you <a href="/index.html#pricing">order a plan</a>.</p>
  </div>
</div>
<?php page_end();
