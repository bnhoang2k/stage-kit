import type * as T from "three";
import type { LookUniforms } from "./look.js";
type V = [number, number, number];
/** The cloud comes over (0 clear, 1 all grey), and the rain a little after it. */
export declare const stormAt: (t: number) => number;
export declare const rainAt: (t: number) => number;
export declare const STORM: {
    /** The grey light: from high up, weak, no edge to its shadow. */
    readonly key: {
        readonly to: V;
        readonly color: 12175842;
        readonly i: 1.5;
    };
    readonly fill: 0.62;
    readonly haze: {
        readonly even: 0.021;
        readonly ground: 0.07;
        readonly fall: 1.1;
        readonly col: V;
        readonly sun: V;
    };
    readonly grade: {
        readonly pivot: 0.12;
        readonly contrast: 1.28;
        readonly sat: 1.1;
        readonly gain: 1.35;
    };
    readonly mute: [number, number];
    readonly cool: V;
    /** How many windows' lamps are up, and the street lamps' light. */
    readonly lit: 1;
    /** The share of the kit lane's baked light that is left. */
    readonly baked: 0.42;
    readonly street: V;
    readonly air: V;
    readonly lamps: 1.5;
    /** The rain: drops, strength, streak length (units), fall speed, brightness over the haze. */
    readonly rain: {
        readonly n: 3000;
        readonly alpha: 1;
        readonly len: 0.17;
        readonly speed: 4.6;
        readonly lift: 6;
    };
    /** What the wet mirrors: the sky low down and overhead. */
    readonly low: V;
    readonly high: V;
};
/** GLSL for look.ts realSurface. uLkWet: [how wet, the clock, -, -]. */
export declare const WET_DECL: string;
/** Before the lights: the film of water on what faces up; the stone under it darkens. */
export declare const WET_BEGIN = "\nfloat wtF=0.,wtUp=0.;vec3 wtN=vec3(0.,1.,0.);\nif(uLkOn>.5&&uLkWet.x>0.){vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);vec3 gn=normalize(cross(dFdx(vLkW),dFdy(vLkW)));if(dot(gn,cameraPosition-vLkW)<0.)gn=-gn;\n  wtUp=smoothstep(.3,.6,gn.y);float px=length(fwidth(vLkW));float sl=length(gn.xz);\n  material.diffuseColor*=mix(1.,.72,uLkWet.x);\n  if(wtUp>0.){vec2 g2=vec2(0.);float film;\n    if(sl>.2){\n      // A slope: it runs down in threads that wander, with small waves going down them.\n      vec2 dn=gn.xz/sl,ac=vec2(-dn.y,dn.x);float u=dot(vLkW.xz,ac),v=-vLkW.y/sl;\n      vec3 a=wtD(vec2(u*17.+1.2*wtD(vec2(u*5.,v*3.)).x,v*1.6-uLkWet.y*1.1));vec3 b=wtD(vec2(u*46.,v*17.-uLkWet.y*8.));\n      float fd=1.-smoothstep(.002,.013,px);float thr=smoothstep(.45,.8,a.x);\n      vec2 s=vec2(a.y*.07+b.y*.05*thr,b.z*.10*thr)*fd;g2=ac*s.x+dn*s.y;film=.55+.45*thr;\n    }else{\n      // Level ground: pools in the low places, a thin film between, rings on both.\n      float lo=wtD(vLkW.xz*1.7).x*.6+wtD(vLkW.xz*4.3+7.).x*.4;film=.4+.6*smoothstep(.4,.62,lo);float fd=1.-smoothstep(.002,.012,px);\n      g2=fd*(.10*wtRings(vLkW.xz,.07,2.2,0.)+.06*wtRings(vLkW.xz+3.,.04,3.1,9.)+.03*wtD(vLkW.xz*30.+uLkWet.y*2.).yz);\n    }\n    wtF=wtUp*film*uLkWet.x;wtN=normalize(mix(wn,gn,max((sl>.2?.78:.3+.5*film),.92*smoothstep(.003,.011,px)))+vec3(g2.x,0.,g2.y));\n    material.diffuseColor*=mix(1.,mix(.5,.3,step(vLkW.y,-8.)),wtF);material.roughness=mix(material.roughness,.22,wtF);}}\n";
/** After the lights: the sky and the lamps in the film. */
export declare const WET_END = "\nif(wtF>0.){vec3 V=normalize(cameraPosition-vLkW);vec3 R=reflect(-V,wtN);float nv=max(dot(wtN,V),0.);float F=.025+.975*pow(1.-nv,4.5)*mix(1.,.5,smoothstep(.2,.4,length(wtN.xz))*step(-7.,vLkW.y));\n  // Down in a street the walls hide the low sky.\n  float deepIn=1.-smoothstep(-8.6,-5.5,vLkW.y);float open=mix(1.,.6*smoothstep(.45,.95,abs(R.y)),deepIn*.93);\n  R.y=abs(R.y);vec3 c=wtSky(R)*open;\n  vec2 rh=normalize(R.xz+1e-5);\n  if(uLkLmC.x>0.){vec4 lm=texture2D(uLkLm,(vLkW.xz-uLkLmR.xy)*uLkLmR.zw);vec3 to=vec3(lm.x,uLkLmC.w+lmY(vLkW.xz+lm.xy)-vLkW.y,lm.y);float d2=dot(to,to);vec3 L=to/sqrt(d2+1e-4);\n    float ca=dot(rh,normalize(L.xz+1e-5));c+=uLkLmC.rgb*lm.z*(16.*exp(-(1.-ca)/.02-pow(R.y-L.y,2.)/.05)/(.5+d2)+.5*lm.w);}\n  for(int i=0;i<3;i++){vec3 d=uLkLamp[i].xyz-vLkW;float l=length(d);d/=l;c+=uLkLampC*uLkLampK*3.*exp(-(1.-dot(rh,normalize(d.xz+1e-5)))/.012-pow(R.y-d.y,2.)/.05)/(.3+l*l);}\n  reflectedLight.indirectSpecular+=c*F*wtF*1.6;}\n";
/**
 * GLSL for the lane's water (look.ts): what a ring tilted toward the bulbs shows of them. The mirror picture is smeared along the view, which
 * wipes so small a light out of a ring seen from above; so the reflected ray itself is followed up to each string.
 */
export declare const BULB_GLINT: string;
/** The drops where they strike: on the landing's slates, the setts and the gutter's water; and the water that falls from the landing's eave. */
export declare function stormDrops(THREE: typeof T, u: LookUniforms): {
    mesh: T.Mesh;
    at(camera: T.Camera, time: number, k: number): void;
};
export {};
