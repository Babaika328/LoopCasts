<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';
require_once __DIR__ . '/../lib/shop.php';

$member = current_member();
if (!$member) {
    header('Location: /members/login.php');
    exit;
}

$hasAllAccess = $member['access_until'] !== null && (int)$member['active'] === 1;
$st = db()->prepare("SELECT DISTINCT course FROM orders WHERE email = :e AND plan = 'single' AND course IS NOT NULL AND status IN ('paid','invoiced','account_created')");
$st->execute([':e' => $member['email']]);
$ownedSingles = array_flip($st->fetchAll(PDO::FETCH_COLUMN));

$catalogue = [
    'n8n basics' => [
        'level' => 'Beginner',
        'count' => '12 videos',
        'total' => '1 h 20 min',
        'summary' => 'Build clean triggers, HTTP requests, conditional branches, and error workflows in self-hosted n8n.',
        'lessons' => [
            ['01. Triggers vs polling schedules', '07:40', 'When to react to webhooks immediately instead of wasting API calls on timers.'],
            ['02. Code nodes & deterministic transforms', '09:15', 'Normalise customer payloads and Belgian VAT rules safely in JavaScript.'],
            ['03. Execution locks & error alerts', '11:20', 'Guarantee zero duplicate invoices and wire up your Error Trigger notifications.'],
        ],
    ],
    'Webhooks from zero' => [
        'level' => 'Beginner',
        'count' => '9 videos',
        'total' => '55 min',
        'summary' => 'Design idempotent webhook receivers, fetch-to-confirm callbacks, and replay-safe endpoints.',
        'lessons' => [
            ['01. Why ID-only webhooks beat signed blobs', '06:50', 'Never trust browser redirects; fetch canonical payment state over TLS.'],
            ['02. Handling duplicate deliveries safely', '08:30', 'Use atomic SQL INSERT IGNORE + claim timestamps for once-only emails.'],
            ['03. Debugging local Docker webhook URLs', '07:15', 'Route traffic reliably between PHP/DDEV and internal container networks.'],
        ],
    ],
    'REST APIs for data people' => [
        'level' => 'Beginner',
        'count' => '14 videos',
        'total' => '1 h 45 min',
        'summary' => 'Master authentication headers, pagination loops, retries, and clean error reporting from scratch.',
        'lessons' => [
            ['01. Bearer tokens, headers & timeouts', '08:10', 'Call external APIs cleanly without leaking secrets or hanging workers.'],
            ['02. Pagination & rate-limit backoff', '10:05', 'Collect multi-page responses without tripping provider throttling.'],
            ['03. Structured JSON validation', '09:40', 'Catch schema drift early before downstream database writes fail.'],
        ],
    ],
    'Shell scripting that saves your week' => [
        'level' => 'Intermediate',
        'count' => '11 videos',
        'total' => '1 h 10 min',
        'summary' => 'Turn fragile one-liners into safe bash scripts with strict error handling, health checks, and CI hooks.',
        'lessons' => [
            ['01. Safe bash defaults with set -euo pipefail', '06:45', 'Prevent silent partial failures in setup and backup scripts.'],
            ['02. Automated pre-demo environment checks', '09:10', 'Verify Docker, SQL tables, API keys, and cross-container networking in seconds.'],
            ['03. Zero-secret local bootstrap scripts', '08:50', 'Spin up identical stacks on a fresh laptop in one command.'],
        ],
    ],
    'Cron and schedulers' => [
        'level' => 'Intermediate',
        'count' => '7 videos',
        'total' => '48 min',
        'summary' => 'Schedule renewal reminders, weekly version audits, and nightly cleanups without overlapping runs.',
        'lessons' => [
            ['01. Cron expressions without guesswork', '06:20', 'Choose exact schedules for Monday release checks and daily renewal nudges.'],
            ['02. Idempotent scheduled reminders', '09:00', 'Record reminder_sent_at flags so members never receive duplicate emails.'],
            ['03. Dead-man monitoring & alerting', '07:45', 'Detect when a background worker quietly stopped running.'],
        ],
    ],
    'GitHub Actions in practice' => [
        'level' => 'Intermediate',
        'count' => '10 videos',
        'total' => '1 h 05 min',
        'summary' => 'Lint code, verify SQL/CSP rules, monitor end-of-life dates, and ship confident releases on every push.',
        'lessons' => [
            ['01. Fast PR checks with PHP, JS & SQL lint', '08:15', 'Catch syntax bugs and CSP regressions automatically in GitHub Actions.'],
            ['02. Scheduled EOL version watchdogs', '09:50', 'Track PHP, MariaDB, and n8n release support windows weekly.'],
            ['03. Safe artifact & release workflows', '10:15', 'Keep secrets out of logs while reporting clean build summaries.'],
        ],
    ],
];

