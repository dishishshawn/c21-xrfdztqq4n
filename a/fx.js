// WebGL extras for the letter page and its unlock screen (public: holds nothing private).
// Each effect is optional: callers fall back to the plain CSS version when one fails.
//   shimmer()            pearl paper background that catches the light as the phone tilts
//   envelope(opts)       3D opening: seal pops, envelope turns over, flap opens, letter slides out
//   flip(card, done)     a polaroid lifts, bends and turns over, then calls done() to show the CSS state

const THREE_URL =
  "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js";
const A = new URL(".", import.meta.url).href; // the a/ folder this file is served from
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let three = null;
const loadThree = () => (three ??= import(THREE_URL));
export const preload = () => { if (!still) loadThree().catch(() => { three = null; }); };
const img = (src) =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a)); // 0..1 over [a, b] seconds

// ---- tilt: shared by shimmer and the lighting of the 3D pieces ----
export const tilt = { x: 0, y: 0, tx: 0, ty: 0, on: false };
const onTilt = (e) => {
  if (e.gamma == null) return;
  tilt.on = true;
  tilt.tx = clamp(e.gamma / 35, -1, 1);
  tilt.ty = clamp((e.beta - 45) / 35, -1, 1);
};
// iPhone only sends tilt after a tap asks for it; the unlock button asks, and so does a first tap here
export const askTilt = () => {
  try {
    DeviceOrientationEvent.requestPermission?.().catch(() => {});
  } catch {}
};

// Call once per document. The unlock page replaces itself with the letter (document.write), which
// erases every listener and <style> this module set up, while the module itself stays loaded.
export function init() {
  if (document.getElementById("fx-css")) return; // document.write keeps the same document object, so mark its content

  addEventListener("deviceorientation", onTilt);
  addEventListener("pointerdown", askTilt, { once: true, capture: true });
  if (!still) addEventListener("pointerdown", () => { if (!live()) polaroidStage().catch(() => {}); }, { once: true }); // warm up on the first touch
  const css = document.createElement("style");
  css.id = "fx-css";
  css.textContent =
    ".fx-measure,.fx-measure .in,.fx-measure .back{transform:none!important;transition:none!important}.fx-now .in{transition:none!important}";
  document.head.append(css);
}

