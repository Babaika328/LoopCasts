// Header for the static homepage: if the visitor is logged in, replace "Log in / Get started" with the same
// links the PHP pages show (Admin for staff, My account, Log out). Built with DOM methods only (no innerHTML),
// so nothing from the server can ever be interpreted as HTML. Without JavaScript the page still works.
(function () {
  var slot = document.getElementById('nav-actions');
  if (!slot || !window.fetch) { return; }

  function link(href, text) {
    var a = document.createElement('a');
    a.className = 'nav-link';
    a.href = href;
    a.textContent = text;
    return a;
  }

  fetch('/members/me.php', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (me) {
      if (!me || !me.logged_in || typeof me.csrf !== 'string') { return; }
      while (slot.firstChild) { slot.removeChild(slot.firstChild); }
      if (me.staff) { slot.appendChild(link('/admin/', 'Admin')); }
      slot.appendChild(link('/members/', 'My account'));

      var form = document.createElement('form');
      form.className = 'inline-form';
      form.method = 'post';
      form.action = '/members/logout.php';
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
