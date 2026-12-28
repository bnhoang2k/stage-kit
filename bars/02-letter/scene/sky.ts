// The skies over the town of `?look=real`: broken cloud lit from where the moon or the sun stands, on a dome round the camera. The picture is
// a function of the direction and the take's clock only. Every number is by eye.
import type * as T from "three";

type V = [number, number, number];
export type SkyLook = {
  /** Linear light: overhead, at the horizon away from the light, at the horizon toward it. */
  zen: V;
  hor: V;
  warm: V;
  /** The way to the light, and the light round it in clear air. */
  to: V;
  glow: V;
  /** The cloud: how much of the sky is clear (0 to 1), its scale, its lit side, its shade, and how strongly its thin edges near the light shine. */
  clear: number;
  scale: number;
  lit: V;
  shade: V;
  rim: V;
  /** The moon's disc (its light, linear) and its angular radius, radians; 0 for none. The stars' brightness. */
  moon: V;
  moonR: number;
  stars: number;
};

const FRAG = /* glsl */ `
uniform vec3 kZen;uniform vec3 kHor;uniform vec3 kWarm;uniform vec3 kTo;uniform vec3 kGlow;uniform vec4 kCloud;uniform vec3 kLit;uniform vec3 kShade;uniform vec3 kRim;uniform vec3 kMoon;uniform vec4 kM;uniform float kStorm;
varying vec3 vW;
float sh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y);}
float sf(vec2 p,int n){float a=.5,s=0.,t=0.;for(int i=0;i<7;i++){if(i>=n)break;s+=a*sn(p);t+=a;p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.56;}return s/t;}
// The cloud's thickness at a point of its layer: broad banks drawn out by the wind, broken up by smaller ones.
float thick(vec2 p,int n){vec2 w=vec2(sf(p*1.1+7.1,3),sf(p*1.1+19.3,3))-.5;float a=sf(p*vec2(1.35,1.6)+w*.7,n);float b=sf(p*vec2(.4,.55)+31.,3);
  return smoothstep(kCloud.x,kCloud.x+.34,.6*a+.5*b-.05);}
void main(){vec3 d=normalize(vW-cameraPosition);float e=max(d.y,0.);float s=max(dot(d,kTo),0.);
  vec2 dh=normalize(d.xz+1e-5),th=normalize(kTo.xz);float side=.5+.5*dot(dh,th);
  vec3 hor=mix(kHor,kWarm,pow(side,5.));
  vec3 c=mix(kZen,hor,exp(-e*5.5));
  c+=kGlow*(.55*pow(s,8.)+pow(s,60.));
  // Stars: few, faint, uneven.
  if(kM.y>0.&&d.y>.02){vec2 g=vec2(atan(d.x,-d.z)*34.,d.y*38.);vec2 i=floor(g);float h=sh(i+4.);
    if(h>.86){vec2 q=(fract(g)-.5-.35*(vec2(sh(i+1.7),sh(i+9.2))*2.-1.));float b=sh(i+2.3);c+=kM.y*pow(b,4.)*exp(-dot(q,q)*1500.)*smoothstep(.02,.3,d.y)*mix(vec3(1.,.9,.78),vec3(.8,.9,1.1),sh(i+6.));}}
  float ang=acos(clamp(dot(d,kTo),-1.,1.));
  if(kM.x>0.){vec3 u=normalize(cross(kTo,vec3(0,1,0))),v=cross(u,kTo);vec2 q=vec2(dot(d,u),dot(d,v))/kM.x;float px=max(fwidth(ang)/kM.x,.02);
    float disc=1.-smoothstep(1.-px,1.+px*.5,ang/kM.x);float sea=smoothstep(.42,.62,sf(q*1.35+5.2,4));
    c+=disc*kMoon*(1.-.5*sea)*(.72+.28*sqrt(max(1.-dot(q,q),0.)));}
  // The cloud: a layer overhead, crowding together toward the horizon.
  vec2 p=d.xz/(e+.24)*kCloud.y+vec2(kM.z*.006,kM.z*.0025);
  float k=thick(p,7);float fade=smoothstep(.0,.13,d.y);
  vec2 on=th*.16;float t2=thick(p+on,5)*.6+thick(p+on*2.2,4)*.4;
  float sun=exp(-3.2*t2)*(1.-.35*k);
  float near=.35*pow(s,5.)+pow(s,30.);
  vec3 cl=mix(kShade,kLit,clamp(sun*(.3+.7*pow(side,2.))+.5*pow(s,14.),0.,1.));
  cl+=kRim*near*exp(-2.4*k)*(.4+1.2*sun);
  float a=1.-exp(-3.6*k);
  c=mix(c,mix(hor,cl,fade),a*fade);
  // The storm: one grey ceiling, its underside in slow folds, paler low down.
  if(kStorm>0.){float f=sf(p*vec2(.8,1.1)+kM.z*vec2(.02,.008),5);vec3 g=mix(vec3(.15,.18,.215),vec3(.055,.068,.088),smoothstep(0.,.5,e));g*=mix(1.,.62+.85*f,smoothstep(0.,.2,e));c=mix(c,g,kStorm);}
  gl_FragColor = vec4(c, 1.0);
}`;

export type RealSky = { mesh: T.Mesh; at(camera: T.Object3D, time: number, storm?: number): void };
export function realSky(THREE: typeof T, k: SkyLook): RealSky {
  const v = (a: V): { value: T.Vector3 } => ({ value: new THREE.Vector3(...a) });
  const kM = { value: new THREE.Vector4(k.moonR, k.stars, 0, 0) };
  const kStorm = { value: 0 };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { kZen: v(k.zen), kHor: v(k.hor), kWarm: v(k.warm), kTo: { value: new THREE.Vector3(...k.to).normalize() }, kGlow: v(k.glow), kCloud: { value: new THREE.Vector4(k.clear, k.scale, 0, 0) }, kLit: v(k.lit), kShade: v(k.shade), kRim: v(k.rim), kMoon: v(k.moon), kM, kStorm },
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: FRAG,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 16), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return {
    mesh,
    at(camera, time, storm = 0) {
      kStorm.value = storm;
      mesh.position.copy(camera.position);
      kM.value.z = time;
    },
  };
}
