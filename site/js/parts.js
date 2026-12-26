// Small shapes and materials shared by the city and the hotspot.
import * as T from '../lib/three.min.js';
import { rng } from '../lib/sim.js';
export { T };
export function merge(list) { // [geometry, matrix?, colour?] -> one geometry
  const pos = [], nor = [], col = [], v = new T.Vector3(), n = new T.Matrix3(), c = new T.Color();
  for (const [g0, m = new T.Matrix4(), color = '#fff'] of list) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, q = g.attributes.normal; n.getNormalMatrix(m); c.set(color); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(q, i).applyMatrix3(n).normalize(); nor.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); } }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new T.Float32BufferAttribute(col, 3)); return out;
}
export const at = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
export function slab(points, width, bevel = 0.02, round = 0.06, detail = 3) { // a side view, given thickness, with soft edges
  const s = new T.Shape(), n = points.length; points.forEach((p, i) => { const a = points[(i + n - 1) % n], b = points[(i + 1) % n], r = p[2] ?? round, cut = q => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(0.5, r / d); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }, u = cut(a), v = cut(b); i ? s.lineTo(...u) : s.moveTo(...u); s.quadraticCurveTo(p[0], p[1], ...v); });
  let g = new T.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: detail, curveSegments: detail * 2 }); g.translate(0, 0, -(width - bevel * 2) / 2); if (detail > 4) g = soften(g); return g;
}
function soften(g) { // round the shading where faces meet gently, keep real corners sharp
  const p = g.attributes.position, n = g.attributes.normal, at = new Map(), key = i => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`, was = Array.from({ length: p.count }, (_, i) => new T.Vector3().fromBufferAttribute(n, i));
  for (let i = 0; i < p.count; i++) { const k = key(i); at.has(k) ? at.get(k).push(i) : at.set(k, [i]); }
  for (let i = 0; i < p.count; i++) { const v = new T.Vector3(); for (const j of at.get(key(i))) if (was[i].dot(was[j]) > 0.8) v.add(was[j]); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g;
}
export function wood(w, h, base, dark, seed = 4, grain = 260) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), r = rng(seed); g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < grain; i++) { const y = r() * h, a = 1 + r() * 5, f = 0.002 + r() * 0.004, p = r() * 9; g.strokeStyle = dark; g.globalAlpha = 0.03 + r() * 0.13; g.lineWidth = 0.6 + r() * 2.6; g.beginPath(); for (let x = 0; x <= w; x += 24) g.lineTo(x, y + Math.sin(x * f + p) * a * 3 + Math.sin(x * f * 3.1 + p) * a); g.stroke(); } g.globalAlpha = 1; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; }
export function roomLight(renderer, warm = 1) { // a dark room: one lamp, one evening window. Only used for reflections and soft fill.
  const s = new T.Scene(), box = (w, h, d, x, y, z, c, e) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(e), side: T.DoubleSide })); m.position.set(x, y, z); s.add(m); return m; };
  box(40, 24, 40, 0, 6, 0, '#5a4a3c', 0.16); box(9, 7, 0.2, -6, 9, -19, '#a8c4e8', 5); box(5, 0.2, 5, 9, 15, 6, '#ffd9a8', 14 * warm); box(12, 0.2, 2.4, -7, 14, 8, '#ffe8cc', 3);
  const p = new T.PMREMGenerator(renderer), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
}
// Final photo: blur away from the focus line like a close-up lens, film-like tones, darker corners, a little grain.
export class Lens {
  constructor(renderer) { this.r = renderer; const o = { type: T.HalfFloatType, samples: 4 }; this.a = new T.WebGLRenderTarget(4, 4, o); this.b = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.u = { map: { value: null }, dir: { value: new T.Vector2() }, focus: { value: 0.5 }, blur: { value: 1 }, end: { value: 0 }, time: { value: 0 }, expo: { value: 1 } };
    this.m = new T.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 v;uniform sampler2D map;uniform vec2 dir;uniform float focus,blur,end,time,expo;
      vec3 film(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081);return clamp(b*x,0.,1.);}
      void main(){float d=abs(v.y-focus),r=smoothstep(.16,.62,d)*blur;vec3 c=vec3(0.);float s=0.;for(int i=-7;i<=7;i++){float f=float(i)/7.,w=exp(-f*f*2.2);c+=min(texture2D(map,v+dir*f*r).rgb,vec3(12.))*w;s+=w;}c/=s;
      if(end>.5){vec2 q=v-.5;c*=expo*(1.-dot(q,q)*.95);c=film(c);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));c+=(fract(sin(dot(v*917.+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;}gl_FragColor=vec4(c,1.);}` });
    this.s = new T.Scene(); this.s.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.m)); }
  size(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.w = w; this.h = h; }
  shoot(scene, cam, { focus = 0.5, blur = 1, expo = 1 } = {}) { const { r, u } = this, k = 0.011 * blur; r.setRenderTarget(this.a); r.render(scene, cam); u.focus.value = focus; u.blur.value = 1; u.map.value = this.a.texture; u.dir.value.set(k * this.h / this.w, 0); u.end.value = 0; r.setRenderTarget(this.b); r.render(this.s, this.cam); u.map.value = this.b.texture; u.dir.value.set(0, k); u.end.value = 1; u.expo.value = expo; u.time.value = (u.time.value + 0.37) % 7; r.setRenderTarget(null); r.render(this.s, this.cam); }
}
