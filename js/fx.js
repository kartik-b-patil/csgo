/* Fuseline: effects. Dust, sparks, tracers, marks on walls, fire, explosions, thick smoke,
   snow and drifting motes. Everything is short-lived and purely visual. */
'use strict';
(() => {
  const { clamp, lerp, smooth, hex, lin, fwd, SHOT, SIGHT } = FL, COMMON = FL.GLSL.COMMON, VCOM = COMMON.replace(/vec3 bump\(.*\n/, ''); // derivatives do not exist in vertex shaders
  const col = h => lin(hex(h)), rnd = (a, b) => a + Math.random() * (b - a), mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]], MARKS = 260, BLOBS = 28, MAXP = 1500;
  const POWDER = [col('#c8562e'), col('#2f9a9c'), col('#e0a83a')], BRASS = col('#c9973f'), WHITE = [1, 1, 1];
  /* How far away the surface behind an effect is, from what the picture kept of it. */
  const LD = `uniform sampler2D uDep; uniform vec2 uInv; float ld(float d){
#ifdef DIST
 return d;
#else
 return 42./(420.05-(d*2.-1.)*419.95);
#endif
}
`;
  const SP_VS = `layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; uniform mat4 uVP; uniform vec3 uR,uU; out vec2 vT; out vec2 vR; flat out vec4 vB; out vec4 vC; out vec3 vP; out float vZ;
void main(){ vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; float s=sin(aB.x),c=cos(aB.x); vR=vec2(q.x*c-q.y*s,q.x*s+q.y*c); vec3 p=aA.xyz+(uR*vR.x+uU*vR.y)*aA.w; vT=q; vB=aB; vC=aC; vP=p; gl_Position=uVP*vec4(p,1.); vZ=gl_Position.w; }`;
  /* kinds: 0 puff, 1 chip, 2 flame, 3 star, 4 glow, 5 ring, 6 fireball */
  const SP_FS = COMMON + LD + `in vec2 vT; in vec2 vR; flat in vec4 vB; in vec4 vC; in vec3 vP; in float vZ; out vec4 o; uniform float uAdd;
void main(){ float r2=dot(vT,vT); if(r2>1.) discard; float r=sqrt(r2),k=vB.y,age=vB.z,f=1.,sd=fract(vC.a*13.7+vB.x*.618+k*.37);
 if(vB.w>0.){ float z=ld(texture(uDep,gl_FragCoord.xy*uInv).r); f=clamp((z-vZ)/vB.w,0.,1.); if(f<=0.) discard; }
 if(uAdd>.5){ float i; if(k<3.5){ float an=atan(vT.y,vT.x),s=pow(abs(cos(an*2.5+sd*6.)),7.)*.75+pow(abs(cos(an*1.5+sd*20.)),14.)*.5; i=smoothstep(.22+.78*s,0.,r)*1.6+smoothstep(.35,0.,r)*2.5; } else if(k<4.5) i=pow(1.-r,2.2); else i=smoothstep(.12,0.,abs(r-.86)); vec3 c=vC.rgb*i*vC.a*f; o=vec4(1.-exp(-c),clamp(lum(c)*.3,0.,1.)); return; }
 float n=texture(uNoise,vT*.16+vec2(vB.x*.31,vB.x*.17)+vec2(0.,-age*.06)).r*.62+texture(uNoise,vT*.43+vec2(vB.x*.7,vB.x*.4)-vec2(age*.1,0.)).g*.38;
 if(k<.5){ float a=smoothstep(.08,.8,1.-r+(n-.5)*1.25-age*.28)*vC.a*f; if(a<.004) discard; vec3 c=fog(vC.rgb*(.82+.28*vR.y+.4*(n-.5)),vP); o=vec4(outc(c).rgb*a,a); }
 else if(k<1.5){ vec2 q=abs(vT); if(max(q.x*.86+q.y*.5,q.y)>.72) discard; o=vec4(outc(vC.rgb*(.8+.35*vR.y)).rgb,1.)*vC.a; }
 else if(k<2.5){ float y=vT.y*.5+.5,n1=texture(uNoise,vec2(vT.x*.2+vB.x*.5,vT.y*.16-uTime*.55+vB.x*.9)).r,n2=texture(uNoise,vec2(vT.x*.45+vB.x*.3,vT.y*.34-uTime*1.1)).g; float b=(1.-y)*1.15-abs(vT.x)*(1.1+y*1.3)+(n1-.5)*1.1+(n2-.5)*.5,a=smoothstep(.02,.35,b)*smoothstep(0.,.1,y)*vC.a*f*smoothstep(1.,.75,r); vec3 c=mix(vec3(.86,.12,.02),vec3(1.,.5,.08),smoothstep(.1,.5,b)); c=mix(c,vec3(1.,.9,.5),smoothstep(.45,.95,b)); o=vec4(c*a*1.12,a*.7); }
 else if(k<5.5){ float a=(k<4.5?pow(1.-r,1.5):smoothstep(.16,.04,abs(r-.82)))*vC.a*f; o=vec4(vC.rgb*a,a); }
 else { float b=1.-r+(n-.5)*1.5,a=smoothstep(.05,.5,b-age*.55)*vC.a*f,h=clamp(b*1.2-age*1.2+.3,0.,1.); vec3 c=mix(vec3(.1,.07,.06),vec3(.93,.25,.04),smoothstep(0.,.35,h)); c=mix(c,vec3(1.,.68,.2),smoothstep(.3,.65,h)); c=mix(c,vec3(1.,.96,.82),smoothstep(.65,1.,h)); o=vec4(c*a,a); } }`;
  const BM_VS = VCOM + `layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; uniform mat4 uVP; out vec2 vT; out vec4 vC; flat out float vS; out float vZ; void main(){ vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1)); vec3 p=mix(aA.xyz,aB.xyz,q.y),d=normalize(aB.xyz-aA.xyz+vec3(1e-5)),e=uEye-p,s=normalize(cross(d,e)+vec3(1e-6)); float w=max(aA.w,length(e)*.0008); p+=s*w*(q.x*2.-1.); vT=vec2(q.x*2.-1.,q.y); vC=aC; vS=aB.w; gl_Position=uVP*vec4(p,1.); vZ=gl_Position.w; }`;
  const BM_FS = COMMON + LD + `in vec2 vT; in vec4 vC; flat in float vS; in float vZ; out vec4 o; uniform float uAdd; void main(){ if(vZ>ld(texture(uDep,gl_FragCoord.xy*uInv).r)+.02) discard; float x=1.-vT.x*vT.x; if(uAdd>.5){ float i=x*x*(vS>.5?1.:smoothstep(0.,.4,vT.y)*smoothstep(1.,.97,vT.y)); vec3 c=vC.rgb*vC.a*i; o=vec4(1.-exp(-c),clamp(lum(c)*.3,0.,1.)); return; } if(vS>.5){ o=vec4(outc(vC.rgb*(.45+.9*x)).rgb,1.)*vC.a; return; } o=vec4(vC.rgb,1.)*vC.a*smoothstep(0.,.5,x); }`;
  const VOL_VS = 'uniform mat4 uVP; uniform vec3 uO,uS; out vec3 vP; void main(){ int b=1<<gl_VertexID; vec3 q=vec3((0x287a&b)!=0?1.:0.,(0x02af&b)!=0?1.:0.,(0x31e3&b)!=0?1.:0.); vP=uO+q*uS; gl_Position=uVP*vec4(vP,1.); }';
  const VOL_FS = COMMON + LD + `in vec3 vP; out vec4 o; uniform sampler3D uVol,uN3; uniform vec3 uO,uS,uF,uAU,uAD,uTint; uniform vec4 uH[6]; uniform float uHs[6]; uniform float uGrow,uFade;
void main(){ vec3 d=normalize(vP-uEye),iv=1./d,a=(uO-uEye)*iv,b=(uO+uS-uEye)*iv,mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),max(mn.z,.06)),t1=min(mx.x,min(mx.y,mx.z)); t1=min(t1,ld(texture(uDep,gl_FragCoord.xy*uInv).r)/max(.05,dot(d,uF))); if(t1<=t0) discard;
 float st=max(.11,(t1-t0)/float(STEPS)),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),T=1.; vec3 C=vec3(0); float ph=.6+1.3*pow(max(0.,dot(d,uSun)),5.);
 for(int i=0;i<STEPS;i++){ float t=t0+(float(i)+j)*st; if(t>t1) break; vec3 p=uEye+d*t,q=(p-uO)/uS; vec4 v0=texture(uVol,q.xzy); if(v0.r<.012) continue; vec3 np=p*.21+vec3(0.,-uTime*.016,uTime*.011); vec4 na=texture(uN3,np),nb=texture(uN3,np.yzx*2.3+.37); vec3 w=vec3(na.r-.5,(nb.r-.5)*.8,na.g-.5); vec4 v=texture(uVol,((p+w*2.3-uO)/uS).xzy); v.r=min(v.r,v0.r*3.); v.b=max(v.b,v0.b-.1); float n=na.r*.55+nb.g*.45,e=clamp(v.r*1.7-n*(1.35-v.r*.75),0.,1.); e*=smoothstep(0.,.16,uGrow-v.b); e*=smoothstep(0.,.35,uFade*1.4-n*.9+.12*uFade); for(int h=0;h<6;h++){ if(uHs[h]<=0.) break; e*=mix(1.,smoothstep(.5,1.05,length(p-uH[h].xyz)/uH[h].w),uHs[h]); } if(e<.004) continue;
  float lit=clamp(.5+(n-texture(uN3,np+uSun*.09).r*.55-texture(uN3,(np+uSun*.09).yzx*2.3+.37).g*.45)*2.6,0.,1.);
  vec3 m=(uSM*vec4(p,1.)).xyz*.5+.5; float s=texture(uShS,vec3(m.xy,m.z-.0005))*v.g; vec3 L=mix(uAD,uAU,clamp(q.y*1.5,0.,1.))*(.62+.45*v.g)*(.62+.7*lit)+uSunC*s*ph*(.3+.62*lit)+lights(p,-d)*.7; float k=1.-exp(-e*4.6*st); C+=T*k*L*uTint; T*=1.-k; if(T<.02) break; }
 float al=1.-T; if(al<.003) discard; vec3 c=fog(C/al,uEye+d*mix(t0,t1,.3)); o=vec4(outc(c).rgb*al,al); }`;
  /* The smoke is drawn at half the size. Here it goes over the picture: each pixel takes from the 4 by 4 around it, from those as far away as itself.
     Where all of them are, four reads between pixels give the same sum as sixteen. Only the edges of things need them one by one. */
  const JOIN_FS = LD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uHs; uniform vec4 uS,uDs; vec4 at(vec2 u){ return textureLod(uT,min(u*uS.xy,uS.zw),0.); } float far(vec2 u){ return ld(texture(uDep,min(u*uDs.xy,uDs.zw)).r); }
void main(){ vec2 p=vUv*uHs-.5,b=floor(p),f=p-b,g0=1.-(1.+f)*.55,g1=1.-f*.55,g2=1.-(1.-f)*.55,g3=1.-(2.-f)*.55; g0=max(g0,0.); g3=max(g3,0.); vec2 u=g0+g1,v=g2+g3,A=(b-.5+g1/u)/uHs,B=(b+1.5+g3/v)/uHs;
 vec4 s=at(A)*u.x*u.y+at(vec2(B.x,A.y))*v.x*u.y+at(vec2(A.x,B.y))*u.x*v.y+at(B)*v.x*v.y; if(s.a<=0.) discard; float w=(u.x+v.x)*(u.y+v.y);
 float z=far(vUv); vec2 e0=(b-.5)/uHs,e1=(b+2.5)/uHs; vec4 d=abs(vec4(far(e0),far(e1),far(vec2(e0.x,e1.y)),far(vec2(e1.x,e0.y)))-z);
 if(max(max(d.x,d.y),max(d.z,d.w))>.03*z){ s=vec4(0); w=0.; for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){ vec2 q=vec2(x,y); vec2 c=(b+q+.5)/uHs; vec2 g=max(vec2(0),1.-abs(q-f)*.55); float k=g.x*g.y/(.02+abs(far(c)-z)/z)+1e-6; s+=at(c)*k; w+=k; } }
 o=s/w; if(o.a<.003) discard; }`;
  const FL_VS = VCOM + LD + `uniform mat4 uVP; uniform vec3 uR,uU; uniform sampler2D uRoof; uniform vec2 uRs; out vec2 vT; out vec4 vC; out float vZ; float h(float n){ return fract(sin(n)*43758.5453); }
