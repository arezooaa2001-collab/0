'use strict';
// رندر: هر چیزی که دیده می‌شود gl.POINTS است. مثلث‌ها فقط در عمق و سایه نوشته می‌شوند و هیچ رنگی ندارند.
// اندازه‌ی نقطه روی صفحه تقریباً ثابت و ریز است. دور که می‌شویم تعداد نقطه‌ها کم می‌شود؛ نزدیک که می‌شویم
// هر نقطه چند «فرزند» روی همان سطح پیدا می‌کند (instancing) تا به‌جای درشت‌شدن، پرتعدادتر شوند.
const Render = {};
{
  const HEAD = `#version 300 es
precision highp float; precision highp int;`;
  const COMMON = HEAD + `
uniform mat4 uVP,uSM; uniform vec3 uCam,uSun,uSunC,uAmb,uFog,uPulseC,uOrg;
uniform float uFoc,uPx,uT,uNight,uForm,uFogD,uSelf,uWet,uSnow; uniform vec4 uPulse,uHead[4];
uniform highp sampler2D uSh; uniform sampler2D uMask;
flat out vec3 vC; flat out float vP;
vec3 h3(float i){ i=mod(i,5003.); return fract(sin(vec3(i*12.9898,i*78.233,i*37.719))*4375.8545); }
float formK(vec2 xz,float h){ return uForm>900.?1.:smoothstep(0.,1.,(uForm-length(xz-uOrg.xz)*.6-h*14.)/18.); }
vec3 form(vec3 w,vec3 h,out float k){ k=formK(w.xz,h.x); float q=1.-k; return w+q*q*vec3((h.y-.5)*26.,6.+h.z*34.,(h.x-.5)*26.); }
vec3 light(vec3 w,vec3 n,float wrap,float ind){
  float nl=dot(n,uSun); nl=mix(max(nl,0.),nl*.45+.55,wrap);
  vec3 q=(uSM*vec4(w+n*.09+uSun*.06,1.)).xyz*.5+.5; float sh=1.;
  if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.) sh=step(q.z-.0007,textureLod(uSh,q.xy,0.).r);
  vec3 l=uAmb*(.8+.2*n.y)*(.72+.28*smoothstep(-.05,.7,w.y+n.y*.5))+uSunC*nl*sh;
  if(uNight>.01){
    float lm=textureLod(uMask,w.xz/512.+.5,0.).b*exp(-max(w.y-4.5,0.)*.35)*(.72+.28*n.y);
    l+=uNight*lm*vec3(1.6,1.06,.56)*(1.-ind);
    for(int i=0;i<4;i++){ vec2 v=w.xz-uHead[i].xy; float f=dot(v,uHead[i].zw),s=abs(v.x*uHead[i].w-v.y*uHead[i].z); if(f>0.&&f<26.) l+=uNight*vec3(1.5,1.35,1.)*smoothstep(26.,3.,f)*smoothstep(.9+f*.34,.2,s)*exp(-max(w.y-1.4,0.)*1.4); }
  }
  return l+ind*vec3(.68,.54,.36);
}
vec3 weather(vec3 c,vec3 n,vec3 w,float h){
  c*=1.-uWet*.3*(.4+.6*max(n.y,0.));
  return mix(c,vec3(.95,.97,1.05),uSnow*smoothstep(.3,.75,n.y+h*.35-.17)*.92);
}
void emit(vec3 w,vec3 c,float px,float fog){
  float d=distance(w,uCam),e=abs(length(w-uPulse.xyz)-uPulse.w),g=exp(-e*e*.12)*uPulseC.x;
  c=mix(c,vec3(1.,.96,.8),g*.75); px*=(1.+g*.6)*max(smoothstep(.1,.7,d),uSelf);
  c=mix(c,uFog,(1.-exp(-pow(d/uFogD,1.6)))*fog);
  vC=c; gl_Position=uVP*vec4(w,1.); vP=max(px,1.); gl_PointSize=vP+1.;
}
void gone(){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; vC=vec3(0.); vP=1.; }
`;
  const SKIN = `
uniform vec4 uPos; uniform mat3 uRot; uniform bool uFull,uSkin; uniform float uS,uTilt,uBurst,uTwist,uWave,uClock; uniform float uA[20]; uniform vec3 uV[10];
vec3 rx(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c); }
vec3 rz(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z); }
vec3 rot(vec3 p){ if(uFull) return uRot*p; float c=cos(uPos.w),s=sin(uPos.w); return vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); }
void pose(inout vec3 p,inout vec3 n,int b){
  if(uWave>0.) p.y+=uWave*(sin(p.z*3.2-uClock*7.)*.09+sin(p.x*4.+uClock*5.)*.04);
  if(!uSkin) return;
  int q=(b==3||b==5||b==7||b==9)?b-1:-1;
  p=rz(rx(p-uV[b],uA[b]),uA[b+10])+uV[b]; n=rz(rx(n,uA[b]),uA[b+10]);
  if(q>0){ p=rz(rx(p-uV[q],uA[q]),uA[q+10])+uV[q]; n=rz(rx(n,uA[q]),uA[q+10]); }
  if(uTwist!=0.&&b<6){ float t=uTwist*smoothstep(.88,1.35,p.y+(b>0?1.:0.)),c=cos(t),s=sin(t); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); }
  if(uTilt!=0.){ p=rx(p-uV[0],uTilt)+uV[0]; n=rx(n,uTilt); }
}
`;
  const OBJ = COMMON + SKIN + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aB; layout(location=3) in vec3 aC; layout(location=4) in float aM;
uniform vec3 uPal[4]; uniform float uD,uFr,uNt,uKn,uK,uFix,uSwarm,uInd,uFlat,uSp,uDet; uniform vec3 uVel; uniform int uHide;
void main(){
  int m=int(aM+.5),b=int(aB+.5); float id=float(gl_VertexID),ii=float(gl_InstanceID); vec3 p=aP,n=aN;
  if(uHide==b+1){ gone(); return; }
  bool leaf=m==8,bulb=m>=11; if(bulb) n=vec3(0.,1.,0.);
  vec3 h=h3(id+ii*617.);
  if(gl_InstanceID>0){ // فرزند: جابه‌جایی کوچک روی همان سطح
    if(m==10||bulb||uFlat>.5){ gone(); return; }
    vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))),u=cross(n,t); vec3 h0=h3(id*3.+11.); vec2 o=fract(h0.xy+ii*vec2(.7548777,.5698403))-.5;
    p+=(t*o.x+u*o.y)*uSp; if(leaf) p+=n*(h.z-.5)*uSp;
  }
  if(m==10) p.y=mod(p.y+uT*5.,40.);
  pose(p,n,b); vec3 w=rot(p*uS)+uPos.xyz; n=rot(n);
  if(leaf) w+=vec3(sin(uT*1.3+w.x*.7+h.x*3.),sin(uT*1.7+w.z)*.4,cos(uT*1.1+w.z*.6+h.y*3.))*(.05+uWet*.05)*min(w.y*.3+.4,1.5);
  if(uBurst>0.){ vec3 d=normalize(h-vec3(.5,.25,.5)); w+=d*uBurst*(.7+h.y*2.4)+vec3(0.,-uBurst*uBurst*.5*h.z,0.); }
  if(uSwarm>0.){ vec3 f=h*6.2831853; w+=uSwarm*(vec3(sin(uT*3.1+f.x),sin(uT*2.7+f.y),sin(uT*3.7+f.z))*(.16+.34*h.x)-uVel*h.y*h.y*.16); }
  float k; w=form(w,h,k); float d=distance(w,uCam);
  if(!leaf&&!bulb&&uBurst+uSwarm<.02&&k>.98&&m!=9&&m!=10&&dot(n,uCam-w)<-.03*d){ gone(); return; }
  float need=uKn/(d*d); if(ii>0.&&ii>=need){ gone(); return; }
  float fade=uFr<1.?clamp((uFr-id/uNt)/(uFr*.16),0.,1.):1.; if(ii>0.) fade=clamp(need-ii,0.,1.);
  float bp=uPx/uDet, px=uFix>0.?uFix:clamp(uD*uS*uFoc/d/sqrt(clamp(need,1.,uK)),bp*.9,bp*1.75);
  px*=(.4+.6*fade)*(.84+.32*h.z)*mix(.5,1.,k);
  vec3 c=aC; if(m>=1&&m<=4) c=c*2.*uPal[m-1]; if(m==12) c=mix(uPal[0],vec3(1.),.25);
  c*=1.+(h.y-.5)*.16; float fog=uFix>0.?.62:1.;
  if(bulb){ float ph=aN.x*.5+.5,on=.45+.75*smoothstep(.25,.75,.5+.5*sin((ph*3.-uT*.55)*6.2831853)); c=mix(c*(uSunC*.5+uAmb)*.8+c*.3*on,(c*1.15+.12)*on,.35+.65*uNight); px*=1.35+uNight*.7*on; fog=.35; }
  else if(uFlat>.5||m==9||m==10){ c*=1.05; fog=.25; }
  else if(m==5) c=mix(c*(uSunC*.45+uAmb*.9)+uFog*.16, vec3(1.25,.86,.42)*(.7+.5*h.x), smoothstep(.25,.75,uNight));
  else if(m==6){ c=mix(c*(uSunC*.4+uAmb),vec3(1.35,1.1,.72),uNight); if(uInd>.1) c=vec3(1.2,1.05,.75); px*=1.+uNight*.35; fog=1.-.7*uNight; }
  else { if(uInd<.1) c=weather(c,n,w,h.x); c*=light(w,n,leaf?1.:0.,uInd); }
  emit(w,c,px,fog);
}`;
  const GROUND = COMMON + `
