'use strict';
/* ---------- the finishing touch: smooth edges, sharp upscaling, glow, sun rays, colour grading. The light quality keeps only the first two and the colours. ---------- */
const Post = (() => {
  let R, ok = false, scn, chain = [], quad, cam, q = 1, W = 0, H = 0, part = 1, noRays = false, fresh = true; const V = new THREE.Vector3();
  const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', mats = {};
  const S = { danger: 0, bite: 0, hit: 0, grim: 0, lift: 0, fear: 0, side: 0, moon: 0 }; // moods other files may set. fear: how close the monster is, side: where he stands (-1 left, 1 right)
  const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;' + fs, uniforms: u, depthTest: false, depthWrite: false });
  function init(r) {
    R = r; ok = !!R.capabilities.isWebGL2 && !!(R.extensions.get('EXT_color_buffer_float') || R.extensions.get('EXT_color_buffer_half_float')); if (!ok) return;
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
    mats.bright = mat('uniform sampler2D t;uniform vec2 p;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)<1.?-1.:1.);c+=min(texture2D(t,v+o*p).rgb,vec3(6.));}c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.82,1.5,l),1.);}', { t: { value: null }, p: { value: new THREE.Vector2() } });
    mats.down = mat('uniform sampler2D t;uniform vec2 p;void main(){vec3 c=texture2D(t,v).rgb*4.;c+=texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb;gl_FragColor=vec4(c/8.,1.);}', { t: { value: null }, p: { value: new THREE.Vector2() } });
    mats.up = mat('uniform sampler2D t,b;uniform vec2 p;void main(){vec3 c=texture2D(t,v+vec2(-2.*p.x,0.)).rgb+texture2D(t,v+vec2(2.*p.x,0.)).rgb+texture2D(t,v+vec2(0.,2.*p.y)).rgb+texture2D(t,v+vec2(0.,-2.*p.y)).rgb+2.*(texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb);gl_FragColor=vec4(c/12.+texture2D(b,v).rgb,1.);}', { t: { value: null }, b: { value: null }, p: { value: new THREE.Vector2() } });
    mats.rays = mat('uniform sampler2D t;uniform vec2 s;uniform float k;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}void main(){vec2 d=(s-v)/26.;vec2 q=v+d*h(gl_FragCoord.xy);vec3 c=vec3(0.);float w=1.;for(int i=0;i<24;i++){c+=min(texture2D(t,q).rgb,vec3(1.6))*w;w*=.95;q+=d;}gl_FragColor=vec4(c/24.*k,1.);}', { t: { value: null }, s: { value: new THREE.Vector2() }, k: { value: 0 } });
    mats.end = mat(`uniform sampler2D t,b,r;uniform float time,danger,bite,hit,grim,night,ray,asp,glow,up,fear,side,calm,moon;uniform vec2 px,res;
      float k(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
      vec3 T(vec2 u){return min(texture2D(t,u).rgb,vec3(6.));}
      /* sharp and smooth enlarging (Catmull-Rom in five reads) */
      vec3 cub(vec2 u){vec2 s=u/px,c=floor(s-.5)+.5,f=s-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)*px,m=(c+w2/w)*px,b=(c+2.)*px;
        vec4 r=vec4(T(m),1.)*w.x*w.y+vec4(T(vec2(m.x,a.y)),1.)*w.x*w0.y+vec4(T(vec2(a.x,m.y)),1.)*w0.x*w.y+vec4(T(vec2(b.x,m.y)),1.)*w3.x*w.y+vec4(T(vec2(m.x,b.y)),1.)*w.x*w3.y;return max(r.rgb/r.a,0.);}
      vec3 roll(vec3 c){vec3 x=max(c-.74,0.);return min(c,.74)+.27*(1.-exp(-x/.36));}
      void main(){vec2 q=v-.5;float e=dot(q*vec2(min(asp,1.4)/1.2,1.),q*vec2(min(asp,1.4)/1.2,1.));vec2 u=v;
        u+=q*sin(time*5.)*e*.05*bite;
        /* the monster is near: the picture breaks up into small squares, more at the edges and on the side where he stands. Not a trace of it when he is away */
        float n=clamp(fear*mix(.5,1.05,smoothstep(.0,.3,e))*(1.+side*q.x*1.5),0.,1.),cw=max(2.,floor(res.y/235.)),tk=floor(time*mix(13.,4.,calm)); vec2 gp=floor(gl_FragCoord.xy/cw);
        if(fear>.004){ float ln=floor(v.y*58.),tr=step(1.-.13*n*n*(1.-calm),k(vec2(ln,tk+91.))); u.x+=(k(vec2(ln+5.,tk+3.))-.5)*.07*tr*fear;
          vec2 bq=floor(gp/6.); float on=step(1.-n*n*.3,k(bq+vec2(tk*7.,tk*3.))); vec2 tile=(gp+.5)*cw/res,big=(bq*6.+3.)*cw/res; u=mix(u,tile+vec2(u.x-v.x,0.),step(.22,n)); u=mix(u,big,on); }
        float ab=(.004*danger*grim+.012*hit+.004*bite+.0045*fear*fear)*e*4.;
        vec3 c=up>0.?cub(u):T(u); if(ab>.0004){c.r=T(u+q*ab).r;c.b=T(u-q*ab).b;}
        if(glow>0.)c+=texture2D(b,v).rgb*mix(.12,.17,night); if(ray>0.)c+=texture2D(r,v).rgb;
        c=roll(c*1.04); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,mix(1.1,.66,grim)); c=mix(c,c*c*(3.-2.*c),mix(.2,.42,grim)); c=mix(c,c*vec3(.86,1.,1.06),grim*.8);
        c*=1.-smoothstep(.1,.62,e)*mix(.34,.8,grim); c=mix(c,vec3(.5,.02,.03)*l*1.4+c*.35,smoothstep(.12,.5,e)*danger*mix(.4,.75,grim)*(.75+.25*sin(time*7.))); c=mix(c,vec3(.42,.12,.8)*(l*1.2+.05),smoothstep(.12,.6,e)*bite*.8);
        c=mix(c,vec3(1.28,.5,.42)*(l*.72+.012)+c*vec3(.45,.2,.2),moon*.62); c+=hit*mix(vec3(.16,.09,.2),vec3(.14,.012,.012),grim)*(.35+.65*smoothstep(0.,.5,e)); gl_FragColor=vec4(max(c,0.),1.);
        #include <colorspace_fragment>
        if(fear>.004){ vec3 o=gl_FragColor.rgb; o=mix(o,sqrt(max(o,vec3(0.)))*.62,.5*n*grim*night); float lu=dot(o,vec3(.3,.59,.11)); o=mix(o,vec3(lu),n*mix(.22,.5,grim)); o*=1.-n*mix(.13,.2,grim)*mod(gp.x+gp.y,2.); o+=(k(gp+vec2(tk*13.,tk*29.))-.5)*n*mix(.22,.36,grim)*(.45+lu); o+=step(1.-.012*n*n,k(floor(gp*vec2(.34,1.))+tk*3.))*n*.3; gl_FragColor.rgb=clamp(o,0.,1.); }
        gl_FragColor.rgb+=(h(gl_FragCoord.xy)-.5)/255.; // less than one step of colour: only keeps the sky from banding
      }`, { t: { value: null }, b: { value: null }, r: { value: null }, time: { value: 0 }, danger: { value: 0 }, bite: { value: 0 }, hit: { value: 0 }, grim: { value: 0 }, night: { value: 0 }, ray: { value: 0 }, asp: { value: 1 }, glow: { value: 0 }, up: { value: 0 }, fear: { value: 0 }, side: { value: 0 }, calm: { value: calmMotion ? 1 : 0 }, moon: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, px: { value: new THREE.Vector2(1, 1) } });
  }
  function size() {
    if (!ok) return; const c = R.domElement, w = Math.max(8, Math.round(c.width * part)), h = Math.max(8, Math.round(c.height * part)); if (w === W && h === H && scn) return; W = w; H = h; scn?.dispose(); for (const x of chain) { x.d.dispose(); x.u?.dispose(); } chain = [];
    const o = { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }; scn = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: 4 }); let a = w >> 1, b = h >> 1; const n = q > 1 ? 6 : q > 0 ? 5 : 0; for (let i = 0; i < n && a > 7 && b > 7; i++, a >>= 1, b >>= 1) chain.push({ w: a, h: b, d: new THREE.WebGLRenderTarget(a, b, o), u: new THREE.WebGLRenderTarget(a, b, o) });
  }
  function pass(m, to) { quad.material = m; R.setRenderTarget(to); R.render(quad, cam); }
  function render(scene, camera) {
    if (!ok) { R.setRenderTarget(null); R.render(scene, camera); return; } size(); U.aa.value = .06; const old = R.info.autoReset; R.setRenderTarget(scn); R.render(scene, camera); U.aa.value = .5;
    const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; let src = scn.texture, w = W, h = H;
    chain.forEach((c, i) => { const m = i ? mats.down : mats.bright; m.uniforms.t.value = src; m.uniforms.p.value.set((i ? .5 : 1) / w, (i ? .5 : 1) / h); pass(m, c.d); src = c.d.texture; w = c.w; h = c.h; });
    for (let i = chain.length - 2; i >= 0; i--) { const a = i === chain.length - 2 ? chain[i + 1].d : chain[i + 1].u, m = mats.up; m.uniforms.t.value = a.texture; m.uniforms.b.value = chain[i].d.texture; m.uniforms.p.value.set(.5 / chain[i + 1].w, .5 / chain[i + 1].h); pass(m, chain[i].u); }
    const E = mats.end.uniforms; let ray = 0; if (!noRays && chain.length) { V.copy(camera.position).addScaledVector(World.sunDir, 500).project(camera); const f = camera.getWorldDirection(_v).dot(World.sunDir); ray = f > 0 ? smooth(f * 1.5) * (1 - smooth((Math.max(Math.abs(V.x), Math.abs(V.y)) - .8) * 1.4)) * (1 - World.WX.dark * .85) * lerp(.95, .5, G.night) : 0; if (ray > .02) { const m = mats.rays.uniforms; m.t.value = chain[1].d.texture; m.s.value.set(V.x * .5 + .5, V.y * .5 + .5); m.k.value = ray * .8; pass(mats.rays, chain[1].u); E.r.value = chain[1].u.texture; } else ray = 0; }
    // the rays borrow a buffer the glow no longer needs
    E.t.value = scn.texture; E.px.value.set(1 / W, 1 / H); E.up.value = part < .99 ? 1 : 0; E.glow.value = chain.length ? 1 : 0; E.b.value = chain.length ? chain[0].u.texture : null; E.ray.value = ray; E.time.value = G.t % 60; E.danger.value = S.danger; E.bite.value = S.bite; E.hit.value = S.hit; E.grim.value = fresh ? +!!G.scary : damp(E.grim.value, G.scary ? 1 : 0, 2, .016); fresh = false; E.night.value = G.night || 0; E.fear.value = S.fear; E.side.value = S.side; E.moon.value = S.moon; E.res.value.set(R.domElement.width, R.domElement.height); E.asp.value = W / H; pass(mats.end, null); R.shadowMap.autoUpdate = sh; R.info.autoReset = old;
  }
  return { init, render, S, quality(v) { q = v; noRays = v < 1 || v < 2 && G.touch; W = 0; }, /** how much of the canvas resolution the scene itself is drawn in */ part(v) { part = v; }, info: () => [W, H], get on() { return ok; } };
})();