// ---- 1. pearl shimmer ----
export async function shimmer() {
  const cv = document.createElement("canvas");
  const gl = cv.getContext("webgl", {
    alpha: false,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) return false;
  const pearl = await img(A + "pearl.jpg");
  Object.assign(cv.style, {
    position: "fixed",
    left: 0,
    top: 0,
    width: "100vw",
    height: "100lvh",
    zIndex: -1,
    pointerEvents: "none",
  });
  cv.setAttribute("aria-hidden", "true");
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const pr = gl.createProgram();
  gl.attachShader(
    pr,
    sh(
      gl.VERTEX_SHADER,
      "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}",
    ),
  );
  gl.attachShader(
    pr,
    sh(
      gl.FRAGMENT_SHADER,
      `precision mediump float;
uniform sampler2D tex;uniform vec2 res,tilt;uniform float dpr,scroll,t;
float lum(vec2 u){return dot(texture2D(tex,u).rgb,vec3(.3,.59,.11));}
void main(){
  vec2 css=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;
  vec2 uv=(css+vec2(0.,scroll))/360.;
  vec3 c=texture2D(tex,uv).rgb;
  float e=1./512.,l=lum(uv);
  vec3 n=normalize(vec3((l-lum(uv+vec2(e,0.)))*9.,(l-lum(uv+vec2(0.,e)))*9.,1.));
  vec3 L=normalize(vec3(tilt.x*.9-.3,-tilt.y*.9+.4,1.));
  float spark=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),60.);
  vec2 s=css/(res/dpr);
  float band=exp(-pow(s.x*.55+s.y*.45-(.5+tilt.x*.45+tilt.y*.35+.06*sin(t*.35)),2.)*10.);
  vec3 tint=mix(vec3(1.,.9,.95),vec3(.93,.9,1.),.5+.5*sin(s.y*4.+tilt.x*2.5+t*.2));
  gl_FragColor=vec4(c+band*tint*.11+spark*.3,1.);
}`,
    ),
  );
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const sq = Object.assign(document.createElement("canvas"), {
    width: 512,
    height: 512,
  }); // REPEAT needs a power of two
  sq.getContext("2d").drawImage(pearl, 0, 0, 512, 512);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sq);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const u = (n) => gl.getUniformLocation(pr, n);
  const U = {
    res: u("res"),
    tilt: u("tilt"),
    dpr: u("dpr"),
    scroll: u("scroll"),
    t: u("t"),
  };
  const dpr = Math.min(devicePixelRatio || 1, 1.5); // a soft background: no need for full resolution
  const size = () => {
    cv.width = innerWidth * dpr;
    cv.height =
      (visualViewport?.height
        ? Math.max(innerHeight, visualViewport.height)
        : innerHeight) *
      dpr *
      1.15;
  };
  size();
  addEventListener("resize", size);
  document.body.prepend(cv);
  const t0 = performance.now();
  let last = 0;
  const frame = (now) => {
    if (!cv.isConnected) return; // the unlock page's canvas goes away when the letter opens
    requestAnimationFrame(frame);
    if (document.hidden || now - last < 33) return; // ~30 fps is plenty for a sheen
    last = now;
    tilt.x += (tilt.tx - tilt.x) * 0.12;
    tilt.y += (tilt.ty - tilt.y) * 0.12;
    const t = (now - t0) / 1000,
      drift = tilt.on ? 0 : Math.sin(t * 0.4) * 0.5; // no tilt sensor: drift slowly
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.res, cv.width, cv.height);
    gl.uniform1f(U.dpr, dpr);
    gl.uniform2f(U.tilt, tilt.x + drift, tilt.y + scrollY / 4000);
    gl.uniform1f(U.scroll, scrollY);
    gl.uniform1f(U.t, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (still) return; // reduced motion: draw once per scroll, no animation
  };
  if (still) {
    const draw = () => {
      last = 0;
      frame(performance.now() + 1e6);
    };
    addEventListener("scroll", draw, { passive: true });
    draw();
  } else requestAnimationFrame(frame);
  return true;
}

