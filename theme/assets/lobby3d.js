/* ArviOffice landing: "Front elevation" engine (window.AOLobby.start(root, apps) / .stop()).
   The hero of #landing is a 3D office building at dusk seen from the street, with a split-flap lobby board beside it.
   Every lit window is one suite (one app). The camera never moves on scroll: the view stays still, and only the
   visitor's own pointing does something. Pointing at a window (or at its board row) lights it with a brass frame,
   dims the other windows, lights the row, its floor label and the status line, and shows a name plate beside the
   building. A click opens the suite card with an Open link through the hub redirect (a.go = /<key>, visits counted).
   apps = [{key, suite, name, kind, line, who, addr, go}] from catalog.py (Pages/Landing). The markup (board, plate,
   card) is the Landing template; this file binds to [data-lb] hooks inside root and fills the board rows.
   three.js r128 (UMD, theme/assets/three.r128.min.js) loads when the landing first opens; drawing pauses while the
   hero is off screen; prefers-reduced-motion: no flaps, no fades, no parallax.
   No flicker: each window has an invisible hit area covering its whole bay (no gaps between windows), and clearing
   the highlight waits a moment, so sliding from one window or row to the next never drops back to "nothing".
   Made from the user's pick of prototypes on 2026-12-19 (Documents/CLAUDE/arvioffice-directions/a1-elevation). */
