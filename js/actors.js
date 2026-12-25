/* Fuseline: people, their weapons and the first-person view. Poses are worked out from the
   simulation every frame (gait, aim, reloads, falls); nothing is a stored animation. */
'use strict';
(() => {
  const { M4, clamp, lerp, smooth, wrap, fwd, recoil, KILN, WEIR, MOVE } = FL, J = FL.JOINTS, V3 = (x, y, z) => [x, y, z];
  const VS = `layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in uvec4 aX; uniform mat4 uVP; uniform mat4 uB[16]; out vec3 vP; out vec3 vN; out vec4 vC; out vec3 vO; out float vE; out float vF;
void main(){ float w=float(aX.z)/255.; mat4 m=uB[aX.x]*(1.-w)+uB[aX.y]*w; vec4 p=m*vec4(aP,1.); vP=p.xyz; vN=mat3(m)*aN.xyz; vF=aN.w; vC=aC; vO=aP; vE=float(aX.w)/255.*8.; gl_Position=uVP*p; }`;
  /* Skin with the picture of a face over the front of it, and hair. vF comes from the mesh: -1 is hair, 0 neither, 1 all picture.
     Hair is seen from inside too, where it hangs past the face: there it is darker, and lit from the side we look at. */
  const FACE_GLSL = `uniform sampler2D uFace; vec3 faced(vec3 alb, vec3 p, float f){ if(f<-.5){ vec2 q=vec2(atan(p.x,-p.z)*1.1+p.y*.9,p.y*.8); return alb*(.45+.6*texture(uNoise,q*vec2(4.,1.)).r+.6*texture(uNoise,q*vec2(15.,1.6)).g); } if(f<.03) return alb; vec3 c=pow(texture(uFace,vec2(.5-p.x/${FL.PIC.w},1.-(p.y-${FL.PIC.y})/${FL.PIC.h})).rgb,vec3(2.2)); return mix(alb,c,clamp((f-.08)/.9,0.,1.)); }`;
  const FS = FL.GLSL.COMMON + FACE_GLSL + `in float vF; in vec3 vP; in vec3 vN; in vec4 vC; in vec3 vO; in float vE; out vec4 o; uniform vec3 uSH[4]; uniform vec4 uTint; uniform vec4 uGlaze; uniform float uRim; void main(){ vec3 N=normalize(vN); vec3 alb=vC.rgb*vC.rgb; float a=texture(uNoise,vO.xy*3.1+vO.z*1.7).r,b=texture(uNoise,vO.zy*9.+vO.x*5.).g; if(abs(vF)<.03) alb*=(.8+.4*a)*(.86+.28*b); alb=faced(alb,vO,vF); if(vF<-.5){ vec3 V=normalize(uEye-vP); float q=min(0.,dot(N,V)); N-=2.*q*V; alb*=1.-.5*smoothstep(0.,.3,-q); } alb=mix(alb,uTint.rgb,uTint.a); float g=vC.a*(.7+.6*b); if(uGlaze.a>0.){ float w=texture(uNoise,vec2(vO.y*1.9+vO.x*.7,.37)).r-.5,q=-vO.z-.015+w*.12+.012*sin(vO.y*95.+vO.x*60.),m=smoothstep(0.,.004,q),pool=smoothstep(.03,0.,q)*m,cr=texture(uNoise,vO.zy*5.+vO.x*3.).g; vec3 gl=uGlaze.rgb*(.72+.6*cr)*(1.-.45*pool); gl=mix(gl,gl*1.5+.03,smoothstep(.62,.8,texture(uNoise,vO.zy*2.3+.2).r)); alb=mix(alb,gl,m*.94); g=mix(g,.62,m); } vec3 E=max(vec3(0),uSH[0]+.6667*vec3(dot(uSH[1],N),dot(uSH[2],N),dot(uSH[3],N))); vec3 c=shade(alb,N,N,vP,E,g,1.,alb*vE); float r=pow(1.-max(0.,dot(N,normalize(uEye-vP))),3.); c+=E*r*uRim; o=outc(fog(c,vP)); }`;
  const DVS = 'layout(location=0) in vec3 aP; layout(location=3) in uvec4 aX; uniform mat4 uVP; uniform mat4 uB[16]; void main(){ float w=float(aX.z)/255.; gl_Position=uVP*(uB[aX.x]*(1.-w)+uB[aX.y]*w)*vec4(aP,1.); }';
  /* uL is where the light comes from, and how strong it is; uV is where we look from. */
  const IFS = 'uniform sampler2D uNoise; ' + FACE_GLSL + 'in float vF; in vec3 vP; in vec3 vN; in vec4 vC; in vec3 vO; in float vE; out vec4 o; uniform vec4 uL; uniform vec3 uV; void main(){ vec3 N=normalize(vN),L=normalize(uL.xyz); float d=max(0.,dot(N,L))*.95+.42+.25*max(0.,N.y); vec3 h=normalize(L+uV); vec3 c=faced(vC.rgb*vC.rgb,vO,vF)*d*uL.w+pow(max(0.,dot(N,h)),24.)*vC.a*.5+vC.rgb*vE*.3; c=c/(1.+c*.35); o=vec4(pow(c,vec3(.4545)),1.); }';
  const HANDS = new Float32Array(16); // all zero: hides whatever it is applied to

  /* Elbow or knee: where the middle joint goes, bending towards the hint. */
  const ik = (a, t, l1, l2, h) => { let d = [t[0] - a[0], t[1] - a[1], t[2] - a[2]], L = Math.hypot(...d) || 1e-4; const m = Math.min(L, (l1 + l2) * 0.999); d = d.map(v => v / L); const x = clamp((l1 * l1 - l2 * l2 + m * m) / (2 * m), -l1, l1), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), k = h[0] * d[0] + h[1] * d[1] + h[2] * d[2]; let p = [h[0] - d[0] * k, h[1] - d[1] * k, h[2] - d[2] * k]; const q = Math.hypot(...p) || 1; p = p.map(v => v / q); return [[0, 1, 2].map(i => a[i] + d[i] * x + p[i] * y), [0, 1, 2].map(i => a[i] + d[i] * m)]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const setBone = (B, i, p, y, z) => { const m = B[i]; M4.bone(m, p[0], p[1], p[2], y[0], y[1], y[2], z[0], z[1], z[2]); return m; };
  const GUN = {}; // per weapon: support point, muzzle, magazine
  /* Looks something up, and makes it when it is not there. Only the ones that were used last are kept. */
  const keep = (map, key, most, make) => {
    const v = map.get(key) || make(); map.delete(key); map.set(key, v); // the newest is last
    if (map.size > most) { const [k, old] = map.entries().next().value; old.free(); map.delete(k); }
    return v;
  };
  /* Characters that look the same share a body, and those with the same face share its picture. */
  const bodyKey = (kind, look, woman, fine) => (look ? [kind, !!fine, look.skin, !!look.photo, ...Object.keys(FL.LOOKS).map(k => look[k])].join() : `${kind},${!!woman}`);
  const faceKey = (look, fine) => [!!fine, look.body, look.skin, look.shade, look.photo ? 0 : look.beard].join();
  /* Someone who stands still with empty hands. */
  const AT_EASE = { yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, duck: 0, ground: true, item: null, act: null, ease: true };
  const two = w => w && w.cls !== 'pistol' && w.cls !== 'melee' && w.cls !== 'nade' && w.cls !== 'charge';

  class Pose {
    constructor() { this.B = Array.from({ length: 16 }, () => M4.make()); this.skin = new Float32Array(256); this.gun = M4.make(); this.ph = Math.random(); this.sp = 0; this.ly = 0; this.pit = 0; this.kick = 0; this.flinch = 0; this.air = 0; this.rag = null; this.duck = 0; this.tilt = 0; this.sw = 9; }
    /* p = simulated person, x y z = drawn position */
    update(p, x, y, z, dt, t) {
      const B = this.B, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), F = [-sy, 0, -cy], R = [cy, 0, -sy], v = Math.hypot(p.vx, p.vz), k = 1 - Math.exp(-dt * 12); this.sp += (v - this.sp) * k; this.pit += (p.pitch - this.pit) * (1 - Math.exp(-dt * 20)); this.duck += (p.duck - this.duck) * (1 - Math.exp(-dt * 18)); this.kick *= Math.exp(-dt * 13); this.flinch *= Math.exp(-dt * 9); this.sw += dt; this.air += ((p.ground ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 14));
      const f = p.vx * F[0] + p.vz * F[2], s = p.vx * R[0] + p.vz * R[2], back = f < -0.4 ? -1 : 1; let ly = v > 0.5 ? Math.atan2(-s * back, Math.abs(f) + 0.2) : 0; ly = clamp(ly, -1.1, 1.1); this.ly += (ly - this.ly) * (1 - Math.exp(-dt * 9)); const d = this.duck, it = p.item, w = it ? it.w : null, act = p.act, low = act ? 1 : 0;
      const run = clamp(this.sp / 5.5, 0, 1), stride = lerp(0.75, 1.75, run) * lerp(1, 0.7, d); this.ph = (this.ph + this.sp * dt / Math.max(0.6, stride)) % 1; const bob = Math.abs(Math.sin(this.ph * 6.283)) * 0.045 * run, dd = Math.max(d, low), H = lerp(0.95, 0.53, dd) - 0.03 * run + bob - 0.02 + this.air * 0.03;
      const py = p.yaw + this.ly * 0.75, pf = [-Math.sin(py), 0, -Math.cos(py)], pr = [Math.cos(py), 0, -Math.sin(py)], lean = lerp(0.03, 0.2, dd) + run * 0.1 * Math.sign(f + 0.01) * (Math.abs(f) / (v + 0.1)), P = [x - F[0] * lean * 0.25, y + H, z - F[2] * lean * 0.25];
      /* trunk */
      const tw = two(w) && !act ? -0.5 : -0.12, cyaw = p.yaw + tw, cf = [-Math.sin(cyaw), 0, -Math.cos(cyaw)], pl = -Math.min(0, this.pit) * 0.35 - Math.max(0, this.pit) * 0.2 + low * 0.35; let up = [F[0] * (lean + pl), 1, F[2] * (lean + pl)]; const ul = Math.hypot(...up); up = up.map(q => q / ul);
      setBone(B, 0, P, [lerp(0, up[0], 0.5), 1, lerp(0, up[2], 0.5)], [-pf[0], 0, -pf[2]]); const ch = [P[0] + up[0] * 0.15, P[1] + up[1] * 0.15, P[2] + up[2] * 0.15]; setBone(B, 1, ch, up, [-cf[0], 0, -cf[2]]); const nk = [ch[0] + up[0] * 0.37, ch[1] + up[1] * 0.37, ch[2] + up[2] * 0.37];
      const hp = this.pit * 0.75 + this.flinch * 0.4, hf = fwd(p.yaw, hp); setBone(B, 2, nk, [-Math.sin(-hp) * 0 + F[0] * -Math.sin(hp), Math.cos(hp), F[2] * -Math.sin(hp)], [-hf.x, -hf.y, -hf.z]);
      /* legs */
      for (const g of [-1, 1]) {
        const hb = g < 0 ? 9 : 12, hip = [P[0] + pr[0] * g * 0.095, P[1] - 0.02, P[2] + pr[2] * g * 0.095], ph = (this.ph + (g < 0 ? 0 : 0.5)) % 1, A = Math.min(0.42, this.sp * 0.115), sw = ph < 0.5 ? 0 : (ph - 0.5) * 2, off = ph < 0.5 ? lerp(1, -1, ph * 2) : lerp(-1, 1, smooth(0, 1, sw)), lift = ph < 0.5 ? 0 : Math.sin(sw * 3.1416) * lerp(0.07, 0.24, run) * Math.min(1, this.sp), mv = v > 0.2 ? [p.vx / v, 0, p.vz / v] : pf, st = 1 - Math.min(1, this.sp * 1.2), W = lerp(0.1, 0.15, dd);
        let foot = [x + pr[0] * g * W + mv[0] * off * A + F[0] * st * (g < 0 ? 0.13 : -0.14) * (1 + dd * 0.9), y + 0.09 + lift * (1 - st), z + pr[2] * g * W + mv[2] * off * A + F[2] * st * (g < 0 ? 0.13 : -0.14) * (1 + dd * 0.9)]; if (dd > 0.5 && g > 0 && st > 0.5) foot[1] += 0.06 * dd; if (this.air > 0.02) foot = mix3(foot, [hip[0] + F[0] * (g < 0 ? 0.2 : -0.12), hip[1] - (g < 0 ? 0.52 : 0.66), hip[2] + F[2] * (g < 0 ? 0.2 : -0.12)], this.air);
        const [kn, an] = ik(hip, foot, 0.43, 0.41, [pf[0] + pr[0] * g * 0.18, 0.1, pf[2] + pr[2] * g * 0.18]); setBone(B, hb, hip, sub(hip, kn), [-pf[0], 0.001, -pf[2]]); setBone(B, hb + 1, kn, sub(kn, an), [-pf[0], 0.001, -pf[2]]); const toe = (ph > 0.5 ? Math.sin(sw * 3.14) * 0.5 : 0) * run + (dd > 0.5 && g > 0 ? 0.7 * dd : 0); setBone(B, hb + 2, an, [pf[0] * toe * 0.8, 1, pf[2] * toe * 0.8], [-pf[0], 0, -pf[2]]);
      }
      this.arms(p, w, nk, up, F, R, t, run, act); this.finish(); return this;
    }
    arms(p, w, nk, up, F, R, t, run, act) {
      const B = this.B, f = fwd(p.yaw, this.pit), A = [f.x, f.y, f.z], U = [-Math.sin(this.pit) * F[0], Math.cos(this.pit), -Math.sin(this.pit) * F[2]], S = [nk[0], nk[1] - 0.075, nk[2]], at = (a, r, u) => [0, 1, 2].map(i => S[i] + A[i] * a + R[i] * r + U[i] * u); const g = this.gun, I = w ? GUN[w.id] : null; let L = null, cup = false, gl = false, rel = 0;
      if (act) { const c = at(0.3, 0, -0.62), q = Math.sin(t * 9) * 0.02; M4.trs(g, c[0] + R[0] * 0.1, c[1] + q, c[2] + R[2] * 0.1, p.yaw, -0.5, 0); L = [c[0] - R[0] * 0.12, c[1] - q, c[2] - R[2] * 0.12]; }
      else if (two(w)) { const T = p.reloadEnd ? clamp(1 - (p.reloadEnd - t) / w.rel, 0, 1) : 0; rel = T ? Math.sin(Math.min(1, T * 4) * 1.57) * Math.min(1, (1 - T) * 5) : 0; const q = at((w.cls === 'mg' ? 0.2 : 0.27) - this.kick * 0.05, 0.115, -0.06 - rel * 0.09 - run * 0.0 + this.kick * 0.012); M4.trs(g, q[0], q[1], q[2], p.yaw + rel * 0.35, this.pit - rel * 0.25 + this.kick * 0.09, rel * 0.35); const sup = I.sup || [0, 0.03, -0.24], mg = I.magAt || [0, -0.06, -0.11]; cup = true; let pt = sup; if (T && !w.shells) { const belt = [-0.05, -0.34, 0.12]; pt = T < 0.16 ? mix3(sup, mg, T / 0.16) : T < 0.4 ? mix3(mg, belt, (T - 0.16) / 0.24) : T < 0.66 ? mix3(belt, mg, (T - 0.4) / 0.26) : T < 0.74 ? mg : mix3(mg, sup, Math.min(1, (T - 0.74) / 0.16)); } else if (T) pt = mix3([0, 0, -0.02], [-0.05, -0.28, 0.1], 0.5 + 0.5 * Math.cos(T * 6.28)); this.lp = pt; L = M4.point(g, ...pt); }
      else if (w && w.cls === 'pistol') { const T = p.reloadEnd ? clamp(1 - (p.reloadEnd - t) / w.rel, 0, 1) : 0; rel = T ? Math.sin(Math.min(1, T * 4) * 1.57) * Math.min(1, (1 - T) * 5) : 0; const q = at(0.47 - this.kick * 0.05, 0.05, -0.05 - rel * 0.12 + this.kick * 0.03); M4.trs(g, q[0], q[1], q[2], p.yaw, this.pit + this.kick * 0.2 + rel * 0.3, rel * 0.5); gl = true; this.lp = T ? mix3([0, -0.01, -0.006], [-0.06, -0.24, 0.1], Math.sin(T * 3.1416)) : [0, -0.008, -0.008]; L = M4.point(g, ...this.lp); }
      else if (p.ease) { const q = at(0.05, 0.255, -0.585); M4.trs(g, q[0], q[1], q[2], p.yaw + 0.15, -1.35, 0); L = at(0.02, -0.265, -0.585); }
      else { const sw = this.sw < 0.4 ? Math.sin(this.sw / 0.4 * 3.14) : 0, pin = p.pin ? 1 : 0, c = Math.sin(this.ph * 6.283) * run; const q = at(0.24 + sw * 0.3 + c * 0.12 - pin * 0.3, 0.22 - sw * 0.26, -0.24 + pin * 0.34 + (w && w.cls === 'charge' ? -0.06 : 0)); M4.trs(g, q[0], q[1], q[2], p.yaw + sw * 0.9, w && w.cls === 'melee' ? -0.55 + sw * 0.5 : 0, w && w.cls === 'melee' ? -0.2 : 0); const l = w && w.cls === 'charge' ? M4.point(g, -0.13, 0, 0) : at(0.2 - c * 0.14 + pin * 0.1, -0.24, -0.27 + pin * 0.12); L = l; gl = true; this.lp = null; }
      const C = B[1], sh = g2 => { const o = [g2 * 0.19, 0.31, 0]; return M4.point(C, ...o); }, SR = sh(1), SL = sh(-1), wr = act ? M4.point(g, 0.02, 0.0, 0.07) : M4.point(g, 0.02, -0.03, 0.078);
      const [er, hr] = ik(SR, wr, 0.29, 0.25, [R[0] * 0.55, -0.8, R[2] * 0.55]); setBone(B, 6, SR, sub(SR, er), [-A[0], 0.01, -A[2]]); setBone(B, 7, er, sub(er, hr), [-A[0], 0.2, -A[2]]); M4.copy(B[8], g);
      let lm = null; if (cup) { lm = M4.make(); M4.mul(lm, g, M4.trs(M4.make(), this.lp[0], this.lp[1], this.lp[2])); M4.copy(B[5], lm); B[15].set(HANDS); } else if (gl) { lm = M4.make(); if (this.lp) M4.mul(lm, g, M4.trs(M4.make(), this.lp[0], this.lp[1], this.lp[2])); else M4.trs(lm, L[0], L[1], L[2], p.yaw, this.pit * 0.3 - 0.3, 0); M4.copy(B[15], lm); B[5].set(HANDS); } else { lm = M4.trs(M4.make(), L[0], L[1], L[2], p.yaw - (p.ease ? 0.15 : 0), p.ease ? -1.35 : -0.5, 0); M4.copy(B[15], lm); B[5].set(HANDS); }
      const wl = cup ? M4.point(lm, -0.03, -0.062, 0.085) : M4.point(lm, -0.02, -0.03, 0.078), [el, hl] = ik(SL, wl, 0.29, 0.25, [-R[0] * 0.5, -0.85, -R[2] * 0.5]); setBone(B, 3, SL, sub(SL, el), [-A[0], 0.01, -A[2]]); setBone(B, 4, el, sub(el, hl), [-A[0], 0.2, -A[2]]);
    }
    finish() { const m = Pose.t || (Pose.t = M4.make()); for (let i = 0; i < 16; i++) { const b = this.B[i], j = J[i]; if (!j) { this.skin.set(b, i * 16); continue; } M4.copy(m, b); m[12] -= b[0] * j[0] + b[4] * j[1] + b[8] * j[2]; m[13] -= b[1] * j[0] + b[5] * j[1] + b[9] * j[2]; m[14] -= b[2] * j[0] + b[6] * j[1] + b[10] * j[2]; this.skin.set(m, i * 16); } }
    /* ---------- falling over ---------- */
    fall(p, imp) {
      const B = this.B, o = i => [B[i][12], B[i][13], B[i][14]], hd = M4.point(B[2], 0, 0.21, 0), an = i => o(i), P = [hd, o(2), o(0), o(3), o(4), M4.point(B[4], 0, -0.25, 0), o(6), o(7), M4.point(B[7], 0, -0.25, 0), o(9), o(10), an(11), o(12), o(13), an(14)];
      const dt = 1 / 60, vx = p.vx * 0.7, vy = p.vy * 0.5, vz = p.vz * 0.7, i3 = imp || [0, 0, 0]; this.rag = { n: 0, P: P.map((q, i) => { const w = i < 2 ? 1.5 : i === 2 || i === 3 || i === 6 ? 1 : i > 8 ? 0.15 : 0.5; return { p: q, o: [q[0] - (vx + i3[0] * w + (Math.random() - 0.5) * 0.7) * dt, q[1] - (vy + i3[1] * w * 0.5) * dt, q[2] - (vz + i3[2] * w + (Math.random() - 0.5) * 0.7) * dt] }; }), C: [], hold: p.item && two(p.item.w) ? 0.2 : 0 };
      const D = (a, b, k = 1, min) => { this.rag.C.push([a, b, Math.hypot(...sub(P[a], P[b])), k, min]); }; for (const [a, b] of [[0, 1], [1, 2], [1, 3], [1, 6], [3, 6], [2, 9], [2, 12], [9, 12], [3, 2], [6, 2], [3, 9], [6, 12], [3, 12], [6, 9], [1, 9], [1, 12], [3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14]]) D(a, b); D(0, 3, 0.5, 0.8); D(0, 6, 0.5, 0.8); D(0, 2, 0.6, 0.85); D(10, 13, 0.4, 0.5); D(11, 14, 0.4, 0.4); D(10, 1, 0.3, 0.62); D(13, 1, 0.3, 0.62); D(5, 2, 0.3, 0.5); D(8, 2, 0.3, 0.5); D(11, 9, 0.5, 0.45); D(14, 12, 0.5, 0.45);
    }
    ragStep(world, dt) {
      const G = this.rag; G.acc = (G.acc || 0) + Math.min(dt, 0.05); while (G.acc >= 1 / 60) {
        G.acc -= 1 / 60; if (G.n++ > 260) { G.acc = 0; return; } const T = Pose.T || (Pose.T = {}), damp = G.n > 200 ? 0.8 : 0.985; for (const q of G.P) { const [x, y, z] = q.p, vx = (x - q.o[0]) * damp, vy = (y - q.o[1]) * damp - 9.8 * 1.25 / 3600, vz = (z - q.o[2]) * damp; q.o = [x, y, z]; q.p = [x + vx, y + vy, z + vz]; }
        for (let it = 0; it < 7; it++) for (const [a, b, L, k, min] of G.C) { const p = G.P[a].p, q = G.P[b].p, d = sub(q, p), l = Math.hypot(...d) || 1e-5; const want = min ? L * min : L; if (min && l > want) continue; const e = (l - want) / l * 0.5 * k; for (let i = 0; i < 3; i++) { p[i] += d[i] * e; q[i] -= d[i] * e; } }
        G.P.forEach((q, i) => { const r = i === 0 ? 0.1 : i < 4 || i === 6 || i === 9 || i === 12 ? 0.09 : 0.055, [ox, oy, oz] = q.o; world.trace(ox, oy, oz, q.p[0], q.p[1], q.p[2], r, r, r, MOVE, T); if (T.start || T.all) { q.p[1] += 0.012; q.o[1] = q.p[1]; return; } if (T.f < 1) { const rx = q.p[0] - T.x, ry = q.p[1] - T.y, rz = q.p[2] - T.z, n = rx * T.nx + ry * T.ny + rz * T.nz, sx = rx - n * T.nx, sy = ry - n * T.ny, sz = rz - n * T.nz; q.p = [T.x + T.nx * 0.002 + sx * 0.4, T.y + T.ny * 0.002 + sy * 0.4, T.z + T.nz * 0.002 + sz * 0.4]; const vv = [T.x - ox, T.y - oy, T.z - oz], vn = vv[0] * T.nx + vv[1] * T.ny + vv[2] * T.nz; q.o = [q.p[0] - (vv[0] - vn * T.nx) * 0.55, q.p[1] - (vv[1] - vn * T.ny) * 0.55 + Math.min(0, 0), q.p[2] - (vv[2] - vn * T.nz) * 0.55]; } });
      }
    }
    ragPose() { const G = this.rag, q = i => G.P[i].p, B = this.B, hx = sub(q(12), q(9)), sx = sub(q(6), q(3)), up = sub(q(1), q(2)), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], zp = cr(hx, up), zc = cr(sx, up); setBone(B, 0, q(2), up, zp); const u = Math.hypot(...up) || 1; setBone(B, 1, [0, 1, 2].map(i => q(2)[i] + up[i] / u * 0.15), up, zc); setBone(B, 2, q(1), sub(q(0), q(1)), zc); for (const [b, a, c, e] of [[3, 3, 4, 5], [6, 6, 7, 8]]) { setBone(B, b, q(a), sub(q(a), q(c)), zc); setBone(B, b + 1, q(c), sub(q(c), q(e)), zc); } for (const [b, a, c, e] of [[9, 9, 10, 11], [12, 12, 13, 14]]) { setBone(B, b, q(a), sub(q(a), q(c)), zp); setBone(B, b + 1, q(c), sub(q(c), q(e)), zp); const s = sub(q(c), q(e)); setBone(B, b + 2, q(e), [s[0] + zp[0] * -0.4, s[1] + 0.1, s[2]], zp); } const hr = M4.mul(M4.make(), B[7], M4.trs(M4.make(), -0.02, -0.33, 0, 0, -1.4, 0)); M4.copy(B[8], hr); M4.copy(B[15], M4.mul(M4.make(), B[4], M4.trs(M4.make(), 0.02, -0.33, 0, 0, -1.4, 0))); B[5].set(HANDS); this.finish(); }
  }

  /* ---------- first-person view ---------- */
