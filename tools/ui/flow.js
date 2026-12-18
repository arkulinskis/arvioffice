/* The main user journey, run inside the real app (Anvil App Server) by tools/ui_test.py through tools/live/drive.mjs.
   Resolves to {ok, log}. Keep log lines ASCII (the Windows console). ADD THE APP'S OWN JOURNEYS HERE as you build
   features: every page reached, every main button pressed, the result checked on screen. */
(async function () {
  const log = [], t0 = Date.now();
  const say = (m) => log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + m);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 20000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const byText = (sel, text) => $$(sel).find((e) => e.textContent.trim().replace(/\s+/g, ' ') === text);
  async function click(sel, text) {
    const el = await until(() => (text ? byText(sel, text) : $(sel)), sel + (text ? ' "' + text + '"' : ''));
    el.scrollIntoView({ block: 'center' });
    el.click();
    return el;
  }
  function type(input, value) {
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async function page(hash, ready, what) {
    if (location.hash !== hash) window.UI_READY = false;  // the old page stays until the router runs
    location.hash = hash;
    await until(() => window.UI_READY && location.hash === hash && ready(), what || hash, 30000);
    await sleep(300);
  }
  const ok = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); say('ok   ' + msg); };

  try {
    // ---- landing (visitors)
    await page('#landing', () => $('.lp-hero'), 'landing');
    await until(() => $$('.ao-row').length === 14, 'fourteen lines on the lobby board');
    ok($$('.ao-row').every((a) => /^\/[a-z]+$/.test(a.getAttribute('href'))), 'landing: every board line links through the hub redirect (/key)');
    ok($('.ao-row[href="/hr"]') && /201/.test($('.ao-row[href="/hr"]').textContent) && /HR Platform/i.test($('.ao-row[href="/hr"]').textContent), 'landing: a board line shows suite and name');
    ok($$('.ao-row.floor-start').length === 4, 'landing: four floors marked on the board');
    ok($$('.ao-own a').length === 7, 'landing: the seven own domains are listed');
    ok($$('.ao-app').length === 14 && /14 apps/.test($('.anvil-role-ao-count').textContent), 'landing: fourteen app cards');
    ok(/fillfox\.arvioffice\.com/.test($('.ao-app[href="/fillfox"]').textContent) && /planplate\.com/.test($('.ao-app[href="/planplate"]').textContent), 'landing: cards show subdomain or own domain');
    await click('.ao-sections button', 'Customers & bookings');
    await until(() => $$('.ao-app').length === 4, 'filtered to four');
    ok(/4 apps/.test($('.anvil-role-ao-count').textContent) && $('.ao-app[href="/goodlandlord"]'), 'landing: the section filter shows the four CRMs');
    await click('.ao-sections button', 'Business tools');
    await until(() => $$('.ao-app').length === 10, 'filtered to ten');
    ok(!$('.ao-app[href="/planplate"]') && $('.ao-app[href="/tickerdesk"]'), 'landing: Business tools shows the ten tools');
    await click('.ao-sections button', 'Everything');
    await until(() => $$('.ao-app').length === 14, 'all again');
    ok(true, 'landing: Everything brings back the full list');
    const res = await fetch('/forms', { redirect: 'manual' });
    ok(res.type === 'opaqueredirect' || res.status === 302, 'redirect: /forms answers with a redirect');
    ok($('.ui-header .ui-btn.primary'), 'landing: Directory button in the header');

    // ---- members-only page sends visitors to sign in, then back
    await page('#profile', () => true);
    await until(() => window.UI_READY && $$('.au-card input').length >= 2, 'redirected to sign in');
    ok(true, 'a members-only page asks visitors to sign in');

    // ---- sign up
    await click('.au-card .ui-seg button', 'Create account');
    await until(() => $$('.au-card input[type=password]').length && $$('.au-card input').filter((i) => i.offsetParent).length >= 3, 'sign-up form');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]').filter((i) => i.offsetParent);
    type(inputs[0], 'Flow Tester'); type(inputs[1], 'flow' + Date.now() + '@example.com'); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]');
    if (tick && !tick.checked) tick.click();
    await click('.anvil-role-btn-block button', 'Create account');
    await until(() => location.hash === '#profile' && window.UI_READY && $('.pf-grid'), 'back on the page they wanted', 40000);
    ok(true, 'sign-up: signed in and sent on to the page they asked for');
    ok($('.anvil-role-avatar button') && /FT/.test($('.anvil-role-avatar button').textContent), 'header: account button with initials');

    // ---- home: the app cards for signed-in people
    await page('#home', () => $$('.ao-app').length === 14, 'home');
    ok($('.ao-app[href="/sheetsmith"]'), 'home: the fourteen apps as links through the redirect');

    // ---- profile: change the name
    await page('#profile', () => $('.pf-grid'), 'profile');
    type($('.pf-grid input'), 'Flow Tester Two');
    await click('.pf-grid .anvil-role-btn-primary button', 'Save');
    await until(() => /Flow Tester Two/.test($('.pf-head').textContent), 'name saved');
    ok(true, 'profile: name saved');

    // ---- light / dark switch in the account menu
    await click('.anvil-role-avatar button');
    await click('.ui-menu .ui-seg button', 'Dark');
    ok(document.documentElement.classList.contains('ui-dark'), 'menu: Dark switches the theme');
    await click('.ui-menu .ui-seg button', 'Auto');

    // ---- sign out
    await click('.ui-menu button', 'Sign out');
    await until(() => location.hash === '#landing' && window.UI_READY && $('.ui-header .ui-btn.primary'), 'signed out');
    ok(true, 'sign out: back to the landing page as a visitor');

    say('PASSED');
    return { ok: true, log: log };
  } catch (e) {
    say(String(e && e.message || e));
    return { ok: false, log: log };
  }
})();
