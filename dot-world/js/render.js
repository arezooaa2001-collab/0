'use strict';
// رندر: هر چیزی که دیده می‌شود gl.POINTS است. مثلث‌ها فقط در عمق و سایه نوشته می‌شوند و هیچ رنگی ندارند.
const Render = {};
{
  const HEAD = `#version 300 es
precision highp float; precision highp int;`;
  const COMMON = HEAD + `
uniform mat4 uVP,uSM; uniform vec3 uCam,uSun,uSunC,uAmb,uFog,uPulseC,uOrg;
uniform float uFoc,uPx,uMaxPx,uT,uNight,uForm,uFogD,uSelf; uniform vec4 uPulse,uHead[4];
uniform highp sampler2D uSh; uniform sampler2D uMask;
flat out vec3 vC;
vec3 h3(float i){ i=mod(i,5003.); return fract(sin(vec3(i*12.9898,i*78.233,i*37.719))*4375.8545); }
float formK(vec2 xz,float h){ return uForm>900.?1.:smoothstep(0.,1.,(uForm-length(xz-uOrg.xz)*.6-h*14.)/18.); }
vec3 form(vec3 w,vec3 h,out float k){ k=formK(w.xz,h.x); float q=1.-k; return w+q*q*vec3((h.y-.5)*26.,6.+h.z*34.,(h.x-.5)*26.); }
vec3 light(vec3 w,vec3 n,float wrap,float ind){
  float nl=dot(n,uSun); nl=mix(max(nl,0.),nl*.45+.55,wrap);
  vec3 q=(uSM*vec4(w+n*.09+uSun*.06,1.)).xyz*.5+.5; float sh=1.;
  if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.) sh=step(q.z-.0007,textureLod(uSh,q.xy,0.).r);
  vec3 l=uAmb*(.8+.2*n.y)+uSunC*nl*sh;
  if(uNight>.01){
    float lm=textureLod(uMask,w.xz/512.+.5,0.).b*exp(-max(w.y-4.5,0.)*.9)*(.72+.28*n.y);
    l+=uNight*lm*vec3(1.5,1.,.52)*(1.-ind);
    for(int i=0;i<4;i++){ vec2 v=w.xz-uHead[i].xy; float f=dot(v,uHead[i].zw),s=abs(v.x*uHead[i].w-v.y*uHead[i].z); if(f>0.&&f<26.) l+=uNight*vec3(1.5,1.35,1.)*smoothstep(26.,3.,f)*smoothstep(.9+f*.34,.2,s)*exp(-max(w.y-1.4,0.)*1.4); }
  }
  return l+ind*vec3(.68,.54,.36);
}
void emit(vec3 w,vec3 c,float px,float fog){
  float d=distance(w,uCam); float e=abs(length(w-uPulse.xyz)-uPulse.w); float g=exp(-e*e*.12)*uPulseC.x;
  c=mix(c,vec3(1.,.96,.8),g*.75); px*=(1.+g*.5)*max(smoothstep(.12,1.3,d),uSelf*.8);
  c=mix(c,uFog,(1.-exp(-pow(d/uFogD,1.6)))*fog);
  vC=c; gl_Position=uVP*vec4(w,1.); gl_PointSize=clamp(px,1.5,uMaxPx);
}
void gone(){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; vC=vec3(0.); }
`;
  const SKIN = `
uniform vec4 uPos; uniform float uS,uTilt,uBurst; uniform bool uSkin; uniform float uA[10]; uniform vec3 uV[10];
vec3 rx(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c); }
void pose(inout vec3 p,inout vec3 n,int b){
  if(!uSkin) return;
  int q=(b==3||b==5||b==7||b==9)?b-1:-1;
  p=rx(p-uV[b],uA[b])+uV[b]; n=rx(n,uA[b]);
  if(q>0){ p=rx(p-uV[q],uA[q])+uV[q]; n=rx(n,uA[q]); }
  if(uTilt!=0.){ p=rx(p-uV[0],uTilt)+uV[0]; n=rx(n,uTilt); }
}
vec3 ry(vec3 p){ float c=cos(uPos.w),s=sin(uPos.w); return vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); }
`;
  const OBJ = COMMON + SKIN + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aB; layout(location=3) in vec3 aC; layout(location=4) in float aM;
uniform vec3 uPal[4]; uniform float uD,uN,uFix,uSwarm,uInd,uFlat; uniform vec3 uVel; uniform int uHide;
void main(){
  int m=int(aM+.5),b=int(aB+.5); float id=float(gl_VertexID); vec3 p=aP,n=aN,h=h3(id);
  if(uHide==b+1){ gone(); return; }
  if(m==10) p.y=mod(p.y+uT*5.,40.);
  pose(p,n,b); vec3 w=ry(p*uS)+uPos.xyz; n=ry(n);
  bool leaf=m==8; if(leaf) w+=vec3(sin(uT*1.3+w.x*.7+h.x*3.),sin(uT*1.7+w.z)*.4,cos(uT*1.1+w.z*.6+h.y*3.))*.05*min(w.y*.3+.4,1.5);
  float loose=uBurst+uSwarm;
  if(uBurst>0.){ vec3 d=normalize(h-vec3(.5,.25,.5)); w+=d*uBurst*(.7+h.y*2.4)+vec3(0.,-uBurst*uBurst*.5*h.z,0.); }
  if(uSwarm>0.){ vec3 f=h*TAU; w+=uSwarm*(vec3(sin(uT*3.1+f.x),sin(uT*2.7+f.y),sin(uT*3.7+f.z))*(.16+.34*h.x)-uVel*h.y*h.y*.16); }
  float k; w=form(w,h,k);
  float d=distance(w,uCam);
  if(!leaf&&loose<.02&&k>.98&&m!=9&&m!=10&&dot(n,uCam-w)<-.04*d){ gone(); return; }
  float fade=uN>0.?clamp((uN-id)/(uN*.14),0.,1.):1.;
  float px=(uFix>0.?uFix:uD*uS*uFoc/d)*(.35+.65*fade)*(.86+.28*h.z)*mix(.45,1.,k);
  vec3 c=aC; if(m>=1&&m<=4) c=c*2.*uPal[m-1];
  float fog=uFix>0.?.62:1.;
  if(uFlat>.5||m==9||m==10){ c*=1.05; fog=.25; }
  else if(m==5) c=mix(c*(uSunC*.45+uAmb*.9)+uFog*.16, vec3(1.25,.86,.42)*(.7+.5*h.x), smoothstep(.25,.75,uNight));
  else if(m==6){ c=mix(c*(uSunC*.4+uAmb),vec3(1.35,1.1,.72),uNight); if(uInd>.1) c=vec3(1.2,1.05,.75); px*=1.+uNight*.35; fog=1.-.7*uNight; }
  else c*=light(w,n,leaf?1.:0.,uInd);
  emit(w,c,px,fog);
}`.replace(/TAU/g, '6.2831853');
  const GROUND = COMMON + `
layout(location=0) in vec3 aG; layout(location=1) in vec3 aI; uniform sampler2D uGr; uniform float uGD,uCell,uCov;
void main(){
  float id=float(gl_VertexID); vec2 q=aG.xy-.5; if(aI.z>1.5) q=-q; if(mod(aI.z,2.)>.5) q=vec2(-q.y,q.x);
  vec2 xz=aI.xy+q*uCell; vec3 w=vec3(xz.x,.015,xz.y); vec2 uv=xz/512.+.5; vec4 mk=textureLod(uMask,uv,0.); vec3 h=h3(id+aI.x*7.+aI.y*13.);
  float d=distance(w,uCam),lim=uCov*pow(uFoc/(uPx*d),2.)*clamp((uCam.y*2.6+2.4)/d,.06,1.)*uCell*uCell, fade=clamp((lim-id)/(lim*.2),0.,1.);
  if(fade<=0.){ gone(); return; }
  vec3 c=textureLod(uGr,uv,0.).rgb, n=vec3(0.,1.,0.); float j=aG.z-.5;
  float gr=mk.r*step(mk.g,.3);
  c*=1.+j*(.26+gr*.3); c+=(h-.5)*vec3(.1,.07,.13); if(h.y<.07) c=mix(c,vec3(dot(c,vec3(.4)))*1.5-c*.4,.8);
  if(gr>.2){ float b=h.x*h.x*.3*gr; w.y+=b; w.x+=sin(uT*1.6+w.x*.4+w.z*.3)*b*.35; c*=.86+b*1.1; }
  if(mk.g>.5){ float r=sin(uT*2.+w.x*2.2+h.x*2.)*sin(uT*1.6+w.z*2.6); w.y+=.05+r*.05; n=normalize(vec3(r*.3,1.,.2*r)); c=mix(c,vec3(.93,1.,1.),smoothstep(.45,.95,r+h.z*.3)); }
  float k; w=form(w,h,k); float px=max(uPx,uGD*uFoc/d)*(.4+.6*fade)*(.86+.28*h.z)*mix(.5,1.,k);
  emit(w,c*light(w,n,0.,0.),px,1.);
}`;
  const SKY = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aS; uniform vec3 uTop,uHor;
void main(){
  float a=uT*.0025,c0=cos(a),s0=sin(a); vec3 d=normalize(aP), e=vec3(d.x*c0+d.z*s0,d.y,-d.x*s0+d.z*c0); float y=clamp(e.y,0.,1.);
  vec3 c=mix(uHor,uTop,pow(y,.6)); float g=max(dot(e,uSun),0.); c+=uSunC*(pow(g,6.)*.16+pow(g,40.)*.3)*(1.-uNight*.7);
  float cl=smoothstep(.5,.72,aS.y)*(1.-.75*uNight); c=mix(c,mix(vec3(1.),uSunC*.8+uAmb*.55,.55)+vec3(.05)*aS.x,cl*.85);
  c*=.93+aS.x*.14; c.b+=(aS.x-.5)*.05; float px=uPx*(2.+cl*.7+aS.x*.5);
  if(uNight>.3&&aS.x>.86){ c=mix(c,vec3(1.,.96,.85),uNight*(.55+.45*sin(uT*2.+aS.x*900.))); px=mix(px,uPx*(.5+(aS.x-.86)*7.),uNight); }
  if(g>.9988){ c=mix(vec3(1.,.93,.62),vec3(.95,.95,1.),uNight); px*=1.25; }
  float k=uForm>900.?1.:smoothstep(0.,1.,(uForm-aS.x*70.)/40.);
  vC=c; gl_Position=uVP*vec4(uCam+e*600.,1.); gl_Position.z=gl_Position.w*.99999; gl_PointSize=min(px,uMaxPx)*k; if(k<=0.) gone();
}`;
  const PART = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aC; layout(location=2) in float aS;
void main(){ emit(aP,aC*(aS<0.?light(aP,vec3(0.,1.,0.),1.,0.):vec3(1.)),max(abs(aS)*uFoc/distance(aP,uCam),uPx*.7),.5); }`;
  const FRAG = HEAD + `
flat in vec3 vC; out vec4 o; uniform float uAA;
void main(){ vec2 q=gl_PointCoord-.5; float r=dot(q,q); if(r>.25) discard; o=vec4(vC,1.); }`;
  const DOBJ = HEAD + SKIN + `
uniform mat4 uVP; layout(location=0) in vec4 aP;
void main(){ vec3 p=aP.xyz,n=vec3(0.,1.,0.); pose(p,n,int(aP.w+.5)); gl_Position=uVP*vec4(ry(p*uS)+uPos.xyz,1.); }`;
  const DSTAT = HEAD + `
uniform mat4 uVP; uniform vec3 uOrg; uniform float uForm; layout(location=0) in vec3 aP;
void main(){ gl_Position=uForm<900.&&length(aP.xz-uOrg.xz)*.6+20.>uForm?vec4(2.,2.,2.,1.):uVP*vec4(aP,1.); }`;
  const DFRAG = HEAD + `
out vec4 o; void main(){ o=vec4(1.); }`;

  const CELL = 12, GN = 24000;
  let gl, cv, prog = {}, skyV, skyN, gV, gI, cellBuf, cellArr, statV, partV, partB, sh, shTex, shSize = 2048, texG, texM, low = 1;
  const S = Render.S = { px: 5, scale: 1, dots: 0, draws: 0 };

  const mkProg = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, k); }
    return { p, u };
  };
  const buf = (d, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, use); return b; };
  const attr = (i, n, t, norm, st, off, div) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, st, off); if (div) gl.vertexAttribDivisor(i, div); };

  Render.upload = p => {
    if (p.v) return p;
    p.v = gl.createVertexArray(); gl.bindVertexArray(p.v); buf(p.buf);
    attr(0, 3, gl.FLOAT, false, 20, 0); attr(1, 3, gl.BYTE, true, 20, 12); attr(2, 1, gl.UNSIGNED_BYTE, false, 20, 15); attr(3, 3, gl.UNSIGNED_BYTE, true, 20, 16); attr(4, 1, gl.UNSIGNED_BYTE, false, 20, 19);
    if (p.occ.length) { p.ov = gl.createVertexArray(); gl.bindVertexArray(p.ov); buf(p.occ); attr(0, 4, gl.FLOAT, false, 16, 0); p.on = p.occ.length / 4; }
    p.buf = null; return p;
  };
  Render.init = c => {
    cv = c; const touch = matchMedia('(pointer:coarse)').matches;
    gl = c.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return false;
    if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 3) return false;
    shSize = touch ? 1024 : 2048; low = touch ? .8 : 1;
    prog = { obj: mkProg(OBJ, FRAG), gnd: mkProg(GROUND, FRAG), sky: mkProg(SKY, FRAG), part: mkProg(PART, FRAG), dobj: mkProg(DOBJ, DFRAG), dst: mkProg(DSTAT, DFRAG) };
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shSize, shSize);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    sh = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sh); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  };
  Render.setWorld = () => {
    const tex = c => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
    texG = tex(World.ground); texM = tex(World.mask);
    statV = gl.createVertexArray(); gl.bindVertexArray(statV); buf(World.occ); attr(0, 3, gl.FLOAT, false, 12, 0); World.occ = null;
    // الگوی زمین؛ یک کاشی که همه‌جا تکرار می‌شود و با دورشدن، کم‌نقطه‌تر
    const g = new Float32Array(GN * 3); for (let i = 0; i < GN; i++) { g[i * 3] = clamp((i * A1) % 1 + (rnd() - .5) * .004, 0, 1); g[i * 3 + 1] = clamp((i * A2) % 1 + (rnd() - .5) * .004, 0, 1); g[i * 3 + 2] = rnd(); }
    gV = gl.createVertexArray(); gl.bindVertexArray(gV); buf(g); attr(0, 3, gl.FLOAT, false, 12, 0); cellArr = new Float32Array(2000 * 3); cellBuf = buf(cellArr.byteLength, gl.DYNAMIC_DRAW); attr(1, 3, gl.FLOAT, false, 12, 0, 1);
    // آسمان
    skyN = 44000; const s = new Float32Array(skyN * 5), pr = rng(5), hsh = new Float32Array(64 * 64).map(() => pr()), vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, q = (a, b) => hsh[(a & 63) + (b & 63) * 64], u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h); return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); };
    for (let i = 0; i < skyN; i++) { const y = clamp(-.04 + 1.04 * Math.pow((i * A1) % 1, 1.2) + (pr() - .5) * .012, -.05, .9999), a = TAU * ((i * A2) % 1) + (pr() - .5) * .016 / Math.sqrt(1.02 - y * y), q = Math.sqrt(1 - y * y), k = 1 / (y + .16), X = Math.cos(a) * q * k, Z = Math.sin(a) * q * k; s.set([Math.cos(a) * q, y, Math.sin(a) * q, pr(), y < .04 ? 0 : .55 * vn(X * 1.5 + 9, Z * 1.5 + 9) + .3 * vn(X * 3.4, Z * 3.4 + 20) + .15 * vn(X * 8, Z * 8)], i * 5); }
    skyV = gl.createVertexArray(); gl.bindVertexArray(skyV); buf(s); attr(0, 3, gl.FLOAT, false, 20, 0); attr(1, 2, gl.FLOAT, false, 20, 12);
    partV = gl.createVertexArray(); gl.bindVertexArray(partV); partB = buf(3000 * 28, gl.DYNAMIC_DRAW); attr(0, 3, gl.FLOAT, false, 28, 0); attr(1, 3, gl.FLOAT, false, 28, 12); attr(2, 1, gl.FLOAT, false, 28, 24);
    for (const k in World.P) { const p = World.P[k]; for (const q of p.ext ? [p.ext, p.int] : [p]) Render.upload(q); }
    gl.bindVertexArray(null);
  };
  Render.resize = () => {
    const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight; let d = Math.min(devicePixelRatio || 1, 2); d = Math.min(d, Math.sqrt(2.6e6 / (w * h))); d = Math.max(d, .75) * S.scale;
    S.dpr = d; S.w = w; S.h = h; const W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  };

  const ZERO = new Float32Array(10), WHITE = new Float32Array(12).fill(1), palF = p => p.f || (p.f = new Float32Array(p.flatMap(c => c.map(v => v / 255))));
  // e: محیط این فریم (نور، دوربین …)، objs: اجسام متحرک
  Render.frame = (e, objs, parts, nPart) => {
    Render.resize(); S.dots = 0; S.draws = 0;
    const W = cv.width, H = cv.height, cam = e.cam, fov = e.fov || 1.05, f = 1 / Math.tan(fov / 2), asp = W / H, foc = f * H / 2, cp = Math.cos(cam.pitch), fw = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
    const VP = M4.mul(M4.persp(f, asp, .07, 900), M4.look(cam.p, fw)), px = S.px * S.dpr / low * (1 + (1 - S.scale) * 1.2);
    const rt = [-Math.cos(cam.yaw), Math.sin(cam.yaw)], fh = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
    const tH = Math.max(asp / f, .5) * (1 + Math.abs(fw[1]) * .9), sec = Math.hypot(1, tH), steep = Math.abs(cam.pitch) > .75;
    const seen = (x, z, r) => { const dx = x - cam.p[0], dz = z - cam.p[2]; if (steep) return dx * dx + dz * dz < 160 * 160; const a = dx * fh[0] + dz * fh[1]; if (a < -r) return false; return Math.abs(dx * rt[0] + dz * rt[1]) < Math.max(a, 0) * tH + r * sec; };
    // سایه
    const sr = 62, c0 = [e.focus[0] + fh[0] * 26, 0, e.focus[2] + fh[1] * 26], ts = 2 * sr / shSize, sp = [0, 1, 2].map(i => Math.round(c0[i] / 4) * 4 + e.sun[i] * 110), SM = M4.mul(M4.ortho(sr, 1, 240), M4.look(sp, e.sun.map(v => -v)));
    const dyn = objs.filter(o => o.p.on && !(o.burst > .12) && !(o.swarm > .3) && !o.flat);
    const depth = (vp, shadow) => {
      gl.useProgram(prog.dst.p); gl.uniformMatrix4fv(prog.dst.u.uVP, false, vp); gl.uniform1f(prog.dst.u.uForm, e.form); gl.uniform3fv(prog.dst.u.uOrg, e.org); gl.bindVertexArray(statV);
      for (const c of World.chunks) { const r = 52, d = Math.hypot(c.x - c0[0], c.z - c0[2]); if (shadow ? d < sr * 1.42 + r + 20 : seen(c.x, c.z, r) || Math.abs(c.x) > EDGE || Math.abs(c.z) > EDGE) gl.drawArrays(gl.TRIANGLES, c.start, c.n); }
      const u = prog.dobj.u; gl.useProgram(prog.dobj.p); gl.uniformMatrix4fv(u.uVP, false, vp);
      if (!shadow && e.form > 260) { const o = World.P.hills; gl.uniform1i(u.uSkin, 0); gl.uniform4f(u.uPos, 0, 0, 0, 0); gl.uniform1f(u.uS, 1); gl.bindVertexArray(o.ov); gl.drawArrays(gl.TRIANGLES, 0, o.on); }
      for (const o of dyn) { const d = Math.hypot(o.x - cam.p[0], o.z - cam.p[2]); if (d > (shadow ? 60 : 130) || (o.self && !shadow) || (!shadow && !seen(o.x, o.z, 3))) continue; gl.uniform4f(u.uPos, o.x, o.y, o.z, o.yaw); gl.uniform1f(u.uS, o.s || 1); gl.uniform1i(u.uSkin, o.ang ? 1 : 0); if (o.ang) { gl.uniform1fv(u.uA, o.ang); gl.uniform3fv(u.uV, o.p.piv); gl.uniform1f(u.uTilt, o.tilt || 0); } gl.bindVertexArray(o.p.ov); gl.drawArrays(gl.TRIANGLES, 0, o.p.on); }
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sh); gl.viewport(0, 0, shSize, shSize); gl.clear(gl.DEPTH_BUFFER_BIT); depth(SM, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(...e.paper, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(5, 6); depth(VP, false); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texM); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texG); gl.activeTexture(gl.TEXTURE0);
    const use = p => {
      const u = p.u; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, VP); if (u.uSM) gl.uniformMatrix4fv(u.uSM, false, SM);
      for (const [k, v] of [['uCam', cam.p], ['uSun', e.sun], ['uSunC', e.sunC], ['uAmb', e.amb], ['uFog', e.fog], ['uPulseC', [e.pulseK, 0, 0]], ['uOrg', e.org], ['uTop', e.top], ['uHor', e.hor]]) if (u[k]) gl.uniform3fv(u[k], v);
      for (const [k, v] of [['uFoc', foc], ['uPx', px], ['uMaxPx', 44 * S.dpr], ['uT', e.t], ['uNight', e.night], ['uForm', e.form], ['uFogD', e.fogD]]) if (u[k]) gl.uniform1f(u[k], v);
      if (u.uPulse) gl.uniform4fv(u.uPulse, e.pulse); if (u.uHead) gl.uniform4fv(u.uHead, e.heads); if (u.uSh) gl.uniform1i(u.uSh, 0); if (u.uMask) gl.uniform1i(u.uMask, 1); if (u.uGr) gl.uniform1i(u.uGr, 2); return u;
    };
    // اجسام
    let u = use(prog.obj), palOn = null;
    gl.uniform1i(u.uSkin, 0); gl.uniform1f(u.uBurst, 0); gl.uniform1f(u.uSwarm, 0); gl.uniform1f(u.uInd, 0); gl.uniform1f(u.uFlat, 0); gl.uniform1f(u.uFix, 0); gl.uniform1i(u.uHide, 0); gl.uniform1f(u.uTilt, 0);
    const draw = (p, x, y, z, yaw, s, pal, det = 1) => {
      const d = Math.max(Math.hypot(x - cam.p[0], y + p.h * s / 2 - cam.p[1], z - cam.p[2]) - p.r * s * .75, .4), w = px * d / foc / det, q = p.D * s, fr = w > q ? q * q / (w * w) : 1, n = Math.min(p.n, Math.ceil(p.n * fr * 1.12) + 6);
      if (n < 9) return; if (pal !== palOn) { gl.uniform3fv(u.uPal, pal ? palF(pal) : WHITE); palOn = pal; }
      gl.uniform4f(u.uPos, x, y, z, yaw); gl.uniform1f(u.uS, s); gl.uniform1f(u.uD, p.D * 1.14 / Math.sqrt(fr)); gl.uniform1f(u.uN, fr < 1 ? n : 0); gl.bindVertexArray(p.v); gl.drawArrays(gl.POINTS, 0, n); S.dots += n; S.draws++;
    };
    for (const i of World.insts) if (seen(i.x, i.z, i.p.r * i.s + 1)) draw(i.p, i.x, i.y, i.z, i.yaw, i.s, i.pal, i.det);
    gl.uniform1f(u.uInd, .85); for (const l of [World.houses, World.shops]) for (const i of l) { const d = Math.hypot(i.x - cam.p[0], i.z - cam.p[2]); if (d < 38 && seen(i.x, i.z, 9)) draw(i.int, i.x, i.y, i.z, i.yaw, 1, null, d < 11 ? 1.15 : .8); } gl.uniform1f(u.uInd, 0);
    for (const i of World.houses) if (Math.hypot(i.x - cam.p[0], i.z - cam.p[2]) < 34 && seen(i.x, i.z, 9)) { const n = String(i.num); for (let q = 0; q < n.length; q++) { const [a, b] = rotY(1.26 + (q - (n.length - 1) / 2) * .34, i.box[2] + .19, i.yaw); draw(World.P['d' + n[q]], i.x + a, 1.98, i.z + b, i.yaw, 1, null, 3); } }
    for (const o of objs) {
      if (!o.flat && !o.self && !seen(o.x, o.z, 3 + (o.burst || 0) * 3)) continue;
      gl.uniform1i(u.uSkin, o.ang ? 1 : 0); if (o.ang) { gl.uniform1fv(u.uA, o.ang); gl.uniform3fv(u.uV, o.p.piv); } gl.uniform1f(u.uTilt, o.tilt || 0); gl.uniform1f(u.uBurst, o.burst || 0); gl.uniform1f(u.uSwarm, o.swarm || 0); if (o.vel) gl.uniform3fv(u.uVel, o.vel);
      gl.uniform1f(u.uInd, o.ind || 0); gl.uniform1f(u.uFlat, o.flat ? 1 : 0); gl.uniform1f(u.uSelf, o.mine ? 1.6 : o.self ? 1.1 : 0); gl.uniform1i(u.uHide, o.hide || 0); if (o.flat) gl.uniform1f(u.uForm, o.form ?? 999);
      draw(o.p, o.x, o.y, o.z, o.yaw, o.s || 1, o.pal, o.det || 1.25); if (o.flat) gl.uniform1f(u.uForm, e.form);
    }
    gl.uniform1i(u.uSkin, 0); gl.uniform1f(u.uTilt, 0); gl.uniform1f(u.uBurst, 0); gl.uniform1f(u.uSwarm, 0); gl.uniform1f(u.uInd, 0); gl.uniform1f(u.uFlat, 0); gl.uniform1f(u.uSelf, 0); gl.uniform1i(u.uHide, 0);
    { const p = World.P.hills, n = Math.min(p.n, p.n * Math.pow(6 / S.px, 2) * low * low | 0); gl.uniform1f(u.uFix, px * 1.25); gl.uniform4f(u.uPos, 0, 0, 0, 0); gl.uniform1f(u.uS, 1); gl.uniform1f(u.uN, 0); gl.bindVertexArray(p.v); gl.drawArrays(gl.POINTS, 0, n); S.dots += n; gl.uniform1f(u.uFix, 0); }
    // زمین
    u = use(prog.gnd); gl.uniform1f(u.uGD, Math.sqrt(COV * 4 / PI / (GN / CELL / CELL))); gl.uniform1f(u.uCell, CELL); gl.uniform1f(u.uCov, COV * 4 / PI * 1.5);
    const bk = Array.from({ length: 12 }, () => []), K = COV * 4 / PI * 1.5 * (foc / px) ** 2 * CELL * CELL, ci = Math.floor(cam.p[0] / CELL), ck = Math.floor(cam.p[2] / CELL);
    for (let i = -21; i <= 21; i++) for (let k = -21; k <= 21; k++) {
      const x = i * CELL, z = k * CELL; if (!seen(x, z, 9)) continue; const d = Math.hypot(Math.max(Math.abs(x - cam.p[0]) - 6, 0), cam.p[1], Math.max(Math.abs(z - cam.p[2]) - 6, 0)), n = K / (d * d) * clamp((cam.p[1] * 2.6 + 2.4) / d, .06, 1);
      const b = clamp(Math.ceil(Math.log2(GN / n)), 0, 11); bk[b].push(x, z, (i * 7 + k * 13 & 1023) % 4);
    }
    let o = 0; const st = []; for (const b of bk) { st.push(o / 3); cellArr.set(b, o); o += b.length; }
    gl.bindVertexArray(gV); gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cellArr, 0, o);
    bk.forEach((b, i) => { if (!b.length) return; gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 12, st[i] * 12); const n = Math.min(GN, Math.ceil(GN / 2 ** (i - 1))); gl.drawArraysInstanced(gl.POINTS, 0, i ? n : GN, b.length / 3); S.dots += (i ? n : GN) * b.length / 3; S.draws++; });
    // ذره‌ها و آسمان
    if (nPart) { use(prog.part); gl.bindVertexArray(partV); gl.bindBuffer(gl.ARRAY_BUFFER, partB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, parts, 0, nPart * 7); gl.drawArrays(gl.POINTS, 0, nPart); S.dots += nPart; }
    use(prog.sky); gl.bindVertexArray(skyV); gl.drawArrays(gl.POINTS, 0, skyN); S.dots += skyN; gl.bindVertexArray(null);
    Render.project = p => { const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return w < .2 ? null : [(x / w * .5 + .5) * S.w, (.5 - y / w * .5) * S.h, w]; };
    Render.basis = { fw, f, asp };
  };
}
