/**
 * How many samples each effect takes: `smear` along the motion, `disc` over the blur disc, `air` along a ray, `contact` round a point. A loop is written
 * for the full count and stops at a uniform, over which it spreads its samples, so both levels are one program and a change of level builds nothing.
 */
export declare const LENS_SAMPLES: {
    readonly full: {
        readonly smear: 14;
        readonly disc: 54;
        readonly air: 22;
        readonly contact: 14;
    };
    readonly light: {
        readonly smear: 7;
        readonly disc: 26;
        readonly air: 11;
        readonly contact: 7;
    };
};
/**
 * The plate from one layer: its colour, and its depth turned into a distance. A pixel that is no number, or without end (a scene's shader divided
 * by 0), takes its neighbour's colour: the blur and the halation would spread it into a black square with a white glow.
 */
export declare const PLATE = "\nuniform sampler2D uS;uniform highp sampler2D uDepth;uniform vec2 uNF;\nbool sound(vec3 c){return abs(c.r)<65000.&&abs(c.g)<65000.&&abs(c.b)<65000.;}\nvoid main(){ivec2 p=ivec2(gl_FragCoord.xy);float d=texelFetch(uDepth,p,0).r;vec3 c=texelFetch(uS,p,0).rgb;\n  for(int i=0;i<4&&!sound(c);i++)c=texelFetch(uS,clamp(p+ivec2(i<2?4*i-2:0,i<2?0:4*i-10),ivec2(0),textureSize(uS,0)-1),0).rgb;\n  gl_FragColor=vec4(sound(c)?c:vec3(0.),uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)));}";
/** The picture as it is, opaque: all the lens draws where targets hold no light above 1. */
export declare const COPY = "\nuniform sampler2D uS;\nvoid main(){gl_FragColor=vec4(texelFetch(uS,ivec2(gl_FragCoord.xy),0).rgb,1.);}";
/**
 * Half size: how far each point moves across the frame while the shutter is open (xy, in uv), its distance (z), and its blur disc (w: pixels of the
 * half-size picture; less than 0 in front of the focus). A point inside the subject's box moves with the subject and keeps `uOwn` of its blur.
 */
export declare const MOVE = "\nvarying vec2 vUv;uniform sampler2D uS;uniform vec3 uC;uniform vec3 uF;uniform vec3 uR;uniform vec3 uU;uniform vec2 uPx;\nvec3 ray(vec2 uv){return uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU;}\nfloat ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n\nuniform mat4 uP0;uniform mat4 uP1;uniform mat4 uLi;uniform mat4 uL0;uniform mat4 uL1;uniform vec3 uLa;uniform vec3 uLb;uniform vec3 uDof;uniform float uOwn;\nvoid main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;\n  // The nearest of the four: what is behind an edge then holds none of its colour. At an odd size the last of them are past the plate, where a\n  // fetch may read 0, a point on the lens itself.\n  ivec2 e=min(p+1,textureSize(uS,0)-1);\n  float z=min(min(texelFetch(uS,p,0).a,texelFetch(uS,e,0).a),min(texelFetch(uS,ivec2(e.x,p.y),0).a,texelFetch(uS,ivec2(p.x,e.y),0).a));\n  vec3 w=uC+ray(vUv)*z;vec3 l=(uLi*vec4(w,1.)).xyz;vec3 w0=w,w1=w;float own=1.;\n  if(all(greaterThan(l,uLa))&&all(lessThan(l,uLb))){w0=(uL0*vec4(l,1.)).xyz;w1=(uL1*vec4(l,1.)).xyz;own=uOwn;}\n  vec4 a=uP0*vec4(w0,1.),b=uP1*vec4(w1,1.);vec2 v=a.w>1e-4&&b.w>1e-4?.5*(b.xy/b.w-a.xy/a.w):vec2(0.);\n  float asp=uPx.y/uPx.x;vec2 vh=v*vec2(asp,1.);float m=length(vh);v*=own*min(1.,0.02/max(m,1e-6));\n  float c=uDof.x*(1.-uDof.y/max(z,1e-3));gl_FragColor=vec4(v,z,clamp(c,-uDof.z,uDof.z)/(2.*uPx.y));}";
/**
 * One sixteenth, from MOVE: the largest blur disc in front of the focus near each place (x: what may spill over its neighbours), and, of the things that
 * move while the shutter is open, the nearest to the lens: its motion (yz) and its distance (w: 0 for none). It looks half the longest smear
 * beyond its own pixel, so what a thing smears over finds it here.
 * Limits: it looks at one pixel in every 3.5 of the picture at 1080 high, in 5.3 at 2160, so it can miss a thinner thing, which then smears over
 * nothing. And it holds one moving thing: beside a slower one that is nearer, a fast one's smear outside its outline has the slower one's length.
 */