layout(location=0) in vec3 aG; layout(location=1) in vec3 aI; uniform sampler2D uGr; uniform float uCell,uCov,uSub;
void main(){
  float id=float(gl_VertexID); vec2 q=aG.xy-.5; if(aI.z>1.5) q=-q; if(mod(aI.z,2.)>.5) q=vec2(-q.y,q.x);
  vec2 xz=aI.xy+q*uCell; vec3 w=vec3(xz.x,.015,xz.y); vec2 uv=xz/512.+.5; vec4 mk=textureLod(uMask,uv,0.); vec3 h=h3(id+aI.x*7.+aI.y*13.);
  float d=distance(w,uCam),rho=uCov*pow(uFoc/(uPx*d),2.)*clamp((uCam.y*2.6+2.4)/d,.06,1.),lim=(rho-uSub)*uCell*uCell, fade=clamp((lim-id)/(lim*.2),0.,1.);
  if(lim<=0.||fade<=0.){ gone(); return; }
  vec3 c=textureLod(uGr,uv,0.).rgb, n=vec3(0.,1.,0.); float j=aG.z-.5;
  float gr=mk.r*step(mk.g,.3);
  c*=1.+j*(.22+gr*.34); c+=(h-.5)*vec3(.08,.06,.11); if(h.y<.05) c=mix(c,vec3(dot(c,vec3(.4)))*1.5-c*.4,.7);
  if(gr>.2){ float b=h.x*h.x*.32*gr; w.y+=b; w.x+=sin(uT*1.6+w.x*.4+w.z*.3)*b*(.35+uWet*.4); c*=.8+b*1.5; }
  c=weather(c,n,w,h.x);
  if(mk.g>.5){ float r=sin(uT*2.+w.x*2.2+h.x*2.)*sin(uT*1.6+w.z*2.6); w.y+=.05+r*.05; n=normalize(vec3(r*.3,1.,.2*r)); c=mix(c,vec3(.93,1.,1.),smoothstep(.45,.95,r+h.z*.3)); }
  float k; w=form(w,h,k); vec3 v=(uCam-w)/d; vec3 l=c*light(w,n,0.,0.); l=mix(l,uFog*(1.1-.3*h.z),uWet*.55*pow(1.-max(v.y,0.),3.)*(1.-gr));
  emit(w,l,uPx*clamp(.028*uFoc/d/uPx,.95,1.7)*(.4+.6*fade)*(.84+.32*h.z)*mix(.5,1.,k),1.);
}`;
  const SKY = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aS; uniform vec3 uTop,uHor; uniform float uCloud;
void main(){
  vec3 e=normalize(aP); float y=clamp(e.y,0.,1.);
  vec3 c=mix(uHor,uTop,pow(y,.6)); float g=max(dot(e,uSun),0.); c+=uSunC*(pow(g,6.)*.16+pow(g,40.)*.3)*(1.-uNight*.7)*(1.-uCloud);
  float cl=smoothstep(.52-.34*uCloud,.7-.2*uCloud,aS.y)*(1.-.7*uNight); vec3 cc=mix(vec3(1.),uSunC*.8+uAmb*.55,.5)*(.8+.26*aS.z)*(1.-.34*uCloud); c=mix(c,cc,cl*.92);
  c*=.93+aS.x*.14; c.b+=(aS.x-.5)*.05; float px=uPx*(1.05+cl*.2+aS.x*.35);
  if(uNight>.3&&aS.x>.975&&cl<.4){ c=mix(c,vec3(1.,.96,.85),uNight*(.5+.5*sin(uT*2.+aS.x*9000.))); px=mix(px,uPx*(.8+(aS.x-.975)*50.),uNight); }
  if(g>.9988&&uCloud<.5){ c=mix(vec3(1.,.93,.62),vec3(.95,.95,1.),uNight); px*=1.3; }
  float k=uForm>900.?1.:smoothstep(0.,1.,(uForm-aS.x*70.)/40.);
  vC=c; gl_Position=uVP*vec4(uCam+e*600.,1.); gl_Position.z=gl_Position.w*.99999; vP=px*k; gl_PointSize=vP+1.; if(k<=0.) gone();
}`;
  const PART = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aC; layout(location=2) in float aS;
