// `?look=real` only: what fills the old town's three surfaces (oldtown.ts). Each vertex says what it is (aP: its own seed, its part, its
// kind, one more number), where it is on its face (aF: along, up, and the face's size) and its colours (aC, aD, stored as square roots).
// Fine detail fades to its mean before a pixel spans it, so a far wall does not shimmer. Every number is by eye.
import type * as T from "three";
import { CODE_NOISE, WALL_SCANS } from "./coded.js";
import { PART, SLATE } from "./oldtown.js";
import { GROUND_MAP } from "./townplan.js";
import { SCANS, TOWN_UNITS_PER_METRE, type Pictures } from "./surfaces.js";

const VARY = "varying vec3 vOW;varying vec3 vON;varying vec4 vF;flat varying vec4 vP;varying vec3 vC;varying vec4 vD;";
const f = (v: number): string => v.toFixed(5);

/** The bump: the height's slope across the pixel tips the normal (coded.ts codeMaterial's, on this surface's own height). */
const BUMP = /* glsl */ `#include <normal_fragment_maps>
{vec3 sp=-vViewPosition;vec3 dx=dFdx(sp),dy=dFdy(sp);vec2 dh=clamp(vec2(dFdx(oh),dFdy(oh)),vec2(-.6*opx),vec2(.6*opx));
vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dh.x*r1+dh.y*r2);vec3 bn=abs(det)*normal-g;normal=dot(bn,bn)>0.?normalize(bn):normal;
normal=normalize(normal+(viewMatrix*vec4(oTilt,0.)).xyz);}`;

const HEAD = /* glsl */ `float sAO=1.;vec3 oC=vec3(1.);float oh=0.;float opx=1.;float oR=.9;vec3 oEm=vec3(0.);vec3 oTilt=vec3(0.);float oSpec=1.;float oDir=1.;uniform float uNight;uniform float uDamp;\n`;

