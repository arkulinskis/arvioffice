/* ArviOffice landing: the building you can walk into (window.AOLobby.start(root, apps) / .stop()).
   Street: a path-traced picture of the building (Blender Cycles) laid over its own depth map, so it has real depth. Pointing
   at a window (or its line on the split-flap board) switches that suite's light on, sends the lift to its floor and shows a
   name plate. A click flies in through the window. Suites: 14 path-traced 360-degree rooms on their depth maps: drag, arrow
   keys or the brass dots to look around, a day/evening switch, a lift panel to every other suite, and the app's Open link
   (a.go = /<key>, the hub redirect, so visits are counted).
   RULE (user, 2026-12-19): nothing moves on scroll; the camera moves only when the visitor points, drags or clicks.
   apps = [{key, suite, name, kind, line, who, addr, go}] from catalog.py (Pages/Landing); markup = the Landing template,
   [data-lb] hooks. Pictures: theme/assets/ao-*.webp, ao-*.png (depth), ao-rooms.json, all made by
   Documents/CLAUDE/blender-studio/arvioffice (README there); a room loads only when someone visits it.
   Without WebGL the poster and the board stay, and a click opens a plain card. prefers-reduced-motion: no flights,
   flaps, doors or parallax. three.js r128 = theme/assets/three.r128.min.js. */
