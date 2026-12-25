/* ArviOffice landing: the building you can walk into (window.AOLobby.start(root, apps) / .stop()).
   Street: a path-traced picture of the building (Blender Cycles) laid over its own depth map, so it has real depth. Pointing
   at a window (or its line on the split-flap board) switches that suite's light on, sends the lift to its floor and shows a
   name plate. A click flies in through the window. Suites: 14 path-traced 360-degree rooms on their depth maps: drag, arrow
   keys or the brass dots to look around, a day/evening switch, a lift panel to every other suite, and the app's Open link
   (a.go = /<key>, the hub redirect, so visits are counted).
   Every room acts out what its app does (user, 2026-12-24): a 12-second loop in three beats beside three captions that light up
   with it (steps in ao-rooms.json). A caption replays its beat; Pause stops everything. The room is a sharp Cycles still without
   its moving objects; those are real geometry drawn here (ao-<suite>-live.bin: one mesh, one matrix per moving group), lit by a
   light probe taken in the room, with Blender's own film look (ao-lut.png), hidden behind the still by its depth (-z.webp) and
   casting soft shadows on it (user: "haziness looks really bad, sharpness is much better": no video in the rooms but the host).
   Every room has a host (user, 2026-12-24): an Actor Troop character who walks the visitor through it, with voice and subtitles,
   when the button is pressed (ao-host-<suite>.mp4: picture left, cut-out right; lines with their times in ao-rooms.json). Lines
   2 to 4 are the three beats: the story jumps to the beat and plays at the speed of the sentence.
   RULE (user, 2026-12-19): nothing moves on scroll; the camera moves only when the visitor points, drags or clicks.
   apps = [{key, suite, name, kind, line, who, addr, go}] from catalog.py (Pages/Landing); markup = the Landing template,
   [data-lb] hooks. Pictures: theme/assets/ao-*.webp, ao-*.png (depth), ao-rooms.json, all made by
   Documents/CLAUDE/blender-studio/arvioffice (README there); a room loads only when someone visits it.
   Without WebGL the poster and the board stay, and a click opens a plain card. prefers-reduced-motion: no flights,
   flaps, doors or parallax, and a room's story plays only when a caption is pressed. three.js r128 = theme/assets/three.r128.min.js. */