/* The gun in your hands has its own lens, so it keeps its size on screen in narrow windows. */
  const viewFov = a => Math.min(1.75, 2 * Math.atan(0.613 * Math.max(1, 1.5 / a)));
  class ViewModel {
    constructor() { this.kick = 0; this.kv = 0; this.side = 0; this.lag = [0, 0]; this.bobT = 0; this.sp = 0; this.dip = 0; this.id = null; this.sinceDraw = 9; this.slash = 9; this.alt = 0; this.toss = 9; this.insp = -1; this.gun = M4.make(); this.gun2 = M4.make(); this.sc = 0; this.hand = 0; }
    shot(w) { this.kv += { pistol: 7, smg: 5.5, rifle: 8, mg: 8, shotgun: 17, sniper: 18 }[w.cls] || 6; this.side = (Math.random() - 0.5) * 1.2; this.insp = -1; if (w.dual) this.hand ^= 1; }
    /* cam = camera in world space; returns draw list */
    update(p, cam, dt, t, look) {
      const w = p.item ? p.item.w : null; if (!w) return null; const id = p.act && p.act.kind === 'cut' ? 'cutter' : w.id; if (this.id !== id) { this.id = id; this.sinceDraw = 0; this.insp = -1; } this.sinceDraw += dt; this.slash += dt; this.toss += dt; if (this.insp >= 0) { this.insp += dt; if (this.insp > 3.4) this.insp = -1; }
      this.kv += (-this.kick * 260 - this.kv * 24) * dt; this.kick = clamp(this.kick + this.kv * dt, -0.2, 1.4); const v = Math.hypot(p.vx, p.vz); this.sp += ((p.ground ? v : 0) - this.sp) * (1 - Math.exp(-dt * 10)); this.bobT += this.sp * dt * 1.35; this.dip *= Math.exp(-dt * 8); for (const i of [0, 1]) this.lag[i] += (clamp(look[i] * 0.55, -0.09, 0.09) - this.lag[i]) * (1 - Math.exp(-dt * 11));
      const b = Math.min(1, this.sp / 6), bx = Math.sin(this.bobT) * 0.009 * b, by = -Math.abs(Math.cos(this.bobT)) * 0.009 * b, out = clamp(1 - this.sinceDraw / 0.38, 0, 1), dr = out * out, br = Math.sin(t * 1.7) * 0.0016, I = GUN[id] || {}, L = M4.make(), list = []; let X = 0.098, Y = -0.128, Z = -0.33, ry = 0.02, rx = 0, rz = 0; const cls = id === 'cutter' ? 'tool' : w.cls;
      let hl = 'cup', lp = (I.sup || [0, 0.03, -0.25]).slice(), Lm = null; const T = p.reloadEnd && w.rel ? clamp(1 - (p.reloadEnd - t) / w.rel, 0, 1) : 0, ez = (a, c) => smooth(a, c, T);
      if (cls === 'pistol') { X = 0.082; Y = -0.112; Z = -0.36; hl = 'gripL'; lp = [0, -0.012, -0.01]; } if (cls === 'smg') Z = -0.35; if (cls === 'mg') { Y = -0.15; Z = -0.34; } if (id === 'stoat' || id === 'osprey') Z = -0.36; if (cls === 'sniper') { Y = -0.135; Z = -0.32; }
      if (T) {
        const hold = Math.sin(Math.min(1, T * 5) * 1.57) * Math.min(1, (1 - T) * 6);
        if (w.shells) { rz += hold * 0.45; rx += hold * 0.18; Y += hold * 0.03; const u = T; lp = mix3([-0.01, -0.005, -0.04], [-0.12, -0.2, 0.1], 0.5 + 0.5 * Math.cos(u * 6.283)); }
        else if (cls === 'pistol') { rz += hold * 0.35; rx += hold * 0.32; Y += hold * 0.035; Z += hold * 0.05; const mg = [0, -0.1, 0.02], bl = [-0.12, -0.36, 0.14]; lp = T < 0.18 ? mix3(lp, mg, ez(0, 0.18)) : T < 0.42 ? mix3(mg, bl, ez(0.18, 0.42)) : T < 0.68 ? mix3(bl, mg, ez(0.42, 0.66)) : T < 0.84 ? mix3(mg, [0, 0.055, 0.03], ez(0.7, 0.8)) : mix3([0, 0.055, 0.06], [0, -0.01, -0.01], ez(0.86, 0.96)); }
        else { rz += hold * 0.42; rx += hold * 0.12; Y += hold * 0.02; Z += hold * 0.03; const mg = I.magAt || [0, -0.075, -0.115], bl = [-0.14, -0.42, 0.1], sp = lp, bo = [0.02, 0.07, -0.05]; lp = T < 0.16 ? mix3(sp, mg, ez(0.02, 0.15)) : T < 0.38 ? mix3(mg, bl, ez(0.17, 0.38)) : T < 0.62 ? mix3(bl, mg, ez(0.38, 0.6)) : T < 0.78 ? mix3(mg, bo, ez(0.65, 0.76)) : mix3(bo, sp, ez(0.8, 0.95)); if (T > 0.16 && T < 0.2) Y -= 0.006; if (T > 0.6 && T < 0.65) Y += 0.012; if (T > 0.76 && T < 0.83) rx += 0.05; }
      }
      const K = this.kick; Z += K * 0.05; rx += K * 0.055; Y += K * 0.004; rz += K * this.side * 0.03;
      if (this.insp >= 0) { const q = this.insp, a = smooth(0, 0.6, q) * (1 - smooth(2.7, 3.3, q)), c = smooth(1.3, 1.9, q); rz += a * lerp(0.9, -0.55, c); ry += a * lerp(0.75, -0.35, c); rx += a * 0.22; X -= a * 0.03; Y += a * 0.05; if (a > 0.05 && cls !== 'pistol') lp = mix3(lp, [-0.16, -0.32, 0.05], a); else if (a > 0.05) lp = mix3(lp, [-0.14, -0.3, 0.1], a); }
      if (cls === 'melee') { const s = this.slash < 0.42 ? this.slash / 0.42 : -1; X = 0.16; Y = -0.15; Z = -0.36; rx = 0.35; ry = 0.35; rz = -0.35; if (s >= 0) { const q = Math.sin(s * 3.1416), h = this.alt; X -= q * (h ? 0.1 : 0.26); Z -= q * (h ? 0.26 : 0.12); Y += q * 0.05; ry += q * (h ? -0.2 : 1.2); rx -= q * (h ? 1.3 : 0.6); rz += q * 0.5; } hl = null; }
      if (cls === 'nade') { X = 0.13; Y = -0.13; Z = -0.4; ry = 0.3; hl = null; const go = this.toss < 0.35 ? this.toss / 0.35 : -1; if (p.pin && go < 0) { const a = smooth(0, 0.2, t - p.pin.t || 0.2); X += a * 0.07; Y += a * 0.05; Z += a * 0.14; rz -= a * 0.4; } if (go >= 0) { Z -= Math.sin(go * 3.14) * 0.32; Y += Math.sin(go * 3.14) * 0.1; if (go > 0.35) list.hide = true; } }
      if (cls === 'charge') { X = 0.0; Y = -0.2; Z = -0.42; ry = 0; rx = 0.1; hl = 'side'; if (p.act) { Y -= 0.05 + Math.sin(t * 7) * 0.006; Z -= 0.06; rx = -0.5; } } if (cls === 'tool') { X = 0.05; Y = -0.13 + Math.sin(t * 6) * 0.008; Z = -0.42; rx = -0.9; rz = Math.sin(t * 6) * 0.12; hl = null; }
      const s = this.sc; X = lerp(X, 0.0, s * 0.8); Y -= s * 0.02; X += bx + this.lag[0] * 0.35; Y += by + br - dr * 0.26 - this.dip * 0.05 - this.lag[1] * 0.3 + clamp(p.vy * -0.004, -0.02, 0.02) * (p.ground ? 0 : 1); rx -= dr * 0.9 + this.lag[1] * 0.5; ry += dr * 0.25 - this.lag[0] * 0.9; rz += bx * 1.6 + this.lag[0] * 0.8; Y -= p.duck * 0.004; if (w.dual) { X = 0.14; Z = -0.46; }
      M4.trs(L, X, Y, Z, ry, rx, rz); const C = M4.trs(M4.make(), cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.roll || 0), put = (o, m, k) => { const r = M4.mul(M4.make(), C, m); list.push([o, r, k]); return r; }; const gm = M4.mul(M4.make(), C, L); M4.copy(this.gun, gm);
      const arm = (wrist, elbow) => { const d = sub(elbow, wrist), l = Math.hypot(...d), u = d.map(q => q / l), o = [0, 1, 2].map(i => wrist[i] + u[i] * 0.283), m = M4.bone(M4.make(), o[0], o[1], o[2], u[0], u[1], u[2], 0, 0.3, 1); put('arm', m); }; const team = p.team, side = m => { const n = M4.make(); return M4.mul(n, L, m); };
      if (cls === 'charge') { const h1 = side(M4.trs(M4.make(), 0.052, -0.01, 0.012, 0.3, 0, 0)), h2 = side(M4.trs(M4.make(), -0.052, -0.01, 0.012, -0.3, 0, 0)); put('grip', h1); put('gripL', h2); arm(M4.point(h1, 0.02, -0.03, 0.078), [0.27, -0.42, 0.02]); arm(M4.point(h2, -0.02, -0.03, 0.078), [-0.27, -0.42, 0.02]); if (!list.hide) list.push(['gun', gm, id]); list.team = team; return list; }
      if (!list.hide) list.push(['gun', gm, id]); put('grip', L); arm(M4.point(L, 0.021, -0.03, 0.08), cls === 'pistol' ? [0.21, -0.5, -0.02] : [0.27, -0.4, 0.02]);
      if (w.dual) { const m2 = M4.trs(M4.make(), -X, Y + 0.004, Z, -ry, rx * (this.hand ? 1 : 0.6), -rz); const h2 = m2; list.push(['gun', M4.copy(this.gun2, M4.mul(M4.make(), C, m2)), id]); put('gripL', h2); arm(M4.point(h2, -0.021, -0.03, 0.08), [-0.27, -0.4, 0.02]); }
      else if (hl === 'cup' && lp) { const h = side(M4.trs(M4.make(), lp[0], lp[1], lp[2], 0, 0, T && !w.shells ? -0.25 : 0)); put('cup', h); arm(M4.point(h, -0.034, -0.066, 0.086), [-0.2, -0.42, -0.08]); } else if (hl === 'gripL') { const h = side(M4.trs(M4.make(), lp[0], lp[1], lp[2], 0.12, 0, 0)); put('gripL', h); arm(M4.point(h, -0.021, -0.03, 0.08), [-0.2, -0.5, -0.04]); }
      list.team = team; return list;
    }
    muzzle(id, o = [0, 0, 0]) { const m = (GUN[id] || {}).muzzle || [0, 0.05, -0.4]; return M4.point(this.hand && id === 'twins' ? this.gun2 : this.gun, m[0], m[1], m[2], o); }
  }

  /* ---------- drawing ---------- */
  Object.assign(FL.Renderer.prototype, {
    async initActors(step) {
      const G = this.G, gl = G.gl, D = { TAPS: this.q.taps }, up = this.upMesh = m => { const k = m.pack(), vb = G.buf(k.vb), ib = G.buf(k.ib, gl.ELEMENT_ARRAY_BUFFER), vao = G.vao(vb, 24, [[0, 3, gl.FLOAT, false, 0], [1, 4, gl.BYTE, true, 12], [2, 4, gl.UNSIGNED_BYTE, true, 16], [3, 4, gl.UNSIGNED_BYTE, false, 20, true]], ib); return { vao, n: k.n, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(vb); gl.deleteBuffer(ib); } }; };
      this.P.actor = G.program(VS, FS, D); this.P.actorZ = G.program(DVS, 'void main(){}'); this.P.icon = G.program(VS, IFS); this.mesh = { gun: {}, body: new Map(), arms: new Map() }; this.faces = new Map(); this.made = 0; this.noFace = G.tex(1, 1, { data: new Uint8Array(4) }); for (const id of FL.GUNS) { const m = FL.buildGun(id); GUN[id] = { sup: m.sup, muzzle: m.muzzle, magAt: m.magAt }; let lo = [9, 9, 9], hi = [-9, -9, -9]; for (const v of m.v) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[0][i]); hi[i] = Math.max(hi[i], v[0][i]); } this.mesh.gun[id] = Object.assign(up(m), { lo, hi }); } await step(0.6); for (const k of [0, 1, 2]) for (const woman of k < 2 ? [false, true] : [false]) this.bodyOf(k, null, woman); for (const k of [0, 1]) this.armsOf(k); this.one = new Float32Array(256); this.icons = this.makeIcons();
    },
    /* Takes small pictures without a background, w by h pixels. */
    studio(w, h) {
      const G = this.G, gl = G.gl, W = w * 2, H = h * 2, t = G.tex(W, H), z = G.depthTex(W, H, false), f = G.fbo([t], z), px = new Uint8Array(W * H * 4), P = this.P.icon, uNoise = this.tex.noise;
      const [small, big] = [1, 2].map(k => Object.assign(document.createElement('canvas'), { width: w * k, height: h * k }).getContext('2d'));
      return {
        /* view: what the camera sees, as a matrix. light and from: where the light and the camera are. */
        take(mesh, bones, view, light, from, face) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.clearColor(0, 0, 0, 1);
          P.use().set({ uVP: view, uB: bones, uL: light, uV: from, uFace: face, uNoise }); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          const im = big.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); big.putImageData(im, 0, 0); small.clearRect(0, 0, w, h); small.imageSmoothingQuality = 'high'; small.drawImage(big.canvas, 0, 0, w, h); return small.canvas.toDataURL('image/png');
        },
        free() { gl.deleteFramebuffer(f); t.free(); z.free(); }
      };
    },
    makeIcons() { // side pictures of everything you can hold
      const W = 768, H = 288, S = this.studio(W / 2, H / 2), out = {}; this.one.set(M4.make(), 0);
      for (const id of FL.GUNS) { const m = this.mesh.gun[id], w = m.hi[2] - m.lo[2], h = m.hi[1] - m.lo[1], pad = 1.06, s = Math.max(w / W, h / H, 0.24 / W) * pad, cz = (m.hi[2] + m.lo[2]) / 2, cy = (m.hi[1] + m.lo[1]) / 2, V = M4.look(M4.make(), 2, cy, cz, 0, cy, cz), O = M4.ortho(M4.make(), -s * W / 2, s * W / 2, -s * H / 2, s * H / 2, 0.5, 4); out[id] = S.take(m, this.one, M4.mul(M4.make(), O, V), [0.75, 0.75, 0.35, 1.5], [1, 0, 0], this.noFace); }
      S.free(); return out;
    },
    /* The body of someone. look is a person's character; bots have none, and only say whether they are a woman. fine is for
       close up. Bodies and faces are made when they are first needed. */
    bodyOf(kind, look, woman, fine) {
      return keep(this.mesh.body, bodyKey(kind, look, woman, fine), 30,
        () => this.upMesh(FL.buildBody(kind, { woman: look ? look.body === 1 : woman, look, fine })));
    },
    /* The picture over the front of their head: the photo, or a painted face without one and until it has arrived. */
    faceOf(look, fine) {
      if (!look) return this.noFace;
      const photo = look.photo && FL.photoOf(look.photo).picture, G = this.G, gl = G.gl;
      return keep(this.faces, photo ? look.photo : faceKey(look, fine), 24, () => {
        const c = photo || FL.paintFace(look, fine ? 2 : 1), t = G.tex(c.width, c.height, { mips: 7, min: gl.LINEAR_MIPMAP_LINEAR, aniso: 4 });
        gl.bindTexture(gl.TEXTURE_2D, t.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
        return t;
      });
    },
    /* The hands and sleeves that people see of themselves. skin: of bare hands. */
    armsOf(kind, skin = '') {
      return keep(this.mesh.arms, kind ? '1' : `0${skin}`, 8, () => {
        const a = FL.buildArms(kind, skin), up = {};
        for (const k in a) up[k] = this.upMesh(a[k]);
        up.free = () => { for (const k in a) up[k].free(); };
        return up;
      });
    },
    /* The picture at this address is a different one now. */
    newFace(where) {
      const t = this.faces.get(where);
      if (t) t.free();
      this.faces.delete(where);
    },
    /* Body and face of someone in a picture. Making a new character takes a moment, so there is one for each picture at
       most, and others keep a mask on until it is their turn. */
    dressed({ kind, look, woman, fine }) {
      const known = !look || (this.mesh.body.has(bodyKey(kind, look, woman, fine))
        && (this.faces.has(faceKey(look, fine)) || (look.photo && FL.photoOf(look.photo).picture)));
      if (!known && this.made++) return [this.bodyOf(kind, null, look.body === 1), this.noFace];
      return [this.bodyOf(kind, look, woman, fine), this.faceOf(look, fine)];
    },
    /* Makes everyone in a match before it is shown. Their photos are asked for, and appear when they arrive. */
    meet(people) {
      for (const q of people) { this.made = 0; this.dressed(q); }
    },
    /* Head and shoulders of a character, for the menu. */
    portrait(look, kind, size) {
      const S = this.studio(size, size), P = new Pose().update(AT_EASE, 0, 0, 0, 1, 0), V = M4.look(M4.make(), 0.42, 1.68, -1.5, 0.012, 1.585, 0), O = M4.persp(M4.make(), 0.31, 1, 0.2, 5);
      const out = S.take(this.bodyOf(kind, look, false, true), P.skin, M4.mul(O.slice(), O, V), [0.8, 0.75, -1, 1.15], [0.27, 0.06, -0.96], this.faceOf(look, true));
      S.free(); return out;
    },
    /* scene.people: [{pose, kind, look, woman, fine, w}]  scene.things: [{id, m}]
       scene.light: { sun, sky }, when everyone stands in this light instead of the light of the place */
    prepActors(S) { this.list = []; this.made = 0; const o = new Float32Array(12), add = (mesh, skin, x, y, z, rim, tint, own, face = this.noFace) => { if (S.light) o.set(S.light.sky); else this.sh(x, y, z, o); const h = [[o[0], o[1], o[2]], [o[3], o[4], o[5]], [o[6], o[7], o[8]], [o[9], o[10], o[11]]].flat(); this.list.push({ mesh, skin, h: new Float32Array(h), rim, tint, d: Math.hypot(x - this.eye[0], z - this.eye[2]), lo: [x - 1.1, y - 1.3, z - 1.1], hi: [x + 1.1, y + 1.3, z + 1.1], own, face }); }, rigid = m => { const s = new Float32Array(256); s.set(m); return s; };
      for (const q of S.people || []) { const B = q.pose.B[1], x = B[12], y = B[13], z = B[14]; const [body, face] = this.dressed(q); add(body, q.pose.skin, x, y, z, 0.35, q.tint, q.own, face); if (q.w && this.mesh.gun[q.w]) add(this.mesh.gun[q.w], rigid(q.pose.gun), x, y, z, 0.1, null, q.own); } for (const q of S.things || []) add(this.mesh.gun[q.id], rigid(q.m), q.m[12], q.m[13] + 0.2, q.m[14], 0.3, q.tint); },
    drawActors(shadow) { const gl = this.G.gl, P = shadow ? this.P.actorZ : this.P.actor; if (!this.list.length) return; if (shadow) P.use().set({ uVP: this.dm }); else { this.env(P).set({ uGlaze: [0, 0, 0, 0] }); if (this.scene.light) P.set({ uSunC: this.scene.light.sun, uExp: 1 }); gl.enable(gl.CULL_FACE); } for (const a of this.list) { if (shadow ? a.d > 48 : a.own || !this.visible(a.lo, a.hi)) continue; P.put('uB', a.skin); if (!shadow) { P.put('uSH', a.h); P.put('uRim', a.rim); P.put('uTint', a.tint || [0, 0, 0, 0]); P.put('uFace', a.face); } gl.disable(gl.CULL_FACE); gl.bindVertexArray(a.mesh.vao); gl.drawElements(gl.TRIANGLES, a.mesh.n, gl.UNSIGNED_SHORT, 0); } },
    drawView(L) { if (!L.length) return; const gl = this.G.gl, P = this.P.actor, pr = M4.make(), vp = M4.make(); M4.persp(pr, viewFov(this.T.w / this.T.h), this.T.w / this.T.h, 0.02, 12); M4.mul(vp, pr, this.view); this.env(P).set({ uVP: vp, uRim: 0.12, uTint: [0, 0, 0, 0], uFace: this.noFace }); const o = this.sh(...this.eye, new Float32Array(12)); P.put('uSH', new Float32Array([o[0], o[1], o[2], o[3], o[4], o[5], o[6], o[7], o[8], o[9], o[10], o[11]])); gl.disable(gl.CULL_FACE); for (const [k, m, id] of L) { const mesh = k === 'gun' ? this.mesh.gun[id] : this.armsOf(L.team, L.skin)[k]; if (!mesh) continue; P.put('uGlaze', k === 'gun' && L.glaze && FL.W[id] && FL.W[id].cls !== 'nade' && FL.W[id].cls !== 'charge' ? [...L.glaze, 1] : [0, 0, 0, 0]); this.one.set(m, 0); P.put('uB', this.one); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0); } }
  });
  Object.assign(FL, { Pose, ViewModel, AT_EASE, GUN_AT: GUN, viewFov });
})();