// The walls and everything fixed to them.
const FABRIC = /* glsl */ `
uniform sampler2D uTBrick;uniform sampler2D uTAshlar;uniform sampler2D uTRubble;uniform sampler2D uTHarl;
// One wall's stuff at a point: its tone (1 its mean), its cavities and its height. k: brick, ashlar, rubble, limewash, render, boards.
vec3 stuff(float k,vec2 w,vec2 wx,vec2 wy,vec2 off,out vec3 tint){vec2 gx=wx,gy=wy;tint=vec3(1.);
  if(k<.5){vec2 q=scanUV(w,${f(SCANS.brick.metres * TOWN_UNITS_PER_METRE)},off,gx,gy);float z=scanGraze(gx,gy);vec3 c=mix(textureGrad(uTBrick,q,gx,gy).rgb,vec3(.3436,.2687,.183),z);
    float l=dot(c,vec3(.2126,.7152,.0722));float cm=max(c.r,max(c.g,c.b)),grey=1.-smoothstep(.42,.6,(cm-min(c.r,min(c.g,c.b)))/(cm+1e-4));
    // The mortar keeps its own lime, whatever the brick.
    tint=mix(vec3(1.),vec3(.9,1.15,1.4),grey*.8);return vec3(l/${f(SCANS.brick.meanL)},1.,l*1.5);}
  if(k<1.5){vec2 q=scanUV(w,${f(SCANS.ashlar.metres * TOWN_UNITS_PER_METRE)},off,gx,gy);float z=scanGraze(gx,gy);vec4 d=mix(textureGrad(uTAshlar,q,gx,gy),vec4(${f(SCANS.ashlar.meanL)},.862,.664,.502),z);
    float s=(d.a-.502)*2.;tint=mix(vec3(1.),mix(vec3(.8,.82,.86),vec3(1.2,1.12,.98),fract(s*3.7+off.x*5.)),step(.05,s)*(1.-z)*(1.-smoothstep(.04,.12,length(gx))));return vec3(1.+1.3*(d.r/${f(SCANS.ashlar.meanL)}-1.),d.g,d.b);}
  if(k<2.5){vec2 q=scanUV(w,${f(SCANS.rubble.metres * TOWN_UNITS_PER_METRE)},off,gx,gy);float z=scanGraze(gx,gy);vec3 d=mix(textureGrad(uTRubble,q,gx,gy).rgb,vec3(${f(SCANS.rubble.meanL)},.883,.671),z);return vec3(d.r/${f(SCANS.rubble.meanL)},d.g,d.b);}
  if(k<4.5){vec2 q=scanUV(w,${f(SCANS.harl.metres * TOWN_UNITS_PER_METRE)},off,gx,gy);float z=scanGraze(gx,gy);vec3 d=mix(textureGrad(uTHarl,q,gx,gy).rgb,vec3(${f(SCANS.harl.meanL)},.827,.513),z);
    float a=k<3.5?.8:.35;return vec3(mix(1.,d.r/${f(SCANS.harl.meanL)},a),mix(1.,d.g,a),d.b*a);}
  // Tarred or painted boards, lapped.
  float y=w.y/.036,b=fract(y),n=h1(vec3(floor(y),floor(w.x/.7+h1(vec3(floor(y),1.,2.))*3.),off.x*9.));float px=length(wy)/.036;
  return vec3(mix(.8,1.15,n)*mix(1.,.5+.5*smoothstep(0.,.14+px,b),1.-smoothstep(.3,.8,px)),1.,1.-b);}
void fabric(){
  float part=vP.y,seed=vP.x;vec3 p=vOW,n=normalize(vON);float px=opx;vec3 c=vC*vC;
  vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));vec2 w=vec2(dot(p,t),p.y),wx=vec2(dot(dFdx(p),t),dFdx(p.y)),wy=vec2(dot(dFdy(p),t),dFdy(p.y));
  float big=fbm(p*1.7+seed*31.),mid=ns(p*7.3+seed*17.),fine=ns(p*41.)*(1.-smoothstep(.006,.02,px));
  if(part<.5||abs(part-${f(PART.reveal)})<.5||abs(part-${f(PART.stack)})<.5){
    float kind=mod(vP.z,8.),flag=floor(vP.z/8.);bool rev=part>7.5,stk=part>2.5&&part<3.5;
    vec2 off=vec2(h1(vec3(seed*91.,1.,2.)),h1(vec3(seed*57.,3.,4.)));
    vec3 tn;vec3 s=stuff(kind,w,wx,wy,off,tn);float hs=vF.y,H=vF.w;
    // The ground floor painted another colour, up to its band.
    if(vP.w>0.&&part<.5&&flag<1.5){float e=smoothstep(-.003-px,.003+px,vP.w-hs);c=mix(c,vD.rgb*vD.rgb,e);}
    // Lime and paint fade and go blotchy, and where they have failed the wall under them shows, brick or rubble, with a broken edge.
    if((kind>2.5&&kind<4.5||kind<.5&&c.g>c.r*.75)&&!stk){
      // It goes first where water sits: low on the wall and under the eaves; one house in two keeps its coat whole.
      float ed=.5*ns(vec3(w*vec2(3.1,2.3),seed*53.))+.28*ns(vec3(w*vec2(9.,7.),seed*13.))+.14*ns(vec3(w*27.,4.))+.08*ns(vec3(w*71.,2.));
      float low=1.-smoothstep(.05,.5,hs),bad=step(.5,h1(vec3(seed*77.,5.,1.))),fail=bad*smoothstep(-.006,.012,ed-.72+.26*low+.1*smoothstep(.2,.0,abs(vF.w-hs))*step(hs,vF.w));
      c*=mix(.84,1.1,big*1.1);c=mix(c,vec3(dot(c,vec3(.33)))*vec3(1.04,1.,.92),.3*smoothstep(.35,.7,mid));
      if(fail>0.&&!rev){vec3 t2;float k2=h1(vec3(seed*19.,2.,8.))<.55?0.:2.;vec3 s2=stuff(k2,w,wx,wy,off+.3,t2);vec3 under=(k2<.5?vec3(.27,.13,.085):vec3(.3,.25,.19))*t2*s2.x*s2.y;
        float rim=fail*(1.-fail)*4.;c=mix(c*s.x,mix(under,c*.7,.45),fail)*(1.-.22*rim);s=mix(vec3(1.,1.,.9),vec3(1.,s2.y,s2.z*.6),fail);tn=vec3(1.);}
      // Hairline cracks from the openings' corners down: a thin dark line where two noises cross.
      float cr=abs(ns(vec3(w*vec2(2.3,1.3)+3.,seed*11.))-.5)+.02*(ns(vec3(w*30.,1.))-.5);float cw=.0022*(1.+px*300.);
      c*=1.-.45*(1.-smoothstep(cw*.5,cw,cr))*(1.-smoothstep(.004,.012,px))*step(.5,h1(vec3(seed*29.,1.,1.)));}
    c*=s.x*tn*mix(1.,s.y,.8)*mix(.8,1.18,big)*mix(.92,1.08,mid);
    oh=s.z*(kind<.5?.0016:(kind<2.5?.0045:(kind<4.5?.0014:.0035)));oR=kind>3.5&&kind<4.5?.82:.93;
    if(part<.5){
      // Water. Under the eaves it is dry and pale, below that rain streaks down in runs; under each sill it hangs in tears.
      float run=ns(vec3(w.x*19.+seed*7.,w.y*.8,seed*3.)),run2=ns(vec3(w.x*53.,w.y*2.1,4.));float down=H-hs;
      if(flag<1.5&&down>0.){float str=smoothstep(.5,.8,run*.7+run2*.35)*smoothstep(.05,.3,down)*(1.-.6*smoothstep(.5,2.4,down));c*=1.-.34*str;c*=mix(.72,1.,smoothstep(0.,.1,down));sAO*=mix(.45,1.,smoothstep(-.02,.16,down));}
      else{float str=smoothstep(.45,.8,run*.6+run2*.4);c*=1.-.3*str;c*=mix(1.,.72,smoothstep(.35,.75,ns(vec3(w*vec2(1.7,.9),seed*5.))));}
      float sill=vD.a;if(sill>0.){float k=smoothstep(.0,1.,sill);c*=1.-.5*k*smoothstep(.36,.72,ns(vec3(w.x*70.,w.y*3.,seed))*.6+run2*.5);}
      // Soot in the shelter, washed off the weather side.
      c*=mix(vec3(1.),vec3(.62,.6,.58),smoothstep(.45,.8,big)*(kind<2.5?.7:.4));
      // The foot: damp to a ragged line, green under it, splashed by the street.
      float line=.13+.12*ns(vec3(w.x*3.1,seed*9.,1.))+.05*ns(vec3(w.x*15.,2.,seed));float wet=1.-smoothstep(line-.02,line+.012,hs);
      c*=mix(vec3(1.),vec3(.42,.46,.36),wet*.85);c*=1.-.35*(1.-smoothstep(0.,.05,hs));c=mix(c,c*vec3(.6,.85,.42),smoothstep(.5,.75,ns(p*13.))*(1.-smoothstep(.0,.5,hs)));
      // A corner sees less of the sky, and its arris is worn pale.
      float e=min(vF.x,vF.z-vF.x);c*=1.+.16*exp(-max(e,0.)/.012);
      sAO*=mix(.4,1.,smoothstep(0.,1.5,hs));
      if(flag>.5&&flag<1.5){
        // A side wall keeps the marks of what stood against it: an old roof's line in lead and tar, the plaster of a room, a flue's soot.
        float on=step(.35,h1(vec3(seed*61.,7.,3.)));float cx=vF.z*mix(.3,.7,h1(vec3(seed*23.,1.,9.))),top=H-mix(-.05,.5,h1(vec3(seed*37.,2.,2.)));
        float ln=top-abs(vF.x-cx)*mix(.6,1.1,h1(vec3(seed*41.,4.,4.)))-hs;float wob=.012*(ns(vec3(w*12.,3.))-.5);
        float under=smoothstep(-.004,.004,ln+wob);
        c=mix(c,c*mix(vec3(.66,.64,.62),vec3(1.16,1.08,.98),step(.5,h1(vec3(seed*43.,1.,1.)))),under*on*.8);
        c*=1.-.4*on*smoothstep(.3,.6,ns(p*9.))*(1.-smoothstep(.006,.016+px,abs(ln+wob)));
        float fl=abs(vF.x-vF.z*mix(.2,.8,h1(vec3(seed*71.,1.,6.)))-.05*sin(hs*3.+seed*9.));c*=1.-.45*exp(-fl*fl/.004)*step(.45,h1(vec3(seed*83.,2.,1.)))*smoothstep(-.3,.6,ns(p*5.)+hs*.2);}
    }else if(stk){float up=clamp(vF.y/max(vF.w,.01),0.,1.);c*=mix(1.,.34,smoothstep(.45,1.,up)*(.6+.6*mid));c=mix(c,c*vec3(1.35,1.3,1.2),.5*smoothstep(.6,.75,ns(vec3(w.x*9.,w.y*3.,seed*5.)))*(1.-up));
      // Lead at its foot.
    }else{c*=.62;sAO*=.5;oh*=.4;}
  }else if(part<1.5){
    // Dressed stone: its own grain, soot under the ledges, lichen on top.
    c*=mix(.72,1.2,h1(vec3(floor(vF.x*4.),floor(vF.y*3.),seed*9.)))*mix(.82,1.16,mid)*mix(.9,1.1,fine);c*=n.y<-.5?.5:1.;c*=mix(1.,.62,smoothstep(.4,.8,big));
    if(n.y>.5)c=mix(c,vec3(.33,.33,.2),.55*smoothstep(.45,.7,ns(p*33.)));oh=.0012*fine;oR=.88;
  }else if(part<2.5){
    // Painted wood: chalked, peeling at its foot. Kind 1 a shutter, its louvres and its rails.
    if(vP.z>.5){float y=fract(vF.y/.017),k=1.-smoothstep(.25,.6,px/.017);vec2 q=vec2(vF.x,vF.y);c*=mix(1.,.55+.6*y,k*.8);oh=.002*y*k;}
    c*=mix(.8,1.1,mid)*mix(.92,1.08,fine);float pe=smoothstep(.66,.7,ns(p*vec3(60.,24.,60.)+seed*5.)*.6+big*.5);c=mix(c,vec3(.2,.17,.14),pe*.8);oR=.62;c*=n.y<-.5?.45:1.;
  }else if(part<4.5){
    c*=mix(.62,1.15,mid)*mix(.85,1.1,fine);if(vP.z>.5){float up=vF.y/max(vF.w,.01);c*=mix(1.,.3,smoothstep(.55,1.,up));}else c=mix(c,vec3(.23,.25,.12),.7*smoothstep(.52,.72,ns(p*27.)));oh=.001*fine;oR=.85;
  }else if(part<5.5){c*=mix(.7,1.3,mid);c=mix(c,vec3(.17,.07,.03),.6*smoothstep(.6,.8,ns(p*vec3(23.,9.,23.))));oR=.5;if(vP.z>.5)oR=1.;
  }else if(part<6.5){c*=mix(.55,1.35,seed);oR=.75;c*=mix(1.,.5,uNight);oDir=mix(.6,.15,uNight);if(vP.z>.5){c*=mix(.6,1.3,ns(p*260.));oh=.0016*ns(p*420.)*(1.-smoothstep(.002,.006,px));oR=.95;}
  }else{c*=mix(.72,1.2,mid);c=mix(c,vec3(.5,.52,.5),.4*smoothstep(.5,.8,ns(vec3(w*vec2(26.,4.),2.))));oR=.55;}
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.35*uNight);
  float w0=uDamp*(part<.5?.5:1.);c*=(1.-.24*w0)*mix(1.,.62,uNight);oR=mix(oR,max(oR,.7),uNight);oR=mix(oR,oR*.72,w0);
  sAO=clamp(sAO,.12,1.);oSpec=sAO;
  // By the moon nothing level glints: a stack's cap and a coping are dark stone.
  c*=mix(1.,mix(1.,.4,smoothstep(.4,.8,n.y)),uNight);oDir=min(oDir,mix(1.,.3,uNight));oC=c;}
`;

