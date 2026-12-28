// The lens's passes, in the order lens.ts draws them. The picture they work on is the plate: light in rgb, the distance along the camera's axis in
// alpha. Every number is by eye.

/**
 * How many samples each effect takes: `smear` along the motion, `disc` over the blur disc, `air` along a ray, `contact` round a point. A loop is written
 * for the full count and stops at a uniform, over which it spreads its samples, so both levels are one program and a change of level builds nothing.
 */
export const LENS_SAMPLES = { full: { smear: 14, disc: 54, air: 22, contact: 14 }, light: { smear: 7, disc: 26, air: 11, contact: 7 } } as const;
const { full: FULL } = LENS_SAMPLES;
/** The longest smear, as a share of the frame's height: MOVE holds each motion to it, and SPILL looks as far as it reaches. */
const LONGEST = "0.02";

/**
 * The plate from one layer: its colour, and its depth turned into a distance. A pixel that is no number, or without end (a scene's shader divided
 * by 0), takes its neighbour's colour: the blur and the halation would spread it into a black square with a white glow.
 */
export const PLATE = /* glsl */ `
uniform sampler2D uS;uniform highp sampler2D uDepth;uniform vec2 uNF;
bool sound(vec3 c){return abs(c.r)<65000.&&abs(c.g)<65000.&&abs(c.b)<65000.;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);float d=texelFetch(uDepth,p,0).r;vec3 c=texelFetch(uS,p,0).rgb;
  for(int i=0;i<4&&!sound(c);i++)c=texelFetch(uS,clamp(p+ivec2(i<2?4*i-2:0,i<2?0:4*i-10),ivec2(0),textureSize(uS,0)-1),0).rgb;
  gl_FragColor=vec4(sound(c)?c:vec3(0.),uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)));}`;

/** The picture as it is, opaque: all the lens draws where targets hold no light above 1. */
export const COPY = /* glsl */ `
uniform sampler2D uS;
void main(){gl_FragColor=vec4(texelFetch(uS,ivec2(gl_FragCoord.xy),0).rgb,1.);}`;