void main(){ float i=float(gl_InstanceID),a=h(i*1.7+.1),b=h(i*2.3+.7),c=h(i*3.1+.9); vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
#ifdef SNOW
 vec3 B=vec3(30.,14.,30.),v=vec3(1.1+.5*a,-1.7-.9*b,.5); float sz=.009+.011*c;
#else
 vec3 B=vec3(20.,7.,20.),v=vec3(.12,.05*(b-.5),.07); float sz=.0045+.004*c;
#endif
 vec3 p=vec3(a,b,c)*B+v*uTime+vec3(sin(uTime*(.6+a)+i)*.35,0.,cos(uTime*(.5+c)+i*1.3)*.3); p=mod(p-uEye+B*.5,B)-B*.5+uEye; vec3 e=abs(p-uEye)/B; float al=1.-smoothstep(.34,.5,max(e.x,max(e.y,e.z)));
#ifdef SNOW
 ivec2 g=ivec2(p.xz*2.); if(g.x>=0&&g.y>=0&&g.x<int(uRs.x)&&g.y<int(uRs.y)&&texelFetch(uRoof,g,0).r>p.y) al=0.; vC=vec4(.86,.92,1.,al*.85);
#else
 al*=sunVis(p,vec3(0.))*.5; vC=vec4(1.,.93,.78,al);
#endif
 float ds=length(p-uEye); al*=smoothstep(.4,1.4,ds); vT=q; gl_Position=al<.01?vec4(2.,2.,2.,1.):uVP*vec4(p+(uR*q.x+uU*q.y)*max(sz,ds*.0009),1.); vZ=gl_Position.w; }`;
  const FL_FS = LD + 'in vec2 vT; in vec4 vC; in float vZ; out vec4 o; void main(){ float r=length(vT); if(r>1.||vZ>ld(texture(uDep,gl_FragCoord.xy*uInv).r)) discard; float a=vC.a*smoothstep(1.,.2,r); o=vec4(vC.rgb*a,a); }';

  class Fx {
    constructor(R) { this.R = R; this.P = []; this.T = []; this.L = []; this.V = new Map(); this.blobs = []; this.shake = 0; this.arc = null; this.mi = this.mn = 0; this.q = R.q.parts; this.lamp = []; }
    reset() { this.P.length = this.T.length = this.L.length = this.lamp.length = 0; this.mi = this.mn = 0; this.shake = 0; this.arc = null; this.blobs = []; for (const v of this.V.values()) v.tex.free(); this.V.clear(); }
    add(o) { if (this.P.length > MAXP * this.q) return; this.P.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: o.s0 ?? 0.1, life: 1, age: 0, rot: Math.random() * 6.28, vr: 0, k: 0, c: WHITE, a: 1, g: 0, drag: 0, soft: 0.25, glow: false, len: 0, fl: null, ...o }); }
    light(x, y, z, r, c, p, life) { this.L.push({ x, y, z, r, c, p0: p, life, age: 0 }); }
    lit(x, y, z) { const M = this.R.M, S = M.S, d = S.dir, e = this.R.irr(x, y, z, 0, 1, 0), s = M.map.k.world.clear(x, y, z, x + d[0] * 60, y + d[1] * 60, z + d[2] * 60, SIGHT) ? 0.6 : 0; return [e[0] + S.sunC[0] * s, e[1] + S.sunC[1] * s, e[2] + S.sunC[2] * s]; }
    n(k) { return Math.max(1, Math.round(k * this.q)); }

    /* ---------- marks left on surfaces ---------- */
    mark(art, x, y, z, nx, ny, nz, size, c = WHITE, a = 1) {
      const R = this.R, W = R.M.map.k.world, uv = R.art.uv[art], T0 = this._t || (this._t = {}); let tx, ty, tz; if (Math.abs(ny) > 0.9) { tx = 1; ty = 0; tz = 0; } else { tx = nz; ty = 0; tz = -nx; } const l = Math.hypot(tx, ty, tz) || 1; tx /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, r = Math.random() * 6.28, cs = Math.cos(r), sn = Math.sin(r), U = [tx * cs + bx * sn, ty * cs + by * sn, tz * cs + bz * sn], V = [-tx * sn + bx * cs, -ty * sn + by * cs, -tz * sn + bz * cs];
      let h = size / 2; if (size > 0.16) for (let t = 0; t < 4; t++) { let ok = true; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = x + (U[0] * i + V[0] * j) * h * 0.8, py = y + (U[1] * i + V[1] * j) * h * 0.8, pz = z + (U[2] * i + V[2] * j) * h * 0.8; W.ray(px + nx * 0.08, py + ny * 0.08, pz + nz * 0.08, px - nx * 0.08, py - ny * 0.08, pz - nz * 0.08, SIGHT, T0); if (T0.f >= 1) { ok = false; break; } } if (ok) break; h *= 0.62; }
      this.quad(this.mi, x + nx * 0.008, y + ny * 0.008, z + nz * 0.008, U, V, h, [nx, ny, nz], uv, c, a, R.irr(x + nx * 0.2, y + ny * 0.2, z + nz * 0.2, nx, ny, nz)); this.mi = (this.mi + 1) % MARKS; this.mn = Math.min(MARKS, this.mn + 1);
    }
    quad(slot, x, y, z, U, V, h, n, uv, c, a, E) {
      const B = this._qb || (this._qb = new ArrayBuffer(144)), F = new Float32Array(B), Y = new Uint8Array(B), N = new Int8Array(B); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j], q) => { const o = q * 9, b = q * 36; F[o] = x + (U[0] * i + V[0] * j) * h; F[o + 1] = y + (U[1] * i + V[1] * j) * h; F[o + 2] = z + (U[2] * i + V[2] * j) * h; F[o + 3] = i < 0 ? uv[0] : uv[2]; F[o + 4] = j < 0 ? uv[3] : uv[1]; for (let k = 0; k < 3; k++) { N[b + 20 + k] = n[k] * 127; Y[b + 24 + k] = clamp(Math.sqrt(E[k] / 6) * 255, 0, 255); Y[b + 28 + k] = Math.sqrt(clamp(c[k], 0, 1)) * 255; } Y[b + 27] = 0; Y[b + 31] = a * 255; });
      const gl = this.R.G.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.mb); gl.bufferSubData(gl.ARRAY_BUFFER, slot * 144, B);
    }

    /* ---------- one-off effects ---------- */
    impact(m, w) {
      const { x, y, z, nx, ny, nz } = m, s = m.surf, e = this.R.eye || [x, y, z], far = Math.hypot(x - e[0], z - e[2]), L = this.lit(x + nx * 0.12, y + ny * 0.12, z + nz * 0.12), c = mul(s.dust, L), metal = s.snd === 'metal', big = w && w.cls === 'sniper' ? 1.5 : w && w.cls === 'shotgun' ? 0.7 : 1;
      if (s.snd === 'water') { for (let i = 0; i < this.n(7); i++) this.add({ x, y, z, vx: rnd(-0.6, 0.6), vy: rnd(2, 4.5), vz: rnd(-0.6, 0.6), s0: 0.03, s1: 0.09, life: rnd(0.25, 0.5), c, a: 0.6, g: 11 }); return; }
      if (!metal) for (let i = 0; i < (far > 35 ? 1 : this.n(3)); i++) this.add({ x, y, z, vx: nx * rnd(0.5, 2.4) + rnd(-0.35, 0.35), vy: ny * rnd(0.5, 2.4) + rnd(0, 0.5), vz: nz * rnd(0.5, 2.4) + rnd(-0.35, 0.35), s0: 0.05 * big, s1: rnd(0.2, 0.42) * big, life: rnd(0.35, 0.85), c, a: 0.6, drag: 3.6, soft: 0.16 });
      if (metal) { for (let i = 0; i < this.n(6); i++) this.add({ x, y, z, vx: nx * rnd(1.5, 6) + rnd(-2.6, 2.6), vy: ny * rnd(1.5, 6) + rnd(-1, 3), vz: nz * rnd(1.5, 6) + rnd(-2.6, 2.6), s0: 0.006, s1: 0.002, life: rnd(0.12, 0.38), c: [5, 2.4, 0.7], glow: true, len: 0.03, g: 9, drag: 1 }); this.add({ x: x + nx * 0.03, y: y + ny * 0.03, z: z + nz * 0.03, k: 4, s0: 0.14, s1: 0.05, life: 0.06, c: [5, 3, 1.2], glow: true, soft: 0 }); }
      else for (let i = 0; i < (far > 30 ? 1 : this.n(4)); i++) this.add({ x, y, z, k: 1, vx: nx * rnd(1, 3.5) + rnd(-1.2, 1.2), vy: ny * rnd(1, 3) + rnd(0, 2.2), vz: nz * rnd(1, 3.5) + rnd(-1.2, 1.2), s0: rnd(0.009, 0.024), life: rnd(0.35, 0.8), c: mul(c, [0.75, 0.75, 0.75]), g: 11, vr: rnd(-14, 14), soft: 0.01 });
      this.mark('hole', x, y, z, nx, ny, nz, (metal ? 0.055 : rnd(0.075, 0.11)) * (m.out ? 1.25 : 1) * Math.min(1.2, big), WHITE, 1);
    }
    /* People burst into coloured powder rather than anything grisly. */
    hit(e) {
      const c = mul(POWDER[e.p.team] || POWDER[2], this.lit(e.x, e.y, e.z)), d = e.d || { x: 0, y: 0, z: 0 }, hd = e.part === 'head'; for (let i = 0; i < this.n(hd ? 8 : 5); i++) this.add({ x: e.x, y: e.y, z: e.z, vx: d.x * rnd(-0.6, 2.8) + rnd(-0.9, 0.9), vy: d.y * 2 + rnd(-0.2, 1.3), vz: d.z * rnd(-0.6, 2.8) + rnd(-0.9, 0.9), s0: 0.04, s1: rnd(0.2, hd ? 0.5 : 0.38), life: rnd(0.3, 0.65), c, a: 0.8, drag: 3, g: 1.6, soft: 0.08 });
      for (let i = 0; i < this.n(4); i++) this.add({ x: e.x, y: e.y, z: e.z, k: 1, vx: d.x * 2 + rnd(-2, 2), vy: rnd(0.5, 3), vz: d.z * 2 + rnd(-2, 2), s0: rnd(0.008, 0.02), life: rnd(0.4, 0.8), c, g: 11, vr: 10, soft: 0.01 });
      if (hd && e.armor) for (let i = 0; i < 6; i++) this.add({ x: e.x, y: e.y, z: e.z, vx: rnd(-3, 3), vy: rnd(0, 4), vz: rnd(-3, 3), s0: 0.006, s1: 0.002, life: rnd(0.1, 0.3), c: [5, 3.4, 1.6], glow: true, len: 0.03, g: 9 });
      if (e.d && e.w && e.w.cls !== 'nade') { const T = {}, W = this.R.M.map.k.world; W.ray(e.x, e.y, e.z, e.x + d.x * 2.6, e.y + d.y * 2.6 - 0.5, e.z + d.z * 2.6, SIGHT, T); if (T.f < 1 && !T.start) this.mark('splat', T.x, T.y, T.z, T.nx, T.ny, T.nz, rnd(0.3, 0.7) * (hd ? 1.3 : 1), POWDER[e.p.team] || POWDER[2], 0.6); }
    }
    muzzle(m, d, w, own) {
      const [x, y, z] = m, s = ({ pistol: 0.8, smg: 0.8, rifle: 1, mg: 1.15, shotgun: 1.4, sniper: 1.5 }[w.cls] || 1) * (own ? 0.5 : 1), soft = own ? 0 : 0.12;
      if (!w.quiet) { this.add({ x: x + d.x * 0.04, y: y + d.y * 0.04, z: z + d.z * 0.04, k: 3, s0: 0.2 * s, s1: 0.26 * s, life: 0.045, c: [8, 4.4, 1.7], glow: true, soft }); this.add({ x, y, z, k: 4, s0: 0.5 * s, s1: 0.4 * s, life: 0.06, c: [2.6, 1.3, 0.45], glow: true, soft }); this.light(x, y, z, 6.5, [1, 0.62, 0.3], own ? 3.2 : 5, 0.07); }
      const L = this.lit(x, y, z); for (let i = 0; i < (own ? 1 : 2); i++) this.add({ x, y, z, vx: d.x * rnd(0.8, 2.2), vy: d.y + rnd(0.2, 0.6), vz: d.z * rnd(0.8, 2.2), s0: 0.05 * s, s1: rnd(0.3, 0.5) * s, life: rnd(0.4, 0.8), c: mul([0.62, 0.6, 0.58], L), a: own ? 0.16 : 0.28, drag: 2.4, soft });
    }
    tracer(m, h, w) { const dx = h.ex - m[0], dy = h.ey - m[1], dz = h.ez - m[2], l = Math.hypot(dx, dy, dz); if (l > 2.5) this.T.push({ x: m[0], y: m[1], z: m[2], dx: dx / l, dy: dy / l, dz: dz / l, l, age: 0, tail: Math.min(5.5, l * 0.45), w: w.cls === 'sniper' ? 0.014 : 0.009, c: w.team === 1 ? [2.4, 4.4, 4.2] : [5, 3, 1.2] }); }
    casing(m, d, w, fl, own) { const rx = -d.z, rz = d.x, L = this.lit(m[0], m[1], m[2]).map(v => v * 1.5 + 0.12), k = own ? 0.42 : 0.36, z = own ? 0.55 : 1, q = own ? 1.7 : 1; this.add({ x: m[0] - d.x * k + rx * 0.03, y: m[1] - d.y * k + 0.01, z: m[2] - d.z * k + rz * 0.03, vx: rx * rnd(1.3, 2.3) * q + d.x * 0.2, vy: rnd(1.3, 2.2), vz: rz * rnd(1.3, 2.3) * q + d.z * 0.2, g: 10.5, life: 1.3, len: -z * (w.cls === 'shotgun' ? 0.05 : w.cls === 'sniper' ? 0.045 : w.cls === 'pistol' || w.cls === 'smg' ? 0.016 : 0.028), s0: (w.cls === 'shotgun' ? 0.008 : 0.0042) * z, c: mul(w.cls === 'shotgun' ? col('#b9512f') : BRASS, L), vr: rnd(9, 22), fl: fl + 0.01, soft: 0 }); }
    zap(a, b) { let p = a; for (let i = 1; i <= 7; i++) { const t = i / 7, j = i < 7 ? 0.09 : 0, q = [0, 1, 2].map(k => lerp(a[k], b[k], t) + rnd(-j, j)); this.add({ x: p[0], y: p[1], z: p[2], bx: q[0], by: q[1], bz: q[2], s0: 0.012, life: 0.12, c: [2, 5, 7], glow: true }); p = q; } this.light(a[0], a[1], a[2], 6, [0.4, 0.8, 1], 6, 0.14); }
    burst(x, y, z, S = 1) { // grenade, or the charge at S ~ 3
      const L = this.lit(x, y + 0.5, z), D = mul([0.3, 0.27, 0.24], L), T = {}, W = this.R.M.map.k.world; W.ray(x, y + 0.3, z, x, y - 2.5, z, SIGHT, T); const g = T.f < 1 ? T.y : y, dust = mul(T.f < 1 && T.b ? T.b.surf.dust : [0.7, 0.65, 0.6], L);
      this.add({ x, y: y + 0.3, z, k: 3, s0: 1.6 * S, s1: 2.4 * S, life: 0.08, c: [9, 6, 3], glow: true, soft: 0.4 }); this.add({ x, y: y + 0.4, z, k: 4, s0: 3.2 * S, s1: 4 * S, life: 0.26, c: [4, 2, 0.8], glow: true, soft: 1 }); this.light(x, y + 0.6, z, 11 * S, [1, 0.62, 0.3], 18 * S, 0.3); if (T.f < 1) this.mark('scorch', x, T.y, z, 0, 1, 0, 2.3 * Math.min(S, 2.4), WHITE, 0.92);
      const out = (sp, up) => { const a = rnd(0, 6.283), e = rnd(-0.1, 1), c = Math.sqrt(1 - e * e * 0.8); return { vx: Math.cos(a) * c * sp, vy: e * sp * up, vz: Math.sin(a) * c * sp }; };
      for (let i = 0; i < this.n(13); i++) this.add({ x: x + rnd(-0.2, 0.2) * S, y: y + rnd(0, 0.4) * S, z: z + rnd(-0.2, 0.2) * S, k: 6, ...out(rnd(2, 6.5) * S ** 0.7, 0.9), s0: rnd(0.35, 0.6) * S, s1: rnd(0.9, 1.5) * S, life: rnd(0.35, 0.65) * S ** 0.5, drag: 4, soft: 0.5, vr: rnd(-1, 1) });
      for (let i = 0; i < this.n(16); i++) this.add({ x: x + rnd(-0.4, 0.4) * S, y: y + rnd(0.1, 0.7) * S, z: z + rnd(-0.4, 0.4) * S, ...out(rnd(1, 4) * S ** 0.7, 0.8), s0: rnd(0.4, 0.7) * S, s1: rnd(1.4, 2.4) * S, life: rnd(1.3, 2.8) * S ** 0.6, age: -rnd(0, 0.12), c: D, a: 0.62, drag: 2.6, g: -0.5, soft: 0.6, vr: rnd(-0.6, 0.6) });
      for (let i = 0; i < this.n(16); i++) { const a = i / 16 * 6.283 + rnd(-0.2, 0.2), v = rnd(5, 8) * S ** 0.7; this.add({ x: x + Math.cos(a) * 0.3, y: g + 0.12, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: 0.4, vz: Math.sin(a) * v, s0: 0.25 * S, s1: rnd(0.9, 1.6) * S, life: rnd(0.7, 1.4) * S ** 0.5, c: dust, a: 0.5, drag: 3.8, soft: 0.35 }); }
      for (let i = 0; i < this.n(28); i++) this.add({ x, y: y + 0.2, z, ...out(rnd(7, 19), 0.9), s0: 0.011, s1: 0.003, life: rnd(0.25, 0.75), c: [6, 2.8, 0.8], glow: true, len: 0.028, g: 11, drag: 1.4 }); for (let i = 0; i < this.n(16); i++) this.add({ x, y: g + 0.1, z, k: 1, ...out(rnd(3, 9), 1.2), s0: rnd(0.02, 0.06) * Math.min(S, 2), life: rnd(0.7, 1.4), c: dust, g: 12, vr: rnd(-14, 14), fl: g + 0.02, soft: 0.02 });
      const e = this.R.eye; if (e) this.shake = Math.max(this.shake, clamp((S > 1 ? 1.6 : 1.15) - Math.hypot(e[0] - x, e[1] - y, e[2] - z) / (S > 1 ? 45 : 14), 0, 1.4));
    }
    flash(x, y, z) { this.add({ x, y, z, k: 3, s0: 2.2, s1: 3, life: 0.09, c: [12, 12, 13], glow: true, soft: 0.3 }); this.add({ x, y, z, k: 4, s0: 4, s1: 5, life: 0.22, c: [4, 4, 4.4], glow: true, soft: 1 }); this.light(x, y, z, 15, [1, 1, 1], 26, 0.2); const L = this.lit(x, y + 0.3, z); for (let i = 0; i < this.n(7); i++) this.add({ x, y, z, vx: rnd(-1.4, 1.4), vy: rnd(0, 1.4), vz: rnd(-1.4, 1.4), s0: 0.15, s1: rnd(0.6, 1), life: rnd(0.8, 1.5), c: mul([0.8, 0.8, 0.8], L), a: 0.5, drag: 2.5 }); for (let i = 0; i < this.n(14); i++) this.add({ x, y, z, vx: rnd(-8, 8), vy: rnd(-1, 7), vz: rnd(-8, 8), s0: 0.008, s1: 0.002, life: rnd(0.15, 0.4), c: [6, 6, 6.5], glow: true, len: 0.025, g: 9 }); }
    puff(x, y, z, c, n = 6, s = 0.5, a = 0.5) { const L = mul(c, this.lit(x, y + 0.2, z)); for (let i = 0; i < this.n(n); i++) this.add({ x, y, z, vx: rnd(-1, 1), vy: rnd(0.1, 1), vz: rnd(-1, 1), s0: s * 0.3, s1: s * rnd(0.7, 1.2), life: rnd(0.5, 1.1), c: L, a, drag: 2.6 }); }
    flame(x, y, z, s = 1) { this.add({ x: x + rnd(-0.26, 0.26), y: y + 0.22 * s, z: z + rnd(-0.26, 0.26), k: 2, vy: rnd(0.4, 1), rot: 0, vr: 0, s0: rnd(0.3, 0.5) * s, s1: rnd(0.2, 0.34) * s, life: rnd(0.4, 0.75), soft: 0.12, a: rnd(0.8, 1) }); if (Math.random() < 0.2) this.add({ x, y: y + 0.1, z, vx: rnd(-0.6, 0.6), vy: rnd(1.4, 3), vz: rnd(-0.6, 0.6), s0: 0.006, s1: 0.003, life: rnd(0.4, 1), c: [5, 2, 0.5], glow: true, len: 0.016, g: -0.6, drag: 0.8 }); if (Math.random() < 0.09) this.add({ x, y: y + 0.6, z, vy: rnd(0.8, 1.4), s0: 0.25, s1: rnd(0.8, 1.2), life: rnd(1, 1.8), c: mul([0.2, 0.18, 0.17], this.lit(x, y + 1, z)), a: 0.32, soft: 0.4 }); }

    /* Answer one simulation event. muz(p) gives the gun's muzzle in the world. */
    on(e, muz, me) {
      const p = e.p; switch (e.t) {
        case 'shot': { const own = p === me, m = muz(p), w = e.w, h = e.hits[0], d = { x: h.ex - m[0], y: h.ey - m[1], z: h.ez - m[2] }, l = Math.hypot(d.x, d.y, d.z) || 1; d.x /= l; d.y /= l; d.z /= l; if (w.id === 'prod') { const f = fwd(p.yaw, p.pitch), r = Math.min(l, 4.4); this.zap(m, [m[0] + f.x * r, m[1] + f.y * r, m[2] + f.z * r]); break; } this.muzzle(m, d, w, own); e.hits.forEach((q, i) => { if (!w.quiet && (w.pellets > 1 ? i % 3 === 0 : Math.random() < (w.cls === 'sniper' ? 1 : own ? 0.4 : 0.6))) this.tracer(m, q, w); for (const k of q.marks) if (!k.body) this.impact(k, w); }); this.casing(m, d, w, p.y, own); break; }
        case 'slash': if (e.wall) this.impact({ ...e.wall, surf: e.wall.surf }, null); break; case 'hurt': if (e.by || e.w) this.hit(e); break; case 'frag': this.burst(e.x, e.y, e.z, 1); break; case 'boom': this.burst(e.x, e.y + 0.4, e.z, 3); this.after = { x: e.x, y: e.y, z: e.z, n: 26, t: 0 }; break; case 'flash': this.flash(e.x, e.y, e.z); break;
        case 'fake': this.add({ x: e.x, y: e.y + 0.08, z: e.z, k: 3, s0: 0.16, s1: 0.2, life: 0.05, c: [7, 4, 1.6], glow: true, soft: 0.1 }); this.light(e.x, e.y + 0.2, e.z, 5, [1, 0.62, 0.3], 3, 0.07); break; case 'puff': this.puff(e.x, e.y, e.z, [0.6, 0.6, 0.55], 8, 0.8); break; case 'burn': for (let i = 0; i < this.n(16); i++) this.add({ x: e.x, y: e.y + 0.2, z: e.z, k: 6, vx: rnd(-4, 4), vy: rnd(0.4, 2.6), vz: rnd(-4, 4), s0: 0.25, s1: rnd(0.5, 0.9), life: rnd(0.3, 0.55), drag: 3.5, soft: 0.3 }); this.light(e.x, e.y + 0.5, e.z, 9, [1, 0.5, 0.2], 9, 0.35); this.mark('scorch', e.x, e.y + 0.05, e.z, 0, 1, 0, 2.6, WHITE, 0.6); break;
        case 'douse': case 'fireEnd': this.puff(e.x, e.y + 0.2, e.z, [0.75, 0.75, 0.75], 8, 1.1, 0.4); break; case 'smoke': this.puff(e.x, e.y + 0.2, e.z, [0.9, 0.9, 0.9], 8, 1.4, 0.5); break; case 'beep': this.add({ x: e.x, y: e.y + 0.24, z: e.z, k: 4, s0: 0.5, s1: 0.3, life: 0.14, c: [6, 2.4, 0.7], glow: true, soft: 0.1 }); this.light(e.x, e.y + 0.4, e.z, 4.5, [1, 0.5, 0.2], 2.6, 0.16); break; case 'cut': { const c = e.p; this.puff(c.x, c.y + 0.3, c.z, [0.9, 0.9, 0.9], 9, 0.7); break; }
        case 'land': if (e.v > 5 && p !== me) this.puff(p.x, p.y + 0.05, p.z, [0.75, 0.68, 0.58], 4, 0.5, 0.3); break; case 'step': if ((e.surf === 'dirt' || e.surf === 'snow') && p !== me && this.R.eye && Math.hypot(p.x - this.R.eye[0], p.z - this.R.eye[2]) < 22) this.puff(p.x, p.y + 0.05, p.z, e.surf === 'snow' ? [0.95, 0.97, 1] : [0.72, 0.6, 0.45], 1, 0.36, 0.28); break; case 'kill': if (p.x !== undefined) this.puff(p.x, p.y + 1.1, p.z, POWDER[p.team] || POWDER[2], 5, 0.8, 0.5); break;
      }
    }

    /* ---------- running effects ---------- */
    step(dt, sim) {
      const P = this.P; let n = 0; for (const p of P) { p.age += dt; if (p.age >= p.life) continue; if (p.age > 0 && p.bx === undefined) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; if (p.fl !== null && p.y < p.fl) { p.y = p.fl; p.vy = Math.abs(p.vy) * 0.36; p.vx *= 0.5; p.vz *= 0.5; if (p.vy < 0.35) { p.vy = 0; p.vr = 0; } } } P[n++] = p; } P.length = n;
      for (const t of this.T) t.age += dt; this.T = this.T.filter(t => t.age * 230 < t.l + t.tail); for (const l of this.L) l.age += dt; this.L = this.L.filter(l => l.age < l.life); this.shake *= Math.exp(-dt * 5); this.lamp = [];
      if (sim) {
        for (const f of sim.fires) { let on = 0; for (const c of f.cells) { if (c.out || c.on > sim.t) continue; on++; c.e = (c.e ?? Math.random()) + dt * 7.5 * this.q; while (c.e > 1) { c.e--; this.flame(c.x, c.y, c.z); } } if (on) this.lamp.push({ x: f.x, y: f.y + 0.8, z: f.z, r: 8, c: [1, 0.48, 0.16], p: Math.min(1, on / 8) * (3 + Math.sin(sim.t * 23) * 0.4 + Math.sin(sim.t * 37) * 0.4) }); }
        for (const s of sim.shells) if (s.w.id === 'burner') { if (Math.random() < dt * 40) this.flame(s.x, s.y, s.z, 0.3); } else if (s.w.id === 'smoke' && s.rest && Math.random() < dt * 20) this.puff(s.x, s.y + 0.1, s.z, [0.9, 0.9, 0.9], 1, 0.4);
        const C = sim.charge; if (C.state === 'planted') { const left = clamp((C.end - sim.t) / sim.o.fuse, 0, 1), y = C.y + 0.18 + left * 0.09; if (Math.random() < dt * 45) this.add({ x: C.x, y, z: C.z, vx: rnd(-1, 1), vy: rnd(0.5, 2), vz: rnd(-1, 1), s0: 0.005, s1: 0.002, life: rnd(0.12, 0.35), c: [6, 3, 0.9], glow: true, len: 0.02, g: 7 }); this.add({ x: C.x, y, z: C.z, k: 4, s0: 0.11, life: 0.03, c: [5, 2.6, 0.8], glow: true, soft: 0.02 }); }
        const seen = new Set(); for (const m of sim.smokes) { seen.add(m); if (!this.V.has(m)) this.V.set(m, this.volume(m)); } for (const [m, v] of this.V) if (!seen.has(m)) { v.tex.free(); this.V.delete(m); } this.t = sim.t;
      }
      const A = this.after; if (A) { A.t += dt; if (A.n > 0 && A.t > 0.12) { A.t = 0; A.n--; this.add({ x: A.x + rnd(-1.5, 1.5), y: A.y + rnd(0.3, 1), z: A.z + rnd(-1.5, 1.5), vy: rnd(1.4, 2.6), s0: 1, s1: rnd(2.4, 3.6), life: rnd(2.4, 4), c: mul([0.24, 0.22, 0.2], this.lit(A.x, A.y + 1.5, A.z)), a: 0.5, drag: 0.3, soft: 0.8, vr: rnd(-0.4, 0.4) }); if (A.n % 2) this.flame(A.x + rnd(-1.4, 1.4), A.y, A.z + rnd(-1.4, 1.4), 1.5); } if (A.n <= 0) this.after = null; }
      this.R.lights = this.lamp.concat(this.L.map(l => ({ x: l.x, y: l.y, z: l.z, r: l.r, c: l.c, p: l.p0 * (1 - l.age / l.life) })));
    }
    /* Smoke cells become a 3D texture: density, how much sun gets through, and when each cell fills. */
    volume(m) {
      const [a, b, c] = m.N, D = new Uint8Array(a * b * c * 4), S = this.R.M.S.dir, at = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= a || y >= b || z >= c ? 0 : m.dens[((y | 0) * c + (z | 0)) * a + (x | 0)]; for (let j = 0; j < b; j++) for (let k = 0; k < c; k++) for (let i = 0; i < a; i++) { const q = (j * c + k) * a + i, o = q * 4; let s = 0; if (m.dens[q] || (i % 2 && k % 2)) for (let t = 1; t < 9; t++) s += at(i + 0.5 + S[0] * t, j + 0.5 + S[1] * t, k + 0.5 + S[2] * t) / 255; D[o] = m.dens[q]; D[o + 1] = 255 * Math.exp(-s * 0.5); D[o + 2] = m.cost[q] < 0 ? 255 : Math.min(255, m.cost[q] / m.last * 235); D[o + 3] = 255; }
      const C = m.C, y = m.y + 1; return { m, tex: this.R.G.tex(a, c, { depth3: b, data: D }), s: [a * C, b * C, c * C], hi: m.o.map((v, i) => v + [a, b, c][i] * C), up: this.R.irr(m.x, y + 0.8, m.z, 0, 1, 0).slice(), dn: this.R.irr(m.x, y, m.z, 0, -1, 0).slice() };
    }
    /* How visible a point is through the smoke in the way. */
    haze(p) { const S = this.sim && this.sim.smokes; if (!S || !S.length) return 1; const e = this.R.eye; let d = 0; for (const s of S) d += s.depth(e[0], e[1], e[2], p.x, p.y, p.z, this.sim.t); return d > 0 ? Math.exp(-d * 2.2) : 1; }
    fill() {
      const R = this.R, e = R.eye, f = fwd(R.cam.yaw, R.cam.pitch), A = [], out = this._o || (this._o = { sa: new Float32Array(MAXP * 13), sg: new Float32Array(MAXP * 13), ba: new Float32Array(MAXP * 12), bg: new Float32Array(MAXP * 12) }); let sg = 0, ba = 0, bg = 0; const put = (B, n, a, b, c, d, x, y, z, w, r, g, l, q) => { const o = n * 12; B[o] = a; B[o + 1] = b; B[o + 2] = c; B[o + 3] = d; B[o + 4] = x; B[o + 5] = y; B[o + 6] = z; B[o + 7] = w; B[o + 8] = r; B[o + 9] = g; B[o + 10] = l; B[o + 11] = q; };
      for (const p of this.P) {
        if (p.age < 0) continue; const z = (p.x - e[0]) * f.x + (p.y - e[1]) * f.y + (p.z - e[2]) * f.z; if (z < -1) continue; const h = this.haze(p); if (h < 0.02) continue; const u = p.age / p.life, s = lerp(p.s0, p.s1, 1 - (1 - u) * (1 - u));
        if (p.bx !== undefined) { put(out.bg, bg++, p.x, p.y, p.z, s, p.bx, p.by, p.bz, 1, p.c[0], p.c[1], p.c[2], (1 - u) * h); continue; } if (p.len > 0) { put(out.bg, bg++, p.x - p.vx * p.len, p.y - p.vy * p.len, p.z - p.vz * p.len, s, p.x, p.y, p.z, 0, p.c[0], p.c[1], p.c[2], (1 - u * u) * h); continue; }
        if (p.len < 0) { const k = -p.len / 2, a = Math.cos(p.rot) * k, b = Math.sin(p.rot * 1.3) * k * (p.vr ? 1 : 0), c = Math.sin(p.rot) * k; put(out.ba, ba++, p.x - a, p.y - b, p.z - c, s, p.x + a, p.y + b, p.z + c, 1, p.c[0], p.c[1], p.c[2], h * Math.min(1, (1 - u) * 5)); continue; }
        const al = p.a * h * (p.glow ? 1 - u : p.k === 1 ? Math.min(1, (1 - u) * 4) : p.k === 0 ? Math.min(1, u * 9) * (1 - u * u) : p.k === 6 ? Math.min(1, (1 - u) * 2.2) : Math.min(1, u * 6, (1 - u) * 3)); if (al < 0.004) continue; if (p.glow) put(out.sg, sg++, p.x, p.y, p.z, s, p.rot, p.k, u, p.soft, p.c[0], p.c[1], p.c[2], al); else A.push([z, p, s, u, al]);
      }
      for (const t of this.T) { const b = Math.min(t.l, t.age * 230), a = Math.max(0, t.age * 230 - t.tail); if (b - a < 0.05) continue; const h = this.haze({ x: t.x + t.dx * b, y: t.y + t.dy * b, z: t.z + t.dz * b }); if (h > 0.03) put(out.bg, bg++, t.x + t.dx * a, t.y + t.dy * a, t.z + t.dz * a, t.w, t.x + t.dx * b, t.y + t.dy * b, t.z + t.dz * b, 0, t.c[0], t.c[1], t.c[2], 0.75 * h); }
      if (this.arc) { const q = this.arc.pts, c = this.arc.c; for (let i = 0; i < q.length - 1; i += 2) { const a = q[i], b = q[i + 1], d = Math.hypot(a[0] - e[0], a[1] - e[1], a[2] - e[2]); if (d > 1) put(out.ba, ba++, a[0], a[1], a[2], 0.006 + d * 0.0011, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0.8); } const l = q[q.length - 1]; if (l) A.push([0, { x: l[0], y: l[1], z: l[2], rot: 0, k: 5, soft: 0.02, c }, 0.16, 0, 0.95]); }
      A.sort((a, b) => b[0] - a[0]); let sa = 0; for (const [, p, s, u, al] of A) put(out.sa, sa++, p.x, p.y, p.z, s, p.rot, p.k, u, p.soft, p.c[0], p.c[1], p.c[2], al); return { sa, sg, ba, bg, out };
    }
  }

  Object.assign(FL.Renderer.prototype, {
    initFx() {
      const G = this.G, gl = G.gl, P = this.P, D = { TAPS: 1, STEPS: this.q.smoke, DIST: this.far }, fx = this.fx = new Fx(this); P.sprite = G.program(SP_VS, SP_FS, D); P.beam = G.program(BM_VS, BM_FS, D); P.vol = G.program(VOL_VS, VOL_FS, D); P.join = G.program(G.FULL, JOIN_FS, D); P.snow = G.program(FL_VS, FL_FS, { ...D, SNOW: true }); P.mote = G.program(FL_VS, FL_FS, D);
      fx.buf = {}; for (const k of ['sa', 'sg', 'ba', 'bg']) { const b = G.buf(MAXP * 48 * 1, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); fx.buf[k] = { b, vao: G.vao(b, 48, [[0, 4, gl.FLOAT, false, 0], [1, 4, gl.FLOAT, false, 16], [2, 4, gl.FLOAT, false, 32]], null, true) }; }
      const N = MARKS + BLOBS, I = new Uint16Array(N * 6); for (let i = 0; i < N; i++) I.set([0, 1, 2, 0, 2, 3].map(v => v + i * 4), i * 6); fx.mb = G.buf(N * 144, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); fx.mvao = G.vao(fx.mb, 36, [[0, 3, gl.FLOAT, false, 0], [1, 2, gl.FLOAT, false, 12], [2, 3, gl.BYTE, true, 20], [3, 4, gl.UNSIGNED_BYTE, true, 24], [4, 4, gl.UNSIGNED_BYTE, true, 28]], G.buf(I, gl.ELEMENT_ARRAY_BUFFER));
      /* tiling 3D noise for the smoke */
      const n = 32, V = new Uint8Array(n * n * n * 4), R = new FL.Rng(77), oct = [4, 8, 16, 8, 16, 32].map(p => ({ p, h: Float32Array.from({ length: p ** 3 }, () => R.next()) })), sm = t => t * t * (3 - 2 * t), s1 = ({ p, h }, x, y, z) => { x *= p / n; y *= p / n; z *= p / n; const X = x | 0, Y = y | 0, Z = z | 0, a = sm(x - X), b = sm(y - Y), c = sm(z - Z), g = (i, j, k) => h[((Z + k) % p * p + (Y + j) % p) * p + (X + i) % p]; return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), a), lerp(g(0, 1, 0), g(1, 1, 0), a), b), lerp(lerp(g(0, 0, 1), g(1, 0, 1), a), lerp(g(0, 1, 1), g(1, 1, 1), a), b), c); };
      for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) { V[o] = 255 * clamp((s1(oct[0], x, y, z) * 0.55 + s1(oct[1], x, y, z) * 0.3 + s1(oct[2], x, y, z) * 0.15 - 0.5) * 1.5 + 0.5, 0, 1); V[o + 1] = 255 * clamp((s1(oct[3], x, y, z) * 0.5 + s1(oct[4], x, y, z) * 0.32 + s1(oct[5], x, y, z) * 0.18 - 0.5) * 1.5 + 0.5, 0, 1); V[o + 3] = 255; } fx.n3 = G.tex(n, n, { depth3: n, data: V, wrap: gl.REPEAT });
    },
    loadFx() { const fx = this.fx, G = this.G, gl = G.gl, def = this.M.def, W = this.M.map.k.world; fx.reset(); if (fx.roof) { fx.roof.free(); fx.roof = null; } if (def.snow) { const w = Math.floor(def.w * 2), d = Math.floor(def.d * 2), A = new Float32Array(w * d).fill(-50), T = {}; for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { W.ray((x + 0.5) / 2, 30, (z + 0.5) / 2, (x + 0.5) / 2, -3, (z + 0.5) / 2, SIGHT, T); if (T.f < 1) A[z * w + x] = T.y; } fx.roof = G.tex(w, d, { ifmt: gl.R32F, fmt: gl.RED, type: gl.FLOAT, min: gl.NEAREST, mag: gl.NEAREST, data: A }); } },
    drawDecals() {
      const fx = this.fx, gl = this.G.gl; if (!fx || !(fx.mn + fx.blobs.length)) return; const b = fx.blobs.slice(0, BLOBS), uv = this.art.uv.blob; b.forEach((q, i) => fx.quad(MARKS + i, q.x, q.y + 0.012, q.z, [1, 0, 0], [0, 0, -1], q.r, [0, 1, 0], uv, [0, 0, 0], q.a, [0, 0, 0]));
      this.env(this.P.sign).set({ uArt: this.artTex }); gl.bindVertexArray(fx.mvao); if (b.length) gl.drawElements(gl.TRIANGLES, b.length * 6, gl.UNSIGNED_SHORT, MARKS * 12); if (fx.mn) gl.drawElements(gl.TRIANGLES, fx.mn * 6, gl.UNSIGNED_SHORT, 0);
    },
    drawFx() {
      const fx = this.fx, G = this.G, gl = G.gl, T = this.T, P = this.P, c = this.cam, F = fwd(c.yaw, c.pitch), Rt = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], U = [Rt[1] * F.z - Rt[2] * F.y, Rt[2] * F.x - Rt[0] * F.z, Rt[0] * F.y - Rt[1] * F.x], inv = [1 / T.W, 1 / T.H], hf = T.half; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      const V = [...fx.V.values()].filter(v => v.m.amount(fx.t) > 0 && this.visible(v.m.o, v.hi)); if (V.length) {
        const e = this.eye, far = v => (v.m.x - e[0]) ** 2 + (v.m.z - e[2]) ** 2; V.sort((a, b) => far(b) - far(a)); gl.bindFramebuffer(gl.FRAMEBUFFER, hf.f); gl.viewport(0, 0, hf.w, hf.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 1); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.bindVertexArray(G.empty);
        for (const v of V) { const m = v.m, H = new Float32Array(24), S = new Float32Array(6), age = fx.t - m.t0; m.holes.filter(h => fx.t - h.t < 2.2).slice(-6).forEach((h, i) => { const a = fx.t - h.t; H.set([h.x, h.y, h.z, h.r * Math.min(1, 0.4 + a * 7)], i * 4); S[i] = 1 - smooth(1.2, 2.2, a); }); this.env(P.vol).set({ uVol: v.tex, uN3: fx.n3, uDep: T.dep, uInv: [T.s[0] / hf.w, T.s[1] / hf.h], uO: m.o, uS: v.s, uF: [F.x, F.y, F.z], uAU: v.up, uAD: v.dn, uTint: m.team ? [0.84, 0.9, 0.92] : [0.93, 0.88, 0.83], uH: H, uHs: S, uGrow: Math.min(1.2, age / 0.8), uFade: clamp((m.life - age) / 2.6, 0, 1) }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 14); }
        gl.cullFace(gl.BACK); gl.disable(gl.CULL_FACE); gl.bindFramebuffer(gl.FRAMEBUFFER, T.trans); gl.viewport(0, 0, T.w, T.h); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); P.join.use().set({ uT: hf.t, uS: hf.s, uDep: T.dep, uDs: T.s, uHs: [hf.w, hf.h] }); G.full();
      } else { gl.bindFramebuffer(gl.FRAMEBUFFER, T.trans); gl.viewport(0, 0, T.w, T.h); gl.disable(gl.CULL_FACE); }
      const n = fx.fill(), up = k => { if (!n[k]) return; gl.bindBuffer(gl.ARRAY_BUFFER, fx.buf[k].b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, n.out[k], 0, n[k] * 12); }; for (const k of ['sa', 'sg', 'ba', 'bg']) { n[k] = Math.min(n[k], MAXP - 1); up(k); }
      const go = (p, k, add) => { if (!n[k]) return; this.env(p).set({ uDep: T.dep, uInv: inv, uR: Rt, uU: U, uAdd: add }); gl.bindVertexArray(fx.buf[k].vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n[k]); }; go(P.beam, 'ba', 0); go(P.sprite, 'sa', 0);
      const S = this.M.def.snow, N = Math.round((S ? 2600 : 420) * fx.q); { const p = S ? P.snow : P.mote; if (!S || fx.roof) { this.env(p).set({ uDep: T.dep, uInv: inv, uR: Rt, uU: U, ...(S ? { uRoof: fx.roof, uRs: [fx.roof.w, fx.roof.h] } : {}) }); gl.bindVertexArray(G.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); } }
      gl.blendFunc(gl.ONE, gl.ONE); go(P.sprite, 'sg', 1); go(P.beam, 'bg', 1);
    }
  });
  Object.assign(FL, { Fx });
})();
