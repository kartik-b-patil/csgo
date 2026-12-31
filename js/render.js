/* Fuseline: the renderer. Baked light plus one sun, sharp sun shadows, moving shadows for
   people, water, cloth, volumetric smoke, particles, bloom and grading. */
'use strict';
(() => {
  const { M4, clamp, lerp, hex, lin, fwd } = FL;
  const QUALITY = {
    low: { scale: 0.7, msaa: 0, shadow: 2048, density: 3.4, samples: 64, taps: 1, smoke: 14, parts: 0.5 },
    medium: { scale: 0.85, msaa: 2, shadow: 3072, density: 4.6, samples: 88, taps: 4, smoke: 20, parts: 0.8 },
    high: { scale: 1, msaa: 4, shadow: 4096, density: 6, samples: 120, taps: 5, smoke: 28, parts: 1 }
  };
  /* ---------- shared shader code ---------- */
  const COMMON = `
uniform vec3 uEye,uSun,uSunC,uFogC; uniform float uFogD,uExp,uTime; uniform mat4 uSM,uDM; uniform sampler2DShadow uShS,uShD; uniform sampler2D uSky,uNoise; uniform vec4 uPL[4]; uniform vec3 uPC[4];
const float PI=3.14159265;
vec2 eq(vec3 d){ return vec2(atan(d.x,-d.z)/(2.*PI)+.5,asin(clamp(d.y,-1.,1.))/PI+.5); }
float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
float sunVis(vec3 p, vec3 n){ vec3 a=(uSM*vec4(p+n*.035,1.)).xyz*.5+.5; float t=1./float(textureSize(uShS,0).x),s=0.;
#if TAPS==1
 s=texture(uShS,vec3(a.xy,a.z-.0002));
#else
 s=texture(uShS,vec3(a.xy,a.z-.0002))*.2; for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)*t*1.15; s+=texture(uShS,vec3(a.xy+vec2(o.x*.9+o.y*.35,o.y*.9-o.x*.35),a.z-.0002))*.2; }
#endif
 if(s<=0.) return 0.; vec3 b=(uDM*vec4(p+n*.03,1.)).xyz; vec2 e=abs(b.xy); if(max(e.x,e.y)<.98&&b.z<1.){ b=b*.5+.5; float q=1./1024.,r=0.; for(int i=0;i<4;i++) r+=texture(uShD,vec3(b.xy+vec2(float(i&1)-.5,float(i>>1)-.5)*q*1.5,b.z-.0011))*.25; s*=r; } return s; }
vec3 lights(vec3 p, vec3 n){ vec3 s=vec3(0); for(int i=0;i<4;i++){ if(uPL[i].w<=0.) continue; vec3 d=uPL[i].xyz-p; float l2=dot(d,d),r=uPL[i].w; if(l2>r*r) continue; float w=1.-l2/(r*r); s+=uPC[i]*w*w/(l2+.35)*(max(0.,dot(n,d)*inversesqrt(l2+1e-4))*.8+.2); } return s; }
vec3 fog(vec3 c, vec3 p){ vec3 d=p-uEye; float l=length(d),f=1.-exp(-l*uFogD); f*=1.-.55*clamp(d.y*.03,0.,1.); vec3 g=uFogC+uSunC*.1*pow(max(0.,dot(d/l,uSun)),5.); return mix(c,g,f); }
vec4 outc(vec3 c){ c*=uExp; float b=max(0.,max(c.r,max(c.g,c.b))-2.6); float m=max(c.r,max(c.g,c.b)); vec3 a=c*(1.+c/20.)/(1.+c),h=c*((1.+m/20.)/(1.+m)); vec3 t=mix(a,h,.45); t=pow(clamp(t*1.06,0.,1.),vec3(.4545)); return vec4(mix(t,t*t*(3.-2.*t),.42),clamp(b*.13,0.,1.)); }
vec3 bump(vec3 N, vec3 p, vec2 uv, vec2 d){ vec3 a=dFdx(p),b=dFdy(p); vec2 u=dFdx(uv),v=dFdy(uv); vec3 q=cross(b,N),r=cross(N,a),T=q*u.x+r*v.x,B=q*u.y+r*v.y; float m=max(dot(T,T),dot(B,B)); if(m<1e-12) return N; m=inversesqrt(m); return normalize(T*m*d.x+B*m*d.y+N*sqrt(max(.05,1.-dot(d,d)))); }
/* one surface under baked light, sun, moving lights and a hint of sky reflection */
vec3 shade(vec3 alb, vec3 n, vec3 N, vec3 p, vec3 E, float g, float ao, vec3 em){ vec3 v=normalize(uEye-p); float gl_=dot(N,uSun),nl=max(0.,dot(n,uSun)); float s=gl_>0.&&nl>0.?sunVis(p,N)*smoothstep(0.,.12,gl_):0.; vec3 L=E*ao+uSunC*nl*s+lights(p,n); vec3 h=normalize(v+uSun); float pw=exp2(2.5+g*8.); vec3 c=alb*L; c+=uSunC*s*nl*pow(max(0.,dot(n,h)),pw)*(pw+8.)*.022*(.03+.3*g*g); if(g>.18){ float f=.035+(.06+.7*g*g)*pow(1.-max(0.,dot(n,v)),5.); vec3 r=reflect(-v,n); c+=textureLod(uSky,eq(r),(1.-g)*6.5+.5).rgb*f*g*smoothstep(.18,.4,g)*clamp(lum(E)*1.5,0.,1.)*ao; } return c+em; }
`.replace(/gl_=/g, 'ge=').replace(/gl_>/g, 'ge>').replace(/,gl_\)/g, ',ge)');
  /* What a surface shader gives: its colour and, when effects need it (DIST), how far away it is. Reading that costs far less than reading the depth buffer of a smooth-edged picture. */
  const OUT = `layout(location=0) out vec4 o;
#ifdef DIST
layout(location=1) out float oZ;
#define FAR(z) oZ=z
#else
#define FAR(z)
#endif
`;
  const WORLD_VS = `layout(location=0) in vec3 aP; layout(location=1) in vec2 aT; layout(location=2) in vec3 aN; layout(location=3) in vec4 aL; layout(location=4) in vec4 aC; layout(location=5) in uint aM; uniform mat4 uVP; out vec3 vP; out vec3 vN; out vec2 vT; out vec4 vL; out vec4 vC; flat out float vM; void main(){ vP=aP; vN=aN; vT=aT; vL=aL; vC=aC; vM=float(aM); gl_Position=uVP*vec4(aP,1.); }`;
  const WORLD_FS = COMMON + `in vec3 vP; in vec3 vN; in vec2 vT; in vec4 vL; in vec4 vC; flat in float vM; ` + OUT + `uniform sampler2DArray uAlb,uNrm; uniform sampler2D uLm,uDir;
void main(){ vec4 a=texture(uAlb,vec3(vT,vM)),t=texture(uNrm,vec3(vT,vM)); vec3 alb=a.rgb*a.rgb*mix(vec3(1.),vC.rgb*vC.rgb,a.a); float mac=texture(uNoise,vP.xz*.043+vP.y*vec2(.031,.017)).r,det=texture(uNoise,vT*5.3).g; alb*=(.84+.32*mac)*(.92+.16*det);
 vec3 N=normalize(vN),n=bump(N,vP,vT,t.xy*2.-1.);
#ifdef VLIT
 vec3 E=vL.rgb*vL.rgb*6.; E*=.8+.2*dot(n,N);
#else
 vec3 E=texture(uLm,vL.xy).rgb,m=texture(uDir,vL.xy).xyz*2.-1.; E*=clamp((dot(n,m)*.72+.28)/(max(dot(N,m),0.)*.72+.28),.3,2.);
#endif
 vec3 c=shade(alb,n,N,vP,E,t.z,mix(1.,t.w,.9),alb*vC.a*8.*a.a); o=outc(fog(c,vP)); FAR(1./gl_FragCoord.w); }`;
  const SKY_FS = FL.NOISE_GLSL + `in vec2 vUv; out vec4 o; uniform vec3 uTop,uMid,uLow,uSun,uSunC,uFogC; uniform float uAmb,uCloud,uNight,uSeed; const float PI=3.14159265;
float F(vec2 p,int k){ float s=0.,a=.5,t=0.; for(int i=0;i<k;i++){ s+=a*vn(p,vec2(4096.)); t+=a; p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s/t; }
void main(){ float u=(vUv.x-.5)*2.*PI,v=(vUv.y-.5)*PI; vec3 d=vec3(sin(u)*cos(v),sin(v),-cos(u)*cos(v)); float e=max(0.,d.y),h=smoothstep(0.,.22,e); vec3 b=mix(uMid,uTop,pow(e,.6)); vec3 c=mix(uLow,b,h)*uAmb*1.25; float sd=max(0.,dot(d,uSun)); c+=uSunC*(pow(sd,6.)*.16+pow(sd,60.)*.3+pow(sd,700.)*1.1);
 if(uNight>.5){ vec3 q=d*150.; vec3 f=floor(q); float r=h1(f.xy+f.z*57.); vec3 w=fract(q)-.5; float s=step(.985,r)*smoothstep(.32,.0,length(w))*smoothstep(.02,.3,d.y); c+=vec3(.8,.9,1.)*s*(.4+2.*fract(r*571.)); float az=u*2.4+1.3*F(vec2(u*1.5+3.,d.y*2.),3); float band=smoothstep(.12,.3,d.y)*smoothstep(.85,.35,d.y); float cu=pow(F(vec2(az*2.2+40.,d.y*.7),4),3.)*band; float ray=.55+.45*F(vec2(az*18.,d.y*1.3),2); c+=mix(vec3(.1,.95,.55),vec3(.35,.3,.95),smoothstep(.2,.62,d.y))*cu*ray*1.5; }
 float k=.1+d.y; if(d.y>.005){ vec2 p=d.xz/k*1.15+uSeed; float n=F(p,6)+.22*(F(p*3.1,4)-.5),cv=1.-uCloud*.62; float a=smoothstep(cv,cv+.24,n); float l=F(p+uSun.xz*.16,5); float lit=clamp((n-l)*2.6+.6,0.,1.); vec3 cc=mix(mix(uMid,uTop,.35)*uAmb*.92,uMid*uAmb*1.25+uSunC*.32,lit); cc+=uSunC*pow(sd,18.)*.5*(1.-a*.6); c=mix(c,cc,a*smoothstep(.0,.16,d.y)*.92); }
 /* far hills keep the horizon from being empty */
 float hh=.018+.05*F(vec2(sin(u)*2.2+9.,cos(u)*2.2+uSeed),4)-.012; float hz=smoothstep(.0035,-.0035,d.y-hh); c=mix(c,mix(uFogC,uMid*uAmb,.35)*(uNight>.5?.6:.86),hz*step(-.2,d.y)); float h2_=.004+.036*F(vec2(sin(u)*4.+3.,cos(u)*4.+uSeed*2.),4)-.006; c=mix(c,uFogC*(uNight>.5?.5:.8),smoothstep(.003,-.003,d.y-h2_)); if(d.y<0.) c=mix(c,uFogC*.8,smoothstep(0.,-.06,d.y)); o=vec4(c,1.); }`;
  const DOME_VS = 'out vec3 vD; uniform mat4 uIV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; vec4 a=uIV*vec4(p,1.,1.); vD=a.xyz/a.w; gl_Position=vec4(p,1.,1.); }';
  const DOME_FS = COMMON + OUT + 'in vec3 vD; uniform float uMoon; void main(){ vec3 d=normalize(vD); vec2 q=eq(d); vec3 c=textureLod(uSky,q,0.).rgb; float s=dot(d,uSun); c+=uSunC*mix(16.,9.,uMoon)*smoothstep(mix(.99985,.9996,uMoon),mix(.9999,.99968,uMoon),s); o=outc(c); FAR(420.); }';
  const CARD_VS = `layout(location=0) in vec3 aP; layout(location=1) in vec2 aT; layout(location=2) in vec3 aN; layout(location=3) in vec4 aL; layout(location=4) in vec4 aC; uniform mat4 uVP; uniform float uTime; out vec3 vP; out vec3 vN; out vec2 vT; out vec4 vC; out vec3 vE; void main(){ vec3 p=aP; float w=aL.a*1.6; float a=sin(uTime*1.7+aP.x*1.3+aP.z*1.1+aP.y*.7),b=sin(uTime*3.3+aP.x*2.7-aP.y*1.9+aP.z*2.1); p+=aN*w*(a*.75+b*.3); p.y-=abs(a)*w*.12; vP=p; vN=normalize(aN+vec3(.5*b*w,0.,.5*a*w)); vT=aT; vC=aC; vE=aL.rgb*aL.rgb*6.; gl_Position=uVP*vec4(p,1.); }`;
  const CARD_FS = COMMON + `in vec3 vP; in vec3 vN; in vec2 vT; in vec4 vC; in vec3 vE; ` + OUT + `uniform sampler2D uArt; void main(){ vec4 a=texture(uArt,vT);
#ifdef SIGN
 if(a.a*vC.a<.02) discard; vec3 N=normalize(vN); vec3 alb=vC.rgb*vC.rgb*a.rgb*(.8+.4*texture(uNoise,vP.xz*.4+vP.y*.3).g); vec3 c=fog(shade(alb,N,N,vP,vE,.1,1.,vec3(0)),vP); o=vec4(outc(c).rgb,a.a*vC.a);
#else
 if(a.a<.5) discard; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; float s=dot(N,uSun),v=sunVis(vP,N*sign(s)); vec3 alb=vC.rgb*vC.rgb*a.rgb*a.rgb; vec3 c=alb*(vE+uSunC*v*(max(s,0.)+max(-s,0.)*.55)+lights(vP,N)); o=outc(fog(c,vP)); FAR(1./gl_FragCoord.w);
#endif
}`;
  const WATER_VS = 'layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform mat4 uVP; out vec3 vP; out vec4 vC; void main(){ vP=aP; vC=aC; gl_Position=uVP*vec4(aP,1.); }';
  const WATER_FS = COMMON + `in vec3 vP; in vec4 vC; out vec4 o; uniform sampler2DArray uNrm; void main(){ vec3 d=uEye-vP; float l=length(d); vec3 v=d/l; vec2 p=vP.xz; vec2 a=texture(uNrm,vec3(p*.21+uTime*vec2(.021,.013),31.)).xy*2.-1.,b=texture(uNrm,vec3(p*.083-uTime*vec2(.011,.017),31.)).xy*2.-1.; float k=mix(.3,.62,vC.a)/(1.+l*.018); vec3 n=normalize(vec3((a+b)*k*.6,1.)).xzy; float f=.03+.97*pow(1.-max(0.,dot(n,v)),5.); vec3 r=reflect(-v,n); r.y=abs(r.y); vec3 sk=textureLod(uSky,eq(r),1.2).rgb; float s=sunVis(vP,vec3(0,1,0)); vec3 body=vC.rgb*vC.rgb*(uSunC*max(.25,uSun.y)*s*1.15+1.35*textureLod(uSky,vec2(.5,.9),6.).rgb); float tw=pow(max(0.,dot(r,uSun)),380.); vec3 c=mix(body,sk,f*.82)+uSunC*s*tw*9.; c=fog(c,vP); float al=clamp(mix(.5,.96,f)+vC.a*.42,0.,1.); o=vec4(outc(c).rgb,al); }`;
  const POST_FS = `in vec2 vUv; out vec4 o; uniform sampler2D uC,uB; uniform float uFlash,uHurt,uLow,uTime,uSat,uCon; uniform vec3 uTintA,uTintB; uniform vec2 uPx; uniform vec4 uCs,uBs; float r(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
void main(){ vec3 c=texture(uC,min(vUv*uCs.xy,uCs.zw)).rgb; vec3 bl=texture(uB,min(vUv*uBs.xy,uBs.zw)).rgb; c=1.-(1.-c)*(1.-bl*.85); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat*(1.-uLow*.55)); c=mix(c,c*c*(3.-2.*c),uCon); c*=mix(uTintA,uTintB,smoothstep(.1,.85,l)); vec2 q=vUv-.5; float v=dot(q,q); c*=1.-v*.62; vec2 e=smoothstep(vec2(.3),vec2(.62),abs(q)); float ed=max(e.x,e.y); c=mix(c,vec3(.5,.04,.03)*(.4+l),ed*uHurt); c=mix(c,vec3(1.),uFlash); c+=(r(vUv*uPx+fract(uTime))-.5)*.012; o=vec4(c,1.); }`;
  const DOWN_FS = 'in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uP; uniform vec4 uS; uniform float uFirst; void main(){ vec4 s=vec4(0); for(int i=0;i<4;i++){ vec4 t=texture(uT,min((vUv+uP*(vec2(i&1,i>>1)*2.-1.))*uS.xy,uS.zw)); s+=uFirst>.5?vec4(t.rgb*t.a*1.9,1.):t; } o=s*.25; }';
  const UP_FS = 'in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uP; uniform vec4 uS; void main(){ vec3 s=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture(uT,min((vUv+uP*vec2(x,y))*uS.xy,uS.zw)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(s/16.,1.); }';
  const COPY_FS = 'in vec2 vUv; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,vUv); }';
  FL.GLSL = { COMMON, OUT };

  class Renderer {
    constructor(canvas, quality = 'high') { this.canvas = canvas; this.G = FL.glx(canvas); if (!this.G) throw new Error('webgl2'); this.q = { ...QUALITY[quality] }; this.scale = this.part = 1; this.timed = false; this.lights = []; this.time = 0; this.P = {}; this.vp = M4.make(); this.view = M4.make(); this.proj = M4.make(); this.iv = M4.make(); this.dm = M4.make(); this.post = { flash: 0, hurt: 0, low: 0 }; this.stats = {}; this.fxDraw = []; this.PLv = new Float32Array(16); this.PCv = new Float32Array(12); }
    async init(step) {
      const G = this.G, gl = G.gl, D = { TAPS: this.q.taps }, Z = { DIST: this.far = this.canFar() }; this.tex = FL.makeTextures(G); await step(0.4); const P = this.P;
      P.world = G.program(WORLD_VS, WORLD_FS, { ...D, ...Z }); P.mesh = G.program(WORLD_VS, WORLD_FS, { ...D, ...Z, VLIT: true }); P.sky = G.program(G.FULL, SKY_FS); P.dome = G.program(DOME_VS, DOME_FS, { ...D, ...Z }); P.card = G.program(CARD_VS, CARD_FS, { ...D, ...Z }); P.sign = G.program(CARD_VS, CARD_FS, { ...D, SIGN: true }); P.water = G.program(WATER_VS, WATER_FS, D); P.post = G.program(G.FULL, POST_FS); P.down = G.program(G.FULL, DOWN_FS); P.up = G.program(G.FULL, UP_FS); P.copy = G.program(G.FULL, COPY_FS);
      this.art = FL.makeArt(); this.artTex = G.tex(1024, 1024, { mips: 5, min: gl.LINEAR_MIPMAP_LINEAR, aniso: 4 }); gl.bindTexture(gl.TEXTURE_2D, this.artTex.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.art.canvas); gl.generateMipmap(gl.TEXTURE_2D);
      this.dynTex = G.depthTex(1024, 1024, true); this.dynF = G.fbo([], this.dynTex); if (this.initActors) await this.initActors(step); if (this.initFx) this.initFx(); await step(0.95); for (const p of Object.values(P)) p.check();
    }
    /* Whether surfaces can write their distance next to their colour. */
    canFar() { const { gl, float } = this.G, n = this.q.msaa; return !!(n && float) && (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R16F, gl.SAMPLES) || []).includes(n); }
    /* ---------- targets ---------- */
    resize() {
      const gl = this.G.gl, G = this.G, c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.max(2, Math.round(c.clientWidth * dpr)), H = Math.max(2, Math.round(c.clientHeight * dpr)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const s = this.q.scale * this.scale, w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s)); if (!this.T || this.T.W !== w || this.T.H !== h) this.targets(w, h); this.use(this.part);
    }
    targets(w, h) {
      const gl = this.G.gl, G = this.G; if (this.T) { const T = this.T; for (const f of T.f) gl.deleteFramebuffer(f); for (const t of T.t) t.free(); for (const r of T.r) gl.deleteRenderbuffer(r); }
      const T = this.T = { W: w, H: h, f: [], t: [], r: [] }, tx = (a, b, o) => { const t = o === 'd' ? G.depthTex(a, b, false) : G.tex(a, b, o); T.t.push(t); return t; }, fb = (a, b) => { const f = G.fbo(a, b); T.f.push(f); return f; };
      T.col = tx(w, h); T.trans = fb([T.col]); if (this.far) { T.dep = tx(w, h, { ifmt: gl.R16F, fmt: gl.RED, type: gl.HALF_FLOAT, min: gl.NEAREST, mag: gl.NEAREST }); T.depF = fb([T.dep]); T.res = T.trans; } else { T.dep = tx(w, h, 'd'); T.res = fb([T.col], T.dep); } const ms = Math.min(this.q.msaa, gl.getParameter(gl.MAX_SAMPLES));
      if (ms > 0) { T.ms = gl.createFramebuffer(); T.f.push(T.ms); gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); for (const [fmt, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT], ...(this.far ? [[gl.R16F, gl.COLOR_ATTACHMENT1]] : [])]) { const r = gl.createRenderbuffer(); T.r.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); } }
      T.b = []; let a = w, b = h; for (let i = 0; i < 5; i++) { a = Math.max(2, a >> (i ? 1 : 2)); b = Math.max(2, b >> (i ? 1 : 2)); const t = tx(a, b); T.b.push({ t, f: fb([t]), W: a, H: b }); } const W = Math.max(2, w >> 1), H = Math.max(2, h >> 1), t = tx(W, H); T.half = { t, f: fb([t]), W, H };
    }
    /* Draws into only this share of the width and height of the targets: less work at once, and nothing has to be made again. For a shader that reads such a part, s holds what to multiply a position with and where to stop. */
    use(k) {
      const T = this.T, w = Math.max(2, Math.round(T.W * k)), h = Math.max(2, Math.round(T.H * k)), set = (t, w, h) => { t.w = w; t.h = h; t.s = [w / t.W, h / t.H, (w - 0.5) / t.W, (h - 0.5) / t.H]; }; if (T.w === w && T.h === h) return; set(T, w, h); set(T.half, Math.max(2, w >> 1), Math.max(2, h >> 1)); let a = w, b = h; T.b.forEach((t, i) => set(t, a = Math.max(2, a >> (i ? 1 : 2)), b = Math.max(2, b >> (i ? 1 : 2))));
    }
    /* ---------- one map ---------- */
    async load(map, step) {
      const G = this.G, gl = G.gl; if (this.M) this.unload(); const q = this.q; this.resize(); const B = await FL.bakeMap(G, map, { shadow: q.shadow, density: q.density, samples: q.samples, step }), S = B.S, M = this.M = { ...B, map, def: map.def, S };
      M.sky = G.tex(2048, 1024, { mips: 10, min: gl.LINEAR_MIPMAP_LINEAR, ...(G.float ? { ifmt: gl.R11F_G11F_B10F, fmt: gl.RGB, type: gl.HALF_FLOAT } : {}) }); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, M.sky.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      const f = G.fbo([M.sky]); gl.viewport(0, 0, 2048, 1024); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.P.sky.use().set({ uTop: S.topC, uMid: S.midC, uLow: S.lowC, uSun: S.dir, uSunC: S.sunC, uFogC: S.fogC, uAmb: S.amb, uCloud: S.cloud, uNight: map.def.night ? 1 : 0, uSeed: (map.def.seed || 1) * 3.7 }); G.full(); gl.deleteFramebuffer(f); gl.bindTexture(gl.TEXTURE_2D, M.sky.t); gl.generateMipmap(gl.TEXTURE_2D);
      this.buildCards(map.k); this.buildWater(map.k); this.buildSkirt(map); if (this.loadFx) this.loadFx(); await step(1, 'Opening the gates');
    }
    unload() { const M = this.M, gl = this.G.gl; for (const t of [M.lm, M.dir, M.sunTex, M.sky]) t.free(); for (const v of [M.vao, M.posVao, M.hullVao, M.mvao, M.cardVao, M.signVao, M.waterVao, M.skirtVao]) if (v) gl.deleteVertexArray(v); this.M = null; }
    irr(x, y, z, nx = 0, ny = 1, nz = 0) { const g = this.M.grid; return g.irr(g.sample(this.M.full, x, y, z, this._sh || (this._sh = new Float32Array(12))), nx, ny, nz); }
    sh(x, y, z, o) { return this.M.grid.sample(this.M.full, x, y, z, o); }
    quadBuf(list) { // list of {p:[4],n,uv:[u0,v0,u1,v1],c,a,w:[4],E, nx, ny}
      const V = [], I = []; let v = 0; const f = [], u8 = []; for (const q of list) { const nx = q.sx || 1, ny = q.sy || 1; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = i / nx, b = j / ny, P = [0, 1, 2].map(k => lerp(lerp(q.p[0][k], q.p[1][k], a), lerp(q.p[3][k], q.p[2][k], a), b)), w = q.w ? lerp(lerp(q.w[0], q.w[1], a), lerp(q.w[3], q.w[2], a), b) + (q.belly || 0) * Math.sin(a * 3.14) * Math.sin(b * 3.14) : 0; f.push(...P, lerp(q.uv[0], q.uv[2], a), lerp(q.uv[3], q.uv[1], b)); u8.push(q.n, q.E, w, q.c, q.a ?? 1); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = v + j * (nx + 1) + i, b = a + nx + 1; I.push(a, a + 1, b + 1, a, b + 1, b); } v += (nx + 1) * (ny + 1); }
      const B = new ArrayBuffer(v * 36), F = new Float32Array(B), U = new Uint8Array(B), N = new Int8Array(B); for (let i = 0; i < v; i++) { const b = i * 36; F.set(f.slice(i * 5, i * 5 + 5), i * 9); const [n, E, w, c, a] = u8.slice(i * 5, i * 5 + 5); for (let k = 0; k < 3; k++) { N[b + 20 + k] = Math.round(n[k] * 127); U[b + 24 + k] = clamp(Math.sqrt(E[k] / 6) * 255, 0, 255); U[b + 28 + k] = Math.sqrt(clamp(c[k], 0, 1)) * 255; } U[b + 27] = clamp(w / 1.6, 0, 1) * 255; U[b + 31] = a * 255; }
      const G = this.G, gl = G.gl; return { vao: G.vao(G.buf(B), 36, [[0, 3, gl.FLOAT, false, 0], [1, 2, gl.FLOAT, false, 12], [2, 3, gl.BYTE, true, 20], [3, 4, gl.UNSIGNED_BYTE, true, 24], [4, 4, gl.UNSIGNED_BYTE, true, 28]], G.buf(new Uint32Array(I), gl.ELEMENT_ARRAY_BUFFER)), n: I.length };
    }
    buildCards(k) {
      const uv = this.art.uv, C = k.cards.map(c => { const p = c.p, e = [0, 1, 2].map(i => p[1][i] - p[0][i]), f = [0, 1, 2].map(i => p[3][i] - p[0][i]); let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); const m = [0, 1, 2].map(i => (p[0][i] + p[1][i] + p[2][i] + p[3][i]) / 4), big = Math.hypot(...e) > 0.8; return { p, n, uv: uv[c.art] || uv.cloth, c: c.tint, w: c.wind, belly: big ? 0.05 : 0, E: this.irr(...m, ...n), sx: big ? 6 : 1, sy: big ? 5 : 1 }; });
      if (C.length) { const r = this.quadBuf(C); this.M.cardVao = r.vao; this.M.cardN = r.n; }
      const D = { n: [0, 0, -1], s: [0, 0, 1], e: [1, 0, 0], w: [-1, 0, 0], up: [0, 1, 0] }, L = k.signs.filter(s => s.a > 0 && uv[s.art]).map(s => { const n = D[s.dir], up = s.dir === 'up', cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), T = up ? [cy, 0, -sy] : [n[2], 0, -n[0]], B = up ? [-sy, 0, -cy] : [0, 1, 0], P = (a, b) => [0, 1, 2].map(i => [s.x, s.y, s.z][i] + T[i] * a * s.w / 2 + B[i] * b * s.h / 2 + n[i] * 0.012); return { p: [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], n, uv: uv[s.art], c: s.tint, a: s.a * 0.92, E: this.irr(s.x + n[0] * 0.5, s.y + n[1] * 0.5, s.z + n[2] * 0.5, ...n) }; });
      if (L.length) { const r = this.quadBuf(L); this.M.signVao = r.vao; this.M.signN = r.n; }
    }
    buildWater(k) { if (!k.pools.length) return; const V = [], G = this.G, gl = G.gl; for (const p of k.pools) { const c = typeof p.tint === 'string' ? lin(hex(p.tint)) : p.tint, s = p.sea ? 1 : 0.2; const a = [p.x0, p.y, p.z1], b = [p.x1, p.y, p.z1], d = [p.x1, p.y, p.z0], e = [p.x0, p.y, p.z0]; for (const v of [a, b, d, a, d, e]) V.push(...v, ...c.map(Math.sqrt), s); } this.M.waterVao = G.vao(G.buf(new Float32Array(V)), 28, [[0, 3, gl.FLOAT, false, 0], [1, 4, gl.FLOAT, false, 12]]); this.M.waterN = V.length / 7; }
    /* Plain ground around the map so high ledges do not look into nothing. */
    buildSkirt(map) {
      const w = map.def.w, d = map.def.d, far = 260, sea = map.k.pools.find(p => p.sea), L = [], S = this.M.S, E = [0, 1, 2].map(i => (S.topC[i] + S.midC[i]) * 0.5 * S.amb), c = lin(hex(map.def.snow ? '#e6eef6' : sea ? '#cfc6b8' : '#b99f86')), q = (x0, z0, x1, z1) => L.push({ p: [[x0, -0.06, z1], [x1, -0.06, z1], [x1, -0.06, z0], [x0, -0.06, z0]], n: [0, 1, 0], uv: [x0 / 5, z0 / 5, x1 / 5, z1 / 5], c, E, a: 0 });
      q(-far, -far, w + far, 0.5); if (!sea) q(-far, d - 0.5, w + far, d + far); q(-far, 0, 0.5, sea ? 75 : d); q(w - 0.5, 0, w + far, sea ? 75 : d); const r = this.quadBuf(L); this.M.skirtVao = r.vao; this.M.skirtN = r.n;
    }
    /* ---------- a frame ---------- */
    env(P) { const S = this.M.S; return P.use().set({ uVP: this.vp, uEye: this.eye, uSun: S.dir, uSunC: S.sunC, uFogC: S.fogC, uFogD: S.fogD, uExp: S.exposure, uTime: this.time, uSM: this.M.sunM, uDM: this.dm, uShS: this.M.sunTex, uShD: this.dynTex, uSky: this.M.sky, uNoise: this.tex.noise, uPL: this.PLv, uPC: this.PCv }); }
    /* v.shift moves the picture on the screen, right and up, in halves of its width and height. */
    camera(v) { const asp = this.T.W / this.T.H; M4.persp(this.proj, v.fov, asp, 0.05, 420); if (v.shift) { this.proj[8] = -v.shift[0]; this.proj[9] = -v.shift[1]; } M4.view(this.view, v.x, v.y, v.z, v.yaw, v.pitch, v.roll || 0); M4.mul(this.vp, this.proj, this.view); this.eye = [v.x, v.y, v.z]; this.cam = v; M4.inv(this.iv, M4.mul(M4.make(), this.proj, M4.view(M4.make(), 0, 0, 0, v.yaw, v.pitch, v.roll || 0))); const m = this.vp; this.planes = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) this.planes.push([m[3] + s * m[a], m[7] + s * m[4 + a], m[11] + s * m[8 + a], m[15] + s * m[12 + a]]); }
    visible(lo, hi) { for (const p of this.planes) if (p[0] * (p[0] > 0 ? hi[0] : lo[0]) + p[1] * (p[1] > 0 ? hi[1] : lo[1]) + p[2] * (p[2] > 0 ? hi[2] : lo[2]) + p[3] < 0) return false; return true; }
    dynShadow() { const gl = this.G.gl, S = this.M.S.dir, r = 23, f = fwd(this.cam.yaw, 0), t = r * 2 / 1024, V = M4.make(), O = M4.make(); let x = this.eye[0] + f.x * r * 0.7, z = this.eye[2] + f.z * r * 0.7; const y = this.eye[1] - 1; M4.look(V, S[0] * 40, S[1] * 40, S[2] * 40, 0, 0, 0); const p = M4.point(V, x, y, z); M4.ortho(O, Math.round(p[0] / t) * t - r, Math.round(p[0] / t) * t + r, Math.round(p[1] / t) * t - r, Math.round(p[1] / t) * t + r, -p[2] - 45, -p[2] + 45); M4.mul(this.dm, O, V); gl.bindFramebuffer(gl.FRAMEBUFFER, this.dynF); gl.viewport(0, 0, 1024, 1024); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); if (this.drawActors) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.drawActors(true); gl.disable(gl.POLYGON_OFFSET_FILL); } }
    frame(v, scene = {}) {
      if (!this.M) return; this.resize(); const G = this.G, gl = G.gl, M = this.M, T = this.T, P = this.P; if (this.timed) G.start(this.part); this.time = v.time || 0; this.scene = scene; this.camera(v); this.PLv.fill(0); this.PCv.fill(0); this.lights.sort((a, b) => b.p - a.p).slice(0, 4).forEach((l, i) => { this.PLv.set([l.x, l.y, l.z, l.r], i * 4); this.PCv.set(l.c.map(c => c * l.p), i * 3); }); if (this.prepActors) this.prepActors(scene); this.dynShadow();
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms || T.res); if (this.far) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, 0, T.w, T.h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (scene.view && this.drawView) { gl.depthRange(0, 0.06); this.drawView(scene.view); gl.depthRange(0, 1); }
      const cells = M.cells.filter(c => this.visible(c.lo, c.hi)); for (const c of cells) { const a = Math.max(c.lo[0] - v.x, 0, v.x - c.hi[0]), b = Math.max(c.lo[2] - v.z, 0, v.z - c.hi[2]); c.d = a * a + b * b; } cells.sort((a, b) => a.d - b.d); if (this.drawActors) this.drawActors(false);
      this.env(P.world).set({ uAlb: this.tex.alb, uNrm: this.tex.nrm, uLm: M.lm, uDir: M.dir }); gl.bindVertexArray(M.vao); for (const c of cells) gl.drawElements(gl.TRIANGLES, c.n, gl.UNSIGNED_INT, c.i0 * 4); gl.disable(gl.CULL_FACE); this.env(P.mesh).set({ uAlb: this.tex.alb, uNrm: this.tex.nrm }); gl.bindVertexArray(M.mvao); gl.drawElements(gl.TRIANGLES, M.mi, gl.UNSIGNED_INT, 0); gl.bindVertexArray(M.skirtVao); gl.vertexAttribI4ui(5, FL.MATS[M.def.snow ? 'snow' : 'dirt'].id, 0, 0, 0); gl.drawElements(gl.TRIANGLES, M.skirtN, gl.UNSIGNED_INT, 0);
      if (M.cardN) { this.env(P.card).set({ uArt: this.artTex }); gl.bindVertexArray(M.cardVao); gl.drawElements(gl.TRIANGLES, M.cardN, gl.UNSIGNED_INT, 0); }
      this.env(P.dome).set({ uIV: this.iv, uMoon: M.def.night ? 1 : 0 }); gl.bindVertexArray(G.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); if (this.far) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); if (M.signN) { this.env(P.sign).set({ uArt: this.artTex }); gl.bindVertexArray(M.signVao); gl.drawElements(gl.TRIANGLES, M.signN, gl.UNSIGNED_INT, 0); } if (this.drawDecals) this.drawDecals(); gl.disable(gl.POLYGON_OFFSET_FILL); if (M.waterN) { this.env(P.water).set({ uNrm: this.tex.nrm }); gl.bindVertexArray(M.waterVao); gl.drawArrays(gl.TRIANGLES, 0, M.waterN); }
      if (T.ms) {
        const copy = (to, what) => { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, T.w, T.h, 0, 0, T.w, T.h, what, gl.NEAREST); }; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms);
        if (this.far) { gl.readBuffer(gl.COLOR_ATTACHMENT1); copy(T.depF, gl.COLOR_BUFFER_BIT); gl.readBuffer(gl.COLOR_ATTACHMENT0); copy(T.res, gl.COLOR_BUFFER_BIT); } else copy(T.res, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT, ...(this.far ? [gl.COLOR_ATTACHMENT1] : [])]); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
      gl.disable(gl.DEPTH_TEST); if (this.drawFx) this.drawFx(); this.finish(v); G.stop(); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    }
    finish(v) {
      const G = this.G, gl = G.gl, T = this.T, P = this.P, B = T.b; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); for (let i = 0; i < B.length; i++) { const a = i ? B[i - 1] : T; gl.bindFramebuffer(gl.FRAMEBUFFER, B[i].f); gl.viewport(0, 0, B[i].w, B[i].h); P.down.use().set({ uT: i ? a.t : T.col, uP: [1 / a.w, 1 / a.h], uS: a.s, uFirst: i ? 0 : 1 }); G.full(); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 1; i > 0; i--) { gl.bindFramebuffer(gl.FRAMEBUFFER, B[i - 1].f); gl.viewport(0, 0, B[i - 1].w, B[i - 1].h); P.up.use().set({ uT: B[i].t, uP: [1 / B[i].w, 1 / B[i].h], uS: B[i].s }); G.full(); } gl.disable(gl.BLEND);
      const p = this.post, D = this.M.def.grade || {}; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); P.post.use().set({ uC: T.col, uCs: T.s, uB: B[0].t, uBs: B[0].s, uFlash: p.flash, uHurt: p.hurt, uLow: p.low, uTime: v.time || 0, uPx: [this.canvas.width, this.canvas.height], uSat: D.sat ?? 1.08, uCon: D.con ?? 0.22, uTintA: D.a || [0.97, 0.985, 1.03], uTintB: D.b || [1.02, 1.005, 0.98] }); G.full();
    }
  }
  Object.assign(FL, { Renderer, QUALITY });
})();