// ---- shared three.js stage: a full-screen canvas where 1 unit = 1 CSS pixel at z = 0 ----
function stage(T, z) {
  const cv = document.createElement("canvas");
  Object.assign(cv.style, {
    position: "fixed",
    inset: 0,
    width: "100vw",
    height: "100vh",
    zIndex: z,
    pointerEvents: "none",
  });
  cv.setAttribute("aria-hidden", "true");
  const r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new T.Scene(),
    fov = 32;
  const cam = new T.PerspectiveCamera(fov, 1, 1, 20000);
  const fit = () => {
    r.setSize(innerWidth, innerHeight, false);
    cam.aspect = innerWidth / innerHeight;
    cam.position.set(0, 0, innerHeight / 2 / Math.tan((fov * Math.PI) / 360));
    cam.updateProjectionMatrix();
  };
  fit();
  return { cv, r, scene, cam, fit, draw: () => r.render(scene, cam) };
}
const tex = (T, src, color = true) => {
  const t =
    src instanceof HTMLCanvasElement
      ? new T.CanvasTexture(src)
      : new T.Texture(src);
  t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
const crop = (im, x, y, w, h) => {
  const c = Object.assign(document.createElement("canvas"), {
    width: w,
    height: h,
  });
  c.getContext("2d").drawImage(im, x, y, w, h, 0, 0, w, h);
  return c;
};

// ---- 2. the envelope ----
// opts: { env: a/env.json contents, text: words on the card, hide: elements to fade out first }
export async function envelope({
  env: e,
  text = "hi baby ♡",
  font = "700 40px Caveat",
} = {}) {
  if (still) return false;
  const [T, sealedIm, backIm, pocketIm, sealIm] = await Promise.all([
    loadThree(),
    img(A + "env_sealed_open.png"),
    img(A + "env_back.png"),
    img(A + "env_pocket.png"),
    img(A + "seal.png"),
  ]);
  await document.fonts?.load(font).catch(() => {});
  const S = stage(T, 3),
    { scene } = S;
  // soft light from the top left, like the poster; Lambert divides by pi, so intensities carry it
  scene.add(new T.AmbientLight(0xffffff, 0.62 * Math.PI));
  const sun = new T.DirectionalLight(0xffffff, 0.5 * Math.PI);
  sun.position.set(-0.45, 0.55, 0.75);
  scene.add(sun);
  const lam = (map, extra = {}) =>
    new T.MeshLambertMaterial({
      map,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      ...extra,
    });
  const plane = (w, h, mat, order) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), mat);
    m.renderOrder = order;
    return m;
  };

  // the sealed front, with the wax seal as its own piece so it can pop off
  const ws = Math.min(innerWidth * 0.84, 380),
    hs = (ws * sealedIm.height) / sealedIm.width,
    ks = ws / sealedIm.width;
  const sealed = new T.Group();
  scene.add(sealed);
  sealed.add(plane(ws, hs, lam(tex(T, sealedIm)), 1));
  const seal = plane(
    93 * ks,
    (93 * ks * sealIm.height) / sealIm.width,
    lam(tex(T, sealIm)),
    2,
  );
  seal.position.set(
    (286 - sealedIm.width / 2) * ks,
    (sealedIm.height / 2 - 226) * ks,
    1,
  );
  sealed.add(seal);

  // the open back: body + flap on a hinge + card + pocket, sized like the 2D version
  const fold = 372,
    W = backIm.width,
    H = backIm.height;
  const wo = Math.min(innerWidth * 0.72, 330),
    k = wo / W,
    ho = H * k;
  const open = new T.Group();
  open.visible = false;
  scene.add(open);
  const body = plane(
    wo,
    (H - fold) * k,
    lam(tex(T, crop(backIm, 0, fold, W, H - fold))),
    0,
  );
  body.position.y = ho / 2 - (fold + (H - fold) / 2) * k;
  open.add(body);
  const hinge = new T.Group();
  hinge.position.set(0, ho / 2 - fold * k, 1.5);
  open.add(hinge);
  const flapMat = lam(tex(T, crop(backIm, 0, 0, W, fold + 2)), {
    side: T.DoubleSide,
  });
  const flap = plane(wo, (fold + 2) * k, flapMat, 4);
  flap.position.y = ((fold + 2) * k) / 2;
  hinge.add(flap);
  const [x0, y0, x1] = e.card,
    cw = (x1 - x0) * k,
    ch = (H - 8 - y0) * k;
  const cc = Object.assign(document.createElement("canvas"), {
    width: Math.round(cw * 3),
    height: Math.round(ch * 3),
  });
  {
    const g = cc.getContext("2d");
    g.fillStyle = "#fffaf6";
    g.fillRect(0, 0, cc.width, cc.height);
    g.fillStyle = "#8a4a62";
    g.textAlign = "center";
    g.textBaseline = "top";
    g.font = font.replace(
      /\d+px/,
      `${Math.round(Math.min(innerWidth * 0.09, 40) * 3)}px`,
    );
    g.fillText(
      text,
      cc.width / 2,
      cc.height * 0.18 * (cw / ch) + cc.height * 0.02,
    );
  }
  const cardMat = lam(tex(T, cc));
  cardMat.alphaTest = 0;
  // the card is as tall as the whole envelope: it starts low, cut off at the envelope's bottom edge
  const clip = new T.Plane(new T.Vector3(0, 1, 0), 0);
  cardMat.clippingPlanes = [clip];
  S.r.localClippingEnabled = true;
  const card = plane(cw, ch, cardMat, 1);
  card.position.set(
    ((x0 + x1) / 2 - W / 2) * k,
    ho / 2 - (y0 + ch / k / 2) * k,
    0.5,
  );
  open.add(card);
  const pocket = plane(wo, ho, lam(tex(T, pocketIm)), 2);
  pocket.position.z = 1;
  open.add(pocket);

  document.body.append(S.cv);
  const t0 = performance.now(),
    D = 4.4;
  await new Promise((done) => {
    const frame = (now) => {
      const t = (now - t0) / 1000;
      // 0-.55 drop in, .55-1.2 wiggle, 1.2 seal pops, 1.35-1.65 turn over, 1.8-2.5 flap opens, 2.7-3.7 letter slides out
      const drop = ease(seg(t, 0, 0.55));
      sealed.position.set(0, (1 - drop) * 60, (1 - drop) * -260);
      sealed.rotation.z =
        (1 - drop) * -0.1 +
        Math.sin(seg(t, 0.55, 1.2) * Math.PI * 3) *
          0.045 *
          (1 - seg(t, 0.55, 1.2));
      for (const m of sealed.children) m.material.opacity = drop;
      const pop = seg(t, 1.2, 1.9);
      seal.position.z = 1 + ease(pop) * 340;
      seal.position.y = (sealedIm.height / 2 - 226) * ks + ease(pop) * 120;
      seal.rotation.z = pop * 1.4;
      seal.scale.setScalar(1 + Math.sin(seg(t, 1.05, 1.25) * Math.PI) * 0.12);
      seal.material.opacity = drop * (1 - seg(t, 1.5, 1.9));
      const turn = ease(seg(t, 1.35, 1.65));
      sealed.rotation.y = (turn * Math.PI) / 2;
      sealed.visible = turn < 1 || pop < 1;
      for (const m of sealed.children) if (m !== seal) m.visible = turn < 1;
      const back = ease(seg(t, 1.65, 1.95));
      open.visible = t >= 1.65;
      open.rotation.y = ((back - 1) * Math.PI) / 2;
      const flapT = ease(seg(t, 1.85, 2.55));
      hinge.rotation.x = Math.PI * (1 - flapT) * 0.999;
      flap.renderOrder = flapT < 0.5 ? 4 : -1; // closed it lies over the pocket, open it sits behind the letter
      const slide = ease(seg(t, 2.7, 3.7));
      open.position.y = -(0.22 + 0.18 * slide) * ho;
      card.position.y = ho / 2 - (y0 + ch / k / 2) * k - (1 - slide) * (fold + 12) * k + slide * 0.6 * ch;
      clip.constant = -(open.position.y - ho / 2 + 10 * k);
      sun.position.set(-0.45 + tilt.x * 0.3, 0.55 - tilt.y * 0.3, 0.75);
      S.draw();
      if (t < 3.9) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
  // where the card is on screen, so the caller can unfold a paper sheet from it
  const v = new T.Vector3(),
    r = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 };
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    v.set((sx * cw) / 2, (sy * ch) / 2, 0)
      .applyMatrix4(card.matrixWorld)
      .project(S.cam);
    const x = ((v.x + 1) / 2) * innerWidth,
      y = ((1 - v.y) / 2) * innerHeight;
    r.l = Math.min(r.l, x);
    r.r = Math.max(r.r, x);
    r.t = Math.min(r.t, y);
    r.b = Math.max(r.b, y);
  }
  return {
    rect: { left: r.l, top: r.t, width: r.r - r.l, height: r.b - r.t },
    canvas: S.cv,
  };
}

