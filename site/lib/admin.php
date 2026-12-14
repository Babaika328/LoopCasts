<?php
declare(strict_types=1);
require_once __DIR__ . '/members.php';
require_once __DIR__ . '/layout.php';
require_once __DIR__ . '/audit.php';

const ADMIN_IDLE_SECONDS = 1800;

function admin_idle_seconds(): int
{
    $env = getenv('ADMIN_IDLE_SECONDS');
    return ($env !== false && (int)$env > 0) ? (int)$env : ADMIN_IDLE_SECONDS;
}

// Guards every /admin/ page. Redirects unauthenticated visitors to login, enforces idle timeout,
// and returns HTTP 403 when the logged-in user does not hold the required role.
function require_staff(bool $requireAdmin = false): array
{
    start_session();
    $member = current_member();
    if (!$member) {
        header('Location: /members/login.php');
        exit;
    }

    $now = time();
    $last = isset($_SESSION['admin_last_active']) ? (int)$_SESSION['admin_last_active'] : $now;
    if (($now - $last) > admin_idle_seconds()) {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
        }
        session_destroy();
        header('Location: /members/login.php?notice=session-timeout');
        exit;
    }
    $_SESSION['admin_last_active'] = $now;

    $role = (string)($member['role'] ?? 'member');
    $allowed = $requireAdmin ? ['admin'] : ['staff', 'admin'];
    if (!in_array($role, $allowed, true)) {
        http_response_code(403);
        page_start('Access denied', true);
        echo '<div class="card card-danger"><h1 class="h1-small">Access denied</h1>'
            . '<p class="notice notice-error" role="alert">Your account (' . e($role) . ') does not have permission for this page.</p>'
            . '<p><a class="btn btn-quiet" href="/members/">&larr; Back to your account</a></p></div>';
        page_end();
        exit;
    }

    return $member;
}

function admin_page_start(string $title, array $actor, string $active): void
{
    page_start('Admin: ' . $title, true, 'wide', 'admin');
    $openTickets = (int)db()->query("SELECT COUNT(*) FROM tickets WHERE status IN ('new','needs_human','drafted')")->fetchColumn();
    $items = [
        'dashboard' => ['href' => '/admin/',             'label' => 'Dashboard'],
        'orders'    => ['href' => '/admin/orders.php',   'label' => 'Orders'],
        'members'   => ['href' => '/admin/members.php',  'label' => 'Members'],
        'invoices'  => ['href' => '/admin/invoices.php', 'label' => 'Invoices'],
        'revenue'   => ['href' => '/admin/revenue.php',  'label' => 'Revenue'],
        'tickets'   => ['href' => '/admin/tickets.php',  'label' => 'Tickets', 'count' => $openTickets],
        'kanban'    => ['href' => '/admin/kanban.php',   'label' => 'Kanban'],
        'audit'     => ['href' => '/admin/audit.php',    'label' => 'Audit log'],
    ];
    if (($actor['role'] ?? '') === 'admin' && getenv('APP_ENV') !== 'production') {
        $items['dev'] = ['href' => '/admin/dev.php', 'label' => 'Demo lab'];
    }

    // Each admin page has its own heading; the tabs are the only admin navigation (the site header already has Admin / My account / Log out).
    echo '<nav class="tabs no-print" aria-label="Admin sections">';
    foreach ($items as $key => $item) {
        $cur = $key === $active ? ' class="is-active" aria-current="page"' : '';
        $badge = isset($item['count']) && $item['count'] > 0 ? ' <span class="badge badge-warn">' . (int)$item['count'] . '</span>' : '';
        echo '<a' . $cur . ' href="' . e($item['href']) . '">' . e($item['label']) . $badge . '</a>';
    }
    echo '</nav>';
}

function admin_badge(string $status): string
{
    $cls = match ($status) {
        'paid', 'invoiced', 'account_created', 'active', 'sent', 'closed', 'approved' => 'badge-ok',
        'account_pending', 'new', 'needs_human', 'drafted', 'open', 'staff'           => 'badge-warn',
        'failed', 'canceled', 'expired', 'rejected', 'scam_or_spam', 'cancel_or_refund' => 'badge-danger',
        'privacy_request' => 'badge-warn',
        'admin' => 'badge-dark',
        default                   => 'badge-neutral',
    };
    return '<span class="badge ' . $cls . '">' . e(str_replace('_', ' ', $status)) . '</span>';
}

function admin_back_link(string $defaultHref, string $defaultLabel): array
{
    $from = trim((string)($_GET['from'] ?? $_POST['from'] ?? ''));
    $map = [
        'dev'       => ['/admin/dev.php', 'Back to Demo Lab'],
        'dev_kbc'   => ['/admin/dev.php?tab=kbc', 'Back to KBC & QR Lab'],
        'dev_tools' => ['/admin/dev.php?tab=tools', 'Back to Demo Lab'],
        'dashboard' => ['/admin/', 'Back to Dashboard'],
        'kanban'    => ['/admin/kanban.php', 'Back to Kanban'],
        'orders'    => ['/admin/orders.php', 'Back to orders'],
        'members'   => ['/admin/members.php', 'Back to members'],
        'invoices'  => ['/admin/invoices.php', 'Back to invoices'],
        'tickets'   => ['/admin/tickets.php', 'Back to tickets'],
    ];
    if (isset($map[$from])) {
        return [$map[$from][0], $map[$from][1], $from];
    }
    return [$defaultHref, $defaultLabel, ''];
}

function admin_from_banner(): string
{
    $from = trim((string)($_GET['from'] ?? ''));
    if (!in_array($from, ['dev', 'dev_kbc', 'dev_tools'], true)) {
        return '';
    }
    [$href, $label] = admin_back_link('/admin/dev.php', 'Back to Demo Lab');
    return '<p class="back-row"><a class="btn btn-quiet btn-sm" href="' . e($href) . '">&larr; ' . e($label) . '</a></p>';
}

function admin_fmt_dt(?string $dt): string
{
    return $dt ? date('d/m/Y H:i', strtotime($dt)) : '—';
}

function admin_fmt_date(?string $d): string
{
    return $d ? date('d/m/Y', strtotime($d)) : '—';
}

function admin_pager(string $basePath, int $page, int $total, int $perPage, array $params = []): string
{
    $pages = max(1, (int)ceil($total / $perPage));
    $from = $total === 0 ? 0 : (($page - 1) * $perPage) + 1;
    $to = min($total, $page * $perPage);
    $url = static function (int $p) use ($basePath, $params): string {
        $q = array_filter(array_merge($params, ['page' => $p]), static fn ($v) => $v !== '' && $v !== null);
        return $basePath . ($q ? '?' . http_build_query($q) : '');
    };

    $html = '<div class="pager"><span>Showing ' . $from . '–' . $to . ' of ' . $total . '</span><div class="actions">';
    if ($page > 1) {
        $html .= '<a class="btn btn-quiet btn-sm" href="' . e($url($page - 1)) . '">&larr; Previous</a>';
    }
    $html .= '<span>Page ' . $page . ' of ' . $pages . '</span>';
    if ($page < $pages) {
        $html .= '<a class="btn btn-quiet btn-sm" href="' . e($url($page + 1)) . '">Next &rarr;</a>';
    }
    $html .= '</div></div>';
    return $html;
}