void main(){ emit(aP,aC*(aS<0.?light(aP,vec3(0.,1.,0.),1.,0.):vec3(1.)),clamp(abs(aS)*uFoc/distance(aP,uCam),uPx*.8,uPx*2.),.5); }`;
  // باران و برف: جعبه‌ای از نقطه که همراه دوربین می‌آید؛ زیر سقف‌ها نمی‌بارد
  const RAIN = COMMON + `
uniform vec4 uBx[10]; uniform float uBh[10],uAmt,uKind;
void main(){
  float id=float(gl_VertexID),g=floor(id/4.),s=mod(id,4.); vec3 h=h3(g*1.7+3.),a=h3(g*.37+77.); if(h.x>uAmt){ gone(); return; }
  float B=34.; vec3 w=vec3(fract(h.x*7.3+a.x),0.,fract(h.y*5.1+a.y))*B; float v=uKind<.5?17.+h.z*5.:1.3+h.z*.9,T=uT*v+h.z*90.; float y=22.-mod(T,22.);
  if(uKind>.5) w.xz+=vec2(sin(uT*.8+h.x*20.),cos(uT*.7+h.y*20.))*.6+vec2(uT*.7,0.);
  w.xz=mod(w.xz-uCam.xz+B*.5,B)-B*.5+uCam.xz; w.y=y+(uKind<.5?s*.16:s*5.5); if(uKind>.5){ w.xz+=(h3(id+5.).xz-.5)*9.; w.y=mod(w.y,22.); }
  float px=uPx*(uKind<.5?.75:1.15); vec3 c=uKind<.5?mix(uFog*1.1,vec3(.8,.9,1.),.4):vec3(1.)*(uSunC*.4+uAmb*1.1);
  if(uKind<.5&&y<1.2&&s>.5){ w.y=.03+abs(sin(y*2.6))*.16*s*.4; w.xz+=(vec2(h.z,a.z)-.5)*(1.2-y)*.5*s; c*=1.15; }
  for(int i=0;i<10;i++) if(w.x>uBx[i].x&&w.x<uBx[i].z&&w.z>uBx[i].y&&w.z<uBx[i].w&&w.y<uBh[i]){ gone(); return; }
  emit(w,c,px,.4);
}`;
  const FRAG = HEAD + `