// The roofs: slates in courses, clay pantiles, small plain tiles, lead; and the landing's own slates (kind 5), each its own piece.
const ROOF = /* glsl */ `
void roofs(){
  float seed=vP.x,k=vP.y;vec3 p=vOW,n=normalize(vON);float px=opx;vec3 c=vC*vC;float u=vF.x,v=vF.y;
  float big=fbm(p*1.3+seed*23.),mid=ns(p*6.1+seed*9.);bool edge=vP.w>.5&&vP.w<1.5;
  if(k>4.5){
    if(vP.w>1.5){c*=.5;oR=.95;sAO=.4;}
    else{float g=ns(p*vec3(150.,50.,150.)),g2=ns(p*420.)*(1.-smoothstep(.001,.003,px));
      // Split slate: fine grain down its face, each from its own bed of the quarry; damp and dry in broad patches.
      float damp=smoothstep(.25,.75,.65*fbm(p*vec3(.9,.9,1.3)+4.)+.35*ns(p*vec3(2.3,2.3,3.1)));
      c*=mix(.84,1.16,g)*mix(.94,1.06,g2)*mix(1.08,.8,damp);
      // What lies under the next one's edge stays dark; the tail is a shade paler where it has weathered.
      if(!edge){c*=mix(1.1,.9,smoothstep(.008,.02,v));c*=1.-.5*smoothstep(${f(SLATE.gauge)}*.78,${f(SLATE.gauge)},v);
        vec2 q=floor(p.xz*30.);float r=length(fract(p.xz*30.)-.3-.4*vec2(h1(vec3(q,1.)),h1(vec3(q,2.))));r+=.3*(ns(p*260.)-.5)+.2*(ns(p*90.)-.5);float li=step(.72,h1(vec3(q,3.)))*(1.-smoothstep(.06,.2,r))*(.4+.6*g);
        c=mix(c,mix(vec3(.3,.32,.27),vec3(.33,.27,.1),step(.7,h1(vec3(q,4.)))),li*.55*smoothstep(.42,.62,mid));
        // White runs under the lead, green where the water sits.
        c=mix(c,vec3(.17,.19,.19),.22*smoothstep(.62,.85,ns(vec3(p.z*31.,p.y*6.,2.)))*smoothstep(.4,.7,ns(p*1.7)));}
      else c*=1.25;
      c=mix(c,vec3(.075,.095,.035)*mix(.7,1.3,g2),.75*smoothstep(.56,.72,.55*ns(p*vec3(9.,7.,9.))+.3*ns(p*41.)+.25*smoothstep(.45,1.,vF.w)));
      oh=.0005*g+.0003*g2;oR=mix(.52,.36,damp)+.12*(seed-.5)+.08*(g-.5);oTilt=vec3(0.);}
  }else if(k>2.5){
    // Lead in bays with rolls between, streaked white.
    float b=fract(u/.13),j=1.-smoothstep(.0,.06+px*6.,min(b,1.-b));c*=mix(.75,1.15,mid)*(1.-.3*j);c=mix(c,vec3(.5,.52,.5),.35*smoothstep(.5,.8,ns(vec3(u*30.,v*5.,seed))));oh=.006*j;oR=.5;
  }else{
    float ex=k<.5?.05:(k<1.5?.066:.034),wd=k<.5?.062:(k<1.5?.05:.036);float row=floor(v/ex),fv=v/ex-row;
    float us=u/wd+(k>.5&&k<1.5?0.:.5*mod(row,2.)+.3*h1(vec3(row,seed*7.,1.)));float ci=floor(us),fu=us-ci;float id=h1(vec3(ci,row,seed*31.));
    float fr=1.-smoothstep(.25,.7,px/ex);
    // Each tile's own tone, and patches of newer or other ones where the roof has been mended.
    float pa=smoothstep(.62,.64,ns(vec3(floor(us*.25)*1.3+seed*9.,floor(row*.34)*1.7,seed*5.)));
    c=mix(c,c*mix(vec3(1.22,1.18,1.15),vec3(.74,.76,.8),step(.5,h1(vec3(seed*3.,2.,2.)))),pa*step(.3,h1(vec3(seed*13.,1.,4.))));
    c*=mix(1.,mix(.66,1.3,id),fr*.9);
    float slip=step(.985,h1(vec3(ci,row,seed*11.+2.)))*fr;c*=1.-.75*slip;
    float sh=smoothstep(0.,.13,fv);
    if(k>.5&&k<1.5){float s=.5+.5*cos(6.2832*fu);oh=(.012*s*s+.006*(1.-fv))*fr;c*=mix(1.,mix(.42,1.12,s),fr*.85)*mix(1.,.6+.4*sh,fr);}
    else{float jt=1.-smoothstep(.02,.05+px/wd,min(fu,1.-fu));oh=(.0052*(1.-fv)+.0035*(id-.5))*fr;c*=(1.-.5*jt*fr)*mix(1.,.5+.5*sh,fr);oTilt=fr*.05*vec3(h1(vec3(ci,row,3.))-.5,0.,h1(vec3(ci,row,4.))-.5);}
    // Moss along the eave and in the damp half, lichen over the rest, rain's streaks down from the ridge and the stacks.
    float eav=exp(-v/.16),mo=smoothstep(.55,.72,ns(p*vec3(15.,15.,15.))*.6+mid*.3+.3*eav+.24*big-.12*h1(vec3(seed*17.,1.,1.)));
    c=mix(c,vec3(.105,.12,.06)*mix(.7,1.3,ns(p*70.)),mo*.7);oh+=mo*.006*ns(p*90.)*fr;
    c=mix(c,vec3(.34,.34,.27),.4*smoothstep(.62,.8,ns(p*31.))*(1.-mo));
    c*=mix(vec3(1.),vec3(.58,.57,.55),.7*smoothstep(.5,.78,ns(vec3(u*7.,v*.9,seed*3.))));c*=mix(.7,1.22,big);
    oR=mix(k<.5?mix(.46,.68,id):.84,.95,mo);if(edge){c*=.45;oh=0.;}}
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.35*uNight);c*=1.-.3*uDamp;oR=mix(oR,oR*.78,uDamp);
  // Under the moon a roof is a dark mass with a dim sheen, whatever it is laid with: lead and wet slate do not glint.
  c*=mix(1.,mix(.3,.5,h1(vec3(seed*41.,3.,3.))),uNight);oR=mix(oR,max(oR,.82),uNight);oSpec*=mix(1.,.35,uNight);oDir=mix(1.,.22,uNight);oC=c;}
`;