(function () {
  'use strict';

  const FLOORS = { 1: 'Customers', 2: 'Team', 3: 'Quality', 4: 'Lab' };
  const CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const NAMEW = 13;
  const IDLE_TEXT = 'Point at a window or a name. Click to open its suite.';

  let threeLoading = null, run = null;

  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threeLoading) threeLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('_/theme/three.r128.min.js?v=r128', document.baseURI).href;
      s.onload = () => window.THREE ? res(window.THREE) : rej(new Error('three.js did not load'));
      s.onerror = () => { threeLoading = null; rej(new Error('three.js did not load')); };
      document.head.appendChild(s);
    });
    return threeLoading;
  }

  function makeRun(root, list) {
    const q = s => root.querySelector('[data-lb="' + s + '"]');
    const view = q('view'), rowsEl = q('rows'), plate = q('plate'), panel = q('panel'), status = q('status');
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const off = [];
    const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push([t, type, fn, o]); };
    const timers = [];
    const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
    let alive = true, raf = 0, visible = true, io = null, ro = null, renderer = null, scene = null;

    const apps = list.map(a => Object.assign({}, a, { floor: +String(a.suite)[0], slot: +String(a.suite)[2] - 1 }));
    const bySuite = {};
    apps.forEach(a => { bySuite[a.suite] = a; });

    /* ---------- split-flap board: all suites, top floor first like a real lobby ---------- */
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    rowsEl.innerHTML = [4, 3, 2, 1].filter(f => apps.some(a => a.floor === f)).map(f =>
      '<div class="ao-lb-fh" data-floor="' + f + '">Floor ' + f + ' · ' + FLOORS[f] + '</div>' +
      apps.filter(a => a.floor === f).map(a =>
        '<button class="ao-lb-row" type="button" data-s="' + esc(a.suite) + '" aria-label="Suite ' + esc(a.suite) + ', ' + esc(a.name) + ', ' + esc(a.kind) + '">' +
        '<span class="ao-lb-cells ao-lb-s">' + '<span class="ao-lb-c"></span>'.repeat(3) + '</span>' +
        '<span class="ao-lb-cells">' + '<span class="ao-lb-c"></span>'.repeat(NAMEW) + '</span></button>').join('')).join('');
    apps.forEach(a => { a.row = rowsEl.querySelector('.ao-lb-row[data-s="' + a.suite + '"]'); });
    const fhs = Array.prototype.slice.call(rowsEl.querySelectorAll('.ao-lb-fh'));

    // flip each row into place once; nothing moves after that
    const order = [4, 3, 2, 1].reduce((acc, f) => acc.concat(apps.filter(a => a.floor === f)), []);
    order.forEach((a, i) => {
      const text = (a.suite + a.name.toUpperCase().padEnd(NAMEW).slice(0, NAMEW));
      const cells = a.row.querySelectorAll('.ao-lb-c');
      Array.prototype.forEach.call(cells, (c, j) => {
        const done = () => { c.textContent = text[j]; if (text[j] === ' ' && j >= 3 + a.name.length) c.classList.add('ao-lb-e'); };
        if (reduce) { done(); return; }
        let n = 0; const steps = 3 + (j % 4);
        const tick = () => {
          if (!alive) return;
          n++;
          if (n >= steps) done(); else c.textContent = CH[(Math.random() * CH.length) | 0];
          c.classList.remove('ao-lb-fl'); void c.offsetWidth; c.classList.add('ao-lb-fl');
          if (n < steps) later(tick, 55);
        };
        later(tick, 200 + j * 20 + i * 60);
      });
    });

    /* ---------- one highlight shared by board and building; clearing waits so moving between items never flickers ---------- */
    let hot = null, focused = null, clearT = 0, onHot = () => {};
    function setHot(a) {
      clearTimeout(clearT);
      if (a === hot) return;
      if (hot) hot.row.classList.remove('is-hot');
      hot = a;
      if (hot) hot.row.classList.add('is-hot');
      fhs.forEach(h => h.classList.toggle('is-hot', !!hot && +h.dataset.floor === hot.floor));
      if (hot) {
        status.textContent = '';
        const b = document.createElement('b'); b.textContent = 'Suite ' + hot.suite + ' · ' + hot.name;
        status.append(b, ' ' + hot.kind + '. Click to open.');
      } else status.textContent = IDLE_TEXT;
      onHot(hot);
    }
    function clearHotSoon() { clearTimeout(clearT); clearT = setTimeout(() => setHot(null), 160); }

    apps.forEach(a => {
      on(a.row, 'pointerenter', () => setHot(a));
      on(a.row, 'pointerleave', clearHotSoon);
      on(a.row, 'focus', () => setHot(a));
      on(a.row, 'blur', clearHotSoon);
      on(a.row, 'click', () => openSuite(a));
    });

    /* ---------- suite card ---------- */
    const set = (k, v) => { const el = q(k); if (el) el.textContent = v; };
    function openSuite(a) {
      focused = a;
      set('no', 'Suite ' + a.suite + ' · Floor ' + a.floor + ', ' + FLOORS[a.floor]);
      set('name', a.name);
      set('kind', a.kind);
      set('line', a.line);
      set('who', 'For ' + a.who.charAt(0).toLowerCase() + a.who.slice(1));
      const go = q('go'); go.textContent = 'Open ' + a.addr; go.href = a.go;
      panel.hidden = false;
      requestAnimationFrame(() => panel.classList.add('is-open'));
    }
    function closeSuite() { focused = null; panel.classList.remove('is-open'); panel.hidden = true; }
    on(q('close'), 'click', closeSuite);
    on(window, 'keydown', e => { if (e.key === 'Escape' && focused) closeSuite(); });

    /* ---------- 3D building, fixed camera ---------- */
    loadThree().then(T => {
      if (!alive) return;
      const fonts = document.fonts ? Promise.all([document.fonts.load('30px "Instrument Serif"'), document.fonts.load('700 22px "Public Sans"')]).catch(() => {}) : Promise.resolve();
      Promise.race([fonts, new Promise(r => setTimeout(r, 1500))]).then(() => { if (alive) build(T); });
    }).catch(() => { root.classList.add('ao-lb-nogl'); });

    function build(T) {
      try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); }
      catch (e) { root.classList.add('ao-lb-nogl'); return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = T.sRGBEncoding;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.domElement.className = 'ao-lb-canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      view.appendChild(renderer.domElement);
      root.classList.add('ao-lb-ready');

      scene = new T.Scene();
      scene.fog = new T.Fog(0x16301f, 42, 110);
      const camera = new T.PerspectiveCamera(30, 1, 0.5, 300);
      scene.add(new T.HemisphereLight(0xb9c7a8, 0x2b2417, 0.6));
      const sun = new T.DirectionalLight(0xffc98a, 1.0);
      sun.position.set(-22, 16, 18);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 24, bottom: -6, near: 1, far: 80 });
      scene.add(sun);

      const COLW = 2.8, BW = COLW * 4 + 1.2, BD = 8, LH = 3.8, FH = 3.2;
      const TOP = LH + FH * 4;
      const std = (c, r, m) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0 });
      const stone = std(0xd8cfbd, 0.9), stoneDark = std(0xb9ae98, 0.9), green = std(0x1f4d3a, 0.7);
      const brass = std(0xb08a3e, 0.35, 0.7), frameM = std(0x2f2a22, 0.6);
      const box = (w, h, d, m, x, y, z, shadow) => {
        const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);
        o.position.set(x, y, z); o.castShadow = shadow !== false; o.receiveShadow = true; scene.add(o); return o;
      };

      const ground = new T.Mesh(new T.PlaneGeometry(400, 400), std(0x2c3a2f, 1));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
      box(60, 0.12, 6, std(0x6e6a5c, 1), 0, 0.06, BD / 2 + 3, false);
      box(80, 0.05, 9, std(0x23261f, 1), 0, 0.03, BD / 2 + 10.5, false);

      box(BW, TOP - LH, BD, stone, 0, LH + (TOP - LH) / 2, 0);
      box(BW + 0.6, 0.5, BD + 0.6, stoneDark, 0, LH - 0.05, 0);
      box(BW + 0.8, 0.45, BD + 0.8, brass, 0, TOP + 0.2, 0);
      box(BW - 3, 2.2, BD - 2.5, stone, 0, TOP + 1.5, -0.4);
      box(BW - 2.6, 0.25, BD - 2.1, stoneDark, 0, TOP + 2.7, -0.4);

      box(BW - 1.2, LH - 0.4, BD - 1.2, new T.MeshBasicMaterial({ color: 0xcfae72 }), 0, (LH - 0.4) / 2, 0, false);
      for (let i = 0; i <= 4; i++) box(0.7, LH - 0.3, 0.7, stone, -BW / 2 + 0.35 + i * (BW - 0.7) / 4, (LH - 0.3) / 2, BD / 2 - 0.2);
      box(4.4, 0.18, 1.8, brass, 0, LH - 1.0, BD / 2 + 0.6);
      // the building's name on the rooftop pavilion, where the canopy can't hide it
      const sign = new T.Mesh(new T.PlaneGeometry(6.4, 1.5), new T.MeshBasicMaterial({ map: textTexture(T, 'ArviOffice', 768, 180, '#1f4d3a', '#ecd08e', 120) }));
      sign.position.set(0, TOP + 1.5, -0.4 + (BD - 2.5) / 2 + 0.02); scene.add(sign);

      const IDLE = new T.Color(0xd6cdbb), DIM = new T.Color(0x57534a), LIT = new T.Color(0xffffff);
      const hits = [];
      for (let f = 1; f <= 4; f++) {
        const base = LH + (f - 1) * FH;
        box(BW - 0.5, 0.55, 0.12, green, 0, base + 0.32, BD / 2 + 0.06, false);
        for (let s = 0; s < 4; s++) {
          const x = (s - 1.5) * COLW, y = base + FH * 0.6, w = COLW * 0.82, h = FH * 0.64;
          const app = apps.find(a => a.floor === f && a.slot === s);
          box(w + 0.24, 0.16, 0.34, stoneDark, x, y - h / 2 - 0.06, BD / 2 + 0.12);
          [-1, 1].forEach(k => box(0.09, h, 0.12, frameM, x + k * w / 2, y, BD / 2 + 0.05, false));
          box(w, 0.09, 0.12, frameM, x, y + h / 2, BD / 2 + 0.05, false);
          box(0.05, h, 0.06, frameM, x, y, BD / 2 + 0.06, false);
          const mat = app ? new T.MeshBasicMaterial({ map: roomTexture(T, app), color: IDLE.clone() })
                          : new T.MeshBasicMaterial({ color: 0x1f2925 });
          const win = new T.Mesh(new T.PlaneGeometry(w, h), mat);
          win.position.set(x, y, BD / 2 + 0.02);
          scene.add(win);
          if (app) {
            const ring = new T.Mesh(new T.PlaneGeometry(w + 0.6, h + 0.5), new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0 }));
            ring.position.set(x, y, BD / 2 + 0.012); scene.add(ring);
            // invisible hit area over the whole bay, so there is no gap between neighbouring windows
            const hit = new T.Mesh(new T.PlaneGeometry(COLW, FH), new T.MeshBasicMaterial({ visible: false }));
            hit.position.set(x, base + FH / 2 + 0.15, BD / 2 + 0.2); hit.userData.app = app; scene.add(hit);
            app.mesh = win; app.ring = ring; hits.push(hit);
          }
        }
      }
      const sideOn = new T.MeshBasicMaterial({ color: 0x8c7448 }), sideOff = new T.MeshBasicMaterial({ color: 0x243029 });
      for (let f = 1; f <= 4; f++) for (let s = 0; s < 3; s++) {
        const z = (s - 1) * 2.4, y = LH + (f - 1) * FH + FH * 0.58;
        [-1, 1].forEach(side => {
          const m = new T.Mesh(new T.PlaneGeometry(1.6, FH * 0.56), (f + s + (side > 0 ? 1 : 0)) % 3 ? sideOn : sideOff);
          m.position.set(side * (BW / 2 + 0.02), y, z); m.rotation.y = side * Math.PI / 2; scene.add(m);
        });
      }

      const leaf = std(0x2f5a3c, 1), bark = std(0x4a3a28, 1);
      [-12, -8.5, 8.5, 12].forEach(x => {
        const t = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 2.2, 8), bark);
        t.position.set(x, 1.1, BD / 2 + 3); t.castShadow = true; scene.add(t);
        const c = new T.Mesh(new T.SphereGeometry(1.15, 16, 12), leaf);
        c.position.set(x, 3.0, BD / 2 + 3); c.scale.y = 1.15; c.castShadow = true; scene.add(c);
      });
      const lampM = new T.MeshBasicMaterial({ color: 0xf0d79f });
      [-4.6, 4.6].forEach(x => {
        box(0.1, 3.4, 0.1, frameM, x, 1.7, BD / 2 + 4.8);
        const g = new T.Mesh(new T.SphereGeometry(0.24, 14, 10), lampM);
        g.position.set(x, 3.5, BD / 2 + 4.8); scene.add(g);
      });

      const cityTex = cityTexture(T), cityMats = [];
      [[-26, 14, 10, -6], [-17, 22, 7, -18], [22, 18, 11, -8], [31, 11, 8, 2], [8, 28, 9, -26], [-34, 9, 9, 4], [-6, 24, 8, -30]].forEach(([x, h, w, z]) => {
        const t = cityTex.clone(); t.needsUpdate = true; t.repeat.set(w / 4, h / 4);
        const m = new T.MeshLambertMaterial({ color: 0x1e2b24, emissive: 0xd9a865, emissiveMap: t, emissiveIntensity: 0.3 });
        cityMats.push(m);
        box(w, h, w, m, x, h / 2, z);
      });

      /* fixed camera that frames the whole building; only a few degrees of pointer parallax */
      const center = new T.Vector3(0, (TOP + 2.8) / 2 - 0.6, 0);
      const tanH = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      let W = 1, H = 1, dist = 40, par = 0, parWant = 0;
      function place() {
        const ang = -0.2 + par * 0.05;
        camera.position.set(center.x + Math.sin(ang) * dist, center.y + dist * 0.06, center.z + Math.cos(ang) * dist);
        camera.lookAt(center);
      }
      function resize() {
        W = view.clientWidth || 1; H = view.clientHeight || 1;
        renderer.setSize(W, H, false);
        camera.aspect = W / H; camera.updateProjectionMatrix();
        dist = Math.max(TOP + 2.8 + 9, (BW + 7) / camera.aspect) / (2 * tanH) + BD / 2;
        scene.fog.near = dist + 2; scene.fog.far = dist + 70;   // fog starts behind the building, however far the camera sits
        place();
      }
      ro = new ResizeObserver(resize); ro.observe(view); resize();
      io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); });
      io.observe(view);

      const ray = new T.Raycaster(), ptr = new T.Vector2(), tmp = new T.Vector3();
      function hitAt(e) {
        const r = view.getBoundingClientRect();
        ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ptr, camera);
        const h = ray.intersectObjects(hits)[0];
        return h ? h.object.userData.app : null;
      }
      on(view, 'pointermove', e => {
        if (e.pointerType === 'mouse' && !reduce) parWant = ((e.clientX - view.getBoundingClientRect().left) / W) * 2 - 1;
        const a = hitAt(e);
        view.style.cursor = a ? 'pointer' : '';
        if (a) setHot(a); else if (hot) clearHotSoon();
      });
      on(view, 'pointerleave', () => { parWant = 0; clearHotSoon(); });
      on(view, 'click', e => {
        if (e.target.closest && e.target.closest('[data-lb="panel"]')) return;
        const a = hitAt(e);
        if (a) { setHot(a); openSuite(a); } else if (focused) closeSuite();
      });

      // the plate sits beside the building at the window's height, never over other windows
      let plateFor = null;
      onHot = a => {
        plate.classList.toggle('is-on', !!a);
        if (a && a !== plateFor) {
          plateFor = a;
          plate.textContent = '';
          const b = document.createElement('b'); b.textContent = a.name;
          plate.append(b, 'Suite ' + a.suite + ' · ' + a.kind);
        }
      };
      function paint(snap) {
        const lit = hot || focused;
        apps.forEach(a => {
          if (!a.mesh) return;
          const onIt = a === hot || a === focused;
          const want = onIt ? LIT : (lit ? DIM : IDLE);
          if (snap) a.mesh.material.color.copy(want); else a.mesh.material.color.lerp(want, 0.22);
          const op = onIt ? 1 : 0;
          a.ring.material.opacity = snap ? op : a.ring.material.opacity + (op - a.ring.material.opacity) * 0.25;
        });
        if (plateFor && plate.classList.contains('is-on')) {
          tmp.set(BW / 2 + 0.9, plateFor.mesh.position.y, BD / 2).project(camera);
          let px = (tmp.x + 1) / 2 * W + 14;
          const py = (1 - tmp.y) / 2 * H, pw = plate.offsetWidth;
          const left = px + pw > W - 8;
          if (left) { tmp.set(-BW / 2 - 0.9, plateFor.mesh.position.y, BD / 2).project(camera); px = Math.max((tmp.x + 1) / 2 * W - 14, pw + 8); }
          plate.classList.toggle('is-left', left);
          plate.style.left = px + 'px';
          plate.style.top = py + 'px';
        }
      }

      function loop(t) {
        raf = 0;
        if (!alive || !visible) return;
        if (!reduce) {
          par += (parWant - par) * 0.03;
          place();
          cityMats.forEach((m, i) => { m.emissiveIntensity = 0.28 + Math.sin(t * 0.0003 + i * 1.7) * 0.05; });
        }
        paint(reduce);
        renderer.render(scene, camera);
        raf = requestAnimationFrame(loop);
      }
      raf = requestAnimationFrame(loop);
    }

    return {
      dispose() {
        alive = false;
        cancelAnimationFrame(raf);
        clearTimeout(clearT);
        timers.forEach(clearTimeout);
        off.forEach(([t, type, fn, o]) => t.removeEventListener(type, fn, o));
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        if (scene) scene.traverse(o => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) { if (o.material.map) o.material.map.dispose(); if (o.material.emissiveMap) o.material.emissiveMap.dispose(); o.material.dispose(); }
        });
        if (renderer) { renderer.dispose(); if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement); }
        root.classList.remove('ao-lb-ready', 'ao-lb-nogl');
      }
    };
  }

  /* canvas textures */
  function textTexture(T, text, w, h, bg, fg, size) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = size + 'px "Instrument Serif", Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }
  function roomTexture(T, app) {
    const c = document.createElement('canvas'); c.width = 384; c.height = 256;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#ead2a0'); bg.addColorStop(1, '#b88a4c');
    g.fillStyle = bg; g.fillRect(0, 0, 384, 256);
    const lamp = g.createRadialGradient(250, 40, 4, 250, 40, 150);
    lamp.addColorStop(0, 'rgba(255,250,225,.95)'); lamp.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = lamp; g.fillRect(0, 0, 384, 256);
    g.fillStyle = '#1f4d3a'; g.fillRect(40, 50, 70, 50);
    g.fillStyle = '#e8d4a4'; g.fillRect(48, 58, 54, 34);
    g.fillStyle = '#7b5a2e'; g.fillRect(290, 92, 70, 6);
    g.fillStyle = '#3d2f1f'; [296, 308, 318, 334].forEach((x, i) => g.fillRect(x, 66 + i % 2 * 6, 9, 26 - i % 2 * 6));
    g.fillStyle = '#5b3e22'; g.fillRect(120, 160, 170, 16);
    g.fillStyle = '#26231d'; g.fillRect(180, 118, 64, 40); g.fillRect(208, 156, 8, 6);
    g.fillStyle = '#cfe3d4'; g.fillRect(184, 122, 56, 32);
    g.fillStyle = '#2f5a3c'; g.beginPath(); g.ellipse(48, 150, 24, 30, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(90,70,40,.35)'; for (let y = 0; y < 44; y += 7) g.fillRect(0, y, 384, 3);
    // only the suite number on the glass, large enough to read; the board and the plate give the name
    g.fillStyle = 'rgba(14,24,18,.86)'; g.fillRect(0, 170, 384, 86);
    g.fillStyle = '#ffd98a'; g.font = '700 72px "Public Sans", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText(app.suite, 192, 215);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }
  function cityTexture(T) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 4; y < 64; y += 16) for (let x = 4; x < 64; x += 16) {
      if (rnd() < 0.3) { g.fillStyle = rnd() < 0.5 ? '#b98d55' : '#7d6440'; g.fillRect(x, y, 9, 8); }
    }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  }

  function start(root, apps) { stop(); if (root) run = makeRun(root, apps || []); }
  function stop() { if (run) { run.dispose(); run = null; } }
  window.AOLobby = { start, stop };
})();
