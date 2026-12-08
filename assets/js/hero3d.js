// HERO 3D — "Estúdio ↔ Cromo"
// Bust with original sculpt colors under studio lights; every few seconds a wave of
// liquid metal rises over it (chrome), holds, then flows back. Head follows the cursor.
// Prototype / tuning playground: hero-lab.html (#estudioMorph).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const CFG = {
  // decimated from EuWebsite2026compressed.glb (3.3M tris) with gltf-transform simplify + draco
  src: 'assets/3d/hero-bust.glb',               // 20% · ~670k tris · 1.3 MB
  srcMobile: 'assets/3d/hero-bust-mobile.glb',  // 10% · ~340k tris · 0.7 MB
  waveDuration: 1.8,   // s, studio → chrome
  holdStudio: 5,       // s (phones: 3 s, so the wave shows up sooner)
  holdChrome: 2.5,     // s
  liquid: 0.015,       // base surface ripple
  edgeColor: '#ee6f22',
  chromeTint: '#f1ede8',
  chromeIridescence: 0.45,
  scale: 1.2,          // bust size in the hero (1 = fits the box)
};

const host = document.getElementById('hero-model');
const hero = document.getElementById('hero');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const smallScreen = coarse || innerWidth <= 875;

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

const NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
`;

// camera framing shared by the 3D and the blurred placeholder image
const VIS = 2 * Math.tan(15 * Math.PI / 180);   // fov 30° → visible height per unit of distance
function framing(w, h) {
  const portrait = innerWidth <= 875 || (innerWidth <= 1080 && innerHeight > innerWidth);
  const fitH = (portrait ? 2.9 : 1.95) / VIS;
  const fitW = (portrait ? 1.9 : 1.45) / (VIS * (w / h));
  return { portrait, z: Math.max(fitH, fitW) / CFG.scale, camY: portrait ? -.55 : .14 };   // desktop: a bit lower so the hair clears the nav
}

// placeholder: blurred still of the bust, same size/position as the 3D, until the first frame renders
function placePlaceholder() {
  const ph = host && host.querySelector('.hero-3d-ph');
  if (!ph) return;
  const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
  const f = framing(w, h), px = h / (VIS * f.z);
  ph.style.height = (1.6 * px) + 'px';
  ph.style.top = (h / 2 + f.camY * px) + 'px';
}
// phones: the URL bar collapsing while scrolling changes the height every few px —
// ignore small height-only changes so the canvas is never re-allocated mid-scroll
function significantResize(prev, w, h) {
  if (!prev.w) return true;
  if (w !== prev.w) return true;
  return !smallScreen || Math.abs(h - prev.h) > prev.h * .2;
}
const phSize = {};
if (host) {
  placePlaceholder();
  new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!significantResize(phSize, w, h)) return;
    phSize.w = w; phSize.h = h; placePlaceholder();
  }).observe(host);
}

async function init() {
  if (!host) return;
  if (!webglOK()) { host.classList.add('no-3d'); return; }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, smallScreen ? 1.25 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 1.2s ease';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);

  // studio environment in brand colors (what the chrome reflects)
  const env = new THREE.Scene();
  env.background = new THREE.Color('#050308');
  const box = new THREE.BoxGeometry(1, 1, 1);
  const panel = (c, i, p, s) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(...p); m.scale.set(...s); env.add(m); };
  panel('#ffffff', 6, [0, 6, 2], [8, .2, 3]);
  panel('#ee6f22', 5, [-6, 1, 1], [.2, 6, 3]);
  panel('#93FF78', 4, [6, 0, -1], [.2, 5, 2]);
  panel('#8a3fa8', 6, [0, 1, -6], [8, 4, .2]);
  panel('#ffffff', 2, [2, -2, 6], [3, 1, .2]);
  const pm = new THREE.PMREMGenerator(renderer);
  const ENV = pm.fromScene(env, 0.04).texture;
  pm.dispose(); box.dispose();

  // load + prepare geometry (GLB has positions + vertex colors only)
  const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(smallScreen ? CFG.srcMobile : CFG.src);
  draco.dispose();
  gltf.scene.updateMatrixWorld(true);
  let headGeo, eyesGeo, eyesMatrix;
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    if (o.name.startsWith('olhos')) { eyesGeo = o.geometry; eyesMatrix = o.matrixWorld.clone(); }
    else headGeo = o.geometry;
  });
  if (!headGeo || !eyesGeo) return;
  headGeo.computeVertexNormals(); eyesGeo.computeVertexNormals();
  headGeo.computeBoundingBox();
  const bb = headGeo.boundingBox, ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  const S = 1.6 / sz.y;
  const norm = new THREE.Matrix4().makeScale(S, S, S).multiply(new THREE.Matrix4().makeTranslation(-ctr.x, -ctr.y, -ctr.z));
  headGeo.applyMatrix4(norm);
  eyesGeo.applyMatrix4(norm.clone().multiply(eyesMatrix));

  // shared uniforms
  const U = {
    uTime: { value: 0 }, uAmp: { value: reduceMotion ? 0 : CFG.liquid }, uFreq: { value: 1.4 }, uSpeed: { value: 0.25 },
    uChrome: { value: 0 }, uEdgeCol: { value: new THREE.Color(CFG.edgeColor) }, uTint: { value: new THREE.Color(CFG.chromeTint) }, uEdgeW: { value: .05 },
  };

  function studioChrome(mat, eyes) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime,uAmp,uFreq,uSpeed; varying vec3 vObjPos;
          ${NOISE}
          float dispF(vec3 p){
            vec3 q = p*uFreq + vec3(0., uTime*uSpeed, uTime*uSpeed*.5);
            return max(snoise(q) + .35, 0.) * uAmp;
          }
          vec3 dispP(vec3 p, vec3 n){ return p + ${eyes ? 'vec3(0.,0.,1.)' : 'n'}*dispF(p); }`)
        .replace('#include <beginnormal_vertex>', `
          vec3 objectNormal = vec3(normal);
          vec3 tng = normalize(abs(normal.y)<.99 ? cross(normal, vec3(0.,1.,0.)) : cross(normal, vec3(1.,0.,0.)));
          vec3 btg = normalize(cross(normal, tng));
          vec3 P0 = dispP(position, normal);
          vec3 P1 = dispP(position + tng*.012, normal);
          vec3 P2 = dispP(position + btg*.012, normal);
          vec3 nn = normalize(cross(P1-P0, P2-P0));
          objectNormal = dot(nn, normal) < 0. ? -nn : nn;
          vObjPos = position;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = P0;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uChrome, uTime, uEdgeW; uniform vec3 uEdgeCol, uTint; varying vec3 vObjPos;
          ${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float cd = mix(-1.2, 1.2, uChrome) - vObjPos.y;
          if (uChrome > .001 && uChrome < .999) cd += snoise(vObjPos*3.2 + vec3(0., uTime*.5, 0.))*.1;   // wavy edge only mid-wave
          float cm = smoothstep(-.025, .025, cd);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTint, cm);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, .1, cm);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          metalnessFactor = mix(metalnessFactor, 1., cm);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += uEdgeCol * smoothstep(uEdgeW, 0., abs(cd)) * 2.5 * step(.001, uChrome) * step(uChrome, .999);`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          #ifdef USE_SHEEN
          material.sheenColor *= (1. - cm);
          #endif`);
    };
    mat.customProgramCacheKey = () => 'studioChrome' + eyes;
    return mat;
  }

  const headMat = studioChrome(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: .5, sheen: 1, sheenRoughness: .35, sheenColor: new THREE.Color('#ff9a6a'),
    clearcoat: .25, clearcoatRoughness: .4, iridescence: .001, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 800],
    envMap: ENV, envMapIntensity: .35,
  }), false);
  const eyeMat = studioChrome(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .05, clearcoat: 1, envMap: ENV, envMapIntensity: 1.2 }), true);

  const root = new THREE.Group(); scene.add(root);
  const holder = new THREE.Group(); root.add(holder);
  holder.add(new THREE.Mesh(headGeo, headMat), new THREE.Mesh(eyesGeo, eyeMat));
  for (const [color, int, pos] of [['#fff1e6', 2.2, [1.5, 2, 3]], ['#ee6f22', 6, [-3, .5, -2.5]], ['#9b4dff', 6, [3, 1.5, -3]], ['#ffffff', .25, [0, -2, 3]]]) {
    const l = new THREE.DirectionalLight(color, int); l.position.set(...pos); root.add(l);
  }

  // layout: fit the bust inside the #hero-model box
  function resize() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const f = framing(w, h);
    camera.position.set(0, f.camY, f.z);
    camera.lookAt(0, f.camY, 0);
    camera.updateProjectionMatrix();
  }
  const glSize = {};
  new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!significantResize(glSize, w, h)) return;
    glSize.w = w; glSize.h = h; resize();
  }).observe(host);
  resize();

  // phones: fade the 3D out fast as soon as the visitor scrolls, then stop rendering
  // so the GPU is free and the rest of the page scrolls smoothly
  let fadeP = 0;
  if (smallScreen) {
    const onScroll = () => {
      fadeP = Math.min(1, Math.max(0, scrollY / (innerHeight * .45)));
      host.style.opacity = String(.9 * (1 - fadeP));
      host.style.visibility = fadeP >= 1 ? 'hidden' : '';
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // input
  const mouse = new THREE.Vector2(), sm = new THREE.Vector2();
  let hasPointer = false;

  // phones: head follows the device tilt (gyroscope). Android gives it freely;
  // iOS needs a permission prompt, so there we keep the slow sway instead.
  let tilt = null, base = null;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let x, y;
    if (ang === 90) { x = e.beta; y = -e.gamma; }
    else if (ang === -90 || ang === 270) { x = -e.beta; y = e.gamma; }
    else if (ang === 180) { x = -e.gamma; y = -e.beta; }
    else { x = e.gamma; y = e.beta; }
    if (!base) base = { x, y };
    base.x += (x - base.x) * .004;   // slowly re-center on however the phone is being held
    base.y += (y - base.y) * .004;
    tilt = { x: clamp((x - base.x) / 22), y: clamp((y - base.y) / 22) };
  }
  const iosNeedsPermission = typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  if (coarse && !reduceMotion && !iosNeedsPermission && 'DeviceOrientationEvent' in window) addEventListener('deviceorientation', onOrient, { passive: true });

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    hasPointer = true;
    mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  }, { passive: true });

  // render only while hero is on screen and tab visible
  let heroVisible = true;
  new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; }, { threshold: 0 }).observe(hero || host);

  const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  let v = 0, target = 0, timer = 0, t = 0;
  const clock = new THREE.Clock();

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .05);
    if (!heroVisible || document.hidden || fadeP >= 1) return;
    t += dt;
    U.uTime.value = t;

    if (!reduceMotion) {
      // automatic studio ↔ chrome cycle
      timer += dt;
      const settled = Math.abs(v - target) < 1e-3;
      if (settled && timer > (target ? CFG.holdChrome : (smallScreen ? 3 : CFG.holdStudio))) { target = 1 - target; timer = 0; }
      if (!settled) { timer = 0; v += Math.sign(target - v) * Math.min(Math.abs(target - v), dt / CFG.waveDuration); }
      const k = ease(v);
      U.uChrome.value = k;
      headMat.envMapIntensity = THREE.MathUtils.lerp(.35, 1.5, k);
      headMat.iridescence = THREE.MathUtils.lerp(.001, CFG.chromeIridescence, k);
      headMat.clearcoat = THREE.MathUtils.lerp(.25, .001, k);
      U.uAmp.value = CFG.liquid + Math.sin(Math.PI * k) * .025;
    }

    // head follows the cursor; touch / no mouse → slow sway (like the old model-viewer)
    let tx, ty;
    if (hasPointer) { tx = mouse.x; ty = mouse.y; }
    else if (tilt) { tx = tilt.x; ty = -tilt.y; }
    else if (!reduceMotion) { tx = Math.sin(t * .7) * .75 + Math.sin(t * 1.9) * .08; ty = Math.sin(t * .45 + 1) * .35; }   // livelier look-around
    else { tx = 0; ty = 0; }
    sm.x = THREE.MathUtils.damp(sm.x, tx, 3, dt);
    sm.y = THREE.MathUtils.damp(sm.y, ty, 3, dt);
    root.rotation.y = sm.x * .55 + (reduceMotion ? 0 : Math.sin(t * .3) * .04);
    root.rotation.x = -sm.y * .22;
    holder.position.y = (reduceMotion ? 0 : Math.sin(t * .8) * .015) + fadeP * .25;
    holder.scale.setScalar(1 - fadeP * .12);

    renderer.render(scene, camera);
    if (canvas.style.opacity !== '1') { canvas.style.opacity = '1'; host.classList.add('is-3d-ready'); }
  });
}

// start after the page is interactive (GLB + normals are heavy)
const start = () => init().catch(err => { console.warn('[hero3d]', err); host && host.classList.add('no-3d'); });
if (document.readyState === 'complete') setTimeout(start, 50);
else addEventListener('load', () => setTimeout(start, 50), { once: true });