export declare const SPILL = "\nvarying vec2 vUv;uniform sampler2D uS;uniform vec2 uPx;\nvoid main(){float m=0.;for(int j=0;j<4;j++)for(int i=0;i<4;i++)m=max(m,-texture2D(uS,vUv+(vec2(float(i),float(j))-1.5)*uPx*2.).a);\n  vec3 f=vec3(0.);float gap=(8.+0.02/uPx.y+2.)/12.;ivec2 end=textureSize(uS,0)-1;\n  for(int j=0;j<12;j++)for(int i=0;i<12;i++){vec4 q=texelFetch(uS,clamp(ivec2(vUv/uPx+(vec2(float(i),float(j))-5.5)*gap),ivec2(0),end),0);\n    if(length(q.xy/uPx)>=.7&&(f.z==0.||q.z<f.z))f=q.xyz;}\n  gl_FragColor=vec4(m,f);}";
/**
 * Half size: the picture, blurred along its own motion. A point in front smears by its own motion only, so a still subject keeps its edge against a
 * world that streams past; and one that moves smears out over what is behind it, for the share of the shutter's time it stands there.
 */
export declare const SMEAR: string;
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
export declare const DISC: string;
/**
 * Half size: the light in the air between the lens and each point (rgb), and how closed in the point is (a: 1 open). `airGlow` is the scene's own
 * light in the air, gathered along the same steps as the shafts.
 */
