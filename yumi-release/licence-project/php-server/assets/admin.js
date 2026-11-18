// YUMI AI admin panel helpers: QR code for 2-step setup, copy buttons, confirm on dangerous buttons.
(function () {
  var qr = document.getElementById('qr');
  if (qr && window.qrcode) {
    var q = window.qrcode(0, 'M');
    q.addData(qr.getAttribute('data-uri'));
    q.make();
    var img = document.createElement('img');
    img.src = q.createDataURL(5, 2);
    img.alt = 'QR code for your authenticator app';
    qr.appendChild(img);
  }
  Array.prototype.forEach.call(document.querySelectorAll('code.copy'), function (el) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'copybtn';
    b.textContent = 'Copy';
    b.addEventListener('click', function () {
      var text = el.textContent.trim();
      var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done); else done();
    });
    el.insertAdjacentElement('afterend', b);
  });
  Array.prototype.forEach.call(document.querySelectorAll('button.danger'), function (b) {
    b.addEventListener('click', function (ev) { if (!window.confirm('Are you sure?')) ev.preventDefault(); });
  });
})();
