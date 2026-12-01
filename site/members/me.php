<?php
declare(strict_types=1);
// GET /members/me.php -> {"logged_in": false} or {"logged_in": true, "staff": bool, "csrf": "..."}
// Used by /nav.js so the static homepage can show the same header as the PHP pages.
// - Never starts a session for a visitor without a session cookie (no tracking cookie for anonymous visitors).
// - Returns no personal data (no name, no email).
// - The CSRF token is safe here: other sites cannot read this response (same-origin policy, no CORS headers),
//   and the token is only needed to build the Log out form.
require __DIR__ . '/../lib/members.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$me = has_session_cookie() ? current_member() : null;
if (!$me) {
    echo json_encode(['logged_in' => false]);
    exit;
}
echo json_encode([
    'logged_in' => true,
    'staff'     => in_array($me['role'] ?? 'member', ['staff', 'admin'], true),
    'admin'     => ($me['role'] ?? 'member') === 'admin' && getenv('APP_ENV') !== 'production',
    'csrf'      => csrf_token(),
]);