flat in vec3 vC; flat in float vP; out vec4 o; uniform float uAA;
void main(){
  vec2 q=gl_PointCoord*2.-1.; float s=vP+1.,r=length(q)*s*.5,e=vP*.5-r+.5; if(e<(uAA>.5?.06:.5)) discard;
  float t=min(r/(vP*.5),1.),z=sqrt(1.-t*t),b=.7+.34*z+.5*pow(max(dot(vec3(q*(s/vP),z),vec3(-.42,-.52,.74)),0.),14.); // هر نقطه یک گوی کوچک است
  o=vec4(vC*mix(1.,b,smoothstep(3.,6.,vP)),min(e,1.));
}`;
  const DOBJ = HEAD + SKIN + `
uniform mat4 uVP; layout(location=0) in vec4 aP;
void main(){ vec3 p=aP.xyz,n=vec3(0.,1.,0.); pose(p,n,int(aP.w+.5)); gl_Position=uVP*vec4(rot(p*uS)+uPos.xyz,1.); }`;
  const DSTAT = HEAD + `
uniform mat4 uVP; uniform vec3 uOrg; uniform float uForm; layout(location=0) in vec3 aP;
void main(){ gl_Position=uForm<900.&&length(aP.xz-uOrg.xz)*.6+20.>uForm?vec4(2.,2.,2.,1.):uVP*vec4(aP,1.); }`;
  const DFRAG = HEAD + `