// The panes. q: across and up the opening (0 to 1); its size in units is vF.zw. The sash is painted wood, its bars by the kind of window;
// behind the glass a room, dark or lit, and what hangs in the window.
const PANES = /* glsl */ `
uniform float uLitK;uniform float uLitMore;
float bar(float x,float w,float a){return 1.-smoothstep(w-a,w+a,abs(x));}
void panes(){
  vec2 q=vF.xy,sz=vF.zw;float seed=vP.x,k=vP.y,s2=vP.z,lit=vD.a*vD.a*uLitK;bool more=uLitMore>0.&&vD.a<.05&&k<5.5&&h1(vec3(seed*127.,s2*31.,5.))<uLitMore;if(more)lit=mix(.35,1.,s2)*uLitK;vec2 m=(q-.5)*sz;float a=opx*.7;
  vec3 paint=vC*vC,n=normalize(vON);vec3 V=normalize(cameraPosition-vOW);vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));vec3 vt=vec3(dot(V,t),V.y,max(dot(V,n),.12));
  vec3 lamp=more?mix(vec3(1.,.56,.2),vec3(1.,.72,.4),h1(vec3(seed*19.,2.,8.)))*.5:vD.rgb*vD.rgb;
  if(k>5.5&&k<6.5){
    // A door: planks or panels, a letter plate, a fanlight over some.
    vec3 c=paint*mix(.75,1.15,ns(vOW*vec3(50.,9.,50.)));float fan=step(.5,s2)*step(.84,q.y);
    if(seed<.4){float b=fract(m.x/.032);c*=1.-.55*bar(b-.5+.5*sign(.5-b),.05,a/.032);}
    else{vec2 g=vec2(abs(abs(m.x)-sz.x*.22),0.);float y=q.y/(s2>.5?.84:1.);float r=y<.42?abs(y-.23)-.15:abs(y-.7)-.2;float e=max(g.x-sz.x*.15,r*sz.y);c*=1.-.45*bar(e,.004,a);c*=e<0.?.86:1.;oh=-.003*smoothstep(.004,-.004,e);}
    c*=1.-.6*bar(abs(m.x)-sz.x*.5,.008,a);c*=mix(.55,1.,smoothstep(0.,.12,q.y));
    if(abs(m.x+sz.x*.3)<.006&&abs(q.y-.45)<.012)c=vec3(.42,.3,.12);
    oR=.5;if(fan>.5){c=vec3(.012);oR=.08;float g=bar(fract(m.x/.05)-.5,.06,a/.05);c=mix(c,paint,max(g,bar(m.y-sz.y*.34,.006,a)));oR=mix(oR,.5,g);}
    sAO=.55;oC=c;return;}
  if(k>8.5){
    // A clock's dial: hours marked, a little past twenty to six.
    vec2 d=(q-.5)*2.;float r=length(d),an=atan(d.x,d.y)/6.2832*12.;float mk=bar(fract(an+.5)-.5,.07,.03)*step(.7,r)*step(r,.9);
    vec2 h1d=vec2(sin(2.95),cos(2.95)),h2d=vec2(sin(4.4),cos(4.4));float ha=max(step(0.,dot(d,h1d))*step(dot(d,h1d),.5)*bar(d.x*h1d.y-d.y*h1d.x,.05,.03),step(0.,dot(d,h2d))*step(dot(d,h2d),.78)*bar(d.x*h2d.y-d.y*h2d.x,.035,.03));
    float ink=max(max(mk,ha),step(.95,r));oC=mix(paint,vec3(.02),ink);oEm=lamp*lit*(1.-ink)*1.6;oR=.6;sAO=.9;return;}
  if(k>6.5&&k<7.5){float d=length((q-vec2(.5,.35))*vec2(1.,.9));oC=mix(vec3(.012,.012,.014),vec3(.06,.055,.05),smoothstep(.3,.7,d)*(.5+.5*ns(vOW*40.)));oR=.95;sAO=.4;return;}
  // The frame and its bars.
  float fw=.011,fr=bar(abs(m.x)-sz.x*.5,fw,a);fr=max(fr,bar(abs(m.y)-sz.y*.5,fw*1.2,a));float b=.0032,up=0.;float open=step(.93,s2);
  if(k<.5){fr=max(fr,bar(m.x,b*1.3,a));fr=max(fr,bar(m.y,.0062,a));up=step(0.,m.y);}
  else if(k<1.5){fr=max(fr,bar(abs(m.x)-sz.x/6.,b,a));fr=max(fr,bar(m.y,.0062,a));fr=max(fr,bar(abs(m.y)-sz.y*.25,b,a));up=step(0.,m.y);}
  else if(k<2.5){fr=max(fr,bar(m.x,.008,a));fr=max(fr,bar(m.y-sz.y*.2,.007,a));fr=max(fr,bar(abs(m.x)-sz.x*.24,b*step(m.y,sz.y*.2)*step(.4,seed),a));fr=max(fr,bar(m.y+sz.y*.16,b,a));}
  else if(k<3.5){fr=max(fr,bar(abs(m.x)-sz.x/6.,.006,a));fr=max(fr,bar(m.y,b,a));fr=max(fr,bar(abs(abs(m.x)-sz.x/3.)-.0,b*.8,a));}
  else if(k<4.5){fr=max(fr,bar(m.y,.0068,a));up=step(0.,m.y);}
  else if(k<5.5){fr=max(fr,bar(m.x,.0085,a));fr=max(fr,bar(m.y-sz.y*.14,.0085,a));}
  else{fr=max(fr,bar(m.x,b,a));}
  // Seen from far off the bars are a share of grey, not a flicker.
  fr*=mix(1.,.8,smoothstep(.004,.012,opx));
  // The room, by the line of sight: what hangs just behind the glass, then the dark, or its lamp.
  vec2 r1=m-vt.xy/vt.z*.012,r2=m-vt.xy/vt.z*.12;float hx=r1.x/sz.x+.5,hy=r1.y/sz.y+.5;
  float hang=0.;vec3 cloth=vec3(.42,.4,.35);float sheer=0.;float cd=mix(.07,.36,h1(vec3(seed*91.,2.,1.)));
  float fold=.75+.25*sin(hx*sz.x*520.+4.*sin(hx*sz.x*130.))*(1.-smoothstep(.002,.006,opx));
  if(s2<.34){float g=seed*3.;g=fract(g*5.);cloth=g<.3?vec3(.36,.12,.09):(g<.55?vec3(.18,.24,.2):(g<.8?vec3(.5,.45,.34):vec3(.16,.2,.32)));
    float l=cd*(1.+.25*(1.-hy)),r=(h1(vec3(seed*37.,5.,1.))<.3?.03:cd*.9)*(1.+.25*(1.-hy));hang=max(1.-smoothstep(l-.012,l+.012,hx),smoothstep(1.-r-.012,1.-r+.012,hx));cloth*=fold;}
  else if(s2<.52){hang=smoothstep(-.006,.006,hy-mix(.15,.8,h1(vec3(seed*53.,1.,7.))));cloth=vec3(.55,.5,.4);}
  else if(s2<.74){sheer=.62*fold*smoothstep(1.02,.98,hy)*(h1(vec3(seed*17.,1.,1.))<.5?1.:step(hy,.55));cloth=vec3(.6,.6,.57);}
  else if(s2<.86){// A plant or a jug on the sill, black against the room.
    float x=(hx-mix(.25,.75,seed))*sz.x;float pot=step(abs(x),.018)*step(hy*sz.y,.034);float lf=step(length(vec2(x,hy*sz.y-.06)*vec2(1.,.8)),.034*(.7+.6*ns(vec3(r1*140.,seed*9.))));hang=max(pot,lf);cloth=mix(vec3(.03,.06,.02),vec3(.22,.1,.06),pot);}
  float wall=fbm(vec3(r2*6.,seed*9.));
  vec3 room=vec3(.02,.019,.017)*(.6+.9*wall)*(.7+.6*step(r2.y,0.));
  vec3 gl=mix(room,cloth*.3,max(hang,sheer*.55));
  vec3 em=vec3(0.);
  if(lit>0.){
    // Its lamp stands somewhere in the room: a pool of light on the wall behind, falling off; the cloth in front glows through.
    vec2 lp=vec2((h1(vec3(seed*61.,3.,3.))-.5)*.7,mix(-.05,.32,h1(vec3(seed*67.,1.,1.))))*sz;float d=length((r2-lp)/sz.y);
    float pool=.22+1.5*exp(-d*d*4.5);pool*=.75+.5*wall;float shade=step(length((r2-lp-vec2(0.,.01))*vec2(1.,1.3)),.026)*step(.5,h1(vec3(seed*7.,7.,1.)));
    vec3 inside=lamp*pool*(r2.y>sz.y*.3?1.25:1.)+lamp*shade*2.2;
    // What stands in the room: a dresser's edge, a picture.
    inside*=1.-.55*step(abs(r2.x-sz.x*(seed-.5)),.03)*step(r2.y,-.02);inside*=1.-.4*step(abs(abs(r2.x+.05)-.03),.0045)*step(abs(r2.y-.06),.04);
    em=mix(inside,inside*.12+lamp*(cloth/.5)*(.32+.5*exp(-d*d*2.)),hang);em=mix(em,lamp*(.4+.55*exp(-d*d*2.))*(.7+.4*fold),sheer);em*=lit*3.;}
  vec3 col=mix(gl,paint*mix(.6,1.05,ns(vOW*37.))*(.75+.35*up),fr);
  // The head's shadow on the sash, set back in the wall.
  float hd=smoothstep(0.,.05,(1.-q.y)*sz.y);col*=mix(.5,1.,hd);
  oEm=em*(1.-fr)+lamp*lit*.05*fr;oR=mix(.07,.55,fr);sAO=mix(.75,.5,fr);
  // Old glass is not flat: each pane lies its own way and its face ripples, so what it mirrors breaks up.
  vec2 pc=floor(q*vec2(3.,4.)+seed*7.);float gz=1.-fr;vec2 tl=.05*(vec2(h1(vec3(pc,seed*3.)),h1(vec3(pc,seed*5.)))-.5)+.022*(vec2(ns(vec3(m*34.,seed)),ns(vec3(m*34.+9.,seed)))-.5)*(1.-smoothstep(.004,.012,opx));
  oTilt=(t*tl.x+vec3(0,1,0)*tl.y)*gz;oSpec=mix(mix(1.,.35,max(hang,sheer)*.5),1.,fr)*mix(.55,1.,hd);
  if(k>7.5)oR=mix(.12,.5,fr);oC=col;}
`;

