// Le rendu : un seul nuage de points en WebGL2, sans librairie.
// À chaque image on dessine un mélange entre deux formes, A et B.

const FOV = 35 * Math.PI / 180, TAN = Math.tan(FOV / 2);

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 pA; layout(location=1) in vec4 mA; layout(location=2) in vec3 cA; layout(location=3) in vec2 xA;
layout(location=4) in vec3 pB; layout(location=5) in vec4 mB; layout(location=6) in vec3 cB; layout(location=7) in vec2 xB;
uniform mat4 uVP; uniform vec4 uTA,uTB; uniform vec2 uFlat; uniform float uMix,uTime,uAnimA,uAnimB,uPx,uMin,uWave;
uniform vec2 uShift,uRes,uSway; uniform vec4 uCell[4],uFly; uniform vec4 uClear; uniform vec4 uBand; uniform vec3 uLens; uniform vec3 uFogA,uFogB; uniform vec4 uFog;
out vec3 vC; out float vS;
float hash(float n){return fract(sin(n*12.9898)*43758.5453);}
vec4 move(vec3 p,vec4 m,vec2 x,float a,float sway,vec2 fly){
  float s=x.x;
  if(m.w<-50.){ // objet qui tourne sur lui-même, calé sur une case de la page (x, y, échelle, angle)
    vec4 c=uCell[int(m.x+.5)]; float q=cos(c.w),t=sin(c.w); p=vec3(p.x*q+p.z*t,p.y,p.z*q-p.x*t);
    p=vec3(p.x,p.y*.94-p.z*.34,p.z*.94+p.y*.34); return vec4(p*c.z+vec3(c.xy,0.),s*c.z);
  }
  if(m.w>0.){float k=fract(x.y+uTime*m.w);p+=m.xyz*k;p.x+=sway*k*sin(uTime*2.3-k*6.+p.y);p.z+=sway*k*cos(uTime*1.9-k*5.);s*=smoothstep(0.,.08,k)*(1.-smoothstep(.62,1.,k));}
  else if(m.w<0.){p+=m.xyz*sin(uTime*-m.w+x.y*6.2832);}
  else if(x.y<0.)s*=smoothstep(-x.y*.86,-x.y*.86+.09,a);
  else {float d0=x.y*(1.-fly.x),k=smoothstep(d0,d0+fly.x,a);p+=m.xyz*k;p.y+=fly.y*sin(k*3.14159)*min(1.,length(m.xyz));}
  return vec4(p,s);
}
void main(){
  float id=float(gl_VertexID),r=hash(id),r2=hash(id+.37),r3=hash(id+.71);
  vec4 a=move(pA,mA,xA,uAnimA,uSway.x,uFly.xy),b=move(pB,mB,xB,uAnimB,uSway.y,uFly.zw);
  a.xyz=a.xyz*uTA.w+uTA.xyz; a.w*=uTA.w; b.xyz=b.xyz*uTB.w+uTB.xyz; b.w*=uTB.w;
  // portrait : compense la perspective pour rester calé sur la photo
  a.xy*=mix(1.,(6.-a.z)/6.,uFlat.x); b.xy*=mix(1.,(6.-b.z)/6.,uFlat.y);
  float d=r*.42,e=smoothstep(d,d+.58,uMix),k=sin(e*3.14159);
  vec3 p=mix(a.xyz,b.xyz,e);
  p+=k*(vec3(sin(r2*40.+p.y*2.4),cos(r3*40.+p.x*2.1),sin(r*50.))*.42+vec3(r2-.5,r3-.5,r-.5)*.7);
  vec4 q=uVP*vec4(p,1.);
  float s=mix(a.w,b.w,e)*(1.+k*.35);
  vec2 n=q.xy/q.w+uShift;
  vec2 px=vec2(n.x*.5+.5,.5-n.y*.5)*uRes;
  if(uBand.z>.5){ // la photo est encore là : on ne montre que la bande scannée et la loupe
    float L=length(px-uLens.xy),in1=step(uBand.x,px.y)*step(px.y,uBand.y),in2=step(L,uLens.z);
    if(in2>.5){float w=sin(L*.055-uTime*5.)*uWave;q.xy+=normalize(px-uLens.xy+.01)*vec2(1.,-1.)/uRes*2.*w*5.*q.w;s*=1.+.25*w;}
    s*=max(in1,in2);
  }
  float cl=mix(1.,smoothstep(uClear.y,uClear.z,uClear.x>.5?n.y:n.x),uClear.w);
  s*=cl;
  gl_Position=vec4(q.xy+uShift*q.w,q.zw);
  float ps=s*uPx/q.w; if(q.w<.25)ps=0.;
  vS=clamp(ps,s>.0005?uMin:0.,64.); gl_PointSize=vS+1.; if(ps<=.05)gl_Position=vec4(3.,3.,3.,1.);
  float fa=smoothstep(uFog.x,uFog.y,q.w),fb=smoothstep(uFog.z,uFog.w,q.w);
  vC=mix(mix(cA,uFogA,fa),mix(cB,uFogB,fb),e);
}`;
const FRAG = `#version 300 es
precision mediump float; in vec3 vC; in float vS; out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*(vS+1.);float a=clamp(vS*.5-d+.5,0.,1.);if(a<.3)discard;o=vec4(vC*a,a);}`;

class World {
  constructor(canvas, count) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 indisponible');
    this.canvas = canvas; this.n = this.draw = count; this.buf = {}; this.vao = new Map();
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = this.prog = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p); this.u = new Proxy({}, { get: (c, k) => c[k] ??= gl.getUniformLocation(p, k) });
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  }
  shape(name) {
    if (this.buf[name]) return this.buf[name];
    const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, SHAPES[name](this.n), gl.STATIC_DRAW);
    return this.buf[name] = b;
  }
  pair(a, b) {
    const key = a + '>' + b; let v = this.vao.get(key); const gl = this.gl;
    if (!v) {
      const A = this.shape(a), B = this.shape(b); v = gl.createVertexArray(); gl.bindVertexArray(v);
      [[A, 0], [B, 4]].forEach(([buf, o]) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); [[3, 0], [4, 3], [3, 7], [2, 10]].forEach(([size, off], i) => { gl.enableVertexAttribArray(o + i); gl.vertexAttribPointer(o + i, size, gl.FLOAT, false, STRIDE * 4, off * 4); }); });
      this.vao.set(key, v);
    }
    gl.bindVertexArray(v);
  }
  resize(dpr) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    this.w = w; this.h = h; this.dpr = dpr;
  }
  static view(e, g, aspect) { // matrice vue-projection
    let z = [e[0] - g[0], e[1] - g[1], e[2] - g[2]], l = Math.hypot(...z); z = z.map(v => v / l);
    let x = [z[2], 0, -z[0]]; l = Math.hypot(...x) || 1; x = x.map(v => v / l);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], f = 1 / TAN, n = .1, F = 60, a = (F + n) / (n - F), b = 2 * F * n / (n - F);
    const t = [x, y, z].map(v => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]));
    return new Float32Array([x[0] * f / aspect, y[0] * f, z[0] * a, -z[0], x[1] * f / aspect, y[1] * f, z[1] * a, -z[1], x[2] * f / aspect, y[2] * f, z[2] * a, -z[2], t[0] * f / aspect, t[1] * f, t[2] * a + b, -t[2]]);
  }
  render(s) {
    const gl = this.gl, u = this.u, D = this.dpr; this.vp = World.view(s.eye, s.look, this.w / this.h); this.shiftNow = s.shift;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.pair(s.a, s.b);
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform4fv(u.uTA, s.ta); gl.uniform4fv(u.uTB, s.tb); gl.uniform2f(u.uFlat, s.flatA, s.flatB);
    gl.uniform1f(u.uMix, s.mix); gl.uniform1f(u.uTime, s.time); gl.uniform1f(u.uAnimA, s.animA); gl.uniform1f(u.uAnimB, s.animB);
    gl.uniform1f(u.uPx, this.canvas.height / (2 * TAN) * s.grain); gl.uniform1f(u.uMin, 1.1 * D); gl.uniform1f(u.uWave, s.wave || 0); const fly = n => n === 'facade' ? [.13, .75] : n === 'atelier' ? [FLOW.w, .16] : [.28, 0]; gl.uniform4f(u.uFly, ...fly(s.a), ...fly(s.b)); if (s.cells) gl.uniform4fv(gl.getUniformLocation(this.prog, 'uCell'), s.cells);
    gl.uniform2f(u.uShift, ...s.shift); gl.uniform2f(u.uSway, s.a === 'furnace' ? .2 : 0, s.b === 'furnace' ? .2 : 0); gl.uniform2f(u.uRes, this.w, this.h); gl.uniform4f(u.uClear, ...s.clear); gl.uniform4f(u.uBand, ...s.band, 0); gl.uniform3f(u.uLens, ...s.lens);
    gl.uniform3f(u.uFogA, ...s.fogA.map(v => v / 255)); gl.uniform3f(u.uFogB, ...s.fogB.map(v => v / 255)); gl.uniform4f(u.uFog, ...s.fog);
    gl.drawArrays(gl.POINTS, 0, this.draw);
  }
  project(p) { // point 3D -> pixels, pour accrocher les étiquettes HTML
    const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w + this.shiftNow[0], y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w + this.shiftNow[1];
    return [(x * .5 + .5) * this.w, (.5 - y * .5) * this.h];
  }
}
