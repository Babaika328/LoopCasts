// Order page: show company/VAT fields when checked AND update live Belgian VAT preview.
(function () {
  var box = document.getElementById('is_company');
  var fields = document.getElementById('company-fields');
  if (!box || !fields) { return; }

  var form = box.form;
  var country = document.getElementById('country');
  var vat = document.getElementById('vat');
  var previewRule = document.getElementById('vat-preview-rule');
  var previewVat = document.getElementById('vat-preview-vat');
  var previewTotal = document.getElementById('vat-preview-total');
  var baseCents = form ? parseInt(form.getAttribute('data-plan-cents') || '0', 10) : 0;

  function eur(cents) {
    return '€ ' + (cents / 100).toFixed(2).replace('.', ',');
  }

  function update() {
    fields.hidden = !box.checked;
    if (!previewRule || !previewVat || !previewTotal || !baseCents) { return; }
    var isCo = box.checked;
    var c = country ? country.value : 'BE';
    var v = vat ? vat.value.trim() : '';
    var reverse = isCo && v !== '' && c !== 'BE';
    var vatCents = reverse ? 0 : Math.floor((baseCents * 21 + 50) / 100);
    previewRule.textContent = reverse ? 'VAT 0% (EU reverse charge)' : 'Belgian VAT 21%';
    previewVat.textContent = eur(vatCents);
    previewTotal.textContent = eur(baseCents + vatCents);
  }

  update();
  box.addEventListener('change', update);
  if (country) { country.addEventListener('change', update); }
  if (vat) { vat.addEventListener('input', update); }
})();
