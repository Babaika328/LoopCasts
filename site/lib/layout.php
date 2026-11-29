<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

// One header for every PHP page, in the layout most course/SaaS sites use:
// logo (= home) on the left, the two content links next to it, and account actions on the right.
//   Logged out: Log in  [Get started]
//   Logged in:  (Admin)  My account  Log out
// $active marks the current section: 'courses', 'pricing', 'account', 'admin' or 'login'.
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
        $actions = (in_array($me['role'] ?? 'member', ['staff', 'admin'], true) ? $link('/admin/', 'Admin', 'admin') : '')
            . $link('/members/', 'My account', 'account')
            . '<form class="inline-form" method="post" action="/members/logout.php">' . csrf_field()
            . '<button class="nav-link" type="submit">Log out</button></form>';
    } else {
        $actions = $link('/members/', 'Log in', 'login')
            . '<a class="btn btn-sm" href="/index.html#pricing">Get started</a>';
    }

    $mainClass = 'wrap section' . ($width === 'wide' ? ' wide' : ($width === 'narrow' ? ' narrow' : ''));
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>' . e($title) . ': LoopCasts</title><link rel="stylesheet" href="/style.css"></head><body>'
        . '<a class="skip" href="#main">Skip to content</a>'
        . '<header class="bar"><div class="wrap bar-inner">'
        . '<a class="brand" href="/index.html">LoopCasts</a>'
        . '<nav class="nav-primary" aria-label="Main">' . $link('/index.html#courses', 'Courses', 'courses') . $link('/index.html#pricing', 'Pricing', 'pricing') . '</nav>'
        . '<div class="nav-actions">' . $actions . '</div>'
        . '</div></header>'
        . '<main id="main" class="' . $mainClass . '">';
}

// Title + tabs shown on every account page. Tabs are the only in-page navigation, so no extra back buttons are needed.
function account_header(array $member, string $active): void
{
    $tabs = ['overview' => ['/members/', 'Overview'], 'profile' => ['/members/profile.php', 'Profile & privacy'], 'password' => ['/members/password.php', 'Password']];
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

function page_end(): void
{
    echo '</main><footer class="foot"><div class="wrap"><p><strong>LoopCasts BV</strong></p><p>Fietsstraat 12 bus 2, 9000 Gent &middot; VAT BE 0712.345.678</p>'
        . '<p class="fine">&copy; 2026 LoopCasts BV</p></div></footer></body></html>';
}
