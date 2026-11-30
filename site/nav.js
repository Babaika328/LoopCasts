// Header for the static homepage: if the visitor is logged in, replace "Log in / Get started" with
// the same pill actions the PHP pages show (Admin for staff, My account, Log out).
(function () {
  var slot = document.getElementById('nav-actions');
  if (!slot || !window.fetch) { return; }

  function pill(href, text, cls) {
    var a = document.createElement('a');
    a.className = cls;
    a.href = href;
    a.textContent = text;
    return a;
  }

  fetch('/members/me.php', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (me) {
      if (!me || !me.logged_in || typeof me.csrf !== 'string') { return; }
      while (slot.firstChild) { slot.removeChild(slot.firstChild); }
      if (me.staff) { slot.appendChild(pill('/admin/', 'Admin', 'btn btn-quiet btn-sm')); }
      slot.appendChild(pill('/members/', 'My account', 'btn btn-sm'));

      var form = document.createElement('form');
      form.className = 'inline-form';
      form.method = 'post';
      form.action = '/members/logout.php';
      form.setAttribute('data-confirm', 'Are you sure you want to log out?');
      var token = document.createElement('input');
      token.type = 'hidden';
      token.name = 'csrf';
      token.value = me.csrf;
      var button = document.createElement('button');
      button.type = 'submit';
      button.className = 'nav-link';
      button.textContent = 'Log out';
      form.appendChild(token);
      form.appendChild(button);
      slot.appendChild(form);
    })
    .catch(function () { /* keep the logged-out header */ });
})();
