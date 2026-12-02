<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

function asset_url(string $path): string
{
    $file = dirname(__DIR__) . $path;
    $v = is_file($file) ? (int)filemtime($file) : 1;
    return $path . '?v=' . $v;
}

function brand_mark_svg(string $gradId = 'lc-grad-nav'): string
{
    return '<svg class="brand-mark" viewBox="0 0 28 24" fill="none" aria-hidden="true">'
        . '<defs><linearGradient id="' . e($gradId) . '" x1="0" y1="0" x2="28" y2="24" gradientUnits="userSpaceOnUse">'
        . '<stop offset="0%" stop-color="#4285f4"/><stop offset="28%" stop-color="#ea4335"/>'
        . '<stop offset="54%" stop-color="#fbbc05"/><stop offset="78%" stop-color="#34a853"/>'
        . '<stop offset="91%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#f97316"/>'
        . '</linearGradient></defs>'
        . '<path d="M8.5 6.5C5.2 6.5 2.5 9.1 2.5 12.2C2.5 15.3 5.2 17.8 8.5 17.8C12.4 17.8 15.6 6.5 19.5 6.5C22.8 6.5 25.5 9.1 25.5 12.2C25.5 15.3 22.8 17.8 19.5 17.8C16.9 17.8 14.8 14.6 13.6 12" stroke="url(#' . e($gradId) . ')" stroke-width="2.6" stroke-linecap="round"/>'
        . '<path d="M12.5 9.2L14 12.2L10.8 12.4" stroke="url(#' . e($gradId) . ')" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
        . '</svg>';
}

// One shared header for every PHP page, matching the minimalist editorial layout:
// logo on the left, clean nav links next to it, and small pill actions on the right.
// $active marks: 'courses', 'how', 'pricing', 'support', 'account', 'admin', or 'login'.
function page_start(string $title, bool $noCache = false, string $width = 'narrow', string $active = ''): void
{
    header('Content-Type: text/html; charset=utf-8');
    if ($noCache) {
        header('Cache-Control: no-store');
        header('Referrer-Policy: no-referrer');   // a link with a secret in it must not leak through the Referer header
    }

    // Only look at the session when the visitor already has a session cookie, so an anonymous visit never gets one.
    $me = (function_exists('has_session_cookie') && has_session_cookie()) ? current_member() : null;
    $link = static fn (string $href, string $label, string $key): string =>
        '<a class="nav-link' . ($active === $key ? ' is-active' : '') . '" href="' . $href . '">' . $label . '</a>';

    if ($me) {
        $isStaff = in_array($me['role'] ?? 'member', ['staff', 'admin'], true);
        $actions = ($isStaff ? '<a class="btn btn-quiet btn-sm" href="/admin/">Admin</a>' : '')
            . '<a class="btn btn-sm" href="/members/">My account</a>'
            . '<form class="inline-form" method="post" action="/members/logout.php" data-confirm="Are you sure you want to log out?">' . csrf_field()
            . '<button class="nav-link" type="submit">Log out</button></form>';
    } else {
        $actions = $link('/members/', 'Log in', 'login')
            . '<a class="btn btn-sm" href="/index.html#pricing">Get started</a>';
    }

    $mainClass = $width === 'full'
        ? 'auth-main'
        : ('wrap section' . ($width === 'wide' ? ' wide' : ($width === 'narrow' ? ' narrow' : '')));
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>' . e($title) . ': LoopCasts</title><link rel="stylesheet" href="' . e(asset_url('/style.css')) . '"></head><body>'
        . '<a class="skip" href="#main">Skip to content</a>'
        . '<header class="bar"><div class="wrap bar-inner">'
        . '<a class="brand" href="/index.html">' . brand_mark_svg() . '<span>LoopCasts</span></a>'
        . '<nav class="nav-primary" aria-label="Main">'
        . $link('/index.html#courses', 'Courses', 'courses')
        . $link('/index.html#how-it-works', 'How it works', 'how')
        . $link('/index.html#pricing', 'Pricing', 'pricing')
        . $link('/contact.php', 'Support', 'support')
        . '</nav>'
        . '<div class="nav-actions">' . $actions . '</div>'
        . '</div><div class="scroll-progress-bar" aria-hidden="true"></div></header>'
        . '<main id="main" class="' . $mainClass . '">';
}

// Title + tabs shown on every account page.
function account_header(array $member, string $active): void
{
    $tabs = [
        'overview' => ['/members/', 'Overview'],
        'courses'  => ['/members/courses.php', 'Courses & videos'],
        'profile'  => ['/members/profile.php', 'Profile & privacy'],
        'password' => ['/members/password.php', 'Password'],
    ];
    echo '<div class="page-head"><h1>My account</h1><p>Hello, ' . e($member['name']) . ' &middot; ' . e($member['email']) . '</p></div>'
        . '<nav class="tabs no-print" aria-label="Account">';
    foreach ($tabs as $key => [$href, $label]) {
        echo '<a' . ($key === $active ? ' class="is-active" aria-current="page"' : '') . ' href="' . $href . '">' . e($label) . '</a>';
    }
    echo '</nav>';
}

// Three-step indicator used on the order form, the test checkout and the confirmation page.
function checkout_steps(int $current): string
{
    $html = '<ol class="steps" aria-label="Order progress">';
    foreach ([1 => 'Your details', 2 => 'Payment', 3 => 'Confirmation'] as $n => $label) {
        $cls = $n < $current ? 'done' : ($n === $current ? 'current' : '');
        $html .= '<li' . ($cls ? ' class="' . $cls . '"' : '') . ($n === $current ? ' aria-current="step"' : '') . '>' . $n . '. ' . $label . '</li>';
    }
    return $html . '</ol>';
}

// Accessible password visibility button with dual-state SVG eye icon (toggled by /motion.js).
function pw_toggle_button(string $targetId): string
{
    return '<button class="pw-toggle" type="button" data-toggle-password="' . e($targetId) . '" aria-label="Show password" aria-pressed="false">'
        . '<svg class="eye-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        . '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>'
        . '<svg class="eye-closed" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        . '<path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.2 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.8 9.8 0 0 1 12 5c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.6 3.7"/>'
        . '<path d="M14.1 14.1a3 3 0 0 1-4.2-4.2"/><line x1="2" y1="2" x2="22" y2="22"/></svg>'
        . '</button>';
}

function page_end(): void
{
    echo '</main><footer class="foot"><div class="wrap foot-inner">'
        . '<div><p><strong>LoopCasts BV</strong></p><p>Fietsstraat 12 bus 2, 9000 Gent &middot; VAT BE 0712.345.678</p>'
        . '<p class="fine">&copy; 2026 LoopCasts BV</p></div>'
        . '<div class="actions"><a href="/index.html#courses">Courses</a><a href="/index.html#how-it-works">How it works</a><a href="/index.html#pricing">Pricing</a><a href="/contact.php">Support</a><a href="/members/">Account</a></div>'
        . '</div></footer><script src="' . e(asset_url('/motion.js')) . '" defer></script></body></html>';
}