uniform float uNear; out vec4 o; void main(){ if(1./gl_FragCoord.w<uNear) discard; o=vec4(1.); }`;

  const CELL = 12, GN = 30000, NC = 3, NN = 13000, SEC = 16;
  let gl, cv, aa = 0, prog = {}, skyV, skyS, gV, nV, cellBuf, cellArr, statV, partV, partB, noV, sh, shTex, shSize = 2048, texG, texM, low = 1;
  const S = Render.S = { px: 3, scale: 1, dots: 0, draws: 0 };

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
    if (p.ix) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.ix, gl.STATIC_DRAW); p.ix = null; }
    if (p.occ.length) { p.ov = gl.createVertexArray(); gl.bindVertexArray(p.ov); buf(p.occ); attr(0, 4, gl.FLOAT, false, 16, 0); p.on = p.occ.length / 4; }
    p.buf = null; p.D = Math.sqrt(COV * 4 / PI / p.den); return p;
  };
  Render.init = c => {
    cv = c; const touch = matchMedia('(pointer:coarse)').matches; aa = (devicePixelRatio || 1) < 1.6 ? 1 : 0;
    gl = c.getContext('webgl2', { antialias: !!aa, alpha: false, powerPreference: 'high-performance' }); if (!gl) return false;
    if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 3) return false;
    shSize = touch ? 1024 : 2048; low = 1;
    prog = { obj: mkProg(OBJ, FRAG), gnd: mkProg(GROUND, FRAG), sky: mkProg(SKY, FRAG), part: mkProg(PART, FRAG), rain: mkProg(RAIN, FRAG), dobj: mkProg(DOBJ, DFRAG), dst: mkProg(DSTAT, DFRAG) };
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shSize, shSize);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    sh = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sh); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  };
  Render.setWorld = () => {
    const tex = c => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
    texG = tex(World.ground); texM = tex(World.mask);
    statV = gl.createVertexArray(); gl.bindVertexArray(statV); buf(World.occ); attr(0, 3, gl.FLOAT, false, 12, 0); World.occ = null;
    // زمین دو لایه دارد: یکی همه‌جا، یکی فقط زیر پا برای اینکه از نزدیک هم نقطه‌ها ریز بمانند
    cellArr = new Float32Array(4000 * 3); const pat = N => { const g = new Float32Array(N * 3), j = 1 / Math.sqrt(N); for (let i = 0; i < N; i++) { g[i * 3] = clamp((i * A1) % 1 + (rnd() - .5) * j, 0, 1); g[i * 3 + 1] = clamp((i * A2) % 1 + (rnd() - .5) * j, 0, 1); g[i * 3 + 2] = rnd(); } return g; };
    gV = gl.createVertexArray(); gl.bindVertexArray(gV); buf(pat(GN)); attr(0, 3, gl.FLOAT, false, 12, 0); cellBuf = buf(cellArr.byteLength, gl.DYNAMIC_DRAW); attr(1, 3, gl.FLOAT, false, 12, 0, 1);
    nV = gl.createVertexArray(); gl.bindVertexArray(nV); buf(pat(NN)); attr(0, 3, gl.FLOAT, false, 12, 0); gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf); attr(1, 3, gl.FLOAT, false, 12, 0, 1);
    // آسمان، تقسیم‌شده به قاچ‌ها تا فقط بخش روبه‌رو کشیده شود
    const per = 17000, s = new Float32Array(per * SEC * 6), pr = rng(5), hsh = new Float32Array(64 * 64).map(() => pr()), vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, q = (a, b) => hsh[(a & 63) + (b & 63) * 64], u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h); return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); }, fb = (X, Z) => .5 * vn(X * 1.4 + 9, Z * 1.4 + 9) + .27 * vn(X * 3.1, Z * 3.1 + 20) + .15 * vn(X * 7, Z * 7) + .08 * vn(X * 16, Z * 16);
    for (let c = 0, o = 0; c < SEC; c++) for (let i = 0; i < per; i++, o += 6) { const y = clamp(-.03 + 1.03 * Math.pow((i * A1) % 1, 1.15) + (pr() - .5) * .008, -.04, .9999), a = TAU * (c + (i * A2 + pr() * .008) % 1) / SEC, q = Math.sqrt(1 - y * y), k = 1 / (y + .16), X = Math.sin(a) * q * k, Z = Math.cos(a) * q * k, m = ss(.02, .1, y), f = y < .02 ? 0 : fb(X, Z); s[o] = Math.sin(a) * q; s[o + 1] = y; s[o + 2] = Math.cos(a) * q; s[o + 3] = pr(); s[o + 4] = f * m; s[o + 5] = y < .02 ? 0 : clamp((f - fb(X - .16, Z + .1)) * 5, -1, 1); }
    skyS = per; skyV = gl.createVertexArray(); gl.bindVertexArray(skyV); buf(s); attr(0, 3, gl.FLOAT, false, 24, 0); attr(1, 3, gl.FLOAT, false, 24, 12);
    partV = gl.createVertexArray(); gl.bindVertexArray(partV); partB = buf(5000 * 28, gl.DYNAMIC_DRAW); attr(0, 3, gl.FLOAT, false, 28, 0); attr(1, 3, gl.FLOAT, false, 28, 12); attr(2, 1, gl.FLOAT, false, 28, 24);
    noV = gl.createVertexArray(); for (const k in World.P) { const p = World.P[k]; for (const q of p.ext ? [p.ext, p.int] : [p]) Render.upload(q); }
    gl.bindVertexArray(null);
  };
  Render.resize = () => {
    const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight; let d = Math.min(devicePixelRatio || 1, 2); d = Math.min(d, Math.sqrt(2.8e6 / (w * h))); d = Math.max(d, .75) * (.5 + .5 * S.scale);
    S.dpr = d; S.w = w; S.h = h; const W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  };

  const WHITE = new Float32Array(12).fill(1), palF = p => p.f || (p.f = new Float32Array(p.flatMap(c => c.map(v => v / 255))));
  // e: محیط این فریم (نور، دوربین …)، objs: اجسام متحرک
  Render.frame = (e, objs, parts, nPart) => {
    Render.resize(); S.dots = 0; S.draws = 0;
    const W = cv.width, H = cv.height, cam = e.cam, fov = e.fov || 1.05, f = 1 / Math.tan(fov / 2), asp = W / H, foc = f * H / 2, cp = Math.cos(cam.pitch), fw = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
    const V = M4.look(cam.p, fw); if (cam.roll) { const c = Math.cos(cam.roll), s = Math.sin(cam.roll); for (let i = 0; i < 16; i += 4) { const a = V[i], b = V[i + 1]; V[i] = a * c - b * s; V[i + 1] = a * s + b * c; } }
    const VP = M4.mul(M4.persp(f, asp, .07, 900), V), thin = clamp((S.scale - .4) / .6, 0, 1) * .5 + .5, thq = Math.sqrt(thin), px = Math.max(S.px * S.dpr / low * (1 + (1 - S.scale) * .35), 1.5), KN = COV * thin * 4 / PI * (foc / px) ** 2; // روی دستگاه کند نقطه‌ها درشت نمی‌شوند، تُنُک می‌شوند
    const rt = [-Math.cos(cam.yaw), Math.sin(cam.yaw)], fh = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
    const wide = Math.max(asp / f, cam.roll ? 1.1 : .4), tH = wide * (1 + Math.abs(fw[1]) * .9), sec = Math.hypot(1, tH), steep = Math.abs(cam.pitch) > .75;
    const pl = [0, 1, 2, 3].map(i => { const r = i >> 1, s = i & 1 ? -1 : 1, q = [0, 1, 2, 3].map(c => VP[c * 4 + 3] + s * VP[c * 4 + r]), l = Math.hypot(q[0], q[1], q[2]); return q.map(v => v / l); }), inF = (x, y, z, r) => { for (const q of pl) if (q[0] * x + q[1] * y + q[2] * z + q[3] < -r) return false; return true; };
    const seen = (x, z, r) => { const dx = x - cam.p[0], dz = z - cam.p[2]; if (steep) return dx * dx + dz * dz < 170 * 170; const a = dx * fh[0] + dz * fh[1]; if (a < -r) return false; return Math.abs(dx * rt[0] + dz * rt[1]) < Math.max(a, 0) * tH + r * sec; };
    // سایه
    const sr = 62, c0 = [e.focus[0] + fh[0] * 26, 0, e.focus[2] + fh[1] * 26], sp = [0, 1, 2].map(i => Math.round(c0[i] / 4) * 4 + e.sun[i] * 110), SM = M4.mul(M4.ortho(sr, 1, 240), M4.look(sp, e.sun.map(v => -v)));
    const dyn = objs.filter(o => o.p.on && !(o.burst > .12) && !(o.swarm > .3) && !o.flat);
    const xf = (u, o) => { gl.uniform4f(u.uPos, o.x, o.y, o.z, o.yaw || 0); gl.uniform1i(u.uFull, o.m ? 1 : 0); if (o.m) gl.uniformMatrix3fv(u.uRot, false, o.m); gl.uniform1f(u.uWave, o.wave || 0); gl.uniform1i(u.uSkin, o.ang ? 1 : 0); if (o.ang) { gl.uniform1fv(u.uA, o.ang); gl.uniform3fv(u.uV, o.p.piv); gl.uniform1f(u.uTilt, o.tilt || 0); gl.uniform1f(u.uTwist, o.twist || 0); } };
    const depth = (vp, shadow) => {
      gl.useProgram(prog.dst.p); gl.uniformMatrix4fv(prog.dst.u.uVP, false, vp); gl.uniform1f(prog.dst.u.uForm, e.form); gl.uniform1f(prog.dst.u.uNear, shadow ? 0 : e.near || 0); gl.uniform3fv(prog.dst.u.uOrg, e.org); gl.bindVertexArray(statV);
      for (const c of World.chunks) { const r = c.r || 52, d = Math.hypot(c.x - c0[0], c.z - c0[2]); if (shadow ? d < sr * 1.42 + r + 20 : seen(c.x, c.z, r) || Math.abs(c.x) > EDGE || Math.abs(c.z) > EDGE) gl.drawArrays(gl.TRIANGLES, c.start, c.n); }
      const u = prog.dobj.u; gl.useProgram(prog.dobj.p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform1f(u.uClock, e.t); gl.uniform1f(u.uNear, shadow ? 0 : e.near || 0); // چیزِ چسبیده به چشم، پشتش را نمی‌پوشاند
      if (!shadow && e.form > 260) { const o = World.P.hills; gl.uniform1i(u.uSkin, 0); gl.uniform1i(u.uFull, 0); gl.uniform1f(u.uWave, 0); gl.uniform4f(u.uPos, 0, 0, 0, 0); gl.uniform1f(u.uS, 1); gl.bindVertexArray(o.ov); gl.drawArrays(gl.TRIANGLES, 0, o.on); }
      for (const o of dyn) { const r = (o.m ? o.p.R : o.p.r) * (o.s || 1), d = Math.hypot(o.x - cam.p[0], o.z - cam.p[2]); if (d - r > (shadow ? 60 : 130) || (o.self && !shadow) || (!shadow && !inF(o.x, o.y + 1, o.z, r + 1))) continue; gl.uniform1f(u.uS, o.s || 1); xf(u, o); gl.bindVertexArray(o.p.ov); gl.drawArrays(gl.TRIANGLES, 0, o.p.on); }
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sh); gl.viewport(0, 0, shSize, shSize); gl.clear(gl.DEPTH_BUFFER_BIT); depth(SM, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(...e.paper, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(4, 5); depth(VP, false); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
    if (aa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texM); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texG); gl.activeTexture(gl.TEXTURE0);
    const use = p => {
      const u = p.u; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, VP); if (u.uSM) gl.uniformMatrix4fv(u.uSM, false, SM);
      for (const [k, v] of [['uCam', cam.p], ['uSun', e.sun], ['uSunC', e.sunC], ['uAmb', e.amb], ['uFog', e.fog], ['uPulseC', [e.pulseK, 0, 0]], ['uOrg', e.org], ['uTop', e.top], ['uHor', e.hor]]) if (u[k]) gl.uniform3fv(u[k], v);
      for (const [k, v] of [['uFoc', foc], ['uPx', px], ['uT', e.t], ['uClock', e.t], ['uNight', e.night], ['uForm', e.form], ['uFogD', e.fogD], ['uAA', aa], ['uWet', e.wet], ['uSnow', e.snow], ['uCloud', e.cloud]]) if (u[k]) gl.uniform1f(u[k], v);
      if (u.uPulse) gl.uniform4fv(u.uPulse, e.pulse); if (u.uHead) gl.uniform4fv(u.uHead, e.heads); if (u.uSh) gl.uniform1i(u.uSh, 0); if (u.uMask) gl.uniform1i(u.uMask, 1); if (u.uGr) gl.uniform1i(u.uGr, 2); return u;
    };
    // اجسام
    let u = use(prog.obj), palOn = null;
    const plain = () => { for (const k of ['uBurst', 'uSwarm', 'uInd', 'uFlat', 'uFix', 'uTilt', 'uSelf', 'uTwist', 'uWave']) gl.uniform1f(u[k], 0); for (const k of ['uSkin', 'uHide', 'uFull']) gl.uniform1i(u[k], 0); }; plain();
    const KM = S.scale > .8 ? 14 : 8;
    const draw = (p, x, y, z, yaw, s, pal, det = 1, km = KM, m = null) => {
      const kn = KN * det * det / (p.den / (s * s)), cy = m ? y : y + p.h * s / 2; let d = Math.max(Math.hypot(x - cam.p[0], cy - cam.p[1], z - cam.p[2]) - (m ? p.R : p.r) * s, .35); const q = kn / (d * d); // نقطه‌ی لازم ÷ نقطه‌ی موجود
      if (q < 1 && p.n * q < 7) return;
      if (pal !== palOn) { gl.uniform3fv(u.uPal, pal ? palF(pal) : WHITE); palOn = pal; }
      gl.uniform4f(u.uPos, x, y, z, yaw); gl.uniform1f(u.uS, s); gl.uniform1f(u.uKn, kn); gl.uniform1f(u.uNt, p.n); gl.uniform1f(u.uSp, 1.05 / Math.sqrt(p.den)); gl.uniform1f(u.uDet, det); gl.bindVertexArray(p.v);
      const go = (o, N, q) => { const fr = Math.min(1, q * 1.14), n = Math.ceil(N * fr), k = Math.min(Math.max(km, Math.min(120, 50000 * thin / n)), Math.max(1, Math.ceil(q))) | 0; gl.uniform1f(u.uFr, fr); gl.uniform1f(u.uK, k); gl.uniform1f(u.uD, p.D * thq / Math.sqrt(Math.min(1, q))); o < 0 ? gl.drawArraysInstanced(gl.POINTS, 0, n, k) : gl.drawElementsInstanced(gl.POINTS, n, gl.UNSIGNED_INT, o * 4, k); S.dots += n * k; S.draws++; };
      if (!p.cl || q <= .3) return go(-1, p.n, q);
      const c = Math.cos(yaw), sn = Math.sin(yaw), M = m || [c, 0, -sn, 0, 1, 0, sn, 0, c]; for (const g of p.cl) { const X = x + (g.x * M[0] + g.y * M[3] + g.z * M[6]) * s, Y = y + (g.x * M[1] + g.y * M[4] + g.z * M[7]) * s, Z = z + (g.x * M[2] + g.y * M[5] + g.z * M[8]) * s, gn = g.N; if (!inF(X, Y, Z, g.r * s + .4)) continue; const dx = cam.p[0] - X, dy = cam.p[1] - Y, dz = cam.p[2] - Z, D = Math.hypot(dx, dy, dz); if (dx * (gn[0] * M[0] + gn[1] * M[3] + gn[2] * M[6]) + dy * (gn[0] * M[1] + gn[1] * M[4] + gn[2] * M[7]) + dz * (gn[0] * M[2] + gn[1] * M[5] + gn[2] * M[8]) < -g.th * s - g.sp * (D + g.r * s)) continue; d = Math.max(D - g.r * s * .8, .4); if (g.n * kn / (d * d) < .8) continue; go(g.o, g.n, kn / (d * d)); }
    };
    for (const i of World.insts) if (seen(i.x, i.z, i.p.r * i.s + 1)) draw(i.p, i.x, i.y, i.z, i.yaw, i.s, i.pal, i.det);
    gl.uniform1f(u.uInd, .85); for (const l of [World.houses, World.shops]) for (const i of l) { const d = Math.hypot(i.x - cam.p[0], i.z - cam.p[2]); if (d < 38 && seen(i.x, i.z, 9)) draw(i.int, i.x, i.y, i.z, i.yaw, 1, null, d < 11 ? 1.05 : .8); } gl.uniform1f(u.uInd, 0);
    for (const i of World.houses) if (Math.hypot(i.x - cam.p[0], i.z - cam.p[2]) < 34 && seen(i.x, i.z, 9)) { const n = String(i.num); for (let q = 0; q < n.length; q++) { const [a, b] = rotY(1.26 + (q - (n.length - 1) / 2) * .34, i.box[2] + .19, i.yaw); draw(World.P['d' + n[q]], i.x + a, 1.98, i.z + b, i.yaw, 1, null, 1.5); } }
    for (const o of objs) {
      const s = o.s || 1; if (!o.flat && !o.self && !inF(o.x, o.y + (o.m ? 0 : 1), o.z, (o.m ? o.p.R : o.p.r) * s + 1 + (o.burst || 0) * 3)) continue;
      xf(u, o); if (!o.ang) { gl.uniform1f(u.uTilt, 0); gl.uniform1f(u.uTwist, 0); } gl.uniform1f(u.uBurst, o.burst || 0); gl.uniform1f(u.uSwarm, o.swarm || 0); if (o.vel) gl.uniform3fv(u.uVel, o.vel);
      gl.uniform1f(u.uInd, o.ind || 0); gl.uniform1f(u.uFlat, o.flat ? 1 : 0); gl.uniform1f(u.uSelf, o.mine || o.self ? 1 : 0); gl.uniform1i(u.uHide, o.hide || 0); if (o.flat) gl.uniform1f(u.uForm, o.form ?? 999);
      draw(o.p, o.x, o.y, o.z, o.yaw || 0, s, o.pal, o.det || 1.1, o.mine || o.self ? clamp(240000 / o.p.n, 14, 70) : KM, o.m); if (o.flat) gl.uniform1f(u.uForm, e.form);
    }
    plain();
    { const p = World.P.hills, fr = Math.min(1, (3 / (px / S.dpr)) ** 2 * thin); gl.uniform1f(u.uFix, px * 1.05); gl.uniform4f(u.uPos, 0, 0, 0, 0); gl.uniform1f(u.uS, 1); gl.uniform1f(u.uFr, 1); gl.uniform1f(u.uKn, 0); gl.bindVertexArray(p.v); for (const c of p.cl) if (inF(c.x, c.y, c.z, c.r)) { const n = Math.ceil(c.n * fr); gl.drawElements(gl.POINTS, n, gl.UNSIGNED_INT, c.o * 4); S.dots += n; S.draws++; } gl.uniform1f(u.uFix, 0); }
    // زمین
    u = use(prog.gnd); gl.uniform1f(u.uCov, COV * thin * 4 / PI * 1.5); gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf);
    const layer = (vao, cell, N, R, sub, off) => {
      const bk = Array.from({ length: 12 }, () => []), K = KN * 1.5, ci = Math.round(cam.p[0] / cell), ck = Math.round(cam.p[2] / cell), h = cell / 2;
      for (let i = -R; i <= R; i++) for (let k = -R; k <= R; k++) {
        const x = (ci + i) * cell, z = (ck + k) * cell; if (Math.abs(x) > 254 || Math.abs(z) > 254 || !inF(x, 0, z, cell * .75)) continue; const d = Math.max(Math.hypot(Math.max(Math.abs(x - cam.p[0]) - h, 0), cam.p[1], Math.max(Math.abs(z - cam.p[2]) - h, 0)), .3), n = (K / (d * d) * clamp((cam.p[1] * 2.6 + 2.4) / d, .06, 1) - sub) * cell * cell; if (n < 1) continue;
        bk[clamp(Math.ceil(Math.log2(N / n)), 0, 11)].push(x, z, ((ci + i) * 7 + (ck + k) * 13 & 1023) % 4);
      }
      gl.uniform1f(u.uCell, cell); gl.uniform1f(u.uSub, sub); let o = 0; const st = []; for (const b of bk) { st.push(o / 3); cellArr.set(b, o); o += b.length; }
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf); gl.bufferData(gl.ARRAY_BUFFER, cellArr.subarray(0, Math.max(o, 3)), gl.DYNAMIC_DRAW);
      bk.forEach((b, i) => { if (!b.length) return; gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 12, st[i] * 12); const n = i ? Math.min(N, Math.ceil(N / 2 ** (i - 1))) : N; gl.drawArraysInstanced(gl.POINTS, 0, n, b.length / 3); S.dots += n * b.length / 3; S.draws++; });
    };
    layer(gV, CELL, GN, 21, 0); layer(nV, NC, NN, 7, GN / CELL / CELL);
    // ذره‌ها، باران و آسمان
    if (nPart) { use(prog.part); gl.bindVertexArray(partV); gl.bindBuffer(gl.ARRAY_BUFFER, partB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, parts, 0, nPart * 7); gl.drawArrays(gl.POINTS, 0, nPart); S.dots += nPart; }
    u = use(prog.sky); gl.bindVertexArray(skyV); { const fr = Math.min(1, (2.1 / (px / S.dpr)) ** 2 * thin), half = Math.atan(wide) / Math.max(.25, Math.cos(Math.min(1.3, Math.abs(cam.pitch) + fov / 2))) + PI / SEC; for (let c = 0; c < SEC; c++) if (Math.abs(angDiff(cam.yaw, TAU * (c + .5) / SEC)) < half) { const n = skyS * fr | 0; gl.drawArrays(gl.POINTS, c * skyS, n); S.dots += n; S.draws++; } }
    if (e.fall > .02) { u = use(prog.rain); gl.uniform1f(u.uAmt, e.fall); gl.uniform1f(u.uKind, e.kind); gl.uniform4fv(u.uBx, e.bx); gl.uniform1fv(u.uBh, e.bh); gl.bindVertexArray(noV); gl.drawArrays(gl.POINTS, 0, 24000); S.dots += 24000; }
    gl.bindVertexArray(null);
    Render.project = p => { const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return w < .2 ? null : [(x / w * .5 + .5) * S.w, (.5 - y / w * .5) * S.h, w]; };
    Render.basis = { fw, f, asp };
  };
}