$unlockedCourses = [];
foreach (COURSES as $title) {
    if ($hasAllAccess || isset($ownedSingles[$title])) {
        $unlockedCourses[] = $title;
    }
}

$requested = trim((string)($_GET['course'] ?? ''));
$selectedCourse = in_array($requested, $unlockedCourses, true)
    ? $requested
    : ($unlockedCourses[0] ?? null);

page_start('Courses & videos', true, 'wide', 'account');
account_header($member, 'courses');
?>

<?php if ($selectedCourse !== null):
  $active = $catalogue[$selectedCourse];
  $firstLesson = $active['lessons'][0];
?>
  <div class="video-layout">
    <section class="video-stage demo-player" data-demo-player data-course="<?= e($selectedCourse) ?>">
      <div class="demo-viewport" data-player-viewport>
        <canvas class="demo-video-canvas" width="960" height="540" aria-label="Animated demo lesson preview"></canvas>
        <span class="demo-pill">DEMO PREVIEW &middot; LOOPED ANIMATION</span>
        <button type="button" class="demo-overlay-btn" data-player-toggle aria-label="Play or pause demo preview">
          <svg class="ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="8,5 19,12 8,19"/></svg>
          <svg class="ico-pause" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="4" height="14" rx="1"/><rect x="13" y="5" width="4" height="14" rx="1"/></svg>
        </button>
        <div class="yt-controls" data-player-controls>
          <input type="range" class="yt-scrubber" min="0" max="1000" value="0" data-player-scrub aria-label="Seek timeline">
          <div class="yt-controls-row">
            <div class="yt-pill">
              <button type="button" class="yt-btn" data-player-play aria-label="Pause demo preview" title="Play / Pause">
                <svg class="ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="8,5 19,12 8,19"/></svg>
                <svg class="ico-pause" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/></svg>
              </button>
              <button type="button" class="yt-btn" data-player-restart aria-label="Restart demo preview" title="Restart">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
              </button>
              <span class="yt-time mono" data-player-time>0:00 / 0:30</span>
            </div>
            <div class="yt-pill">
              <button type="button" class="yt-speed-btn mono" data-player-speed aria-label="Cycle playback speed" title="Playback speed">1x</button>
              <button type="button" class="yt-btn" data-player-fullscreen aria-label="Toggle fullscreen" title="Fullscreen">
                <svg class="ico-fs-enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
                <svg class="ico-fs-exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>
      <div class="demo-caption">
        <div class="demo-caption-head">
          <span class="badge badge-info" id="player-duration"><?= e($firstLesson[1]) ?></span>
          <span class="sub">Interactive simulated stream (not a real recorded video)</span>
        </div>
        <h2 id="player-title"><?= e($firstLesson[0]) ?></h2>
        <p class="sub" id="player-summary"><?= e($firstLesson[2]) ?></p>
        <div class="video-meta">
          <div>
            <span class="badge badge-ok"><?= e($selectedCourse) ?></span>
            <span class="sub"><?= e($active['level']) ?> &middot; <?= e($active['count']) ?> &middot; <?= e($active['total']) ?></span>
          </div>
          <span class="sub">Switch chapters on the right</span>
        </div>
      </div>
    </section>

    <aside class="card lesson-sidebar">
      <h2>Course lessons</h2>
      <p class="sub">Pick a chapter to preview inside the player.</p>
      <div class="lesson-list">
        <?php foreach ($active['lessons'] as $idx => $lesson): ?>
          <button
            class="lesson-btn<?= $idx === 0 ? ' is-active' : '' ?>"
            type="button"
            data-lesson-btn
            data-lesson-title="<?= e($lesson[0]) ?>"
            data-lesson-duration="<?= e($lesson[1]) ?>"
            data-lesson-summary="<?= e($lesson[2]) ?>"
          >
            <span class="lesson-name"><?= e($lesson[0]) ?></span>
            <span class="lesson-dur mono"><?= e($lesson[1]) ?></span>
          </button>
        <?php endforeach; ?>
      </div>
    </aside>
  </div>