(function () {
  'use strict';

  const EXPO = { night: Math.pow(2, .6), day: Math.pow(2, .9) };   // the film exposure of the renders (live.py)
  const V = '3';                                  // bump when the pictures change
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

  /* ---------- live objects ---------- */
  async function unpack(res) {   // see pack_live.py
    if (!res.ok) throw new Error('live ' + res.status); if (!window.DecompressionStream) throw new Error('no gzip');
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    let o = 4 + n; const get = (C, k) => { const a = new C(buf, o, k); o += k * C.BYTES_PER_ELEMENT; return a; }, sum = a => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; };
    h.index = new Uint32Array(sum(get(Int32Array, h.t)).buffer.slice(4 + n, 4 + n + h.t * 4)); h.base = get(Float32Array, h.g * 13);
    const xyz = [0, 1, 2].map(() => sum(get(Uint16Array, h.v))); h.pos = new Float32Array(h.v * 3); for (let i = 0; i < h.v; i++) for (let c = 0; c < 3; c++) h.pos[i * 3 + c] = xyz[c][i] / 65535 * h.sz[c] + h.mn[c];
    h.grp = get(Uint16Array, h.v); h.move = h.ch.map(() => sum(get(Uint16Array, h.n)));
    const mix = (C) => { const p = [0, 1, 2, 3].map(() => get(C, h.v)), a = new C(h.v * 4); for (let i = 0; i < h.v; i++) for (let c = 0; c < 4; c++) a[i * 4 + c] = p[c][i]; return a; }; h.nrm = mix(Int8Array); h.col = mix(Uint8Array); return h;
  }
  function pixels(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }
  function makeLight(T, renderer, img) {   // the room's light, as three.js wants it
    const p = pixels(img), w = img.width, h = img.height / 2, f = new Float32Array(w * h * 4), mean = [0, 0, 0]; let all = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, j = (y * w + x) * 4, e = Math.pow(2, p[i + w * h * 4] - 128) / 255; const k = Math.cos(((y + .5) / h - .5) * Math.PI); all += k; for (let c = 0; c < 3; c++) { f[j + c] = p[i + c] * e; mean[c] += Math.min(f[j + c], 40) * k; } f[j + 3] = 1; }
    const t = new T.DataTexture(f, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true;
    const g = new T.PMREMGenerator(renderer), rt = g.fromEquirectangular(t); t.dispose(); g.dispose(); rt.mean = mean.map(x => x / all); return rt;
  }
  const FRONT = [1 / 3, .25, 1 / 3, .5];   // the sharp part of the panorama: x, y, width, height (y from below)
  function makeLive(T, renderer, h, lutImg, zTex) {
    const g = new T.BufferGeometry(), at = (n, a, k, norm) => g.setAttribute(n, new T.BufferAttribute(a, k, norm)); at('position', h.pos, 3); at('nr', h.nrm, 4, true); at('co', h.col, 4, true); at('grp', h.grp, 1); g.setIndex(new T.BufferAttribute(h.index, 1));
    const now = new Float32Array(h.g * 16), tk = new T.DataTexture(now, 4, h.g, T.RGBAFormat, T.FloatType), mt = new Float32Array(h.m.length * 8); h.m.forEach((m, i) => mt.set([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0], i * 8));
    const mats = new T.DataTexture(mt, 2, h.m.length, T.RGBAFormat, T.FloatType); mats.needsUpdate = true; const lut = texture(T, lutImg); lut.flipY = true;
    const U = { tk: { value: tk }, mats: { value: mats }, lut: { value: lut }, zt: { value: zTex }, expo: { value: 1.5 }, sun: { value: 0 }, show: { value: 0 }, amb: { value: new T.Vector3(1, 1, 1) }, front: { value: new T.Vector4(...FRONT) } };
    const place = 'attribute float grp;uniform highp sampler2D tk;vec4 K(int c){return texelFetch(tk,ivec2(c,int(grp+.5)),0);}vec3 put(vec3 p){vec4 q=vec4(p,1.);return vec3(dot(K(0),q),dot(K(1),q),dot(K(2),q));}\n';
    const m = new T.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .08, side: T.DoubleSide, transparent: true });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = place + 'attribute vec4 nr;attribute vec4 co;uniform highp sampler2D mats;varying vec3 vP;varying vec4 vC;varying vec3 vM;varying vec3 vE;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 a0=K(0).xyz,a1=K(1).xyz,a2=K(2).xyz;vec3 objectNormal=normalize(vec3(dot(cross(a1,a2),nr.xyz),dot(cross(a2,a0),nr.xyz),dot(cross(a0,a1),nr.xyz))+1e-12);')
        .replace('#include <begin_vertex>', 'vec3 transformed=put(position);vP=transformed;vC=vec4(co.rgb*co.rgb,nr.w);int mi=int(co.a*255.+.5);vM=texelFetch(mats,ivec2(0,mi),0).xyz;vE=texelFetch(mats,ivec2(1,mi),0).xyz*K(3).x;');
      sh.fragmentShader = `varying vec3 vP;varying vec4 vC;varying vec3 vM;varying vec3 vE;uniform sampler2D lut,zt;uniform float expo,sun,show;uniform vec3 amb;uniform vec4 front;
        vec3 film(vec3 c){vec3 g=clamp((log2(max(c,1e-6))+10.)/16.,0.,1.)*31.;float b=floor(min(g.b,30.)),f=g.b-b;vec2 u=vec2((g.r+.5)/1024.,(g.g+.5)/32.);return mix(texture2D(lut,u+vec2(b/32.,0.)).rgb,texture2D(lut,u+vec2((b+1.)/32.,0.)).rgb,f);}
        ` + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `vec3 dv=normalize(vP);vec2 pv=(vec2(atan(dv.x,-dv.z)/6.2831853+.5,asin(clamp(dv.y,-1.,1.))/3.1415927+.5)-front.xy)/front.zw;
          if(pv.x>0.&&pv.x<1.&&pv.y>0.&&pv.y<1.&&length(vP)>texture2D(zt,pv).r*5.2+.8+.035)discard;`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb=vC.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vM.y;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vE;').replace('#include <lights_physical_fragment>', T.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = vM.z;'))
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse*.8,vC.rgb*(1.-vM.y)*amb*1.3,.5)*vC.a;reflectedLight.indirectSpecular*=vC.a*mix(mix(.4,.25,vM.z),1.,vM.y);')
        .replace('#include <tonemapping_fragment>', 'vec3 fc=film(gl_FragColor.rgb*expo);float mx=max(fc.r,max(fc.g,fc.b)),pale=1.-(mx-min(fc.r,min(fc.g,fc.b)))/max(mx,.001);fc=mix(fc,pow(clamp(mix(vec3(dot(fc,vec3(.2126,.7152,.0722))),fc,1.+.5*pale),0.,1.),vec3(1.3)),sun);gl_FragColor=vec4(fc,show);').replace('#include <encodings_fragment>', '');
    };
    const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2;
    /* soft shadows: how high the lowest live thing is above every spot of the floor plan, seen from below */
    const S = 256, rt = new T.WebGLRenderTarget(S, S, { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), sc = new T.Scene(), cam = new T.OrthographicCamera(-3.3, 3.3, 3.3, -3.3, 0, 6);
    cam.position.set(0, -2, -1); cam.up.set(0, 0, 1); cam.lookAt(0, 4, -1); const low = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { tk: { value: tk } }, side: T.DoubleSide, vertexShader: place + 'varying float y;void main(){vec3 p=put(position);y=p.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(y,0.,0.,1.);}' })); low.frustumCulled = false; sc.add(low);
    const cm = new T.Matrix4(), old = new T.Color();
    for (let i = 0; i < h.g; i++) { for (let c = 0; c < 12; c++) now[i * 16 + c] = h.base[i * 13 + c]; now[i * 16 + 12] = h.base[i * 13 + 12]; }
    return {
      mesh, U, shadow: rt.texture, shadowM: cm, pose(t) {   // t: 0-1 of the loop
        const x = (t % 1) * h.n, i = Math.floor(x) % h.n, j = (i + 1) % h.n, f = x - Math.floor(x);
        for (let k = 0; k < h.ch.length; k++) { const c = h.ch[k], g_ = (c / 13) | 0, a = h.move[k][i], b = h.move[k][j], r = h.r[k], q = Math.abs(a - b) > 52000 ? a : a + (b - a) * f; now[g_ * 16 + c - g_ * 13] = r[0] + q / 65535 * (r[1] - r[0]); }   // big jumps (a letter being typed) do not glide
        tk.needsUpdate = true; renderer.getClearColor(old); const al = renderer.getClearAlpha(); renderer.setClearColor(0x646464, 1); renderer.setRenderTarget(rt); renderer.setClearColor(new T.Color(99, 0, 0), 1); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.setClearColor(old, al);
        cam.updateMatrixWorld(); cm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      },
      dispose() { if (mesh.parent) mesh.parent.remove(mesh); g.dispose(); m.dispose(); low.material.dispose(); tk.dispose(); mats.dispose(); lut.dispose(); rt.dispose(); }
    };
  }
  function makeClock(d) {   // the loop's time, used like a video
    let at = 0, from = 0, rate = 1; const c = { duration: d, paused: true, get playbackRate() { return rate; }, set playbackRate(k) { c.currentTime = c.currentTime; rate = k; },
      get currentTime() { return c.paused ? at : (at + (performance.now() - from) / 1000 * rate) % d; }, set currentTime(t) { at = t % d; from = performance.now(); }, play() { if (c.paused) { from = performance.now(); c.paused = false; } return Promise.resolve(); }, pause() { at = c.currentTime; c.paused = true; } }; return c;
  }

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
    /* every room has its own address, #room/<app name> (user, 2026-12-24); a suite number or the app's key works too.
       router.py opens this page for it and leaves moves between the street and the rooms to this engine. */
    const slug = a => a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), titleAt = document.title;
    const asked = () => { const m = /^#\/?room\/([^/?]+)/.exec(location.hash); if (!m) return null; const w = m[1].toLowerCase(); return apps.find(a => w === slug(a) || w === a.key || w === a.suite) || null; };
    const streetAt = /^#\/?room\b/.test(location.hash) ? '#landing' : location.href;
    function address(a) {
      const to = a ? '#room/' + slug(a) : streetAt; document.title = a ? a.name + ' room · ArviOffice' : titleAt;
      if (a && !pushed && asked() === null) { history.pushState({ aoSuite: 1 }, '', to); pushed = true; } else history.replaceState(a ? history.state : null, '', to);
    }
    function openCard(a) {
      set('no', 'Suite ' + a.suite + ' · Floor ' + a.floor + ', ' + FLOORS[a.floor]); set('name', a.name); set('kind', a.kind); set('line', a.line); set('who', forWho(a));
      const go = q('go'); go.textContent = 'Open ' + a.addr; go.href = a.go;
      panel.hidden = false; requestAnimationFrame(() => panel.classList.add('is-open')); q('close').focus({ preventScroll: true }); cardFor = a;
    }
    let cardFor = null;
    function closeCard() { if (!cardFor) return; panel.classList.remove('is-open'); panel.hidden = true; cardFor.row.focus({ preventScroll: true }); cardFor = null; if (asked()) address(null); }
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
      let mesh = null, pics = {}, suite = '', yaw = 0, pitch = 0, fov = 72, wy = 0, wp = 0, wf = 72, dayWant = 0, dayNow = 0, raf = 0, last = 0, still = 0, W = 1, H = 1, px = 0, py = 0, wx = 0, wz = 0, drag = null, marks = [], self, live = null, light = {}, clip = null, paused = reduce, stopAt = 0, beat = -1, guide = null, rate = 1;
      const wide = () => W / H < 1 ? 84 : 72, rest = () => W / H < 1 ? -.24 : -.06;   // on a phone the scene sits above the card
      function size() { W = room.clientWidth || innerWidth; H = room.clientHeight || innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H; wake(); }
      const v = new T.Vector3();
      function draw(t) {
        raf = 0; if (!alive || !self.open) return; const dt = Math.min(50, t - last || 16); last = t; let moving = false;
        const go = (a, b, k) => { if (Math.abs(b - a) < .0004) return b; moving = true; return reduce ? b : a + (b - a) * (1 - Math.pow(1 - k, dt / 16.7)); };
        yaw = go(yaw, wy, drag ? .5 : .09); pitch = go(pitch, wp, drag ? .5 : .09); fov = go(fov, wf, .08); px = go(px, reduce ? 0 : wx, .05); py = go(py, reduce ? 0 : wz, .05); dayNow = go(dayNow, dayWant, .05);
        camera.rotation.set(pitch, yaw, 0); camera.position.set(Math.cos(yaw) * px * .1, py * .05, -Math.sin(yaw) * px * .1); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        if (guide && guideTick(go)) moving = true;
        if (mesh) {
          const un = mesh.material.uniforms; un.day.value = dayNow; un.ta.value.z = go(un.ta.value.z, tiles.night ? 1 : 0, .2); un.tb.value.z = go(un.tb.value.z, tiles.day ? 1 : 0, .2);
          if (live) {
            const k = dayNow > .5 && light.day || !light.night ? 'day' : 'night', l = light[k]; if (l && live.mesh.material.envMap !== l.texture) { live.mesh.material.envMap = l.texture; live.mesh.material.needsUpdate = true; live.U.amb.value.fromArray(l.mean); }
            live.U.expo.value = EXPO[k]; live.U.sun.value = k === 'day' ? 1 : 0;   /* daylight gets the richer colours of pack_live.py rich() */ live.U.show.value = go(live.U.show.value, 1, .12); un.so.value = live.U.show.value; live.pose(clip.v.currentTime / clip.v.duration);
          }
        }
        renderer.render(scene, camera); if (clip) { tellBeat(); if (!clip.v.paused) moving = true; }
        marks.forEach(m => { v.copy(m.p).project(camera); const on = v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02; m.el.classList.toggle('is-off', !on); if (on) m.el.style.transform = 'translate(' + ((v.x + 1) / 2 * W).toFixed(1) + 'px,' + ((1 - v.y) / 2 * H).toFixed(1) + 'px)'; });
        still = moving || drag ? 0 : still + 1; if (still < 3) raf = requestAnimationFrame(draw);
      }
      function wake() { still = 0; if (!raf && alive) raf = requestAnimationFrame(draw); }
      const near = (a, b) => b + Math.round((a - b) / (2 * Math.PI)) * 2 * Math.PI;
      function look(p, zoom) { wy = near(Math.atan2(-p.x, -p.z), 0); wy = wy + Math.round((yaw - wy) / (2 * Math.PI)) * 2 * Math.PI; wp = clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -1.2, 1.2); wf = zoom || wf; wake(); }
      function turn(dy, dp) { wy += dy; wp = clamp(wp + dp, -1.25, 1.25); wake(); }
      /* ---------- the room's story ---------- */
      const stepsEl = q('steps'), playBtn = q('play'); let stepBtns = [], tiles = {}, zTex = null, lutImg = null;
      function dropClips() { if (live) live.dispose(); live = null; clip = null; beat = -1; Object.values(light).forEach(l => l.dispose()); light = {}; Object.values(tiles).forEach(t => t.dispose()); tiles = {}; if (zTex) zTex.dispose(); zTex = null; }
      function setSteps(n) {
        beat = -1; stepsEl.textContent = ''; stepBtns = (n.steps || []).map((s, i) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<i aria-hidden="true">' + (i + 1) + '</i><span>' + esc(s) + '</span>'; b.onclick = () => replay(i); li.appendChild(b); stepsEl.appendChild(li); return b; });
        playBtn.hidden = true; mark(0);
      }
      function mark(i) { if (i === beat) return; beat = i; stepBtns.forEach((b, j) => { if (j === i) b.setAttribute('aria-current', 'step'); else { b.removeAttribute('aria-current'); b.style.removeProperty('--p'); } }); }
      function tellBeat() {
        const d = clip.v.duration || 12, x = clip.v.currentTime / d * 3, i = Math.min(2, x | 0); mark(i); if (stepBtns[i]) stepBtns[i].style.setProperty('--p', (x - i).toFixed(3));
        if (stopAt && x >= stopAt - .06) { stopAt = 0; pause(true); }
      }
      function pause(p) { paused = p; playBtn.textContent = p ? 'Play' : 'Pause'; playBtn.setAttribute('aria-label', p ? 'Play the animation' : 'Pause the animation'); if (clip) { if (p) clip.v.pause(); else clip.v.play().catch(() => {}); } wake(); }
      function replay(i) { hush(); mark(i); hide(true); wy = Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI; wp = rest(); if (clip) { clip.v.currentTime = i / 3 * (clip.v.duration || 12) + .02; stopAt = reduce ? i + 1 : 0; pause(false); } wake(); }
      on(playBtn, 'click', () => { stopAt = 0; if (guide) hush(); pause(!paused); });
      /* ---------- the host ---------- */
      const askBtn = q('ask'), sayBox = q('say'), voice = document.createElement('video'); voice.playsInline = true; voice.preload = 'auto'; let hostUrl = '', hostFor = '';
      function askLabel(state) { const h = notes[suite].host; if (h) askBtn.querySelector('span').textContent = state === 'on' ? 'Stop ' + h.n : state === 'wait' ? h.n + ' is coming' : W <= 820 ? 'Ask ' + h.n : 'Let ' + h.n + ' explain'; askBtn.setAttribute('aria-busy', state === 'wait' ? 'true' : 'false'); }
      function setHost(n) { askBtn.hidden = !n.host; if (!n.host) return; askBtn.querySelector('img').src = url('ao-face-' + n.host.c + '.webp'); askLabel(); }
      function figure() {   // an adviser made of light (user, 2026-12-24: a full cut-out looked like it hung in mid-air): a clear gold halo behind the shoulders, the legs dissolve into light, a slow float
        const t = new T.VideoTexture(voice); t.minFilter = t.magFilter = T.LinearFilter; t.generateMipmaps = false;
        const vs = 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', opt = { transparent: true, depthTest: false, depthWrite: false, vertexShader: vs };
        const m = new T.Mesh(new T.PlaneGeometry(1.73, 2.162), new T.ShaderMaterial({ ...opt, uniforms: { v: { value: t }, o: { value: 0 }, day: { value: dayNow } },
          fragmentShader: `varying vec2 u;uniform sampler2D v;uniform float o,day;float A(vec2 p){return smoothstep(.1,.9,texture2D(v,vec2(.5+clamp(p.x,.004,.996)*.5,p.y)).r);}
            void main(){vec3 c=texture2D(v,vec2(u.x*.5,u.y)).rgb;float a=A(u);
            c=pow(max(mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.25),0.),vec3(1.28))*mix(vec3(1.2,1.04,.88),vec3(1.12),day);
            float rim=a*(1.-.25*(A(u+vec2(.012,0.))+A(u-vec2(.012,0.))+A(u+vec2(0.,.01))+A(u+vec2(.008,.008))));   // the halo catches the outline
            float low=1.-smoothstep(.2,.5,u.y);c=mix(c+vec3(1.,.8,.45)*rim*.4*(1.-low),vec3(1.,.9,.68),low*.75);
            gl_FragColor=vec4(c,a*o*smoothstep(.2,.5,u.y)*smoothstep(0.,.05,u.x));}` }));
        const sh = new T.Mesh(new T.PlaneGeometry(3, 3), new T.ShaderMaterial({ ...opt, uniforms: { o: { value: 0 }, t: { value: 0 }, day: { value: dayNow } },
          fragmentShader: `varying vec2 u;uniform float o,t,day;float h(float n){return fract(sin(n*91.7)*4375.5);}
            void main(){vec2 p=(u-.5)*3.;float r=length(p),g=atan(p.y,p.x),R=.68*(.9+.1*o),w=fwidth(r);
            float ring=1.-smoothstep(.011,.011+w*1.5,abs(r-R)),fine=1.-smoothstep(.003,.003+w*1.5,abs(r-R-.055));
            float disc=(1.-smoothstep(R-w,R+w,r))*(.5+.36*smoothstep(R,0.,r)),glow=.42*exp(-max(r-R,0.)*7.);
            float ray=pow(.5+.5*cos(g*24.+t*.12),8.)*smoothstep(R+.06,R+.09,r)*(1.-smoothstep(R+.12,R+.34+.08*cos(g*12.+t*.2),r))*.55;
            float a=max(max(ring,fine*.8),max(disc,max(glow,ray)));
            for(int i=0;i<14;i++){float k=float(i),f=fract(h(k)+t*(.03+.03*h(k+9.)));vec2 q=vec2((h(k+3.)-.5)*1.1+.05*sin(t*.7+k*2.),-1.2+f*1.1);float s=.007+.009*h(k+5.);a=max(a,(1.-smoothstep(s*.5,s,length(p-q)))*sin(f*3.14));}   // sparks rising where the legs fade
            vec3 c=mix(vec3(1.,.93,.74),vec3(1.,.76,.32),max(ring,fine));c=mix(c,mix(c,vec3(.86,.6,.16),max(ring,max(fine,ray))),day);
            gl_FragColor=vec4(c,a*o);}`, extensions: { derivatives: true } }));
        const tall = W / H < 1, az = tall ? .13 : .43, d = tall ? 1.75 : 2.5, y = (tall ? -1.95 : -1.55) + .98, x = Math.sin(az) * d, z = -Math.cos(az) * d;   // on a phone nearer and lower, under the story
        m.position.set(x, y, z); sh.position.set(x, y + .43, z); m.renderOrder = 4; sh.renderOrder = 3; m.frustumCulled = sh.frustumCulled = false; scene.add(sh); scene.add(m);
        return { m, sh, t, y };
      }
      async function ask() {
        if (guide) { hush(); return; }
        const s = suite, h = notes[s].host, g = guide = { h, at: -1, o: 0, fig: null, was: paused }; if (hostFor !== s) voice.removeAttribute('src'); voice.muted = false; voice.load();   // touched inside the click, so the browser lets it speak later
        askLabel('wait'); hide(true);
        try {
          if (hostFor !== s) {
            const b = await fetch(url('ao-host-' + s + '.mp4')).then(r => { if (!r.ok) throw new Error('host ' + r.status); return r.blob(); }); if (guide !== g) return;
            if (hostUrl) URL.revokeObjectURL(hostUrl); hostUrl = URL.createObjectURL(new Blob([b], { type: 'video/mp4' })); hostFor = s; voice.src = hostUrl;
          }
          voice.currentTime = 0; await voice.play(); if (guide !== g) { voice.pause(); return; }
        } catch (e) { if (guide === g) { hush(); sayBox.textContent = h.lines.map(l => l[2]).join(' '); sayBox.hidden = false; room.classList.add('is-told'); } return; }   // no film or no permission to speak: the words are still there
        g.fig = figure(); askLabel('on'); wy = Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI - (W / H < 1 ? 0 : .1); wp = rest(); wf = wide(); room.classList.add('is-told'); wake();
      }
      function guideTick(go) {
        const g = guide; if (!g.fig) return false; g.o = go(g.o, 1, .14); const u = g.fig.m.material.uniforms; u.o.value = g.o; u.day.value = dayNow; const hu = g.fig.sh.material.uniforms, now = reduce ? 0 : voice.currentTime; hu.o.value = g.o; hu.day.value = dayNow; hu.t.value = now;
        const up = g.fig.y + .025 * Math.sin(now * 1.3) - .12 * (1 - g.o); g.fig.m.position.y = up; g.fig.sh.position.y = up + .43; g.fig.m.quaternion.copy(camera.quaternion); g.fig.sh.quaternion.copy(camera.quaternion);   // square to the screen, so the halo stays a circle
        const t = voice.currentTime, L = g.h.lines; let i = 0; while (i < L.length - 1 && t >= L[i + 1][0]) i++;
        if (i !== g.at) {
          g.at = i; sayBox.textContent = L[i][2]; sayBox.hidden = false;
          if (i > 0 && i < 4) { const d = clip ? clip.v.duration || 12 : 12; speed(clamp(d / 3 / (L[i][1] - L[i][0]), .5, 1.6)); if (clip) { clip.v.currentTime = (i - 1) / 3 * d + .02; pause(false); } else mark(i - 1); }
          else { speed(1); if (!i && clip) { clip.v.currentTime = .02; pause(true); } }
        }
        return !voice.paused;
      }
      function speed(k) { rate = k; if (clip) clip.v.playbackRate = k; }
      function hush() {   // the host leaves: button, Escape, another caption, a note, the lift or the end of the talk
        if (!sayBox.hidden) sayBox.hidden = true; room.classList.remove('is-told'); if (!guide) return; const g = guide; guide = null; voice.pause(); speed(1); askLabel();
        if (g.fig) { [g.fig.m, g.fig.sh].forEach(dropMesh); g.fig.t.dispose(); if (g.was !== paused && clip) pause(g.was); } wake();
      }
      on(askBtn, 'click', ask); on(voice, 'ended', () => { if (guide && guide.fig) hush(); });
      on(document, 'visibilitychange', () => { if (!guide || !guide.fig) return; if (document.hidden) voice.pause(); else voice.play().catch(hush); });
      async function sharpen(s, k) {   // the double-density front and the light of this time of day
        const [f, l] = await Promise.all([tiles[k] ? null : image(url('ao-' + s + '-' + k + (small ? '-fs' : '-f') + '.webp')), light[k] ? null : image(url('ao-' + s + '-' + k + '-probe.png'))]); if (!alive || s !== suite || !mesh) return;
        if (f && !tiles[k]) { tiles[k] = texture(T, f, true); mesh.material.uniforms[k === 'day' ? 'fb' : 'fa'].value = tiles[k]; } if (l && !light[k] && renderer.capabilities.isWebGL2) light[k] = makeLight(T, renderer, l); wake();
      }
      async function loadLive(s) {
        if (live || !renderer.capabilities.isWebGL2) return;
        const [h, z, lt] = await Promise.all([fetch(url('ao-' + s + '-live.bin')).then(unpack), image(url('ao-' + s + '-z.webp')), lutImg || image(url('ao-lut.png'))]); if (!alive || s !== suite || live || !mesh) return;
        lutImg = lt; zTex = texture(T, z); live = makeLive(T, renderer, h, lt, zTex); const un = mesh.material.uniforms; un.sh.value = live.shadow; un.zt.value = zTex; un.sm.value = live.shadowM;
        const v_ = makeClock(12); v_.playbackRate = rate; clip = { v: v_ }; scene.add(live.mesh); playBtn.hidden = false; if (paused) pause(true); else v_.play(); wake();
      }
      const story = s => { sharpen(s, day ? 'day' : 'night').catch(() => {}); loadLive(s).catch(() => {}); };   // no clip: the room and its captions still explain the app
      const pano = (s, w) => image(url('ao-' + s + '-' + w + (small ? '-s' : '') + '.webp'));
      async function load(a) {
        const s = a.suite, [img, dep] = await Promise.all([pano(s, day ? 'day' : 'night'), image(url('ao-' + s + '-depth.png'))]); if (!alive) return;
        hush(); dropClips(); Object.values(pics).forEach(t => t.dispose()); dropMesh(mesh); suite = s; pics = {}; const k = day ? 'day' : 'night'; pics[k] = texture(T, img, true);
        const dp = depthOf(dep), mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { a: { value: pics.night || pics[k] }, b: { value: pics.day || pics[k] }, day: { value: day ? 1 : 0 },
          fa: { value: null }, fb: { value: null }, ta: { value: new T.Vector3() }, tb: { value: new T.Vector3() }, front: { value: new T.Vector4(...FRONT) }, sh: { value: null }, zt: { value: null }, sm: { value: new T.Matrix4() }, so: { value: 0 } },
          extensions: { derivatives: true, shaderTextureLOD: true, fragDepth: renderer.capabilities.isWebGL2 },
          vertexShader: 'varying vec3 q;void main(){q=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: `varying vec3 q;uniform sampler2D a,b,fa,fb,sh,zt;uniform float day,so;uniform vec3 ta,tb;uniform vec4 front;uniform mat4 sm;void main(){vec3 d=normalize(q);
            vec2 v=vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),x=dFdx(v),y=dFdy(v);x.x-=floor(x.x+.5);y.x-=floor(y.x+.5);   // no line where the panorama closes
            vec3 A=texture2DGradEXT(a,v,x,y).rgb,B=texture2DGradEXT(b,v,x,y).rgb;vec2 u=(v-front.xy)/front.zw,e=min(u,1.-u);   // the sharp front, blended in over its last few pixels
            float w=smoothstep(0.,.01,min(e.x,e.y));if(w>0.){if(ta.z>0.)A=mix(A,texture2DGradEXT(fa,u,x/front.zw,y/front.zw).rgb,w*ta.z);if(tb.z>0.)B=mix(B,texture2DGradEXT(fb,u,x/front.zw,y/front.zw).rgb,w*tb.z);}
            vec3 c=mix(A,B,day);
            if(so>0.){vec3 P=q;if(w>0.){float z=texture2D(zt,u).r;if(z<.99)P=d*(z*5.2+.8);}   // soft shadow of the live things above this point: tight when they touch it, wide and faint when they float high
              vec2 p=(sm*vec4(P,1.)).xy*.5+.5;float o=0.,r0=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283;
              for(int i=0;i<32;i++){float k=float(i),r=sqrt((k+.5)/32.)*.2,g=k*2.39996+r0;float h=texture2D(sh,p+vec2(cos(g),sin(g))*r/6.6).r-P.y;o+=h>.03&&h<1.3?pow(1.-h/1.3,2.)*(1.-smoothstep(.02+h*.35,.05+h*.55,r)):0.;}c*=1.-.62*so*o/32.;}
            gl_FragColor=vec4(c,1.);${renderer.capabilities.isWebGL2 ? 'gl_FragDepthEXT=w>0.?1.:min(1.,gl_FragCoord.z+.002/max(dot(q,q),.1));' : ''}}` });   // this shell is coarse: in front, the live things are hidden by -z.webp instead
        mesh = gridMesh(T, 384, 192, (U, V_, P, i) => { const az = (U - .5) * 2 * Math.PI, el = Math.PI / 2 - V_ * Math.PI, d = .3 / Math.max(dp.d[Math.min(dp.h - 1, (V_ * dp.h) | 0) * dp.w + ((U * dp.w) | 0) % dp.w], .3 / 60); P[i] = Math.sin(az) * Math.cos(el) * d; P[i + 1] = Math.sin(el) * d; P[i + 2] = -Math.cos(az) * Math.cos(el) * d; }, mat);
        scene.add(mesh); dayNow = dayWant = day ? 1 : 0;
        const n = notes[s]; dots.textContent = '';
        const sc = new T.Vector3(n.screen[1][0], n.screen[1][1], n.screen[1][2]);     // its corner: the story plays in front of the middle
        marks = n.spots.map(o => ({ t: o.t, b: o.b, p: new T.Vector3(o.p[0], o.p[1], o.p[2]) })).concat([{ t: 'Wall screen', b: a.name + ' itself, as it looks on screen.', p: sc, shot: true }]);
        marks.forEach(m => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ao-rm-dot' + (m.shot ? ' is-shot' : ''); b.innerHTML = '<i aria-hidden="true"></i><span>' + esc(m.t) + '</span>'; dots.appendChild(b); m.el = b; b.onclick = () => show(m); b.onfocus = () => { if (b.matches(':focus-visible')) look(m.p); }; });
        W = room.clientWidth || innerWidth; H = room.clientHeight || innerHeight; yaw = wy = 0; pitch = wp = rest(); fov = reduce ? wide() : wide() - 24; wf = wide(); hide(true); setSteps(n); setHost(n); size(); story(s);
      }
      const note = q('note'), shot = q('shot');
      function show(m) {
        hush();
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
      self = { open: false, load, wake, turn, hide, hush() { const g = !!guide || !sayBox.hidden; hush(); return g; }, rest() { hush(); if (clip) clip.v.pause(); },
        day(d) { if (!self.open) return; const k = d ? 'day' : 'night', s = suite, swap = () => { if (s !== suite || !mesh) return; mesh.material.uniforms.a.value = pics.night || pics.day; mesh.material.uniforms.b.value = pics.day || pics.night; dayWant = d ? 1 : 0; story(s); wake(); }; if (pics[k]) return swap(); pano(s, k).then(i => { if (!alive || s !== suite) return; pics[k] = texture(T, i, true); if (day === d) swap(); }, () => {}); },
        dispose() { cancelAnimationFrame(raf); ro.disconnect(); hush(); voice.removeAttribute('src'); voice.load(); if (hostUrl) URL.revokeObjectURL(hostUrl); dropClips(); Object.values(pics).forEach(t => t.dispose()); dropMesh(mesh); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); dots.textContent = ''; } };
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
    async function visit(a, direct) {     // direct: from a shared link, straight to the lift doors without the flight
      if (!street) return openCard(a);          // no WebGL (or still loading): the plain card
      if (busy) return; busy = true;
      try {
        if (inside) inside.hush();
        const first = !roomFor; if (!inside) inside = makeInside();
        if (!notes) notes = await fetch(url('ao-rooms.json')).then(r => { if (!r.ok) throw new Error('rooms ' + r.status); return r.json(); });
        const flight = first && !direct ? street.fly(a) : null;
        if (!first) { room.classList.add('is-shut'); await wait(reduce ? 0 : 430); if (!alive || !roomFor) return; }
        let ready = false; roomFor = a; const got = inside.load(a).then(() => { ready = true; });
        got.catch(() => {});
        if (first) {
          await flight; if (!alive || !roomFor) return; label(a); if (!ready) room.classList.add('is-shut'); room.hidden = false; void room.offsetWidth; room.classList.add('is-in'); inside.open = true;
          document.documentElement.classList.add('ao-visiting'); root.classList.remove('is-flying'); address(a);
          q('leave').focus({ preventScroll: true });
        } else { label(a); address(a); }
        await got; if (!alive || !roomFor) return; inside.wake(); await wait(60); room.classList.remove('is-shut'); setHot(null);
      } catch (e) {     // a picture did not arrive: say so by showing the plain card, never an empty room
        if (alive) { shut(); openCard(a); }
      } finally { busy = false; const w = alive && roomFor && asked(); if (w && w !== roomFor) visit(w); }     // Back or Forward to another room while this one was loading
    }
    function shut() {
      root.classList.remove('is-flying');
      room.classList.remove('is-in', 'is-shut', 'has-note', 'was-dragged'); room.hidden = true; if (inside) { inside.open = false; inside.rest(); } document.documentElement.classList.remove('ao-visiting');
      const a = roomFor; roomFor = null; if (street) street.wake(); if (a) { a.row.focus({ preventScroll: true }); }
      document.title = titleAt; if (pushed && history.state && history.state.aoSuite) { pushed = false; history.back(); } else { pushed = false; if (asked()) address(null); }
    }
    function leave() { if (roomFor) shut(); }
    on(window, 'popstate', () => {     // the browser's Back leaves the room, not the site; Forward or another room's link goes in
      const a = asked(); if (a && a === roomFor) return; if (a) { pushed = !!(history.state && history.state.aoSuite); if (cardFor) closeCard(); visit(a, true); } else if (roomFor) { pushed = false; shut(); }
    });
    on(window, 'keydown', e => {
      if (e.key === 'Escape') { if (cardFor) return closeCard(); if (roomFor && !(inside && (inside.hush() || inside.hide()))) leave(); return; }
      if (!roomFor) return;
      const k = { ArrowLeft: [.3, 0], ArrowRight: [-.3, 0], ArrowUp: [0, .18], ArrowDown: [0, -.18] }[e.key];
      if (k) { e.preventDefault(); inside.turn(k[0], k[1]); return; }
      if (e.key === 'Tab') {     // keep the keyboard inside the room
        const f = Array.from(room.querySelectorAll('button,a[href]')).filter(x => x.offsetParent || x.classList.contains('ao-rm-dot')), i = f.indexOf(document.activeElement);
        if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      }
    });

    const link = asked(), noRoom = () => { root.classList.add('ao-lb-nogl'); if (link && alive) { room.hidden = true; room.classList.remove('is-in', 'is-shut'); document.documentElement.classList.remove('ao-visiting'); openCard(link); } };
    if (link) { label(link); room.classList.add('is-shut', 'is-in'); room.hidden = false; document.documentElement.classList.add('ao-visiting'); }     // the closed doors with its number while everything loads
    /* ---------- start: poster first, then the living picture on top ---------- */
    loadThree().then(async t => {
      T = t; let renderer;
      try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (e) { noRoom(); return; }
      const [idle, lit, dep, cab, box] = await Promise.all([image(url(small ? 'ao-street-s.webp' : 'ao-street.webp')), image(url(small ? 'ao-street-lit-s.webp' : 'ao-street-lit.webp')), image(url('ao-street-depth.png')), image(url('ao-cab.webp')), fetch(url('ao-rooms.json')).then(r => r.json())]);
      if (!alive) { renderer.dispose(); return; }
      notes = box; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.domElement.className = 'ao-lb-canvas'; renderer.domElement.setAttribute('aria-hidden', 'true'); view.insertBefore(renderer.domElement, plate);
      street = makeStreet(renderer, idle, lit, dep, { img: cab, box: box.cab }); if (day) street.day(true);
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ao-lb-ready'))); if (link && !roomFor && asked() === link) visit(link, true);
    }).catch(noRoom);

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