(function () {
  'use strict';

  const V = '1';                                  // bump when the pictures change
  const FLOORS = { 1: 'Customers', 2: 'Team', 3: 'Quality', 4: 'Lab' };
  const CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', NAMEW = 13;
  const IDLE_TEXT = 'Point at a window or a name. Click to step inside.';
  // the building in metres, as in blender-studio/arvioffice/city.py + exterior.py (x right, y away from the street, z up)
  const PITCH = 7, FH = 3.9, LOBBY = 4.7, CAM = [-10, -58, 9.5], AIM = [8.6, 0, 11.6], FOV = 32, CAB_Z = LOBBY + FH + 0.2;

  const url = f => new URL('_/theme/' + f + '?v=' + V, document.baseURI).href;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  function image(src) {
    return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => res(i)); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; });
  }
  /* depth picture: 16-bit inverse depth in red (high) + green (low) */
  function depthOf(img) {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, out = new Float32Array(c.width * c.height);
    for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 65535;
    return { w: c.width, h: c.height, d: out };
  }
  function texture(T, img, mip) {
    const t = new T.Texture(img); t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = !!mip; t.anisotropy = mip ? 4 : 1; t.needsUpdate = true; return t;
  }
  function gridMesh(T, nx, ny, at, mat) {
    const pos = new Float32Array((nx + 1) * (ny + 1) * 3), uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = new Uint32Array(nx * ny * 6); let p = 0, q = 0, k = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; at(u, v, pos, p); p += 3; uv[q++] = u; uv[q++] = 1 - v; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; idx[k++] = a + 1; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(new T.BufferAttribute(idx, 1));
    const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
  }
  function dropMesh(m) { if (!m) return; if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }

  function makeRun(root, list) {
    const q = s => root.querySelector('[data-lb="' + s + '"]');
    const view = q('view'), rowsEl = q('rows'), plate = q('plate'), panel = q('panel'), status = q('status'), poster = q('poster'), room = q('room'), stage = q('stage'), dots = q('dots');
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const off = [], on = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push([t, type, fn, o]); };
    const timers = [], later = (fn, ms) => { const id = setTimeout(() => { if (alive) fn(); }, ms); timers.push(id); return id; };
    const wait = ms => new Promise(r => later(r, ms));
    let alive = true, T = null, street = null, inside = null, day = false;

    const apps = list.map(a => Object.assign({}, a, { floor: +String(a.suite)[0], slot: +String(a.suite)[2] - 1 }));
    const order = [4, 3, 2, 1].reduce((acc, f) => acc.concat(apps.filter(a => a.floor === f)), []);
    const walk = apps.slice().sort((a, b) => a.suite - b.suite);

    /* ---------- split-flap board: all suites, top floor first like a real lobby ---------- */
    rowsEl.innerHTML = [4, 3, 2, 1].filter(f => apps.some(a => a.floor === f)).map(f =>
      '<div class="ao-lb-fh" data-floor="' + f + '">Floor ' + f + ' · ' + FLOORS[f] + '</div>' +
      apps.filter(a => a.floor === f).map(a =>
        '<button class="ao-lb-row" type="button" data-s="' + esc(a.suite) + '" aria-label="Visit suite ' + esc(a.suite) + ', ' + esc(a.name) + ', ' + esc(a.kind) + '">' +
        '<span class="ao-lb-cells ao-lb-s">' + '<span class="ao-lb-c"></span>'.repeat(3) + '</span>' +
        '<span class="ao-lb-cells">' + '<span class="ao-lb-c"></span>'.repeat(NAMEW) + '</span></button>').join('')).join('');
    apps.forEach(a => { a.row = rowsEl.querySelector('.ao-lb-row[data-s="' + a.suite + '"]'); });
    const fhs = Array.from(rowsEl.querySelectorAll('.ao-lb-fh'));
    order.forEach((a, i) => {   // each row flips into place once; nothing moves after that
      const text = (a.suite + a.name.toUpperCase().padEnd(NAMEW).slice(0, NAMEW));
      a.row.querySelectorAll('.ao-lb-c').forEach((c, j) => {
        const done = () => { c.textContent = text[j]; if (text[j] === ' ' && j >= 3 + a.name.length) c.classList.add('ao-lb-e'); };
        if (reduce) { done(); return; }
        let n = 0; const steps = 3 + (j % 4);
        const tick = () => {
          if (++n >= steps) done(); else c.textContent = CH[(Math.random() * CH.length) | 0];
          c.classList.remove('ao-lb-fl'); void c.offsetWidth; c.classList.add('ao-lb-fl');
          if (n < steps) later(tick, 55);
        };
        later(tick, 200 + j * 20 + i * 60);
      });
    });

    /* ---------- one highlight shared by board and building; clearing waits, so moving between items never flickers ---------- */
    let hot = null, clearT = 0;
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
        status.append(b, ' ' + hot.kind + '. Click to step inside.');
        plate.textContent = '';
        const n = document.createElement('b'); n.textContent = hot.name; plate.append(n, 'Suite ' + hot.suite + ' · ' + hot.kind);
      } else status.textContent = IDLE_TEXT;
      plate.classList.toggle('is-on', !!hot);
      if (street) street.wake();
    }
    const clearHotSoon = () => { clearTimeout(clearT); clearT = setTimeout(() => setHot(null), 160); };
    apps.forEach(a => {
      on(a.row, 'pointerenter', () => setHot(a)); on(a.row, 'pointerleave', clearHotSoon);
      on(a.row, 'focus', () => setHot(a)); on(a.row, 'blur', clearHotSoon);
      on(a.row, 'click', () => visit(a));
    });

    /* ---------- plain card, only when 3D is not available ---------- */
    const set = (k, v) => { const el = q(k); if (el) el.textContent = v; };
    const forWho = a => 'For ' + a.who.charAt(0).toLowerCase() + a.who.slice(1);
    function openCard(a) {
      set('no', 'Suite ' + a.suite + ' · Floor ' + a.floor + ', ' + FLOORS[a.floor]); set('name', a.name); set('kind', a.kind); set('line', a.line); set('who', forWho(a));
      const go = q('go'); go.textContent = 'Open ' + a.addr; go.href = a.go;
      panel.hidden = false; requestAnimationFrame(() => panel.classList.add('is-open')); q('close').focus({ preventScroll: true }); cardFor = a;
    }
    let cardFor = null;
    function closeCard() { if (!cardFor) return; panel.classList.remove('is-open'); panel.hidden = true; cardFor.row.focus({ preventScroll: true }); cardFor = null; }
    on(q('close'), 'click', closeCard);

    /* ---------- day / evening, one switch for the street and the rooms ---------- */
    const sw = Array.from(root.querySelectorAll('[data-lb-day]'));
    function setDay(v) {
      day = v; root.classList.toggle('is-day', v);
      sw.forEach(b => { b.setAttribute('aria-pressed', v ? 'true' : 'false'); b.querySelector('span').textContent = v ? 'Evening' : 'Daylight'; });
      if (street) street.day(v); if (inside) inside.day(v);
    }
    sw.forEach(b => on(b, 'click', () => setDay(!day)));

    /* ====================================================== the street ====================================================== */
    function makeStreet(renderer, idle, lit, depth, cabImg) {
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 16 / 9, .5, 900);
      const f = new T.Vector3(AIM[0] - CAM[0], AIM[1] - CAM[1], AIM[2] - CAM[2]).normalize(), r = new T.Vector3().crossVectors(f, new T.Vector3(0, 0, 1)).normalize(), u = new T.Vector3().crossVectors(r, f);
      const toCam = (x, y, z) => { const d = new T.Vector3(x - CAM[0], y - CAM[1], z - CAM[2]); return new T.Vector3(d.dot(r), d.dot(u), -d.dot(f)); };
      const ty = Math.tan(FOV * Math.PI / 360), tx = ty * 16 / 9;
      const win = a => ({ x: (a.slot - 1.5) * PITCH, z: LOBBY + (a.floor - 1) * FH + .3 + 1.7 });
      const mat = new T.ShaderMaterial({
        uniforms: { a: { value: texture(T, idle) }, b: { value: texture(T, lit) }, c: { value: null }, day: { value: 0 }, any: { value: 0 }, w: { value: apps.map(a => { const p = win(a); return new T.Vector3(p.x, p.z, 0); }) },
          R: { value: r }, U: { value: u }, F: { value: f }, O: { value: new T.Vector3(CAM[0], CAM[1], CAM[2]) }, tn: { value: new T.Vector2(tx, ty) } },
        vertexShader: 'varying vec3 q0;void main(){q0=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 q0;uniform sampler2D a,b,c;uniform float day,any;uniform vec3 w[${apps.length}];uniform vec3 R,U,F,O;uniform vec2 tn;
          void main(){vec2 v=q0.xy/(-q0.z)/tn*.5+.5;   // looked up by direction, so edges between near and far stay straight
            vec3 d=F+R*(v.x*2.-1.)*tn.x+U*(v.y*2.-1.)*tn.y;vec3 p=O+d*((-.16-O.y)/d.y);   // the point of the facade behind this pixel
            float m=0.,e=0.;for(int i=0;i<${apps.length};i++){vec2 q=abs(p.xz-w[i].xy);vec2 o=q-vec2(2.8,1.25);float s=max(o.x,o.y);
              m=max(m,w[i].z*(1.-smoothstep(-.02,.5,s)));e=max(e,w[i].z*smoothstep(-.02,.03,s)*(1.-smoothstep(.13,.2,s)));}
            vec3 A=texture2D(a,v).rgb,n=mix(A*(1.-.38*any),texture2D(b,v).rgb*1.08,m),D=texture2D(c,v).rgb;
            vec3 z=mix(n,mix(D*(1.-.3*any),min(D*1.3+.04,1.),m),day);z=mix(z,vec3(1.,.83,.47),e*.95);gl_FragColor=vec4(z,1.);}` });
      const dp = depthOf(depth), inv = (U_, V_) => dp.d[Math.min(dp.h - 1, (V_ * dp.h) | 0) * dp.w + Math.min(dp.w - 1, (U_ * dp.w) | 0)];
      const mesh = gridMesh(T, 320, 180, (U_, V_, P, i) => { const z = 20 / Math.max(inv(U_, V_), 20 / 600); P[i] = (U_ * 2 - 1) * tx * z; P[i + 1] = (1 - V_ * 2) * ty * z; P[i + 2] = -z; }, mat); scene.add(mesh);
      // the lift car: cut from its own render, moves along the shaft
      const cabMat = new T.MeshBasicMaterial({ map: texture(T, cabImg.img), transparent: true, depthTest: false }); const cz = 60.5, B = cabImg.box;
      const cab = new T.Mesh(new T.PlaneGeometry((B[2] - B[0]) * 2 * tx * cz, (B[3] - B[1]) * 2 * ty * cz), cabMat); cab.renderOrder = 2; scene.add(cab);
      const cab0 = new T.Vector3(((B[0] + B[2]) - 1) * tx * cz, (1 - (B[1] + B[3])) * ty * cz, -cz), up = new T.Vector3(r.z, u.z, -f.z);
      let cabAt = -CAB_Z + .1, par = 0, parWant = 0, dayWant = 0, raf = 0, visible = true, W = 1, H = 1, base = { x: 0, y: 0, w: 1, h: 1 }, fly = null, last = 0, still = 0, dayAsked = false;

      function resize() {
        W = view.clientWidth || 1; H = view.clientHeight || 1; renderer.setSize(W, H, false);
        const v = view.getBoundingClientRect(), p = poster.getBoundingClientRect(), m = .012;    // the poster's CSS decides the framing; the canvas matches it
        base = { x: (v.left - p.left) / p.width, y: (v.top - p.top) / p.height, w: v.width / p.width, h: v.height / p.height };
        base.x = base.x * (1 - 2 * m) + m; base.y = base.y * (1 - 2 * m) + m; base.w *= 1 - 2 * m; base.h *= 1 - 2 * m; wake();
      }
      const tmp = new T.Vector3(), ray = new T.Raycaster();
      function frame(rect) { camera.setViewOffset(1600, 900, rect.x * 1600, rect.y * 900, rect.w * 1600, rect.h * 900); }
      function rectFor(a) {   // the crop that fills the view with one window
        const p = win(a), c = toCam(p.x, -.16, p.z), s = 5.6 / (2 * tx * -c.z), k = base.h / base.w, w = Math.min(s, s * .46 * 16 / 9 / k) * .8;
        return { x: (c.x / (tx * -c.z) + 1) / 2 - w / 2, y: (1 - c.y / (ty * -c.z)) / 2 - w * k / 2, w, h: w * k };
      }
      function draw(t) {
        raf = 0; if (!alive || !visible || inside && inside.open && !fly) return;
        const dt = Math.min(50, t - last || 16); last = t; let moving = false;
        const go = (v, to, k) => { if (Math.abs(to - v) < .002) return to; moving = true; return reduce ? to : v + (to - v) * (1 - Math.pow(1 - k, dt / 16.7)); };
        const un = mat.uniforms, lk = fly ? fly.a : hot;
        apps.forEach((a, i) => { un.w.value[i].z = go(un.w.value[i].z, a === lk ? 1 : 0, .16); });
        un.any.value = go(un.any.value, lk ? 1 : 0, .1); un.day.value = go(un.day.value, dayWant, .06); par = go(par, reduce ? 0 : parWant, .05);
        cabAt = go(cabAt, lk ? (lk.floor - 2) * FH : cabAt, .045); cab.position.copy(cab0).addScaledVector(up, cabAt);
        const c = 1 - un.day.value * .12; cabMat.color.setRGB(c, c, c);
        let push = 0;
        if (fly) {
          const k = clamp((t - (fly.t0 = fly.t0 || t)) / 1050, 0, 1), e = ease(k), to = rectFor(fly.a), s = Math.pow(to.w / base.w, e), g = (1 - s) / (1 - to.w / base.w), w = base.w * s;
          frame({ x: base.x + (to.x - base.x) * g, y: base.y + (to.y - base.y) * g, w, h: base.h * s }); push = e; moving = true;
          if (k >= .72 && fly.near) { fly.near(); fly.near = null; } if (k >= 1) { const d = fly.done; fly = null; d && d(); }
        } else frame(base);
        camera.position.set(par * 1.5 * (1 - push), 0, 0); camera.rotation.set(0, par * 1.5 * (1 - push) / 60, 0); camera.updateMatrixWorld();
        renderer.render(scene, camera);
        if (hot && !fly) {   // the plate sits under its window, or over it when there is no room
          const p = win(hot); tmp.copy(toCam(p.x, -.16, p.z - 2.55)).project(camera); const half = plate.offsetWidth / 2 + 8;
          plate.style.left = clamp((tmp.x + 1) / 2 * W, half, W - half) + 'px'; plate.style.top = (1 - tmp.y) / 2 * H + 'px';
        }
        still = moving ? 0 : still + 1; if (still < 3) raf = requestAnimationFrame(draw);     // sleeps when nothing changes
      }
      function wake() { still = 0; if (!raf && alive) raf = requestAnimationFrame(draw); }
      function hitAt(e) {   // which bay of the facade is under the pointer
        const b = view.getBoundingClientRect(); ray.setFromCamera({ x: ((e.clientX - b.left) / b.width) * 2 - 1, y: -((e.clientY - b.top) / b.height) * 2 + 1 }, camera);
        const o = ray.ray.origin, d = ray.ray.direction, w = (v, s) => r.clone().multiplyScalar(v.x).addScaledVector(u, v.y).addScaledVector(f, -v.z).add(s);
        const O = w(o, new T.Vector3(CAM[0], CAM[1], CAM[2])), D = w(d, new T.Vector3()), p = O.addScaledVector(D, (-.16 - O.y) / D.y);
        const s = Math.floor(p.x / PITCH + 2), fl = Math.floor((p.z - LOBBY + .75) / FH) + 1; return apps.find(a => a.slot === s && a.floor === fl) || null;
      }
      on(view, 'pointermove', e => { if (fly) return; if (e.pointerType === 'mouse') { const b = root.getBoundingClientRect(); parWant = ((e.clientX - b.left) / b.width) * 2 - 1; } const a = hitAt(e); view.style.cursor = a ? 'pointer' : ''; if (a) setHot(a); else if (hot) clearHotSoon(); wake(); });
      on(view, 'pointerleave', () => { parWant = 0; clearHotSoon(); wake(); });
      on(view, 'click', e => { if (e.target.closest('button,a,[data-lb="panel"]')) return; const a = hitAt(e); if (a) { setHot(a); visit(a); } });
      const ro = new ResizeObserver(resize); ro.observe(view); resize();
      const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) wake(); }); io.observe(view);
      return {
        wake, day(v) {
          const swap = () => { dayWant = v ? 1 : 0; wake(); };
          if (!v || mat.uniforms.c.value) return swap(); if (dayAsked) return; dayAsked = true;
          image(url('ao-street-day.webp')).then(i => { if (!alive) return; mat.uniforms.c.value = texture(T, i); dayWant = day ? 1 : 0; wake(); }, () => { dayAsked = false; });
        },
        fly(a) { return new Promise(res => { if (reduce) return res(); fly = { a, near: res }; root.classList.add('is-flying'); wake(); }); },
        dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); ['a', 'b', 'c'].forEach(k => mat.uniforms[k].value && mat.uniforms[k].value.dispose()); cabMat.map.dispose(); dropMesh(mesh); dropMesh(cab); renderer.dispose(); renderer.domElement.remove(); }
      };
    }

    /* ====================================================== the rooms ====================================================== */
    let notes = null, roomFor = null, pushed = false, busy = false;
    const small = Math.min(screen.width, screen.height) < 760;
    function makeInside() {
      const canvas = document.createElement('canvas'); canvas.className = 'ao-rm-canvas'; canvas.setAttribute('aria-hidden', 'true'); room.prepend(canvas);
      const renderer = new T.WebGLRenderer({ canvas, antialias: true }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(72, 1, .02, 200); camera.rotation.order = 'YXZ';
      let mesh = null, pics = {}, suite = '', yaw = 0, pitch = 0, fov = 72, wy = 0, wp = 0, wf = 72, dayWant = 0, dayNow = 0, raf = 0, last = 0, still = 0, W = 1, H = 1, px = 0, py = 0, wx = 0, wz = 0, drag = null, marks = [], self;
      const wide = () => W / H < 1 ? 84 : 72;
      function size() { W = room.clientWidth || 1; H = room.clientHeight || 1; renderer.setSize(W, H, false); camera.aspect = W / H; wake(); }
      const v = new T.Vector3();
      function draw(t) {
        raf = 0; if (!alive || !self.open) return; const dt = Math.min(50, t - last || 16); last = t; let moving = false;
        const go = (a, b, k) => { if (Math.abs(b - a) < .0004) return b; moving = true; return reduce ? b : a + (b - a) * (1 - Math.pow(1 - k, dt / 16.7)); };
        yaw = go(yaw, wy, drag ? .5 : .09); pitch = go(pitch, wp, drag ? .5 : .09); fov = go(fov, wf, .08); px = go(px, reduce ? 0 : wx, .05); py = go(py, reduce ? 0 : wz, .05); dayNow = go(dayNow, dayWant, .05);
        camera.rotation.set(pitch, yaw, 0); camera.position.set(Math.cos(yaw) * px * .1, py * .05, -Math.sin(yaw) * px * .1); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        if (mesh) mesh.material.uniforms.day.value = dayNow; renderer.render(scene, camera);
        marks.forEach(m => { v.copy(m.p).project(camera); const on = v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02; m.el.classList.toggle('is-off', !on); if (on) m.el.style.transform = 'translate(' + ((v.x + 1) / 2 * W).toFixed(1) + 'px,' + ((1 - v.y) / 2 * H).toFixed(1) + 'px)'; });
        still = moving || drag ? 0 : still + 1; if (still < 3) raf = requestAnimationFrame(draw);
      }
      function wake() { still = 0; if (!raf && alive) raf = requestAnimationFrame(draw); }
      const near = (a, b) => b + Math.round((a - b) / (2 * Math.PI)) * 2 * Math.PI;
      function look(p, zoom) { wy = near(Math.atan2(-p.x, -p.z), 0); wy = wy + Math.round((yaw - wy) / (2 * Math.PI)) * 2 * Math.PI; wp = clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -1.2, 1.2); wf = zoom || wf; wake(); }
      function turn(dy, dp) { wy += dy; wp = clamp(wp + dp, -1.25, 1.25); wake(); }
      const pano = (s, w) => image(url('ao-' + s + '-' + w + (small ? '-s' : '') + '.webp'));
      async function load(a) {
        const s = a.suite, [img, dep] = await Promise.all([pano(s, day ? 'day' : 'night'), image(url('ao-' + s + '-depth.png'))]); if (!alive) return;
        Object.values(pics).forEach(t => t.dispose()); dropMesh(mesh); suite = s; pics = {}; const k = day ? 'day' : 'night'; pics[k] = texture(T, img, true);
        const dp = depthOf(dep), mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { a: { value: pics.night || pics[k] }, b: { value: pics.day || pics[k] }, day: { value: day ? 1 : 0 } },
          extensions: { derivatives: true, shaderTextureLOD: true },
          vertexShader: 'varying vec3 q;void main(){q=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: `varying vec3 q;uniform sampler2D a,b;uniform float day;void main(){vec3 d=normalize(q);
            vec2 v=vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),x=dFdx(v),y=dFdy(v);x.x-=floor(x.x+.5);y.x-=floor(y.x+.5);   // no line where the panorama closes
            gl_FragColor=vec4(mix(texture2DGradEXT(a,v,x,y).rgb,texture2DGradEXT(b,v,x,y).rgb,day),1.);}` });
        mesh = gridMesh(T, 384, 192, (U, V_, P, i) => { const az = (U - .5) * 2 * Math.PI, el = Math.PI / 2 - V_ * Math.PI, d = .3 / Math.max(dp.d[Math.min(dp.h - 1, (V_ * dp.h) | 0) * dp.w + ((U * dp.w) | 0) % dp.w], .3 / 60); P[i] = Math.sin(az) * Math.cos(el) * d; P[i + 1] = Math.sin(el) * d; P[i + 2] = -Math.cos(az) * Math.cos(el) * d; }, mat);
        scene.add(mesh); dayNow = dayWant = day ? 1 : 0;
        const n = notes[s]; dots.textContent = '';
        const sc = n.screen.reduce((m, c) => m.add(new T.Vector3(c[0], c[1], c[2])), new T.Vector3()).multiplyScalar(.25);
        marks = n.spots.map(o => ({ t: o.t, b: o.b, p: new T.Vector3(o.p[0], o.p[1], o.p[2]) })).concat([{ t: 'Wall screen', b: a.name + ' itself, as it looks on screen.', p: sc, shot: true }]);
        marks.forEach(m => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ao-rm-dot' + (m.shot ? ' is-shot' : ''); b.innerHTML = '<i aria-hidden="true"></i><span>' + esc(m.t) + '</span>'; dots.appendChild(b); m.el = b; b.onclick = () => show(m); b.onfocus = () => { if (b.matches(':focus-visible')) look(m.p); }; });
        yaw = wy = 0; pitch = wp = -.06; fov = reduce ? wide() : wide() - 24; wf = wide(); hide(true); size();
      }
      const note = q('note'), shot = q('shot');
      function show(m) {
        marks.forEach(x => x.el.classList.toggle('is-on', x === m)); m.el.classList.add('is-seen'); look(m.p, wide() - (m.shot ? 24 : 20)); if (W > 820) wy -= camera.fov * Math.PI / 180 * W / H * .12;   // keep the object clear of the note
        set('note-t', m.t); set('note-b', m.b); shot.hidden = !m.shot; if (m.shot) { shot.src = url('ao-' + suite + '-screen.webp'); shot.alt = roomFor.name + ' on screen'; }
        note.classList.toggle('has-shot', !!m.shot); note.hidden = false; room.classList.add('has-note');
      }
      function hide(quiet) { if (note.hidden && !quiet) return false; const had = marks.find(x => x.el.classList.contains('is-on')); note.hidden = true; room.classList.remove('has-note'); marks.forEach(x => x.el.classList.remove('is-on')); wf = wide(); if (!quiet && had) had.el.focus({ preventScroll: true }); wake(); return true; }
      on(canvas, 'pointerdown', e => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId, d: 0 }; canvas.setPointerCapture(e.pointerId); room.classList.add('is-drag'); });
      on(canvas, 'pointermove', e => {
        if (drag && e.pointerId === drag.id) { const k = camera.fov * Math.PI / 180 / H, dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.d += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; turn(dx * k, dy * k); room.classList.add('was-dragged'); }
        else if (e.pointerType === 'mouse') { wx = e.clientX / W * 2 - 1; wz = 1 - e.clientY / H * 2; wake(); }
      });
      const up = () => { if (drag && drag.d < 6) hide(); drag = null; room.classList.remove('is-drag'); }; on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up);
      on(canvas, 'wheel', e => { e.preventDefault(); wf = clamp(wf + e.deltaY * .03, 34, 88); wake(); }, { passive: false });
      on(q('note-x'), 'click', () => hide());
      const ro = new ResizeObserver(size); ro.observe(room);
      self = { open: false, load, wake, turn, hide,
        day(d) { if (!self.open) return; const k = d ? 'day' : 'night', s = suite, swap = () => { if (s !== suite || !mesh) return; mesh.material.uniforms.a.value = pics.night || pics.day; mesh.material.uniforms.b.value = pics.day || pics.night; dayWant = d ? 1 : 0; wake(); }; if (pics[k]) return swap(); pano(s, k).then(i => { if (!alive || s !== suite) return; pics[k] = texture(T, i, true); if (day === d) swap(); }, () => {}); },
        dispose() { cancelAnimationFrame(raf); ro.disconnect(); Object.values(pics).forEach(t => t.dispose()); dropMesh(mesh); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); dots.textContent = ''; } };
      return self;
    }

    const lift = q('lift');
    lift.innerHTML = order.map((a, i) => (!i || order[i - 1].floor !== a.floor ? (i ? '</div>' : '') + '<div class="ao-rm-fl" role="group" aria-label="Floor ' + a.floor + ', ' + FLOORS[a.floor] + '">' : '') + '<button type="button" data-s="' + esc(a.suite) + '" title="' + esc(a.name) + '" aria-label="Suite ' + esc(a.suite) + ', ' + esc(a.name) + '">' + esc(a.suite) + '</button>').join('') + '</div>';
    lift.querySelectorAll('button').forEach(b => on(b, 'click', () => { const a = apps.find(x => x.suite === b.dataset.s); if (a !== roomFor) visit(a); }));
    const step = d => visit(walk[(walk.indexOf(roomFor) + d + walk.length) % walk.length]);
    on(q('prev'), 'click', () => step(-1)); on(q('next'), 'click', () => step(1)); on(q('leave'), 'click', leave);

    function label(a) {
      set('rm-no', 'Suite ' + a.suite + ' · Floor ' + a.floor + ', ' + FLOORS[a.floor]); set('rm-name', a.name); set('rm-kind', a.kind); set('rm-line', a.line); set('rm-who', forWho(a)); set('door-no', a.suite);
      const go = q('rm-go'); go.textContent = 'Open ' + a.name; go.href = a.go; set('rm-addr', a.addr);
      lift.querySelectorAll('button').forEach(b => { if (b.dataset.s === a.suite) { b.setAttribute('aria-current', 'true'); requestAnimationFrame(() => { lift.scrollLeft = b.offsetLeft - lift.clientWidth / 2; }); } else b.removeAttribute('aria-current'); });
      const i = walk.indexOf(a), n = k => walk[(i + k + walk.length) % walk.length]; q('prev').setAttribute('aria-label', 'Previous suite: ' + n(-1).name); q('next').setAttribute('aria-label', 'Next suite: ' + n(1).name);
    }
    async function visit(a) {
      if (!street) return openCard(a);          // no WebGL (or still loading): the plain card
      if (busy) return; busy = true;
      try {
        const first = !roomFor; if (!inside) inside = makeInside();
        if (!notes) notes = await fetch(url('ao-rooms.json')).then(r => { if (!r.ok) throw new Error('rooms ' + r.status); return r.json(); });
        const flight = first ? street.fly(a) : null;
        if (!first) { room.classList.add('is-shut'); await wait(reduce ? 0 : 430); }
        let ready = false; roomFor = a; const got = inside.load(a).then(() => { ready = true; });
        got.catch(() => {});
        if (first) {
          await flight; label(a); if (!ready) room.classList.add('is-shut'); room.hidden = false; void room.offsetWidth; room.classList.add('is-in'); inside.open = true;
          document.documentElement.classList.add('ao-visiting'); root.classList.remove('is-flying'); if (!pushed) { history.pushState({ aoSuite: 1 }, '', location.href); pushed = true; }
          q('leave').focus({ preventScroll: true });
        } else label(a);
        await got; if (!alive || !roomFor) return; inside.wake(); await wait(60); room.classList.remove('is-shut'); setHot(null);
      } catch (e) {     // a picture did not arrive: say so by showing the plain card, never an empty room
        if (alive) { shut(); openCard(a); }
      } finally { busy = false; }
    }
    function shut() {
      root.classList.remove('is-flying');
      room.classList.remove('is-in', 'is-shut', 'has-note', 'was-dragged'); room.hidden = true; if (inside) inside.open = false; document.documentElement.classList.remove('ao-visiting');
      const a = roomFor; roomFor = null; if (street) street.wake(); if (a) { a.row.focus({ preventScroll: true }); }
      if (pushed) { pushed = false; if (history.state && history.state.aoSuite) history.back(); }
    }
    function leave() { if (roomFor) shut(); }
    on(window, 'popstate', () => { if (roomFor) { pushed = false; shut(); } });     // the browser's Back leaves the room, not the site
    on(window, 'keydown', e => {
      if (e.key === 'Escape') { if (cardFor) return closeCard(); if (roomFor && !(inside && inside.hide())) leave(); return; }
      if (!roomFor) return;
      const k = { ArrowLeft: [.3, 0], ArrowRight: [-.3, 0], ArrowUp: [0, .18], ArrowDown: [0, -.18] }[e.key];
      if (k) { e.preventDefault(); inside.turn(k[0], k[1]); return; }
      if (e.key === 'Tab') {     // keep the keyboard inside the room
        const f = Array.from(room.querySelectorAll('button,a[href]')).filter(x => x.offsetParent || x.classList.contains('ao-rm-dot')), i = f.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      }
    });

    /* ---------- start: poster first, then the living picture on top ---------- */
    loadThree().then(async t => {
      T = t; let renderer;
      try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (e) { root.classList.add('ao-lb-nogl'); return; }
      const [idle, lit, dep, cab, box] = await Promise.all([image(url(small ? 'ao-street-s.webp' : 'ao-street.webp')), image(url(small ? 'ao-street-lit-s.webp' : 'ao-street-lit.webp')), image(url('ao-street-depth.png')), image(url('ao-cab.webp')), fetch(url('ao-rooms.json')).then(r => r.json())]);
      if (!alive) { renderer.dispose(); return; }
      notes = box; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.domElement.className = 'ao-lb-canvas'; renderer.domElement.setAttribute('aria-hidden', 'true'); view.insertBefore(renderer.domElement, plate);
      street = makeStreet(renderer, idle, lit, dep, { img: cab, box: box.cab }); if (day) street.day(true);
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ao-lb-ready')));
    }).catch(() => { root.classList.add('ao-lb-nogl'); });

    return {
      dispose() {
        pushed = false; if (roomFor) { room.hidden = true; document.documentElement.classList.remove('ao-visiting'); roomFor = null; }
        alive = false; clearTimeout(clearT); timers.forEach(clearTimeout); off.forEach(([t, type, fn, o]) => t.removeEventListener(type, fn, o));
        if (street) street.dispose(); if (inside) inside.dispose(); root.classList.remove('ao-lb-ready', 'ao-lb-nogl', 'is-flying', 'is-day');
      }
    };
  }

  function start(root, apps) { stop(); if (root) run = makeRun(root, apps || []); }
  function stop() { if (run) { run.dispose(); run = null; } }
  window.AOLobby = { start, stop };
})();