// ---- 3. polaroids that turn over in 3D ----
let P = null,
  busy = false;
let building = null;
const polaroidStage = () => (building && (!P || live()) ? building : (building = buildStage()));
async function buildStage() {
  const T = await loadThree();
  const S = stage(T, 8);
  S.cv.style.display = "none";
  document.body.append(S.cv);
  addEventListener("resize", S.fit);
  const mat = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    uniforms: {
      front: { value: null },
      back: { value: null },
      t: { value: 0 },
      lift: { value: 0 },
      bend: { value: 0 },
      hw: { value: 1 },
      L: { value: new T.Vector3(-0.4, 0.5, 0.8).normalize() },
    },
    vertexShader: `uniform float t,lift,bend,hw;varying vec2 vUv;varying vec3 vN;
void main(){vUv=uv;vec3 p=position;float s=sin(3.14159*t),u=p.x/hw;
float z=bend*s*(1.-u*u),dz=-2.*bend*s*u/hw,a=3.14159*t;
vec3 n=normalize(vec3(-dz,0.,1.));
vec3 q=vec3(p.x*cos(a)+z*sin(a),p.y,-p.x*sin(a)+z*cos(a)+lift*s);
vN=normalize(normalMatrix*vec3(n.x*cos(a)+n.z*sin(a),n.y,-n.x*sin(a)+n.z*cos(a)));
gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}`,
    fragmentShader: `uniform sampler2D front,back;uniform vec3 L;varying vec2 vUv;varying vec3 vN;
void main(){vec4 c=gl_FrontFacing?texture2D(front,vUv):texture2D(back,vec2(1.-vUv.x,vUv.y));
vec3 n=gl_FrontFacing?vN:-vN;float d=max(dot(n,L),0.);
float spec=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),28.)*.22;
gl_FragColor=vec4(c.rgb*(.62+.45*d)+spec,c.a);}`,
  });
  const card = new T.Mesh(new T.PlaneGeometry(1, 1, 24, 1), mat);
  const sc = Object.assign(document.createElement("canvas"), {
    width: 128,
    height: 128,
  });
  {
    const g = sc.getContext("2d");
    g.filter = "blur(14px)";
    g.fillStyle = "#000";
    g.fillRect(24, 24, 80, 80);
  }
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: tex(T, sc, false),
      color: 0x5a2030,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.renderOrder = -1;
  S.scene.add(shadow, card);
  return (P = { T, S, mat, card, shadow });
}
const live = () => P && P.S.cv.isConnected; // a stage built on the unlock page is gone with it

