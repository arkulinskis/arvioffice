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
    await page('#landing', () => $('.ao-lobby'), 'landing');
    await until(() => $$('.ao-lb-row').length === 14, 'fourteen lines on the lobby board');
    await until(() => $('.ao-lobby.ao-lb-ready canvas') || $('.ao-lobby.ao-lb-nogl'), 'the 3D street (or its no-WebGL fallback)', 60000);
    ok($$('.ao-lb-fh').length === 4, 'landing: four floors marked on the board');
    { const im = $('.ao-lb-poster'); ok(im.complete && im.naturalWidth > 1000 && im.alt, 'landing: the building picture is loaded and described'); }
    const hrRow = $('.ao-lb-row[data-s="201"]');
    ok(hrRow && /HR Platform/.test(hrRow.getAttribute('aria-label')), 'landing: a board line names suite and app');
    hrRow.dispatchEvent(new PointerEvent('pointerenter'));
    await until(() => hrRow.classList.contains('is-hot') && /HR Platform/.test($('[data-lb="status"]').textContent), 'landing: pointing at a row lights it and the status line');
    const readable = (sel, what) => { const st = getComputedStyle($(sel)); ok(st.color !== st.backgroundColor, what); };
    hrRow.click();
    if ($('.ao-lobby.ao-lb-nogl')) {
      await until(() => !$('[data-lb="panel"]').hidden && $('[data-lb="go"]').getAttribute('href') === '/hr', 'landing: without 3D a click opens the plain card');
      readable('[data-lb="go"]', 'landing: the Open button text is readable');
      $('[data-lb="close"]').click();
      ok($('[data-lb="panel"]').hidden, 'landing: Close shuts the card');
    } else {
      const inRoom = (n) => { const r = $('.ao-room'); return !r.hidden && !r.classList.contains('is-shut') && $('[data-lb="rm-name"]').textContent === n && $$('.ao-rm-dot').length === 4; };
      await until(() => inRoom('HR Platform'), 'the HR suite opens', 60000);
      ok(location.hash === '#room/hr-platform' && /HR Platform room/.test(document.title), 'suite: the room has its own address');
      ok($('[data-lb="rm-go"]').getAttribute('href') === '/hr', 'suite: Open goes through the hub redirect');
      readable('[data-lb="rm-go"]', 'suite: the Open button text is readable');
      ok($('.ao-rm-lift [aria-current]').textContent === '201' && $$('.ao-rm-lift button').length === 14, 'suite: the lift panel lists fourteen suites and marks this one');
      ok($$('.ao-rm-steps button').length === 3 && /careers page/.test($('.ao-rm-steps').textContent), 'suite: three captions say what the app does');
      await until(() => !$('[data-lb="play"]').hidden, 'suite: the story loop is loaded', 30000);
      $$('.ao-rm-steps button')[2].click();
      await until(() => $$('.ao-rm-steps button')[2].hasAttribute('aria-current') && parseFloat($$('.ao-rm-steps button')[2].style.getPropertyValue('--p')) > 0, 'suite: a caption plays its part of the story');
      $('[data-lb="play"]').click();
      ok($('[data-lb="play"]').textContent === 'Play', 'suite: Pause stops the story');
      const ask = $('[data-lb="ask"]'), told = $('[data-lb="say"]');
      ok(ask.textContent.trim() === 'Let Ava explain', 'suite: the host offers to explain');
      ask.click();
      await until(() => !told.hidden && told.textContent.includes('HR Platform'), 'suite: the host introduces the app, with subtitles', 30000);
      if (ask.textContent.trim() === 'Stop Ava') {   // a test browser may refuse sound: then the whole text is shown instead
        await until(() => told.textContent.includes('careers page') && $$('.ao-rm-steps button')[0].hasAttribute('aria-current'), 'suite: the story follows the host', 15000);
        ask.click();
        ok(told.hidden && ask.textContent.trim() === 'Let Ava explain', 'suite: Stop sends the host away');
      } else say('note the browser refused sound; the words were shown');
      byText('.ao-rm-dot', 'Org chart').click();
      await until(() => !$('[data-lb="note"]').hidden && /reports to whom/.test($('[data-lb="note-b"]').textContent), 'suite: a dot opens its note');
      byText('.ao-rm-dot', 'Wall screen').click();
      await until(() => !$('[data-lb="shot"]').hidden && $('[data-lb="shot"]').naturalWidth > 300, 'suite: the wall screen shows the app');
      $('.ao-rm-lift button[data-s="104"]').click();
      await until(() => inRoom('Good Landlord'), 'the lift goes to suite 104', 60000);
      ok($('[data-lb="note"]').hidden, 'suite: the note closes when the lift leaves');
      ok(location.hash === '#room/good-landlord', 'suite: the address follows the lift');
      $('.ao-room [data-lb-day]').click();
      await until(() => $('.ao-lobby.is-day') && $('.ao-room [data-lb-day]').getAttribute('aria-pressed') === 'true', 'suite: Daylight switches on');
      $('.ao-room [data-lb-day]').click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await until(() => $('.ao-room').hidden && location.hash === '#landing' && document.activeElement === $('.ao-lb-row[data-s="104"]'), 'suite: Escape goes back to the street and to the board line');
      ok(!document.documentElement.classList.contains('ao-visiting'), 'suite: the page scrolls again after leaving');
      const street = $('.ao-lobby'); location.hash = '#room/101';
      await until(() => inRoom('PlanPlate'), 'suite: a room link opens its room', 60000);
      history.back();
      await until(() => $('.ao-room').hidden && location.hash === '#landing' && $('.ao-lobby') === street, 'suite: Back returns to the same street');
    }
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