// The ground of the whole town: setts in the streets and round the houses' feet, grass and trodden earth in the gardens. What is where comes
// from the plan's picture from above (townplan.ts groundMap).
const GROUND = /* glsl */ `
uniform sampler2D uGMap;
void ground(){
  vec3 p=vOW;float px=opx;vec2 gu=(p.xz-vec2(${f(GROUND_MAP.x0)},${f(GROUND_MAP.z0)}))/vec2(${f(GROUND_MAP.x1 - GROUND_MAP.x0)},${f(GROUND_MAP.z1 - GROUND_MAP.z0)});
  vec4 g=gu.x>0.&&gu.x<1.&&gu.y>0.&&gu.y<1.?texture2D(uGMap,gu):vec4(0.);
  float big=fbm(vec3(p.xz*.7,3.)),mid=ns(vec3(p.xz*5.3,9.)),fine=ns(vec3(p.xz*47.,2.))*(1.-smoothstep(.006,.02,px));
  float paved=smoothstep(.38,.62,g.g+.3*(ns(vec3(p.xz*11.,4.))-.5)*step(.02,g.g)*step(g.g,.98));
  // The setts: courses that wander a little, each stone its own tone and crown; the joints are sand and moss.
  vec2 q=p.xz+.022*vec2(ns(vec3(p.xz*1.9,1.))-.5,ns(vec3(p.xz*1.9,7.))-.5);float row=floor(q.y/.027),fv=q.y/.027-row,uu=q.x/.041+.5*mod(row,2.)+.35*h1(vec3(row,3.,1.)),ci=floor(uu),fu=uu-ci;
  float id=h1(vec3(ci,row,5.)),e=min(min(fu,1.-fu)*.041,min(fv,1.-fv)*.027);float fr=1.-smoothstep(.3,1.,px/.027);float dome=smoothstep(.0008,.0075+px,e);
  vec3 st=mix(vec3(.105,.103,.1),vec3(.125,.108,.09),step(.6,h1(vec3(ci,row,9.))))*mix(1.,mix(.62,1.4,id),fr);
  st*=mix(.72,mix(.3,1.,dome),fr)*mix(.8,1.15,mid)*mix(.92,1.08,fine);
  st=mix(st,vec3(.05,.062,.03),.5*(1.-dome)*fr*smoothstep(.35,.65,mid)+.3*smoothstep(.62,.8,ns(vec3(p.xz*2.3,5.)))*(1.-.6*dome));
  // Rain lies unevenly: dry crowns, damp runs, and in the low places a film that takes the joints first and then the stones.
  float wet=uDamp*smoothstep(.2,.65,big+.25*(mid-.5));float low=smoothstep(.56,.74,.7*fbm(vec3(p.xz*1.25,8.))+.3*big+.12*(1.-dome)*fr);
  float pud=low*uDamp;st*=mix(1.,.62,wet)*mix(1.,.6,pud);float ro=mix(mix(.86,.46,wet),.12,pud);
  // The gardens: rough grass, thinner over earth that is walked on, beds here and there.
  float tuft=ns(vec3(p.xz*63.,1.))*(1.-smoothstep(.004,.014,px));float bare=smoothstep(.48,.62,.6*big+.4*mid);
  vec3 gr=mix(mix(vec3(.042,.062,.022),vec3(.085,.088,.036),mid),vec3(.085,.066,.045),bare*.8)*mix(.7,1.3,ns(vec3(p.xz*19.,6.)))*mix(.8,1.25,tuft);
  vec3 c=mix(gr,st,paved);oR=mix(.96,ro,paved);oh=mix(.004*tuft,.0042*dome*fr*(1.-.85*pud)+.0008*id*fr,paved);
  // At a wall's foot it is dark, dirty and sheltered.
  c*=1.-.45*g.r;sAO=1.-.6*g.r;oSpec=sAO;c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.3*uNight)*mix(1.,.5,uNight);oDir=mix(1.,.3,uNight);oC=c;}
`;