// draw one face of a card (as laid out on the page) into a canvas
function snap(face, box, scale) {
  const c = Object.assign(document.createElement("canvas"), {
    width: Math.round(box.width * scale),
    height: Math.round(box.height * scale),
  });
  const g = c.getContext("2d"),
    cs = getComputedStyle(face);
  g.scale(scale, scale);
  const bg = cs.backgroundColor;
  g.fillStyle = !bg || /rgba\(.*,\s*0\)$/.test(bg) ? '#fffaf6' : bg; // the back's lines are a CSS gradient over no colour
  g.fillRect(0, 0, box.width, box.height);
  if (face.classList.contains("back")) {
    g.fillStyle = "#f2d6d8";
    for (let y = 25; y < box.height; y += 30) g.fillRect(0, y, box.width, 1); // same ruling as .back in the page
  }
  g.strokeStyle = "#f2d6d8";
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, box.width - 1, box.height - 1);
  const rel = (el) => {
    const r = el.getBoundingClientRect();
    return {
      x: r.left - box.left,
      y: r.top - box.top,
      w: r.width,
      h: r.height,
    };
  };
  for (const b of face.querySelectorAll("button")) {
    const r = rel(b),
      bg = getComputedStyle(b).backgroundColor;
    if (b === face || !r.w) continue;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect?.(r.x, r.y, r.w, r.h, r.h / 2);
    g.fill();
  }
  for (const im of face.querySelectorAll("img")) {
    if (!im.complete || !im.naturalWidth) continue;
    const r = rel(im),
      s = Math.max(r.w / im.naturalWidth, r.h / im.naturalHeight); // object-fit: cover
    const sw = r.w / s,
      sh = r.h / s,
      [ox, oy] = getComputedStyle(im).objectPosition.split(" ").map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : 0.5)); // object-position, % only
    g.drawImage(
      im,
      (im.naturalWidth - sw) * ox,
      (im.naturalHeight - sh) * oy,
      sw,
      sh,
      r.x,
      r.y,
      r.w,
      r.h,
    );
  }
  const walk = document.createTreeWalker(face, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    if (!n.textContent.trim() || n.parentElement.closest('.sr,svg')) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    const st = getComputedStyle(n.parentElement), rr = rg.getBoundingClientRect();
    g.fillStyle = st.color; g.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; g.textBaseline = 'middle';
    g.fillText(n.textContent.trim(), rr.left - box.left, rr.top - box.top + rr.height / 2);
  }
  for (const sv of face.querySelectorAll("svg.w")) {
    const r = rel(sv),
      [vx, vy, vw, vh] = sv.getAttribute("viewBox").split(" ").map(Number);
    const k = Math.min(r.w / vw, r.h / vh);
    g.save();
    g.translate(
      r.x + (r.w - vw * k) / 2 - vx * k,
      r.y + (r.h - vh * k) / 2 - vy * k,
    );
    g.scale(k, k);
    g.strokeStyle = getComputedStyle(sv).color;
    g.lineWidth = 23;
    g.lineCap = g.lineJoin = "round";
    g.stroke(new Path2D(sv.querySelector("path").getAttribute("d")));
    g.restore();
  }
  return c;
}

