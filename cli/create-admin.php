<?php
declare(strict_types=1);

// CLI-only tool to create or update staff/admin accounts (or seed local dev test accounts 1/1, 2/2, 3/3).
// There is intentionally NO web endpoint to elevate a member's role.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI only\n");
}

require_once __DIR__ . '/../site/lib/bootstrap.php';
require_once __DIR__ . '/../site/lib/members.php';

function usage(): never
{
    fwrite(STDERR, "Usage:\n"
        . "  php cli/create-admin.php --seed-dev\n"
        . "  php cli/create-admin.php <login> <name> <role:member|staff|admin> <password> [--allow-weak]\n");
    exit(1);
}

$args = array_slice($argv, 1);
if ($args === []) {
    usage();
}

$pdo = db();

if ($args[0] === '--seed-dev') {
    if (getenv('APP_ENV') === 'production') {
        fwrite(STDERR, "Refused: --seed-dev cannot run when APP_ENV=production.\n");
        exit(1);
    }

    $devAccounts = [
        ['1', 'Dev Admin', 'admin', '1', '2099-12-31'],
        ['2', 'Demo Member', 'member', '2', date('Y-m-d', strtotime('+1 year'))],
        ['3', 'Demo Staff', 'staff', '3', '2099-12-31'],
    ];

    $upsert = $pdo->prepare(
        'INSERT INTO members (email, name, role, password_hash, access_until)
         VALUES (:e, :n, :r, :h, :u)
         ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), password_hash = VALUES(password_hash), access_until = VALUES(access_until)'
    );
    $lookup = $pdo->prepare('SELECT id FROM members WHERE email = :e');
    $seededSummary = [];

    foreach ($devAccounts as [$login, $name, $role, $pw, $until]) {
        $upsert->execute([
            ':e' => $login,
            ':n' => $name,
            ':r' => $role,
            ':h' => password_hash($pw, PASSWORD_DEFAULT),
            ':u' => $until,
        ]);
        $lookup->execute([':e' => $login]);
        $id = (int)$lookup->fetchColumn();
        $seededSummary[] = "$login/$pw ($role, id=$id)";
        echo "Seeded local dev $role: login='$login', password='$pw' (id=$id, access_until=$until).\n";
    }

    $pdo->prepare('INSERT INTO audit_log (actor_id, actor_email, action, target, details, ip) VALUES (NULL, :ae, :ac, :t, :d, :ip)')
        ->execute([
            ':ae' => 'cli',
            ':ac' => 'cli_seed_dev_accounts',
            ':t'  => 'dev_seed',
            ':d'  => 'Seeded local dev accounts: ' . implode(', ', $seededSummary),
            ':ip' => '127.0.0.1',
        ]);

    exit(0);
}

$allowWeak = false;
$positional = [];
foreach ($args as $arg) {
    if ($arg === '--allow-weak') {
        $allowWeak = true;
    } else {
        $positional[] = $arg;
    }
}

if (count($positional) !== 4) {
    usage();
}

[$login, $name, $role, $password] = $positional;
$login = strtolower(trim($login));
$name = trim($name);

if ($login === '' || $name === '') {
    fwrite(STDERR, "Error: login and name must not be empty.\n");
    exit(1);
}
if (!in_array($role, ['member', 'staff', 'admin'], true)) {
    fwrite(STDERR, "Error: role must be one of member, staff, admin.\n");
    exit(1);
}
if (!$allowWeak) {
    $err = password_error($password, $login);
    if ($err !== null) {
        fwrite(STDERR, "Error: $err\n");
        exit(1);
    }
}

$hash = password_hash($password, PASSWORD_DEFAULT);
$pdo->prepare(
    'INSERT INTO members (email, name, role, password_hash, access_until)
     VALUES (:e, :n, :r, :h, :u)
     ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), password_hash = VALUES(password_hash)'
)->execute([
    ':e' => $login,
    ':n' => $name,
    ':r' => $role,
    ':h' => $hash,
    ':u' => '2099-12-31',
]);

$st = $pdo->prepare('SELECT id FROM members WHERE email = :e');
$st->execute([':e' => $login]);
$id = (int)$st->fetchColumn();

$pdo->prepare('INSERT INTO audit_log (actor_id, actor_email, action, target, details, ip) VALUES (NULL, :ae, :ac, :t, :d, :ip)')
    ->execute([
        ':ae' => 'cli',
        ':ac' => 'cli_set_role',
        ':t'  => 'member:' . $id,
        ':d'  => "login=$login; role=$role",
        ':ip' => '127.0.0.1',
    ]);

echo "Saved $role account '$login' (id=$id).\n";