<?php else: ?>
  <section class="card">
    <p class="notice notice-info">You do not have an active subscription or unlocked single course yet. Choose a plan to unlock the full video library.</p>
    <a class="btn" href="/index.html#pricing">Explore plans &amp; courses</a>
  </section>
<?php endif; ?>

<?php if (!$hasAllAccess && count($unlockedCourses) > 0):
  $lockedCount = count(COURSES) - count($unlockedCourses);
?>
  <section class="card card-dark-accent stack-top">
    <div class="split-head">
      <div>
        <h2><?= count($unlockedCourses) ?> of <?= count(COURSES) ?> courses unlocked</h2>
        <p class="sub">You unlocked <?= e(implode(', ', $unlockedCourses)) ?>. Upgrade to a Yearly pass (€149/yr) to unlock the remaining <?= $lockedCount ?> course<?= $lockedCount === 1 ? '' : 's' ?> and every weekly release, or unlock any single course below (€39).</p>
      </div>
      <a class="btn btn-sm" href="/order.php?plan=yearly">Unlock all <?= count(COURSES) ?> courses &rarr;</a>
    </div>
  </section>
<?php endif; ?>

<section class="card stack-top">
  <div class="split-head">
    <div>
      <h2>Course catalogue</h2>
      <p class="sub">
        <?php if ($hasAllAccess): ?>
          Your active subscription unlocks every course and weekly update.
        <?php elseif ($unlockedCourses): ?>
          Showing your unlocked single courses alongside the rest of the catalogue.
        <?php else: ?>
          All 6 LoopCasts tracks available with Monthly, Yearly, Team, or Single course access.
        <?php endif; ?>
      </p>
    </div>
    <?php if (!$hasAllAccess): ?>
      <a class="btn btn-sm" href="/order.php?plan=yearly">Unlock all courses</a>
    <?php endif; ?>
  </div>

  <div class="member-course-grid">
    <?php foreach (COURSES as $title):
      $meta = $catalogue[$title];
      $unlocked = in_array($title, $unlockedCourses, true);
      $isSelected = $title === $selectedCourse;
    ?>
      <article class="member-course-card<?= $isSelected ? ' is-selected' : '' ?>">
        <div class="split-head">
          <span class="badge <?= $meta['level'] === 'Beginner' ? 'badge-ok' : 'badge-info' ?>"><?= e($meta['level']) ?></span>
          <?php if ($unlocked): ?>
            <span class="badge badge-ok">Unlocked</span>
          <?php else: ?>
            <span class="badge badge-neutral">Locked</span>
          <?php endif; ?>
        </div>
        <h3><?= e($title) ?></h3>
        <p class="sub"><?= e($meta['summary']) ?></p>
        <p class="sub mono"><?= e($meta['count']) ?> &middot; <?= e($meta['total']) ?></p>
        <?php if ($unlocked): ?>
          <a class="btn btn-sm <?= $isSelected ? '' : 'btn-quiet' ?>" href="/members/courses.php?course=<?= e(urlencode($title)) ?>"><?= $isSelected ? 'Watching now' : 'Open in player' ?></a>
        <?php else: ?>
          <a class="btn btn-quiet btn-sm" href="/order.php?plan=single&amp;course=<?= e(urlencode($title)) ?>">Unlock (€39)</a>
        <?php endif; ?>
      </article>
    <?php endforeach; ?>
  </div>
</section>
<?php page_end();