// card: the .pol element; done(): show the turned-over state in CSS. Returns false if it can't run.
export function flip(pol, done) {
  if (busy) return true;
  if (still) return false;
  if (!live()) {
    polaroidStage().catch(() => {}); // not ready yet: this tap gets the CSS flip, the next one 3D
    return false;
  }
  const { T, S, mat, card, shadow } = P;
  busy = true;
  const from = pol.querySelector(
    pol.classList.contains("on") ? ".back" : ".front",
  );
  const to = pol.querySelector(
    pol.classList.contains("on") ? ".front" : ".back",
  );
  pol.classList.add("fx-measure"); // flat and unrotated, so both faces can be measured where they sit
  const box = pol.querySelector(".in").getBoundingClientRect();
  const scale = Math.min(devicePixelRatio || 1, 2) * 1.25;
  const a = snap(from, box, scale),
    b = snap(to, box, scale);
  pol.classList.remove("fx-measure");
  const deg = parseFloat(getComputedStyle(pol).getPropertyValue("--r")) || 0;
  mat.uniforms.front.value?.dispose();
  mat.uniforms.back.value?.dispose();
  mat.uniforms.front.value = tex(T, a, false);
  mat.uniforms.back.value = tex(T, b, false);
  mat.uniforms.hw.value = box.width / 2;
  mat.uniforms.bend.value = Math.min(box.width * 0.12, 26);
  card.scale.set(box.width, box.height, 1); // geometry is 1x1: shader works in scaled units
  mat.uniforms.hw.value = 0.5;
  mat.uniforms.bend.value /= box.width; // ...so bend is relative too
  const cx = box.left + box.width / 2 - innerWidth / 2,
    cy = innerHeight / 2 - (box.top + box.height / 2);
  card.position.set(cx, cy, 0);
  card.rotation.z = (-deg * Math.PI) / 180;
  S.cv.style.display = "block";
  pol.style.visibility = "hidden";
  const t0 = performance.now(),
    dur = 900,
    lift = Math.min(innerWidth * 0.5, 220);
  const frame = (now) => {
    const t = clamp((now - t0) / dur),
      e = ease(t),
      s = Math.sin(Math.PI * e);
    mat.uniforms.t.value = e;
    mat.uniforms.lift.value = lift / box.width; // in the card's scaled units
    card.scale.z = box.width;
    shadow.position.set(cx + s * 18, cy - s * 30, -1);
    shadow.scale.set(
      box.width * (1.35 + s * 0.35),
      box.height * (1.35 + s * 0.35),
      1,
    );
    shadow.rotation.z = card.rotation.z;
    shadow.material.opacity = 0.28 - s * 0.12;
    mat.uniforms.L.value
      .set(-0.4 + tilt.x * 0.3, 0.5 - tilt.y * 0.3, 0.8)
      .normalize();
    S.draw();
    if (t < 1) return requestAnimationFrame(frame);
    pol.classList.add("fx-now");
    done();
    void pol.offsetWidth; // land on the CSS state without its own transition
    pol.style.visibility = "";
    requestAnimationFrame(() => {
      pol.classList.remove("fx-now");
      S.cv.style.display = "none";
      busy = false;
    });
  };
  requestAnimationFrame(frame);
  return true;
}