/** Compiles one of the town's surfaces over three.js's own lit material (so its lights, shadows, fog and the look's patch all hold). */
function townMaterial(THREE: typeof T, name: string, code: string, call: string, uniforms: Record<string, { value: unknown }>): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.name = name;
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aF;attribute vec4 aP;attribute vec4 aC;attribute vec4 aD;\n" + VARY)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOW=(modelMatrix*vec4(position,1.)).xyz;vON=normalize(mat3(modelMatrix)*normal);vF=aF;vP=aP;vC=aC.rgb;vD=aD;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + VARY + CODE_NOISE + HEAD + code)
      .replace("#include <color_fragment>", "#include <color_fragment>\nopx=max(length(fwidth(vOW)),1e-5);" + call + "();\ndiffuseColor.rgb=oC;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(oR,.05,1.);")
      .replace("#include <normal_fragment_maps>", BUMP)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=oEm;")
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=sAO;reflectedLight.indirectSpecular*=oSpec;reflectedLight.directSpecular*=oDir;");
  };
  m.customProgramCacheKey = () => "oldtown-" + name;
  return m;
}

/** How brightly the dawn town's windows are lit: 0, but in the storm (take.ts). */
export const DAWN_LIT = { value: 0 };
export type TownSkin = { ground: T.MeshStandardMaterial; fabric: T.MeshStandardMaterial; roof: T.MeshStandardMaterial; pane: T.MeshStandardMaterial };
/** The three surfaces for one hour of the town. The lit rooms are the night's; at dawn everyone is still asleep, or up without a lamp. */
export function townSkin(THREE: typeof T, pics: Pictures, dawn: boolean, map: Uint8Array<ArrayBuffer>): TownSkin {
  const from = new THREE.DataTexture(map, GROUND_MAP.w, GROUND_MAP.h, THREE.RGBAFormat);
  from.minFilter = from.magFilter = THREE.LinearFilter;
  from.needsUpdate = true;
  const base = { uNight: { value: dawn ? 0 : 1 }, uDamp: { value: dawn ? 0.7 : 0.45 } };
  const scan = (k: (typeof WALL_SCANS)[number]): { value: unknown } => ({ value: pics.scans[WALL_SCANS.indexOf(k)] });
  return {
    ground: townMaterial(THREE, "TownGround", GROUND, "ground", { ...base, uGMap: { value: from } }),
    fabric: townMaterial(THREE, "TownFabric", FABRIC, "fabric", { ...base, uTBrick: scan("brick"), uTAshlar: scan("ashlar"), uTRubble: scan("rubble"), uTHarl: scan("harl") }),
    roof: townMaterial(THREE, "TownRoof", ROOF, "roofs", base),
    pane: townMaterial(THREE, "TownPane", PANES, "panes", { ...base, uLitMore: { value: dawn ? 0.42 : 0.2 }, uLitK: dawn ? DAWN_LIT : { value: 1 } }),
  };
}
