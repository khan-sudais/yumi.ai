(function () {
  'use strict';

  var EN = {
    'meta.title': 'YUMI AI · Install & get started',
    'meta.desc': 'YUMI AI is a personal AI assistant that runs on your own computer. Install, activate and start using it in four simple steps.',
    'nav.skip': 'Skip to the install steps',
    'nav.install': 'Install',
    'nav.activate': 'Activate',
    'nav.start': 'Get started',
    'nav.commands': 'Commands',
    'nav.help': 'Help',
    'hero.eyebrow': 'YUMI AI 1.1.0 · for Windows 10 / 11',
    'hero.title': 'Your AI, <span class="grad">your way</span>.',
    'hero.lead': 'YUMI AI is a personal AI assistant that runs on your own computer. Install it, activate it and open the dashboard in your browser with a few simple commands.',
    'hero.cta1': 'Start installing',
    'hero.cta2': 'Download Node.js 24',
    'hero.fact1': 'About 10–30 minutes',
    'hero.fact2': 'Licence key required',
    'hero.fact3': 'Windows 10 / 11 (64-bit)',
    'term.title': 'Command Prompt',
    'steps.kicker': 'Four steps',
    'steps.title': 'Install and run YUMI AI',
    'steps.sub': 'Every command runs in the Windows Command Prompt. Click Copy next to a command, paste it into the window and press Enter.',
    'tip.cmd.title': 'How to open Command Prompt',
    'tip.cmd.body': 'Press the Windows key, type <kbd>cmd</kbd> and press Enter. To paste, right-click in the window or press <kbd>Ctrl</kbd>+<kbd>V</kbd>.',
    's1.title': 'Install Node.js 24',
    's1.body': 'YUMI AI needs Node.js 24. Download the installer, double-click it and keep all the default options. Already have Node.js 24? Skip this step.',
    's1.btn': 'Download Node.js 24 (Windows 64-bit, 32 MB)',
    's1.check': 'When it finishes, open a <b>new</b> Command Prompt window and check the version (it should start with v24):',
    's1.sha': 'File check (SHA256):',
    's2.title': 'Install YUMI AI',
    's2.body': 'Copy the command below and run it. In mainland China, choose “Mainland China”: it downloads much faster.',
    's2.tab.cn': 'Mainland China (faster)',
    's2.tab.global': 'Rest of the world',
    's2.note': 'The first install usually takes a few minutes, and can take 30 minutes or more on a slow connection. Keep the window open. When you see “added … packages”, it is done.',
    's2.check': 'Check that it worked (it should show YUMI AI 1.1.0):',
    's3.title': 'Activate YUMI AI',
    's3.body': 'Paste your licence key below and the command is filled in for you. Then copy it and run it.',
    's3.label': 'Your licence key',
    's3.privacy': 'Your key stays on this page. It is not sent anywhere.',
    's3.valid': 'Looks good. Now copy the command below.',
    's3.invalid': 'That does not look like a licence key yet. Keys look like YUMI-XXXXX-XXXXX-XXXXX-XXXXX.',
    's3.result': 'You will see <b>✔ YUMI AI is active</b> when it worked.',
    's4.title': 'Set up and open YUMI AI',
    's4.body1': 'The first time, run the guided setup: choose your AI model provider (for example DeepSeek, Qwen, Kimi, Volcano Engine or Zhipu) and enter its API key.',
    's4.body2': 'Then open the YUMI AI dashboard. If YUMI is not running yet, it offers to start it.',
    's4.done': 'That’s it! Next time, just run <code>yumi dashboard</code>.',
    'cmd.kicker': 'Day to day',
    'cmd.title': 'Command cheat sheet',
    'cmd.sub': 'Click any command to copy it.',
    'cmd.dashboard': 'Open the dashboard',
    'cmd.start': 'Run YUMI in the background',
    'cmd.status': 'Check whether YUMI is running',
    'cmd.stop': 'Stop the background YUMI',
    'cmd.run': 'Run YUMI in this window',
    'cmd.chat': 'Chat right in the terminal',
    'cmd.licence': 'Show this computer’s licence (works offline)',
    'cmd.check': 'Refresh the licence after a renewal',
    'cmd.update': 'Update YUMI AI (or click “Update now” in the dashboard)',
    'cmd.deactivate': 'Free this computer’s seat (before moving to a new PC)',
    'cmd.uninstall': 'Uninstall YUMI AI',
    'cmd.help': 'See all commands',
    'help.kicker': 'Troubleshooting',
    'help.title': 'Something not working?',
    'h1.q': '“\'node\' is not recognized”',
    'h1.a': 'After installing Node.js, open a new Command Prompt window. Still not working? Restart your computer and try again.',
    'h2.q': 'The install is slow or stuck',
    'h2.a': 'Press <kbd>Ctrl</kbd>+<kbd>C</kbd> to stop, then run the command for the other region instead. What was already downloaded is kept.',
    'h7.q': 'The install finished in seconds but there is no yumi command',
    'h7.a': 'You probably got a wrong, tiny package. Run <code>npm uninstall -g yumi-ai</code>, then copy and run the install command above again.',
    'h8.q': 'I have YUMI AI 1.0.0. How do I update?',
    'h8.a': 'Run these three commands in Command Prompt, one after the other (the China mirror in the middle one also works elsewhere; outside China you may leave out the --registry part). Your licence and settings stay; no new activation. From 1.1 on, just click “Update now” in the dashboard.',
    'h3.q': 'PowerShell says “running scripts is disabled”',
    'h3.a': 'That is a default Windows security setting. Run the same commands in Command Prompt (cmd) instead.',
    'h4.q': 'Moving to a new computer',
    'h4.a': 'On the old computer, run <code>yumi licence deactivate --yes</code> to free its seat. Then install and activate on the new one.',
    'h5.q': 'Licence suspended or ended',
    'h5.a': 'YUMI AI stops answering and shows the reason in the dashboard. After renewal, run <code>yumi licence check</code> to start again right away.',
    'h6.q': 'Can I use it without internet?',
    'h6.a': 'YUMI AI checks its licence about once an hour and keeps working offline for a limited time. Talking to an AI model needs a connection to the provider you chose.',
    'sup.title': 'Still stuck? Contact us',
    'sup.body': 'Please include a screenshot of the problem and the output of <code>yumi licence</code> (no need to send your key).',
    'sup.copy': 'Copy email',
    'ui.copy': 'Copy',
    'ui.copied': 'Copied',
    'toast.copied': 'Copied. Paste it into Command Prompt and press Enter.',
    'toast.email': 'Email address copied.',
    'toast.activatePartial': 'Copied “yumi activate”. Paste it, add your licence key after it, then press Enter.',
    'toast.fail': 'Could not copy. Please select the text and copy it by hand.'
  };

  var ZH = {
    's3.valid': '格式正确。现在复制下面的命令。',
    's3.invalid': '这看起来还不是完整的授权码。授权码格式：YUMI-XXXXX-XXXXX-XXXXX-XXXXX。',
    'ui.copied': '已复制',
    'toast.copied': '已复制。粘贴到命令提示符中，然后按回车。',
    'toast.email': '邮箱地址已复制。',
    'toast.activatePartial': '已复制 “yumi activate”。粘贴后，在后面加上你的授权码，再按回车。',
    'toast.fail': '复制失败，请手动选中文字后复制。'
  };

  var KEY_RE = /^YUMI-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/;
  var PLACEHOLDER = 'yumi activate YUMI-XXXXX-XXXXX-XXXXX-XXXXX';
  var lang = 'zh';
  var region = 'cn';

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // Chinese text lives in the HTML; remember it so we can switch back.
  $all('[data-i18n]').forEach(function (el) {
    var k = el.getAttribute('data-i18n');
    if (!(k in ZH)) ZH[k] = el.tagName === 'TITLE' ? el.textContent : el.innerHTML;
  });
  $all('[data-i18n-attr]').forEach(function (el) {
    el.getAttribute('data-i18n-attr').split(';').forEach(function (pair) {
      var p = pair.split(':');
      if (p.length === 2 && !(p[1] in ZH)) ZH[p[1]] = el.getAttribute(p[0]) || '';
    });
  });

  function t(k) { var d = lang === 'en' ? EN : ZH; return (k in d) ? d[k] : (ZH[k] || EN[k] || ''); }

  function pickLang() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q === 'zh' || q === 'en') return q;
    } catch (e) {}
    var saved = load('yumi-lang');
    if (saved === 'zh' || saved === 'en') return saved;
    var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || navigator.userLanguage || ''];
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i] || '').toLowerCase();
      if (l.indexOf('zh') === 0) return 'zh';
      if (l.indexOf('en') === 0) return 'en';
    }
    return 'en';
  }

  function applyLang(next) {
    lang = next;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    $all('[data-i18n]').forEach(function (el) {
      var v = t(el.getAttribute('data-i18n'));
      if (el.tagName === 'TITLE') { document.title = v; } else if (!el.classList.contains('copied')) { el.innerHTML = v; }
    });
    $all('[data-i18n-attr]').forEach(function (el) {
      el.getAttribute('data-i18n-attr').split(';').forEach(function (pair) {
        var p = pair.split(':');
        if (p.length === 2) el.setAttribute(p[0], t(p[1]));
      });
    });
    $all('.lang button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang)); });
    updateKey();
  }

  function applyRegion(next) {
    region = next;
    $all('[role="tab"][data-region]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-region') === region));
      b.tabIndex = b.getAttribute('data-region') === region ? 0 : -1;
    });
    $all('[data-region-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-region-panel') !== region; });
  }

  // Copy helpers
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'sr-copy';
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function flash(btn, isLabelButton) {
    btn.classList.add('copied');
    if (isLabelButton) btn.textContent = t('ui.copied');
    setTimeout(function () {
      btn.classList.remove('copied');
      if (isLabelButton) btn.innerHTML = t(btn.getAttribute('data-i18n') || 'ui.copy');
    }, 1600);
  }

  // Licence key -> activate command
  var keyInput = document.getElementById('licence-key');
  var keyMsg = document.getElementById('key-msg');
  var activateCmd = document.getElementById('activate-cmd');
  function normKey(v) {
    return String(v || '').toUpperCase().replace(/[‐-―−－]/g, '-').replace(/\s+/g, '');
  }
  function currentKey() { return keyInput ? normKey(keyInput.value) : ''; }
  function updateKey() {
    if (!keyInput) return;
    var k = currentKey();
    keyInput.classList.remove('valid', 'invalid');
    keyMsg.classList.remove('ok', 'warn');
    if (!k) {
      activateCmd.textContent = PLACEHOLDER;
      keyMsg.innerHTML = t('s3.privacy');
    } else if (KEY_RE.test(k)) {
      activateCmd.textContent = 'yumi activate ' + k;
      keyInput.classList.add('valid');
      keyMsg.classList.add('ok');
      keyMsg.innerHTML = t('s3.valid');
    } else {
      activateCmd.textContent = PLACEHOLDER;
      keyInput.classList.add('invalid');
      keyMsg.classList.add('warn');
      keyMsg.innerHTML = t('s3.invalid');
    }
  }

  function init() {
    applyRegion(load('yumi-region') || (pickLang() === 'zh' ? 'cn' : 'global'));
    applyLang(pickLang());

    $all('.lang button').forEach(function (b) {
      b.addEventListener('click', function () {
        var l = b.getAttribute('data-lang');
        store('yumi-lang', l);
        applyLang(l);
      });
    });

    var tabs = $all('[role="tab"][data-region]');
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { store('yumi-region', b.getAttribute('data-region')); applyRegion(b.getAttribute('data-region')); });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        n.focus();
        n.click();
      });
    });

    $all('.code .copy').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.parentNode.querySelector('code');
        var text = code ? code.textContent.trim() : '';
        var partial = false;
        if (btn.id === 'activate-copy' && !KEY_RE.test(currentKey())) { text = 'yumi activate '; partial = true; }
        copyText(text).then(function (ok) {
          if (!ok) { toast(t('toast.fail')); return; }
          flash(btn, true);
          toast(t(partial ? 'toast.activatePartial' : 'toast.copied'));
        });
      });
    });

    $all('.cmd[data-cmd]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyText(btn.getAttribute('data-cmd')).then(function (ok) {
          if (!ok) { toast(t('toast.fail')); return; }
          flash(btn, false);
          toast(t('toast.copied'));
        });
      });
    });

    $all('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var el = document.getElementById(btn.getAttribute('data-copy-target'));
        copyText(el ? el.textContent.trim() : '').then(function (ok) {
          if (!ok) { toast(t('toast.fail')); return; }
          flash(btn, true);
          toast(t('toast.email'));
        });
      });
    });

    if (keyInput) {
      keyInput.addEventListener('input', updateKey);
      keyInput.addEventListener('blur', function () {
        var k = currentKey();
        if (k && keyInput.value !== k) keyInput.value = k;
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