// ---- 3b. a photo with no back note lifts off the page into the big view, and drops back ----
let lifted = null; // { pol, tex, box, end } of the card that is up
function travel(pol, up, done) {
  const { T, S, mat, card, shadow } = P;
  busy = true;
  let box, tx;
  if (!up && lifted?.pol === pol) ({ box, tex: tx } = lifted);
  else {
    pol.classList.add("fx-measure");
    box = pol.querySelector(".in").getBoundingClientRect();
    pol.classList.remove("fx-measure");
  }
  // where it lands: as big as fits the screen, like the big view
  const k = Math.min((innerWidth * 0.9) / box.width, (innerHeight * 0.78) / box.height);
  if (!tx) {
    const face = pol.querySelector(".front");
    pol.classList.add("fx-measure");
    tx = tex(T, snap(face, box, Math.min(Math.min(devicePixelRatio || 1, 2) * k, 2048 / box.width)), false);
    pol.classList.remove("fx-measure");
  }
  if (up) lifted?.tex !== tx && lifted?.tex?.dispose();
  lifted = { pol, tex: tx, box };
  mat.uniforms.front.value = tx;
  mat.uniforms.back.value = tx;
  mat.uniforms.t.value = 0; // no turning over: the whole card moves
  mat.uniforms.lift.value = 0;
  mat.uniforms.bend.value = 0;
  const deg = parseFloat(getComputedStyle(pol).getPropertyValue("--r")) || 0;
  const cx = box.left + box.width / 2 - innerWidth / 2,
    cy = innerHeight / 2 - (box.top + box.height / 2);
  const side = cx > 0 ? -1 : 1; // swing toward the middle of the screen
  S.cv.style.display = "block";
  pol.style.visibility = "hidden";
  const t0 = performance.now(),
    dur = up ? 700 : 560,
    arc = Math.min(innerWidth * 0.35, 160);
  const frame = (now) => {
    const t = clamp((now - t0) / dur),
      e = ease(up ? t : 1 - t),
      s = Math.sin(Math.PI * e),
      g = 1 + (k - 1) * e;
    card.position.set(cx * (1 - e), cy * (1 - e), s * arc);
    card.scale.set(box.width * g, box.height * g, box.width * g);
    card.rotation.set(-s * 0.22, side * s * 0.45, ((-deg * Math.PI) / 180) * (1 - e));
    shadow.position.set(card.position.x + s * 20, card.position.y - s * 34, -1);
    shadow.scale.set(box.width * g * (1.3 + s * 0.4), box.height * g * (1.3 + s * 0.4), 1);
    shadow.rotation.z = card.rotation.z;
    shadow.material.opacity = (0.28 - s * 0.1) * (1 - e * 0.85);
    mat.uniforms.L.value.set(-0.4 + tilt.x * 0.3, 0.5 - tilt.y * 0.3, 0.8).normalize();
    S.draw();
    if (t < 1) return requestAnimationFrame(frame);
    if (up) {
      done(); // the real card takes over where the 3D one landed, in the same frame
      pol.style.visibility = "";
      S.cv.style.display = "none";
      busy = false;
    } else {
      pol.style.visibility = "";
      S.cv.style.display = "none";
      busy = false;
      done?.();
    }
  };
  frame(t0); // draw the first frame now, before the card is hidden, so there is no empty frame
  return true;
}
// pol: a .pol showing its front; done(): open the big view. Returns false if it can't run.
export function lift(pol, done) {
  if (busy) return true;
  if (still) return false;
  if (!live()) { polaroidStage().catch(() => {}); return false; }
  return travel(pol, true, done);
}
// after the big view closes: the card drops back into its place
export function drop(pol) {
  if (busy || still || !live()) return false;
  return travel(pol, false);
}