// The camera's rays, and a still pattern that breaks up banding.
const RAY = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec3 uC;uniform vec3 uF;uniform vec3 uR;uniform vec3 uU;uniform vec2 uPx;
vec3 ray(vec2 uv){return uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;

/**
 * Half size: how far each point moves across the frame while the shutter is open (xy, in uv), its distance (z), and its blur disc (w: pixels of the
 * half-size picture; less than 0 in front of the focus). A point inside the subject's box moves with the subject and keeps `uOwn` of its blur.
 */
export const MOVE = /* glsl */ `${RAY}
uniform mat4 uP0;uniform mat4 uP1;uniform mat4 uLi;uniform mat4 uL0;uniform mat4 uL1;uniform vec3 uLa;uniform vec3 uLb;uniform vec3 uDof;uniform float uOwn;
void main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;
  // The nearest of the four: what is behind an edge then holds none of its colour. At an odd size the last of them are past the plate, where a
  // fetch may read 0, a point on the lens itself.
  ivec2 e=min(p+1,textureSize(uS,0)-1);
  float z=min(min(texelFetch(uS,p,0).a,texelFetch(uS,e,0).a),min(texelFetch(uS,ivec2(e.x,p.y),0).a,texelFetch(uS,ivec2(p.x,e.y),0).a));
  vec3 w=uC+ray(vUv)*z;vec3 l=(uLi*vec4(w,1.)).xyz;vec3 w0=w,w1=w;float own=1.;
  if(all(greaterThan(l,uLa))&&all(lessThan(l,uLb))){w0=(uL0*vec4(l,1.)).xyz;w1=(uL1*vec4(l,1.)).xyz;own=uOwn;}
  vec4 a=uP0*vec4(w0,1.),b=uP1*vec4(w1,1.);vec2 v=a.w>1e-4&&b.w>1e-4?.5*(b.xy/b.w-a.xy/a.w):vec2(0.);
  float asp=uPx.y/uPx.x;vec2 vh=v*vec2(asp,1.);float m=length(vh);v*=own*min(1.,${LONGEST}/max(m,1e-6));
  float c=uDof.x*(1.-uDof.y/max(z,1e-3));gl_FragColor=vec4(v,z,clamp(c,-uDof.z,uDof.z)/(2.*uPx.y));}`;

/**
 * One sixteenth, from MOVE: the largest blur disc in front of the focus near each place (x: what may spill over its neighbours), and, of the things that
 * move while the shutter is open, the nearest to the lens: its motion (yz) and its distance (w: 0 for none). It looks half the longest smear
 * beyond its own pixel, so what a thing smears over finds it here.
 * Limits: it looks at one pixel in every 3.5 of the picture at 1080 high, in 5.3 at 2160, so it can miss a thinner thing, which then smears over
 * nothing. And it holds one moving thing: beside a slower one that is nearer, a fast one's smear outside its outline has the slower one's length.
 */
export const SPILL = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec2 uPx;
void main(){float m=0.;for(int j=0;j<4;j++)for(int i=0;i<4;i++)m=max(m,-texture2D(uS,vUv+(vec2(float(i),float(j))-1.5)*uPx*2.).a);
  vec3 f=vec3(0.);float gap=(8.+${LONGEST}/uPx.y+2.)/12.;ivec2 end=textureSize(uS,0)-1;
  for(int j=0;j<12;j++)for(int i=0;i<12;i++){vec4 q=texelFetch(uS,clamp(ivec2(vUv/uPx+(vec2(float(i),float(j))-5.5)*gap),ivec2(0),end),0);
    if(length(q.xy/uPx)>=.7&&(f.z==0.||q.z<f.z))f=q.xyz;}
  gl_FragColor=vec4(m,f);}`;

/**
 * Half size: the picture, blurred along its own motion. A point in front smears by its own motion only, so a still subject keeps its edge against a
 * world that streams past; and one that moves smears out over what is behind it, for the share of the shutter's time it stands there.
 */
export const SMEAR = /* glsl */ `${RAY}
uniform sampler2D uM;uniform sampler2D uN;uniform int uCount;
void main(){vec4 m=texture2D(uM,vUv);vec2 px=m.xy/(uPx*2.);float n=length(px);float j=ign(gl_FragCoord.xy)-.5;
  // Beside a nearer thing, the colour from a pixel farther off: the last one before an edge can be part the near thing's, with the far side's
  // distance, and the blur would spread that light. It is read from the middle of MOVE's four pixels: at an odd size that is not vUv.
  vec2 o=uPx*2.;float zn=m.z*.8;vec2 by=vec2(step(texture2D(uM,vUv+vec2(o.x,0.)).z,zn)-step(texture2D(uM,vUv-vec2(o.x,0.)).z,zn),
    step(texture2D(uM,vUv+vec2(0.,o.y)).z,zn)-step(texture2D(uM,vUv-vec2(0.,o.y)).z,zn));
  vec3 c=texture2D(uS,(gl_FragCoord.xy*2.-by)*uPx).rgb;
  vec4 f=texelFetch(uN,ivec2(vUv*vec2(textureSize(uN,0))),0);bool over=f.w>0.&&f.w<m.z*.97;
  if(n<.7&&!over){gl_FragColor=vec4(c,m.w);return;}
  if(n>=.7){vec3 s=c;float ws=1.;
    for(int i=0;i<${FULL.smear};i++){if(i>=uCount)break;float k=(float(i)+.5+.8*j)/float(uCount)-.5;vec2 uv=vUv+m.xy*k;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)continue;
      vec4 q=texture2D(uM,uv);float d=abs(k)*n;float own=length(q.xy/(uPx*2.))*.5;
      float w=q.z>m.z*.97?1.:over?0.:clamp(own-d+1.,0.,1.);s+=min(texture2D(uS,uv).rgb,vec3(60.))*w;ws+=w;}
    c=s/ws;}
  float a=m.w;
  if(over){vec3 s=vec3(0.);float ws=0.,disc=0.;float len=length(f.yz/(uPx*2.));
    for(int i=0;i<${FULL.smear};i++){if(i>=uCount)break;float k=(float(i)+.5+.8*j)/float(uCount)-.5;vec2 uv=vUv+f.yz*k;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)continue;
      vec4 q=texture2D(uM,uv);if(q.z>m.z*.97)continue;
      float w=clamp(length(q.xy/(uPx*2.))*.5-abs(k)*len+1.,0.,1.);s+=min(texture2D(uS,uv).rgb,vec3(60.))*w;disc+=q.w*w;ws+=w;}
    float share=ws/float(uCount);c=mix(c,s/max(ws,1e-4),share);a=mix(a,disc/max(ws,1e-4),share);
    // What a smear lies over counts as a pixel out of focus at least: LAST then shows this picture there, not the sharp one.
    float least=1.1*smoothstep(0.,.1,share);if(abs(a)<least)a=a<0.?-least:least;}
  gl_FragColor=vec4(c,a);}`;

/**
 * Half size: the blur discs, gathered over a golden-angle spiral. A sample counts where its own disc reaches this point; one behind the focus
 * reaches no farther than this point's own disc, so a sharp edge does not take light from the blur behind it. A read between two pixels can mix a
 * sharp bright edge's light with the disc of the blur beside it, which would spread it. So for a point behind the focus the pixel each read falls in is
 * read too, and taken alone where the two discs differ by over a hundredth of this point's own; else the read between pixels stays, which keeps a
 * blurred light smooth. (At two hundredths a light of 8 shows beside its edge; at half of one a blurred lamp goes grainy.) A point in front of the
 * focus takes the read as it is. A sample's soft rim is no wider than its disc, so what is in focus does not reach the next pixel.
 * Limit: a share of a sharp edge's light still lands beside it, up to about 1/2400: over 1 of 255 from a light of 10 or so. Where the depth behind the
 * edge changes, up to about 1/1500 in a pixel or two: from a light of 6.
 */
export const DISC = /* glsl */ `${RAY}
uniform sampler2D uN;uniform int uCount;
void main(){vec4 c=texture2D(uS,vUv);float cc=abs(c.a);float sp=0.;ivec2 end=textureSize(uS,0)-1;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)sp=max(sp,texture2D(uN,vUv+vec2(float(i),float(j))*uPx*8.).r);
  float R=max(cc,sp);if(R<.6){gl_FragColor=vec4(c.rgb,0.);return;}
  vec3 s=c.rgb;float tot=1.,near=0.;float a0=ign(gl_FragCoord.xy)*6.2832;
  for(int i=0;i<${FULL.disc};i++){if(i>=uCount)break;float r=sqrt((float(i)+.5)/float(uCount))*R;float a=a0+float(i)*2.39996323;
    vec2 uv=vUv+r*vec2(cos(a),sin(a))*uPx;vec4 q=texture2D(uS,uv);
    if(c.a>0.){vec4 one=texelFetch(uS,clamp(ivec2(uv/uPx),ivec2(0),end),0);if(abs(one.a-q.a)>c.a*.01)q=one;}
    float qc=abs(q.a);if(q.a>c.a)qc=min(qc,cc*1.5);
    float rim=clamp(qc,.001,.75);float m=smoothstep(r-rim,r+rim,qc);s+=mix(s/tot,q.rgb,m);tot+=1.;if(q.a<c.a-.5&&q.a<0.)near+=m;}
  gl_FragColor=vec4(s/tot,clamp(max(smoothstep(.35,1.1,cc),2.5*near/float(uCount)),0.,1.));}`;

/** The air hook left out: no light but the shafts'. */
const NO_GLOW = "vec3 airGlow(vec3 p){return vec3(0.);}";

/**
 * Half size: the light in the air between the lens and each point (rgb), and how closed in the point is (a: 1 open). `airGlow` is the scene's own
 * light in the air, gathered along the same steps as the shafts.
 */
export const AIR = (airGlow = NO_GLOW): string => /* glsl */ `${RAY}
#include <packing>
uniform highp sampler2D uSh;uniform mat4 uShM;uniform vec3 uSun;uniform vec3 uAirC;uniform vec4 uAirK;uniform float uAirOn;uniform vec3 uOcc;uniform int uCount;uniform int uOccCount;
${airGlow}
// The plate's pixel at a place, by its centre. At an even size a half-size pixel's centre lies on the line between two of them, so a hair more
// than the place: rounding would pick a different one from row to row.
vec2 pxAt(vec2 uv){return clamp(floor(uv/uPx+.01),vec2(0.),floor(1./uPx+.5)-1.)+.5;}
float zAt(vec2 uv){return texelFetch(uS,ivec2(pxAt(uv)),0).a;}
// The point in the world it shows: its distance holds along the ray through its own centre. Along any other, open floor comes out in steps.
vec3 ptAt(vec2 uv,float z){return uC+ray(pxAt(uv)*uPx)*z;}
void main(){float z=zAt(vUv);vec3 rd=ray(vUv);float len=length(rd);vec3 v=rd/len;float j=ign(gl_FragCoord.xy);vec3 L=vec3(0.);
  if(uAirOn>.5){float D=min(z*len,uAirK.z);float g=uAirK.w;
    float hg=(1.-g*g)/pow(1.+g*g-2.*g*dot(v,uSun),1.5)*.25;float lit=0.;vec3 glow=vec3(0.);
    // Steps grow with distance, so near shafts keep their edges.
    float s0=0.;for(int i=0;i<${FULL.air};i++){if(i>=uCount)break;float k=(float(i)+1.)/float(uCount);float s1=D*k*k;float s=mix(s0,s1,j);float ds=s1-s0;s0=s1;vec3 p=uC+v*s;
      float den=exp(-max(p.y-uAirK.x,0.)/uAirK.y);
      vec4 q=uShM*vec4(p,1.);vec3 c=q.xyz/q.w;float sh=1.;
      if(c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.&&c.z<1.)sh=step(c.z,unpackRGBAToDepth(texture2D(uSh,c.xy)));
      lit+=sh*den*ds;glow+=airGlow(p)*ds;}
    L=uAirC*lit*hg+glow;}
  float ao=1.;
  if(uOcc.y>0.&&z<uOcc.z){vec3 P=ptAt(vUv,z);
    // The slope is read over a share of the frame, not over two pixels at any size: the plate's distances are rounded, which tilts a short step more.
    float far=2.*max(1.,floor(1./uPx.y/400.+.5));vec2 h=vec2(uPx.x*far,0.),k=vec2(0.,uPx.y*far);
    float zl=zAt(vUv-h),zr=zAt(vUv+h),zd=zAt(vUv-k),zu=zAt(vUv+k);
    // A side past the border is not used: its place clamps to the last pixel, which gives a shorter step, or none at all where that is this point's own.
    bool il=vUv.x>h.x,ir=vUv.x+h.x<1.,id=vUv.y>k.y,iu=vUv.y+k.y<1.;
    vec3 dx=!ir||il&&abs(zl-z)<abs(zr-z)?P-ptAt(vUv-h,zl):ptAt(vUv+h,zr)-P;vec3 dy=!iu||id&&abs(zd-z)<abs(zu-z)?P-ptAt(vUv-k,zd):ptAt(vUv+k,zu)-P;
    vec3 n=normalize(cross(dx,dy));if(dot(n,v)>0.)n=-n;float r=uOcc.x;float rp=min(r/z/(2.*length(uU)),.12);float o=0.;float asp=uPx.x/uPx.y;
    for(int i=0;i<${FULL.contact};i++){if(i>=uOccCount)break;float a=j*6.2832+float(i)*2.39996323;float q=(float(i)+.5)/float(uOccCount);vec2 uv=vUv+vec2(cos(a)*asp,sin(a))*rp*q;
      vec3 d=ptAt(uv,zAt(uv))-P;float dd=dot(d,d);float f=max(1.-dd/(r*r),0.);o+=f*max(dot(d,n)-.0022*z,0.)/(sqrt(dd)+1e-5);}
    ao=mix(1.,pow(clamp(1.-2.1*o/float(uOccCount),0.,1.),1.4),uOcc.y*(1.-smoothstep(.45*uOcc.z,uOcc.z,z)));}
  gl_FragColor=vec4(L,ao);}`;

/** Half size: that, smoothed over the pattern's cell, across one surface only. */
export const CALM = /* glsl */ `${RAY}
uniform sampler2D uQ;
void main(){float z=texture2D(uS,vUv).a;vec4 s=vec4(0.);float ws=0.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 uv=vUv+vec2(float(i),float(j))*uPx*2.;float q=texture2D(uS,uv).a;
    float w=1./(1.+60.*abs(q-z)/z);vec4 a=texture2D(uQ,uv);s+=vec4(a.rgb,a.a)*w;ws+=w;}
  gl_FragColor=s/ws;}`;

/** One eighth: the brightest light, spread (across, then up): halation, light that bounced off the film's back. */
export const HALO = /* glsl */ `
varying vec2 vUv;uniform sampler2D uS;uniform vec2 uStep;uniform float uCut;
void main(){vec3 s=vec3(0.);float ws=0.;for(int i=-7;i<=7;i++){float k=float(i)/7.;float w=exp(-3.*k*k);vec3 c=texture2D(uS,vUv+uStep*float(i)).rgb;
  if(uCut>0.){float l=max(c.r,max(c.g,c.b));c=min(c,vec3(30.))*max(l-uCut,0.)/max(l,1e-4);}s+=c*w;ws+=w;}
  gl_FragColor=vec4(s/ws,1.);}`;

/** Full size: the sharp picture where nothing blurs it, the blurred one elsewhere; the air over both; the edges' softness and fringing; the halation. */
export const LAST = /* glsl */ `${RAY}
uniform sampler2D uD;uniform sampler2D uM;uniform sampler2D uN;uniform sampler2D uQ;uniform sampler2D uH;uniform float uHalation;uniform float uEdges;uniform vec3 uDof;
void main(){vec2 e=vUv-.5;float r2=dot(e,e);vec2 fr=e*r2*.0034*uEdges;
  vec4 m=texture2D(uM,vUv);vec4 q=texture2D(uQ,vUv);vec4 d=texture2D(uD,vUv);
  vec3 c=vec3(texture2D(uS,vUv+fr).r,texture2D(uS,vUv).g,texture2D(uS,vUv-fr).b);
  float edge=smoothstep(.12,.5,r2)*.9*uEdges;
  if(edge>0.){vec2 o=uPx*edge;c=.4*c+.15*(texture2D(uS,vUv+o).rgb+texture2D(uS,vUv-o).rgb+texture2D(uS,vUv+vec2(o.x,-o.y)).rgb+texture2D(uS,vUv+vec2(-o.x,o.y)).rgb);}
  float mv=length(m.xy/uPx);float k=max(d.a,smoothstep(1.,2.6,mv));
  // Beside an edge the half-size pictures do not serve: they step two pixels at a time, and the near thing's light runs out into them. n is
  // the share of near things round this pixel; the far side's blur and air come from a little way off the edge.
  ivec2 ip=ivec2(gl_FragCoord.xy);float zn=m.z,zf=m.z,n=0.;vec2 un=vUv,uf=vUv,vn=m.xy,away=vec2(0.);
  for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 to=vec2(cos(a),sin(a)),uv=vUv+to*uPx*3.;vec4 a4=texture2D(uM,uv);away-=to/a4.z;if(a4.z<zn){zn=a4.z;un=uv;vn=a4.xy;}if(a4.z>zf){zf=a4.z;uf=uv;}}
  bool rim=zn<zf*.8;ivec2 end=textureSize(uS,0)-1;
  if(rim){float mid=sqrt(zn*zf);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)n+=step(texelFetch(uS,clamp(ip+ivec2(i,j),ivec2(0),end),0).a,mid);
    q=mix(texture2D(uQ,uf),texture2D(uQ,un),smoothstep(2.,7.,n));
    // Only what is in focus has a sharp edge to keep, and only while it stands still: one that moves (go) blurs with its inside. Its motion is
    // SPILL's, since a read of MOVE this near its edge is part the far side's; that read only says whether the near thing here is the one moving.
    if(abs(uDof.x*(1.-uDof.y/max(zn,1e-3)))<.75*uPx.y){
      vec4 f=texelFetch(uN,ivec2(vUv*vec2(textureSize(uN,0))),0);float len=length(f.yz/uPx);
      float go=f.w>0.&&f.w<zn*1.05&&length(vn/uPx)>.1*len?smoothstep(1.,2.6,len):0.;
      // The farthest point can lie along the edge, not away from it, where the depth behind it changes: the read there would hold the near thing's light.
      // Not where a step off the edge meets something nearer: in a narrow gap that is the thing across it.
      vec2 off=away*zn;off/=max(length(off),.2);if(dot((uf-vUv)/uPx,off)<1.){vec2 at=uf+2.1*off*uPx;if(texture2D(uM,at).z>=zf*.99)uf=at;}
      vec4 b4=texture2D(uD,uf);k=mix(max(b4.a,k)*(1.-smoothstep(0.,3.,n)),max(k,go),go);d=mix(b4,d,go);
    }else rim=false;}
  vec3 b=rim?d.rgb:vec3(texture2D(uD,vUv+fr).r,d.g,texture2D(uD,vUv-fr).b);
  c=mix(c,b,k);
  // A lit lamp or a bright sky is not shaded by what is near it.
  float lum=max(c.r,max(c.g,c.b));c*=mix(q.a,1.,smoothstep(.9,2.,lum));
  c+=q.rgb+texture2D(uH,vUv).rgb*vec3(.075,.022,.007)*uHalation;
  gl_FragColor=vec4(c,1.);}`;