export declare const AIR: (airGlow?: string) => string;
/** Half size: that, smoothed over the pattern's cell, across one surface only. */
export declare const CALM = "\nvarying vec2 vUv;uniform sampler2D uS;uniform vec3 uC;uniform vec3 uF;uniform vec3 uR;uniform vec3 uU;uniform vec2 uPx;\nvec3 ray(vec2 uv){return uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU;}\nfloat ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n\nuniform sampler2D uQ;\nvoid main(){float z=texture2D(uS,vUv).a;vec4 s=vec4(0.);float ws=0.;\n  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 uv=vUv+vec2(float(i),float(j))*uPx*2.;float q=texture2D(uS,uv).a;\n    float w=1./(1.+60.*abs(q-z)/z);vec4 a=texture2D(uQ,uv);s+=vec4(a.rgb,a.a)*w;ws+=w;}\n  gl_FragColor=s/ws;}";
/** One eighth: the brightest light, spread (across, then up): halation, light that bounced off the film's back. */
export declare const HALO = "\nvarying vec2 vUv;uniform sampler2D uS;uniform vec2 uStep;uniform float uCut;\nvoid main(){vec3 s=vec3(0.);float ws=0.;for(int i=-7;i<=7;i++){float k=float(i)/7.;float w=exp(-3.*k*k);vec3 c=texture2D(uS,vUv+uStep*float(i)).rgb;\n  if(uCut>0.){float l=max(c.r,max(c.g,c.b));c=min(c,vec3(30.))*max(l-uCut,0.)/max(l,1e-4);}s+=c*w;ws+=w;}\n  gl_FragColor=vec4(s/ws,1.);}";
/** Full size: the sharp picture where nothing blurs it, the blurred one elsewhere; the air over both; the edges' softness and fringing; the halation. */
export declare const LAST = "\nvarying vec2 vUv;uniform sampler2D uS;uniform vec3 uC;uniform vec3 uF;uniform vec3 uR;uniform vec3 uU;uniform vec2 uPx;\nvec3 ray(vec2 uv){return uF+(uv.x*2.-1.)*uR+(uv.y*2.-1.)*uU;}\nfloat ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n\nuniform sampler2D uD;uniform sampler2D uM;uniform sampler2D uN;uniform sampler2D uQ;uniform sampler2D uH;uniform float uHalation;uniform float uEdges;uniform vec3 uDof;\nvoid main(){vec2 e=vUv-.5;float r2=dot(e,e);vec2 fr=e*r2*.0034*uEdges;\n  vec4 m=texture2D(uM,vUv);vec4 q=texture2D(uQ,vUv);vec4 d=texture2D(uD,vUv);\n  vec3 c=vec3(texture2D(uS,vUv+fr).r,texture2D(uS,vUv).g,texture2D(uS,vUv-fr).b);\n  float edge=smoothstep(.12,.5,r2)*.9*uEdges;\n  if(edge>0.){vec2 o=uPx*edge;c=.4*c+.15*(texture2D(uS,vUv+o).rgb+texture2D(uS,vUv-o).rgb+texture2D(uS,vUv+vec2(o.x,-o.y)).rgb+texture2D(uS,vUv+vec2(-o.x,o.y)).rgb);}\n  float mv=length(m.xy/uPx);float k=max(d.a,smoothstep(1.,2.6,mv));\n  // Beside an edge the half-size pictures do not serve: they step two pixels at a time, and the near thing's light runs out into them. n is\n  // the share of near things round this pixel; the far side's blur and air come from a little way off the edge.\n  ivec2 ip=ivec2(gl_FragCoord.xy);float zn=m.z,zf=m.z,n=0.;vec2 un=vUv,uf=vUv,vn=m.xy,away=vec2(0.);\n  for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 to=vec2(cos(a),sin(a)),uv=vUv+to*uPx*3.;vec4 a4=texture2D(uM,uv);away-=to/a4.z;if(a4.z<zn){zn=a4.z;un=uv;vn=a4.xy;}if(a4.z>zf){zf=a4.z;uf=uv;}}\n  bool rim=zn<zf*.8;ivec2 end=textureSize(uS,0)-1;\n  if(rim){float mid=sqrt(zn*zf);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)n+=step(texelFetch(uS,clamp(ip+ivec2(i,j),ivec2(0),end),0).a,mid);\n    q=mix(texture2D(uQ,uf),texture2D(uQ,un),smoothstep(2.,7.,n));\n    // Only what is in focus has a sharp edge to keep, and only while it stands still: one that moves (go) blurs with its inside. Its motion is\n    // SPILL's, since a read of MOVE this near its edge is part the far side's; that read only says whether the near thing here is the one moving.\n    if(abs(uDof.x*(1.-uDof.y/max(zn,1e-3)))<.75*uPx.y){\n      vec4 f=texelFetch(uN,ivec2(vUv*vec2(textureSize(uN,0))),0);float len=length(f.yz/uPx);\n      float go=f.w>0.&&f.w<zn*1.05&&length(vn/uPx)>.1*len?smoothstep(1.,2.6,len):0.;\n      // The farthest point can lie along the edge, not away from it, where the depth behind it changes: the read there would hold the near thing's light.\n      // Not where a step off the edge meets something nearer: in a narrow gap that is the thing across it.\n      vec2 off=away*zn;off/=max(length(off),.2);if(dot((uf-vUv)/uPx,off)<1.){vec2 at=uf+2.1*off*uPx;if(texture2D(uM,at).z>=zf*.99)uf=at;}\n      vec4 b4=texture2D(uD,uf);k=mix(max(b4.a,k)*(1.-smoothstep(0.,3.,n)),max(k,go),go);d=mix(b4,d,go);\n    }else rim=false;}\n  vec3 b=rim?d.rgb:vec3(texture2D(uD,vUv+fr).r,d.g,texture2D(uD,vUv-fr).b);\n  c=mix(c,b,k);\n  // A lit lamp or a bright sky is not shaded by what is near it.\n  float lum=max(c.r,max(c.g,c.b));c*=mix(q.a,1.,smoothstep(.9,2.,lum));\n  c+=q.rgb+texture2D(uH,vUv).rgb*vec3(.075,.022,.007)*uHalation;\n  gl_FragColor=vec4(c,1.);}";
