/* Fuseline: small WebGL2 toolbox. */
'use strict';
(() => {
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow; precision highp sampler3D;\n';
  FL.glx = canvas => {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) return null;
    const G = { gl, canvas, float: !!gl.getExtension('EXT_color_buffer_float'), aniso: gl.getExtension('EXT_texture_filter_anisotropic') }; gl.getExtension('OES_texture_float_linear');
    /* How long the chip works on what is drawn between start and stop, in milliseconds. Known a few pictures later, and only where the browser tells. */
    const X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait = [], spare = []; let on = null;
    G.start = part => { if (!X || on || wait.length > 9) return; on = { q: spare.pop() || gl.createQuery(), part }; gl.beginQuery(X.TIME_ELAPSED_EXT, on.q); };
    G.stop = () => { if (!on) return; gl.endQuery(X.TIME_ELAPSED_EXT); wait.push(on); on = null; };
    G.took = () => { const L = []; if (!wait.length) return L; const bad = gl.getParameter(X.GPU_DISJOINT_EXT); while (wait.length && gl.getQueryParameter(wait[0].q, gl.QUERY_RESULT_AVAILABLE)) { const { q, part } = wait.shift(); if (!bad) L.push({ part, ms: gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 }); spare.push(q); } return L; };
    const empty = gl.createVertexArray();
    G.program = (vs, fs, defs = {}) => {
      const d = Object.entries(defs).filter(e => e[1] !== false && e[1] != null).map(([k, v]) => `#define ${k} ${v === true ? 1 : v}\n`).join(''), p = gl.createProgram();
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, HEAD + d + s); gl.compileShader(o); gl.attachShader(p, o); return o; }; const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs); gl.linkProgram(p);
      const P = { p, u: null, use() { if (!P.u) P.check(); gl.useProgram(p); return P; }, check() {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const e = [gl.getShaderInfoLog(a), gl.getShaderInfoLog(b), gl.getProgramInfoLog(p)].filter(Boolean).join('\n'); throw new Error('Shader: ' + e); }
        P.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0; gl.useProgram(p);
        for (let i = 0; i < n; i++) { const f = gl.getActiveUniform(p, i), nm = f.name.replace(/\[0\]$/, ''), loc = gl.getUniformLocation(p, f.name), S = [gl.SAMPLER_2D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_3D, gl.SAMPLER_CUBE].includes(f.type); P.u[nm] = { loc, type: f.type, size: f.size, unit: S ? unit : -1 }; if (S) { gl.uniform1i(loc, unit); unit++; } }
      }, set(o) { for (const k in o) P.put(k, o[k]); return P; }, put(k, v) {
        const u = P.u[k]; if (!u) return; switch (u.type) {
          case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
          case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break; case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
          default: gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(v.target, v.t);
        }
      } }; return P;
    };
    G.tex = (w, h, o = {}) => {
      const { ifmt = gl.RGBA8, fmt = gl.RGBA, type = gl.UNSIGNED_BYTE, layers = 0, depth3 = 0, data = null, min = gl.LINEAR, mag = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, mips = 1 } = o, target = layers ? gl.TEXTURE_2D_ARRAY : depth3 ? gl.TEXTURE_3D : gl.TEXTURE_2D, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(target, t);
      if (target === gl.TEXTURE_2D) { gl.texStorage2D(target, mips, ifmt, w, h); if (data) gl.texSubImage2D(target, 0, 0, 0, w, h, fmt, type, data); } else { gl.texStorage3D(target, mips, ifmt, w, h, layers || depth3); if (data) gl.texSubImage3D(target, 0, 0, 0, 0, w, h, layers || depth3, fmt, type, data); }
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap); if (depth3) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
      if (o.compare) { gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); } if (o.aniso && G.aniso) gl.texParameterf(target, G.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(G.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return { t, target, w, h, ifmt, free() { gl.deleteTexture(t); } };
    };
    G.depthTex = (w, h, compare, bits = 24) => G.tex(w, h, bits === 16 ? { ifmt: gl.DEPTH_COMPONENT16, fmt: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_SHORT, min: compare ? gl.LINEAR : gl.NEAREST, mag: compare ? gl.LINEAR : gl.NEAREST, compare } : { ifmt: gl.DEPTH_COMPONENT24, fmt: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, min: compare ? gl.LINEAR : gl.NEAREST, mag: compare ? gl.LINEAR : gl.NEAREST, compare });
    G.fbo = (cols, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c.t, 0)); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.t, 0); if (cols.length > 1) gl.drawBuffers(cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); if (!cols.length) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); } return f; };
    G.full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }; G.empty = empty;
    G.FULL = `out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
    /* attrs: [location, size, type, normalized, offset, integer?] */
    G.vao = (vb, stride, attrs, ib, inst) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const [l, s, t, n, o, i] of attrs) { gl.enableVertexAttribArray(l); if (i) gl.vertexAttribIPointer(l, s, t, stride, o); else gl.vertexAttribPointer(l, s, t, n, stride, o); if (inst) gl.vertexAttribDivisor(l, 1); } if (ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(null); return v; };
    G.buf = (data, target = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(target, b); gl.bufferData(target, data, use); return b; };
    return G;
  };
})();
