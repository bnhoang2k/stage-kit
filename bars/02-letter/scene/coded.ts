// Surfaces made in code, for the places after the desk. Built in three.js code first.
// Lifted from a throwaway three.js code desk (it read as more real than a Blender desk). Each surface is worked out in world space, per pixel, from the
// point and the face's normal, so a model needs no texture coordinates. Fine detail fades to its average once a pixel covers it, so
// a far roof does not shimmer. Every number is by eye. Only surfaces.ts names these; a page asks it for a surface by name.
import type * as T from "three";
import { CROW, CROW_MARK, CROW_STONE, GROUND_GRID, GROUND_OPENINGS, LANDING, LANDING_AT, LANE_FEET_N, LANE_MID, SETT_LEVEL, STREET_LEVEL, TOWN_GRID, type Foot, type LaneFoot } from "./houses.js";
import { COPE_Y, END_Z, LANE_PLAN, LANE_X, MOUTH, OUTLET, PIPE_R, SEA_Y, STREET_Y, WATER_Y } from "./route.js";
import { BOAT_FOOT, BROOK, LEVEL_GLSL, SINK } from "./water.js";

/** A number for a shader, to five places. */
const f = (v: number): string => v.toFixed(5);

const NOISE = /* glsl */ `
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
// A line of width w (in cells) at each whole number, softened by the pixel's size aa (in cells): 1 on the line.
float joint(float f,float w,float aa){float d=min(f,1.-f);return 1.-smoothstep(w-aa,w+aa,d);}
// A scan's texture coordinate on a wall (surfaces.ts SCANS): w the face's own coordinates, tile the scan's size, off the house's own
// place on it. Each tile row slides along the wall by its own amount, so rows never stack alike; each tile's top and bottom lie in a bed
// joint, so no seam shows. Along a row about half the tiles are mirrored, so the row does not repeat at the tile's width either: a
// mirrored tile meets its neighbours edge to the same edge, so that seam is unbroken too. gx, gy: the coordinates' screen derivatives,
// turned to match (for textureGrad).
vec2 scanUV(vec2 w,float tile,vec2 off,inout vec2 gx,inout vec2 gy){
  vec2 q=w/tile+off;float r=floor(q.y);q.x+=h1(vec3(r,off*31.))*5.3;float c=floor(q.x);
  float m=h1(vec3(c*.37,r+.5,off.x*17.+3.))>.5?-1.:1.;q.x=m*(q.x-c);gx=vec2(m,1.)*gx/tile;gy=vec2(m,1.)*gy/tile;return q;}
// scanUV, also giving the tile's column c (the ashlar hashes its stones per tile).
vec2 scanUVc(vec2 w,float tile,vec2 off,inout vec2 gx,inout vec2 gy,out float c){
  vec2 q=w/tile+off;float r=floor(q.y);q.x+=h1(vec3(r,off*31.))*5.3;c=floor(q.x);
  float m=h1(vec3(c*.37,r+.5,off.x*17.+3.))>.5?-1.:1.;q.x=m*(q.x-c);gx=vec2(m,1.)*gx/tile;gy=vec2(m,1.)*gy/tile;return q;}
// How edge-on a wall is seen (0 to 1), from a pixel's footprint on the scan: its long axis over its short. The filter follows the
// footprint up to 2 to 1 (surfaces.ts SCAN_ANISO; 4 would cost more, for the same picture) and blurs a little past it; past 4 to 1, a wall seen almost edge-on packs its courses into lines a pixel apart,
// each its own tone, and the stone reads as wood grain. So from 4 to 1 on the scan fades to its mean (its tone, cavities and height),
// and by 10 to 1 the wall is its own colour and weathering only, as a wall far down a lane is to the eye. The means it fades to (each
// detail map's G and B, the brick's linear colour) are measured on the shipped files; the tone's is uScanL.
// Where it is 1 the scan is not read at all: each family branches round its fetch (the same picture, a fetch saved).
float scanGraze(vec2 gx,vec2 gy){float l=max(dot(gx,gx),dot(gy,gy));return smoothstep(4.,10.,l/max(abs(gx.x*gy.y-gx.y*gy.x),1e-12));}
// A town window's key: its house (ip, the house's origin) and its number in the house (s). A window and the sill under it share it.
float winKey(float s,vec3 ip){return h1(vec3(s*1.618,s*.37+2.1,5.3)+floor(ip*8.)*.731);}
// A lit room's light: 2400 K (6 in 10), 2900 K (3 in 10) or 4000 K, each at its own brightness.
vec3 winWarm(float k){float a=h1(vec3(k*91.7,3.1,7.7));vec3 c=a<.6?vec3(1.,.5,.2):(a<.9?vec3(1.,.64,.36):vec3(1.,.82,.66));return c*mix(.5,1.6,h1(vec3(k*53.1,9.2,1.3)));}
`;

// The landing house's frame (houses.ts LANDING): its half width, half depth and rise, its rake's cosine and sine, and its dressed stone.
const LANDING_RAKE = Math.atan2(LANDING.rise, LANDING.half);
// The tall land's crow steps (houses.ts CROW): their treads' half widths and heights, a cap's height, and the marks on the gable's wall
// (u) and on its caps and skewputts (v).
const CROW_GLSL = `const float CS1=${f(CROW.s1)},CS2=${f(CROW.s2)},CY1=${f(CROW.y1)},CY2=${f(CROW.y2)},CY3=${f(CROW.y3)},CCAP=${f(CROW.cap)},CE=${f(CROW.e)},CMARK=${f(2 * CROW_MARK + 0.5)},CSTONE=${f(CROW_STONE)};`;
const LANDING_GLSL = `const vec3 LAT=vec3(${LANDING_AT.map((v) => v.toFixed(4)).join(",")});const float LH=${LANDING.half.toFixed(4)},LD=${(LANDING.depth / 2).toFixed(4)},LR=${LANDING.rise.toFixed(4)},LRC=${Math.cos(LANDING_RAKE).toFixed(4)},LRS=${Math.sin(LANDING_RAKE).toFixed(4)};const vec3 LSTONE=vec3(.92,.63,.35);`;

const FOOT_GLSL = /* glsl */ `
// A wall's damp foot (rising damp and the street's splash-back), shared by the walls and the dressings on them (the lane's plinths), so
// the two meet without a seam. Its tide line stands about 0.8 to 1.2 m (0.16 to 0.24 units) over the street, half a metre over a
// lane plinth's top: it wanders along the wall, rises in narrow tongues here and there (a wetter patch, under a pipe's shoe) and is
// crisp, as a drying front is, so it is ragged down to a few centimetres (its finest wander fades once a pixel spans it). Under it the
// stone is darker and greener, darkest at the line itself (the front's water) and toward the street, mossed in patches; just over it a
// faint pale fringe of salts. w: along the face (world), hs: over the street, aa: a pixel's height there. Returns the multiplier of the
// colour; damp: 1 under the line.
// Noise along a line (s its seed): two hashes, not the eight of ns, since the line is worked out at every pixel low on a wall.
float n1(float x,float s){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(vec3(i,s,.7)),h1(vec3(i+1.,s,.7)),f);}
float tideLine(float w,float aa){float k=1.-smoothstep(.003,.008,aa);
  return .2+.075*(.65*n1(w*2.3,1.3)+.35*n1(w*5.1,5.7)-.5)+.03*(n1(w*13.,2.1)-.5)+.05*smoothstep(.74,.95,n1(w*8.3,4.7))
    +k*(.014*(n1(w*47.,6.1)-.5)+.006*(n1(w*140.,1.7)-.5));}
vec3 footDamp(float w,float hs,float aa,vec3 wp,out float damp){
  // The line stands at most 0.32 over the street, its salt fringe a few centimetres over that: higher up nothing is worked out.
  damp=0.;if(hs>.4)return vec3(1.);
  float ht=tideLine(w,aa),e=max(.004,aa);damp=1.-smoothstep(ht-e,ht+e*.5,hs);
  float deep=damp*(.78+.22*(1.-smoothstep(0.,ht,hs))),rim=damp*exp(-pow((ht-hs)/max(.012,2.*aa),2.));
  float moss=damp>0.?damp*smoothstep(.55,.82,ns(wp*vec3(9.,15.,9.)+3.3)):0.,salt=(1.-damp)*exp(-pow((hs-ht)/max(.014,2.*aa),2.));
  return mix(vec3(1.),vec3(.42,.5,.38),deep*.9)*(1.-.2*rim)*(1.+.14*salt)*mix(vec3(1.),vec3(.78,.94,.66),moss*.7);}
// A plinth's droved stone, as a multiplier of the dressings' colour: blocks about 1.2 m long (0.24 units), each its own tone, a fine
// joint between them; weathered in patches (old stains, pale crusts of lichen) big enough to read from down the lane; tooled in fine
// vertical lines that fade once a pixel spans them; the arris along its top worn paler. w: along the face, f: up the plinth (0 its
// foot, 1 its top), px: a pixel's size (world).
vec3 plinthStone(float w,float f,vec3 wp,float px){
  float u=w/.24,b=floor(u),k=1.-smoothstep(.004,.02,px);
  float tone=mix(.74,1.2,h1(vec3(b,3.7,floor(wp.x*.5)+floor(wp.z*.5)*3.+11.)));
  vec3 q=wp*vec3(3.6,7.,3.6)+b*3.1;float mot=mix(.62,1.25,smoothstep(.3,.68,.65*ns(q)+.35*ns(q*2.03+7.1)))*(.8+.4*ns(wp*vec3(16.,30.,16.)+b));
  float lich=smoothstep(.62,.78,ns(wp*vec3(9.,14.,9.)+b*1.7));
  float jt=joint(fract(u),.018,px/.24);
  float drove=k>0.?mix(1.,.9+.2*ns(vec3(w*260.,wp.y*10.,b)),k):1.;
  float arris=1.+.22*exp(-pow((1.-f)/.12,2.));
  return tone*mot*(1.-.5*jt)*drove*arris*mix(vec3(1.),vec3(1.25,1.22,1.08),lich*.6);}
`;

// A town window's opening seen from outside, shared by the window's pane (windowMaterial) and the windows the wall's shader draws below
// the geometric storeys (wall), so the two read alike. The sash sits back in the wall: the reveal (its jambs, head and sill board) is
// drawn by parallax from the line of sight, with no geometry. The reveal is the wall's stone in shade: its head darkest, the jamb that
// faces the light (ls: the light's side along the face) paler than the one turned from it, the sill board lit from the sky. Two-over-two
// sashes in a paint of the house's own (fp). A lit room (on) glows in one of three warmths at its own brightness, behind a curtain
// drawn part way from one side. An unlit window's glass (gl) is a mirror at a slant over the room behind it (winGlass): what it reflects
// (winRefl) and the room, its nets or blind (winRoom). occ: how much of the sky's light reaches the reveal and the sash (they see the
// street and the houses opposite, not the open sky); the glass's own light is all winGlass's.
// q: the point in the opening (0 to 1 along the face's tangent, 0 to 1 up); vt: the line of sight in the face's frame (along, up, out);
// D: the reveal's depth over the opening's width and height; nt: 1 at night (an unlit room is dark then); c: what the glass looks out on.
const WIN_GLSL = /* glsl */ `
struct Win{vec3 col;float r;vec3 glow;float occ;vec2 tilt;float rev;float gl;};
// What the glass looks out on: wt, n the face's tangent and normal (world); dTop its depth under its house's top; hs its height over the
// street it looks down to; Dw how far off the facade opposite stands; S the house's scale; al the point's place along the face (world);
// wpx the window's width in pixels; de the eye's distance. wSky: the sky's radiance along a world direction; wIrr: the radiance of a white
// matte face turned to n (the environment's and the hemisphere light's); wFog: the scene's fog over the point (0 to 1). All three read
// three.js's lights, environment and fog, so they are defined after them (WIN_LIGHTS).
struct WC{vec3 wt;vec3 n;float dTop;float hs;float Dw;float S;float al;float wpx;float de;};
vec3 wSky(vec3 d);vec3 wIrr(vec3 n);float wFog();
float canyonAt(float dTop);
// A step from 0 to 1 at e, softened over w either side.
float wStep(float e,float w,float x){return smoothstep(e-w,e+w,x);}
// What the glass reflects, by analytic ray casts (parallax-corrected, as Lagarde and Zanuttini 2012, collapsed to two planes): the
// facade opposite (a plane Dw out, its own house-by-house roofline, its stone's mean lit as a wall facing back, and its own window
// grid: each window dark glass in a pale margin, with its sash's bars), the street under it, or over its roofline the sky. kd: 1 close
// up (windows drawn), 0 far off (the facade's mean). E: the light on a matte face turned out of the glass's own wall. Every edge is
// softened over fp, a pixel's footprint where the ray meets the facade (the glass's pixel grown by the ray's run past it), so a
// reflected window or roofline never crawls.
vec3 winRefl(vec3 R,WC c,float kd,vec3 E){
  vec3 Rw=R.x*c.wt+vec3(0.,R.y,0.)+R.z*c.n;
  float tf=c.Dw/max(R.z,1e-3),ts=R.y<0.?c.hs/max(-R.y,1e-4):1e9;
  float fp=c.S*GW/max(c.wpx,1.)*(1.+tf/max(c.de,.1))+1e-4;
  float hu=(c.al+R.x*tf)/c.S+.37,hi=floor(hu);
  float hy=-c.dTop+R.y*tf-(h1(vec3(hi,3.3,c.Dw))-.5)*.5*c.S;
  // The street (dark setts and the walls' wet feet), seen where the ray comes down before it reaches the facade.
  vec3 street=vec3(.085,.085,.08)*E;
  vec3 sky=wSky(Rw);
  vec3 st=vec3(.36,.32,.27)*mix(.7,1.15,h1(vec3(hi,8.1,2.7)))*E*canyonAt(-hy);
  vec3 fm=st*.86;
  float kw=kd*smoothstep(.0,.6,1.-fp/(.25*c.S));
  if(kw>0.){
    float ty=floor(h1(vec3(hi,1.7,2.9))*4.99),sy=gStorey(ty),wh=gWinH(ty),ly=hy/c.S,k=floor((GT-ly)/sy+.5),dyw=ly-(GT-sy*k);
    float ci;float s=fract(hu)-.5;float cc=gCol(ty,true,s,ci);float f=fp/c.S;
    float ok=(ci>-.5&&k>-.5)?1.:0.;
    float inW=ok*(1.-wStep(GW*.5,f,abs(s-cc)))*(1.-wStep(wh*.5,f,abs(dyw)));
    float inM=ok*(1.-wStep(GW*.5+.024,f,abs(s-cc)))*(1.-wStep(wh*.5+.036,f,abs(dyw-.018)));
    // The window's sash bars, two over two (a bar about 3% of the window), drawn only while each bar is more than a pixel.
    float bar=(1.-wStep(GW*.035,f,abs(s-cc)))+(1.-wStep(wh*.04,f,abs(dyw)));
    bar=clamp(bar,0.,1.)*smoothstep(.5,1.5,GW*.07/f);
    vec3 glass=st*.18;
    vec3 win=mix(mix(st,st*1.22,inM),mix(glass,st*.8,bar),inW);
    fm=mix(fm,win,kw);}
  float roof=wStep(0.,fp,hy);
  vec3 o=mix(fm,sky,roof);
  return mix(o,street,wStep(0.,fp,tf-ts));}
// A room behind the glass (interior mapping, van Dongen 2008, cut down): the line of sight goes in through the pane to the room's back
// wall, its floor or ceiling, or one side wall, the daylight falling off with depth. Each window dresses its own way (key): a net
// curtain (white, cream, grey or yellowed; light or dense; plain folds, a lace hem, a cafe net on the lower sash, or a net looped up
// into tiers; hung to its own drop), a blind drawn part way down (plain or slatted, in one of four colours), heavy curtains drawn back
// to the sides, or a bare room. Ew: the daylight at the window. Hr: the window's height over its width. kd: 1 close up, 0 far off (the
// room's mean). wpx: the window's width in pixels, so a pattern finer than about two pixels fades to its mean.
vec3 winRoom(vec2 g,vec3 v,float Hr,float key,vec3 Ew,float kd,float wpx){
  float kc=h1(vec3(key*17.3,2.2,8.1));
  float wk=h1(vec3(key*3.1,5.5,9.7));
  vec3 wc=wk<.3?vec3(.55,.5,.42):(wk<.55?vec3(.42,.45,.4):(wk<.8?vec3(.47,.43,.45):vec3(.5,.47,.38)));
  // The dressing: 0 a net (4 in 10), 1 a blind (3 in 10), 2 curtains drawn back (2 in 10), 3 a bare room.
  float kind=kc<.4?0.:(kc<.7?1.:(kc<.9?2.:3.));
  float tn=h1(vec3(key*5.3,7.1,2.9)),pt=h1(vec3(key*8.9,1.3,6.1)),dn=h1(vec3(key*2.7,4.4,3.3)),dr=h1(vec3(key*6.6,2.8,5.2));
  vec3 nc=tn<.3?vec3(.68,.67,.64):(tn<.55?vec3(.66,.61,.5):(tn<.8?vec3(.5,.5,.49):vec3(.6,.53,.4)));
  float den=mix(.45,.9,dn);
  float pat=floor(pt*4.);
  vec3 bc=dn<.3?vec3(.6,.56,.46):(dn<.55?vec3(.55,.5,.38):(dn<.8?vec3(.16,.22,.17):vec3(.66,.65,.62)));
  float bl=mix(.15,.7,dr),slat=step(.6,tn);
  vec3 cc=pt<.25?vec3(.3,.08,.07):(pt<.5?vec3(.2,.22,.12):(pt<.75?vec3(.1,.13,.25):vec3(.5,.42,.3)));
  float cw0=mix(.1,.24,dn),cw1=mix(.1,.24,dr);
  // The room's mean (far off) and how much of the window each dressing covers.
  float rm=.065;
  float ncov=den*(pat>1.5&&pat<2.5?.5:mix(.55,1.,dr));
  float mean=kind<.5?mix(rm,.24*dot(nc,vec3(.333))/.6,ncov):(kind<1.5?mix(rm,.37*dot(bc,vec3(.333)),bl):(kind<2.5?mix(rm,.37*.6*dot(cc,vec3(.333)),cw0+cw1):rm*.5));
  vec3 o=Ew*mean*mix(vec3(1.),kind<.5?nc/max(dot(nc,vec3(.333)),.01):(kind<1.5?bc/max(dot(bc,vec3(.333)),.01):vec3(1.)),.5);
  if(kd<=0.)return o;
  vec3 d=-v;vec3 p0=vec3(g.x,g.y*Hr,0.);
  float Dr=mix(.8,1.6,h1(vec3(key*3.7,2.,5.))),xL=-mix(.3,1.,h1(vec3(key*5.9,4.,2.))),xR=1.+mix(.3,1.,h1(vec3(key*6.3,9.,3.))),yF=-.75,yC=Hr+.3;
  float tb=Dr/max(-d.z,1e-3),tx=d.x<0.?(p0.x-xL)/max(-d.x,1e-4):(xR-p0.x)/max(d.x,1e-4),ty=d.y<0.?(p0.y-yF)/max(-d.y,1e-4):(yC-p0.y)/max(d.y,1e-4);
  float t=min(tb,min(tx,ty));vec3 hp=p0+d*t;float z=-hp.z;
  vec3 alb=t==tb?wc:(t==tx?wc*.45:(d.y<0.?vec3(.21,.17,.13):vec3(.62,.6,.56)*.45));
  vec3 room=alb*Ew*exp(-z/.8)*.9;
  // How many pixels a cycle of a pattern f per window width spans, and its fade.
  #define WFADE(F) smoothstep(2.,4.,wpx/(F))
  if(kind<.5){
    // The net: its own folds, lit through from outside, thinner where the light shows through between folds.
    float fq=mix(5.,8.,pt*4.-pat);
    float fold=.86+.14*WFADE(fq)*sin(g.x*6.2832*fq+5.*ns(vec3(g.x*6.,g.y*2.,key*11.))+key*40.);
    float m=1.,hem;
    if(pat<.5){hem=1.-mix(.55,1.,dr);m=wStep(hem,.01,g.y);}
    else if(pat<1.5){
      // A lace hem: a scalloped edge and a band of open work over it.
      hem=1.-mix(.55,1.,dr)+.025*WFADE(12.)*abs(sin(g.x*3.1416*12.));m=wStep(hem,.01,g.y);
      float band=step(hem,g.y)*step(g.y,hem+.12);
      float lace=abs(fract(g.x*14.)-.5)+abs(fract((g.y-hem)*14.*Hr)-.5);
      fold*=1.-.35*band*WFADE(14.)*smoothstep(.25,.35,lace);}
    else if(pat<2.5){hem=mix(.42,.58,dr);m=1.-wStep(hem,.01,g.y);}
    else{
      // A net looped up into tiers: its lower edge in shallow swags, the fabric gathered and denser toward each loop.
      float sw=abs(sin(g.x*3.1416*mix(2.,3.,dr)));hem=1.-mix(.4,.7,dr)+.07*sw;m=wStep(hem,.01,g.y);
      fold*=mix(1.,1.12,smoothstep(.1,0.,g.y-hem));}
    vec3 net=nc*Ew*.37*fold;
    room=mix(room,net,m*den);}
  else if(kind<1.5){
    if(g.y>1.-bl){
      float sl=slat*WFADE(22.*Hr)*(1.-step(.5,fract(g.y*Hr*22.)));
      room=bc*Ew*.37*(.94-.12*sl);}}
  else if(kind<2.5){
    float cl=1.-wStep(cw0,.01,g.x),cr=wStep(1.-cw1,.01,g.x);
    float fold=.8+.2*WFADE(10.)*sin(g.x*6.2832*10.+key*13.);
    room=mix(room*.8,cc*Ew*.3*fold,max(cl,cr));}
  else room*=.5;
  #undef WFADE
  return mix(o,room,kd);}
// The glass (gl 1): a mirror at a slant (Schlick, F0 0.04) over the room behind it. Each pane lies a little tilted, and old glass
// waves, less as the glass is seen more edge-on (v.z), where a small tilt would throw the reflection a long way. Close up (kd) the room and the facade opposite are drawn; far off, or as the fog closes over a house, their means. At night
// (nt) an unlit room shows nothing and the glass keeps less of its reflection.
vec3 winGlass(vec2 g,vec3 vt,vec2 tilt,vec2 D,float key,float nt,WC c){
  float kd=smoothstep(4.,8.,c.wpx)*(1.-smoothstep(.2,.6,wFog()));
  vec2 wv=vec2(ns(vec3(g*vec2(3.,5.),key*9.)),ns(vec3(g*vec2(4.,3.),key*7.+3.)))-.5;
  vec3 v=normalize(vt);vec3 nf=normalize(vec3((.5*tilt+.008*wv)*kd*v.z,1.));vec3 R=reflect(-v,nf);
  float F=.04+.96*pow(1.-max(dot(nf,v),0.),5.);
  vec3 E=wIrr(c.n),Ew=E*canyonAt(c.dTop);
  vec3 rf=winRefl(R,c,kd,E)*F;
  vec3 inn=(1.-F)*.9*winRoom(g,v,D.x/D.y,key,Ew,kd,c.wpx)*(1.-nt);
  return (rf+inn)*(1.-.5*nt);}
Win winLook(vec2 q,vec3 vt,vec2 D,float key,float on,float fp,float ls,float nt,WC c){
  Win o;vec2 g=q-vt.xy/vt.z*D;
  float rev=0.,shade=1.;if(g.x<0.||g.x>1.){rev=1.;shade=(g.x<0.)==(ls>0.)?.62:.36;}if(g.y<0.){rev=1.;shade=.78;}if(g.y>1.){rev=1.;shade=.3;}
  vec3 paint=fp<.7?vec3(.8,.78,.72):(fp<.9?vec3(.05,.08,.06):vec3(.75,.68,.5));
  float fr=step(g.x,.065)+step(.935,g.x)+step(g.y,.05)+step(.95,g.y)+1.-step(.017,abs(g.x-.5))+1.-step(.02,abs(g.y-.5));float frame=clamp(fr,0.,1.)*(1.-rev);
  vec3 warm=winWarm(key);float cov=.6*h1(vec3(key*13.1,1.7,4.4));float cx=h1(vec3(key*7.3,5.1,2.2))>.5?g.x:1.-g.x;
  float curtain=step(cx,cov);vec3 room=warm*mix(1.,.72,g.y)*mix(1.,.38+.12*sin(g.x*70.),curtain);
  // A dark room at night (nt 1, on 0): its glass shows nothing of the room and less of the sky, its reveal goes deeper into shade.
  float dk=nt*(1.-on);
  // By day the reveal, a deep return of stone that sees little of the overcast sky, stays darker than the glass it frames, which now
  // reflects the street and the houses opposite: its faces differ less than under the night's moon (the dawn's light is the sky's, not
  // a key's), the brightest (the sill board) most darkened, the darkest (the head, the jamb turned from the light) least.
  o.col=rev>.5?vec3(.24,.23,.21)*(nt>.5?shade*(1.-.35*dk):mix(shade,.25,.6)*.75):mix(on>.5?vec3(0.):vec3(.012,.014,.016)*(1.-.7*dk),paint*.72,frame);
  o.r=rev>.5?.9:(frame>.5?.5:.04);o.occ=rev>.5?.35*(1.-.4*dk):(frame>.5?.6:.18*(1.-.75*dk));o.rev=rev;
  float pane=floor(clamp(g.x,0.,.999)*2.)+2.*floor(clamp(g.y,0.,.999)*2.);
  o.tilt=(1.-frame)*(1.-rev)*.03*vec2(h1(vec3(pane,key*7.,1.))-.5,h1(vec3(pane,key*7.,2.))-.5)*2.;
  o.glow=min((1.-frame)*(1.-rev)*on*room*1.5,vec3(2.4))+rev*on*warm*.12*shade;
  o.gl=(1.-frame)*(1.-rev)*(1.-on);
  if(o.gl>0.)o.glow+=o.gl*winGlass(g,vt,o.tilt,D,key,nt,c);
  return o;}
// The reveal's depth, local units (about 18 cm on a house 1.6 wide), over a town window's width and a tall window's height. A pane does not
// know its house's type, so the low-roomed types' shorter windows (houses.ts WIN_HS) take the same depth over their height: a reveal of
// 0.017 at the head, about 14 cm, as the shader's windows below them do, so the two agree at row four.
const vec2 WIN_D=vec2(${(0.022 / TOWN_GRID.w).toFixed(4)},${(0.022 / TOWN_GRID.h[0]).toFixed(4)});
// How much less sky reaches down a wall dTop under its house's top (the wall's CANYON): the pane's reveal and glass share it.
float canyonAt(float dTop){return mix(.6,1.,exp(-max(dTop,0.)/2.75));}
`;

// The town's window grid (houses.ts TOWN_GRID), for the wall's shader: each type's storey height, its columns on its long walls and
// on its gables (gCol: the column nearest s along the face, its number ci in the face, -1 for none), and what stands in each
// ground-floor bay (houses.ts groundBay).
const nearest = (cols: readonly number[]): string =>
  cols.length === 0 ? "ci=-1.;" : "c=" + f(cols[0]!) + ";ci=0.;" + cols.slice(1).map((v, i) => "if(abs(s-" + f(v) + ")<abs(s-c)){c=" + f(v) + ";ci=" + (i + 1) + ".;}").join("");
const GRID_GLSL = /* glsl */ `
const float GT=${f(TOWN_GRID.top)},GW=${f(TOWN_GRID.w)},GF=${f(TOWN_GRID.ground)},GG=${f(TOWN_GRID.gap)},GROWS=${f(TOWN_GRID.geoRows)},GSTREET=${f(STREET_LEVEL)},GSETT=${f(SETT_LEVEL)},GMID=${f(LANE_MID)};
float gStorey(float ty){${TOWN_GRID.storeys.map((v, t) => "if(ty<" + f(t + 0.5) + ")return " + f(v) + ";").join("")}return ${f(TOWN_GRID.storeys[4])};}
float gWinH(float ty){${TOWN_GRID.h.map((v, t) => "if(ty<" + f(t + 0.5) + ")return " + f(v) + ";").join("")}return ${f(TOWN_GRID.h[4])};}
float gCol(float ty,bool lw,float s,out float ci){float c=0.;ci=-1.;
${TOWN_GRID.long.map((l, t) => "if(abs(ty-" + f(t) + ")<.5){if(lw){" + nearest(l) + "}else{" + nearest(TOWN_GRID.gable[t] ?? []) + "}}").join("\n")}
return c;}
float gBay(float col,float row,float bay){if(bay<.5)return 0.;float k=mod(col*5.+row*7.+bay*3.,5.);return k<.5?1.:(k<1.5?3.:(k<2.5?2.:(k<3.5?4.:2.)));}
`;

// The glass's sky, light and fog (WIN_GLSL's wSky, wIrr and wFog), defined after three.js's lights, environment and fog, which they
// read (the shaders' clipping planes come after all three): the sky sharp along d (the environment at roughness 0); a white matte face
// turned to n (the environment at roughness 1, as three.js's own irradiance over pi, and the hemisphere light, its up taken as world
// y); and the fog's share over the point, as three.js's fog_fragment works it out.
export const WIN_LIGHTS = /* glsl */ `
vec3 wSky(vec3 d){
#ifdef ENVMAP_TYPE_CUBE_UV
return textureCubeUV(envMap,envMapRotation*d,0.).rgb*envMapIntensity;
#else
return vec3(0.);
#endif
}
vec3 wIrr(vec3 n){vec3 e=vec3(0.);
#ifdef ENVMAP_TYPE_CUBE_UV
e+=textureCubeUV(envMap,envMapRotation*n,1.).rgb*envMapIntensity;
#endif
#if NUM_HEMI_LIGHTS>0
e+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5*n.y+.5)*RECIPROCAL_PI;
#endif
return e;}
float wFog(){
#ifdef USE_FOG
#ifdef FOG_EXP2
return 1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
#else
return smoothstep(fogNear,fogFar,vFogDepth);
#endif
#else
return 0.;
#endif
}
`;

// Each returns colour, height (world units) and roughness. p: the point; n: the face's normal; id: the piece's origin; px: a pixel's size.
const KINDS: Record<string, string> = {
  // Slate courses run level, so they follow any roof's eaves. Each slate's lower edge stands proud of the one below.
  // The town's roofs (uS 1) each have their own slate: a family (blue, purple or green-grey), a tone per slope, patches of newer
  // slates, lichen low on the slope, moss along the eaves and streaks of run-off. Those survive distance; a far roof fades to its own
  // average, not to one grey, and its roughness rises (Toksvig) so a moonlit slope sheens broken instead of reading as snow. Past the
  // point where single slates show, the courses still do, as a band filtered to the pixel. Close up, slates differ in width, tone and
  // tail; a thin dark contact line lies under each tail and the side joints are thin. The cottage's slate (uS 0.09)
  // is drawn as it was.
  slate: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float H=.05,W=.07;vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));
  if(uS<.999){
  float y=p.y/H,row=floor(y),fy=fract(y),u=dot(p,t)/W+.5*mod(row,2.)+h1(vec3(row,id.xz))*7.;float col0=floor(u),fu=fract(u);
  float k=1.-smoothstep(.25,.7,px/H);
  float g=h1(vec3(row,col0,id.x));float s=fbm(p*vec3(60.,60.,60.));
  float edge=joint(fy,.02,px/H)*k,side=joint(fu,.03,px/W)*k;
  float tone=mix(.5,.42+.22*g+.2*(s-.5),k)-.5*edge-.4*side+.1*(fbm(id*3.+p*.6)-.5);
  col=mix(vec3(.06,.065,.08),vec3(.24,.25,.29),clamp(tone,0.,1.));
  h=k*(.0035*(1.-fy)*smoothstep(0.,max(3.*px/H,.14),fy)-.003*side+.0006*s);r=mix(.62,.5+.18*g,k)+.2*edge;return;}
  // An old roof's courses sag a little along it, so no course is ruled straight; each course has its own sag (the noise moves on up the
  // roof), so neighbouring courses do not wave together.
  float ut=dot(p,t);float y=p.y/H+.14*(ns(vec3(ut*1.4,p.y/H,id.x*3.1+id.z*3.7))-.5),row=floor(y),fy=fract(y);
  float u=ut/W+.5*mod(row,2.)+h1(vec3(row,id.xz))*7.;float c0=floor(u),fu=fract(u);
  float k=1.-smoothstep(.25,.7,px/H);
  // Which slate a point is on. Each side joint stands up to 0.3 of a width off its even place, so widths run 0.4 to 1.6 of W.
  float jl=.6*(h1(vec3(row,c0,id.x+1.))-.5),jr=.6*(h1(vec3(row,c0+1.,id.x+1.))-.5);float dl=fu-jl,dr=1.+jr-fu;
  float sl=dl<0.?c0-1.:(dr<0.?c0+1.:c0);float dj=min(abs(dl),abs(dr));
  // The roof's own look, which survives distance: one noise across the courses sets its mottle, its sheen and its roughness.
  float fam=h1(id*2.9+1.3);float mid=fbm(vec3(ut*2.,p.y*8.,id.z*3.));
  // Scaled by 1.42, so the 15 s frame (two thirds of it this roof) is not a quarter too dark.
  vec3 base=(fam<.55?vec3(.15,.165,.2):(fam<.8?vec3(.17,.145,.178):vec3(.145,.165,.148)))*1.42;
  base*=mix(.45,1.,h1(id*3.1+.2))*mix(.88,1.12,h1(id+floor(n*2.+.5)*3.1))*(.8+.4*mid);
  // Newer slates replace old ones in ragged clumps, slate by slate (close up) and as a soft clump (far off), never a block.
  vec2 pq=mix(vec2(u,y),vec2(sl+.5,row+.5),k);
  float patch_=smoothstep(.7,.74,ns(vec3(pq.x*.31,pq.y*.43,id.x+n.x*5.+n.z*3.)));base=mix(base,base*vec3(.92,.98,1.12),patch_);
  // Lichen in small crusts, many of them and soft, thicker low on the slope: fine noise, faded to its share once a pixel covers it.
  float cov=.25*h1(id*5.3+.4),lich=0.,moss=0.;
  if(cov>.002){float low=exp(-max(vLP.y,0.)*3.);float th=.68-cov*1.1*(.35+low);float kc=1.-smoothstep(.015,.05,px);
    float lv=.35*ns(p*2.2+id*7.)+.65*mix(.5,.6*ns(p*17.+id)+.4*ns(p*41.+id*3.),kc);lich=smoothstep(th-.1,th+.1,lv)*mix(.55,1.,kc);}
  base=mix(base,vec3(.27,.29,.22)*.6,lich*.35);
  float eav=p.y-vIP.y+.03*vIX.y;if(eav<.11)moss=smoothstep(.11,.02,eav)*smoothstep(.35,.6,ns(p*9.+id));base=mix(base,vec3(.05,.07,.03),moss*.75);
  base*=1.-.2*smoothstep(.6,.85,ns(vec3(ut*22.,p.y*1.2,id.z)));
  // Far off, the courses still show: the shadow under each tail, as a wave filtered to the pixel (it fades out before it can alias).
  float fr=clamp(fwidth(y),0.,1.);float rc=floor(y-.43);
  float band=(1.-k)*max(sin(3.14159*fr)/(3.14159*fr+1e-4),0.)*(.5+.5*cos(6.28318*(fy-.93)))*(.45+.7*h1(vec3(rc,id.xz)))*(.6+.8*ns(vec3(ut*7.,rc,id.x)));
  col=base*(1.-.32*band);h=0.;float g=.5;
  if(k>.01){
    // Close up: each slate's tail sits a little high or low, and under it lies a thin dark contact line, which ends at the tail's edge
    // over a pixel (a hard step there, or a bright band under a pixel wide, aliases into dots). The side joints are thin gaps. Each
    // slate lies a little twisted, so its sheen differs from its neighbours'.
    g=h1(vec3(row,sl,id.x));float s=ns(p*60.)*.6+ns(p*130.)*.4;float ri=ns(vec3(ut*90.,p.y*14.,sl));
    float fyj=fy-.12*h1(vec3(sl,row,id.z+2.));if(fyj<0.)fyj+=1.;
    float aa=px/H;float shade=smoothstep(.86-aa,1.-aa,fyj)*(1.-smoothstep(1.-aa,1.,fyj))*k;
    float side=(1.-smoothstep(.012-px/W,.012+px/W,dj))*k*(1.-.6*shade);
    vec3 hue=mix(vec3(1.),fam<.55?vec3(.97,.98,1.04):vec3(1.03,.98,1.02),h1(vec3(sl,row,id.x+9.)));
    col*=mix(vec3(1.),hue*(1.+.16*(g-.5)+.14*(s-.5)+.06*(ri-.5)),k)*(1.-.5*shade)*(1.-.4*side);
    // The twist runs across the slate itself, from its left joint to its right (-0.5 to 0.5): measured from the cell's even edge it
    // jumped where a slate crossed that edge, and the jump aliased into a dotted line.
    float jls=.6*(h1(vec3(row,sl,id.x+1.))-.5),jrs=.6*(h1(vec3(row,sl+1.,id.x+1.))-.5);float us=(u-sl-jls)/(1.+jrs-jls)-.5;
    h=k*(.0012*(1.-fyj)*smoothstep(0.,max(3.*aa,.12),fyj)+.0005*(h1(vec3(row,sl,id.z+7.))-.5)*us*smoothstep(0.,.1,dj)+.0003*s+.0002*ri);}
  // The courses' steps hide part of each slate's sheen at a glancing view; the sheen breaks up across the roof.
  float nv=clamp(dot(normalize(cameraPosition-vWP),n),0.,1.);
  sSpec=mix(.28,1.,smoothstep(.05,.7,nv))*(.6+.75*smoothstep(.25,.75,mid))*mix(.75,1.15,h1(id*4.4))*(1.-.45*lich)*(1.-.6*moss)*(1.-.5*band);
  float rr=mix(.5,.78,h1(id*7.7+.3))-.36*(mid-.5);r=mix(rr,rr+.12*(g-.5),k)+.2*lich+.2*moss;r=sqrt(r*r+.04*(1.-k));}`,
  // Walls, from scans (surfaces.ts SCANS): brick, coursed sandstone (ashlar), rubble or lime harl. The family goes by terrace run
  // (column and 3-row band, as houses.ts runOf works it out), so a run reads as one build; the tint and tone go by house. A scan gives
  // the stones, joints and cavities; the colour is worked out here, the scan's own brightness divided out (uScanL), so every family
  // keeps its colour at every distance: far off the scan's mip levels average it, with no switch of look. The cavities (ambient
  // occlusion) darken the colour itself, since the dawn's light is nearly all from the sky (brick's are in its picture). Brick keeps its scan's own colours (red
  // and dark headers, pale mortar); a yellow-stock run takes the brick scan's light and dark under a yellow tint. Weathering: run-off
  // streaks, grime under the eaves of a long wall (a gable has no eave over it), soot toward a stack's top and a wall's top.
  // CANYON: less sky reaches down the gaps between houses, and less under the eaves (indirect light only).
  wall: /* glsl */ `
uniform vec3 uFamT[4];uniform float uSpread;
// The ashlar's stones (surf): a stone's soot pick and its depth (sSoot.x, .y), how much of the stone still shows (.z: 0 far off, where
// the wall takes the soot's mean instead) and whether the point is ashlar at all (.w); how far the middle of the point's course lies
// above the point (sYo, world units; 0 once a course is under a pixel or two); and how sheltered the point is from the rain that
// washes soot off (sShB: the band under a sill, the string course or a skew, 0 to 1; townWin and the landing house).
vec4 sSoot=vec4(0.);float sYo=0.,sShB=0.;
${LANDING_GLSL}
${CROW_GLSL}
${FOOT_GLSL}
${GRID_GLSL}
${WIN_GLSL}
// The share of the pixel that is an unlit window's glass (townWin): its light is winGlass's, not the environment's.
float sGl=0.;
// A window's sill as the wall sees it (sill top ys, local units; tv the line of sight's rise over its depth): its top (1), its front (2)
// or its underside (3), by parallax, as a sill 0.02 tall standing 0.015 out of the wall would hide the wall behind it; else 0.
float sillAt(float dy,float tv){float d=.015;float yf=dy+d*tv;if(yf<=0.&&yf>=-.02)return 2.;if(tv>0.&&dy<=0.&&dy>=-d*tv)return 1.;if(tv<0.&&dy<=-.02&&dy>=-.02+d*tv)return 3.;return 0.;}
// The town's windows on a house body's wall (houses.ts TOWN_GRID; the body carries its type in vQ.x, 2 * (20 + type) + u). The top
// GROWS storeys are geometry (a pane and a sill): here they get only their dressed margins and the shadow under the sill. Every storey
// below them, down to the ground floor, is drawn here: its opening (winLook), its margin and lintel, and its sill. The ground floor: a
// door or a pend in its first bay, barred, blocked or plain windows in the others (gBay), a plinth at its foot and a string course
// over it (the lane's houses add the geometry of these: houses.ts laneFronts). dress: the dressed stone of the margins. Returns how
// much of the pixel is an opening (its height then flat), and the opening's sky light cut in occ. tear: how much water off the sill
// over the point (or off the string course) has stained it; cav: the sky light the wall keeps beside a margin.
float townWin(vec3 p,vec3 n,vec3 dress,float a,inout vec3 col,inout float r,out float occ,out float tear,out float cav){
  occ=1.;tear=0.;cav=1.;bool lw=abs(vLN.x)>.5;
  if(!lw&&abs(vLN.z)<.5)return 0.;
  float ty=floor((vQ.x-40.)*.5);vec3 lt=vec3(vLN.z,0.,-vLN.x);float s=dot(vLP,lt),y=vLP.y;
  float st=gStorey(ty),GH=gWinH(ty),yG=(GSTREET-vIP.y)/vIX.y,hg=y-yG;
  float ci;float c=gCol(ty,lw,s,ci);float dx=s-c;
  vec3 wt=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));vec3 vv=normalize(cameraPosition-vWP);
  vec3 vt=vec3(dot(vv,wt),vv.y,max(dot(vv,n),.08));float tv=vt.y/vt.z,ls=dot(sLD,wt);
  // What its windows' glass looks out on: down the lane (a lane front facing across it) the front opposite, the lane's width off, and
  // the street; elsewhere the house across the close and the ground.
  bool lane=vWP.z<-14.6&&vWP.z>-34.6&&abs(vWP.x-GMID)<1.95&&n.x*(GMID-vWP.x)>.5;
  WC wc=WC(wt,n,vIP.y-vWP.y,vWP.y-(lane?GSTREET:-8.95),lane?2.6:.8,vIX.y,dot(vWP,wt),GW/a,length(cameraPosition-vWP));
  vec3 vip=floor(vIP*8.);float fp=h1(vip*.37+4.1);float fi=lw?(vLN.x>0.?0.:1.):(vLN.z>0.?2.:3.);
  dress*=.94+.12*ns(p*70.);
  // Tears: rain off each sill runs down the wall under it, most from the sill's two ends (a streak a few centimetres wide), less and
  // broken into drips from its front; each sill its own, about a storey long, until the next window's margin takes it. Over the
  // ground floor the string course sheds its water in drips the same way. A streak narrower than a pixel spreads over it, fainter.
  if(ci>-.5){
    float aa=smoothstep(.003,.01,a),sw=sqrt(.0001+a*a);
    if(hg>GF){
      float kA=floor((GT-GH*.5-.026-y)/st),dd=GT-st*kA-GH*.5-.026-y;
      if(kA>-.5&&!(!lw&&abs(ty-2.)<.5&&kA<.5)&&!(kA>=GROWS&&GT-st*kA-GH*.5<yG+GF+GG)){
        float sk=h1(vec3(kA*1.7+fi,ci,vip.x*.13+vip.z*.29)),ax=abs(dx);
        float fall=exp(-dd/(st*(.4+.6*sk)))*smoothstep(0.,.006,dd);
        float ends=exp(-pow((ax-GW*.5-.008)/sw,2.))*.01/sw;
        float drip=mix(ns(vec3(dx*140.,y*2.5,sk*31.)),.5,aa);
        float wash=smoothstep(GW*.5+.012,GW*.5-.01,ax)*(.25+.75*smoothstep(.45,.75,drip));
        tear=clamp((ends*1.5+wash*.3)*fall*(.55+.45*sk),0.,1.);}
    }else{
      float dc=GF-.028-hg;float drip=mix(ns(vec3(s*90.,hg*3.,vip.x+fi)),.5,aa);
      tear=exp(-max(dc,0.)/.07)*(.04+.7*smoothstep(.55,.8,drip))*step(0.,dc);}
  }
  // On the ashlar (sSoot.w), the shelter its soot keeps to: the band about 0.6 m (0.12 units) under each sill, a little wider than the
  // window, and under the string course, where the rain that washes the rest of the wall clean does not reach. Read at the middle of
  // the point's course (sYo), so a band takes whole courses of stones and never cuts one through.
  if(sSoot.w>0.){
    float yc=y+sYo/vIX.y,hc=yc-yG,bw=.12/vIX.y;
    if(hc>GF){
      float kB=floor((GT-GH*.5-.026-yc)/st),db=GT-st*kB-GH*.5-.026-yc;
      if(ci>-.5&&kB>-.5&&!(!lw&&abs(ty-2.)<.5&&kB<.5)&&!(kB>=GROWS&&GT-st*kB-GH*.5<yG+GF+GG))
        sShB=max(sShB,(1.-smoothstep(GW*.5+.01,GW*.5+.07,abs(dx)))*(1.-smoothstep(bw*.8,bw*1.1,db)));
    }else{float dc=GF-.028-hc;if(dc>0.)sShB=max(sShB,1.-smoothstep(bw*.8,bw*1.1,dc));}
  }
  // Inside a box (half sizes hw, hh about its middle), softened over a pixel.
  #define INBOX(X,Y,HW,HH) (smoothstep(-a,a,(HW)-abs(X))*smoothstep(-a,a,(HH)-abs(Y)))
  float hole=0.;
  if(hg<GF){
    // The ground floor: what stands in this bay, its opening's size and foot, its margin.
    float kind=ci<-.5?4.:gBay(floor((vIP.x-.4)/2.3+6.),floor((-vIP.z-6.5)/2.5+.5),ci);
    // A door and a pend start from the street the front stands on (houses.ts streetUnder: the setts across the lane, dS under the
    // datum, else the pavement), a door on its step; their heads stay where the datum sets them.
    float dS=((vIP.x<GMID?GSETT:GSTREET)-GSTREET)/vIX.y;
    vec2 sz=kind<.5?vec2(${f(GROUND_OPENINGS.door[0])},${f(GROUND_OPENINGS.door[1])}-dS):(kind<1.5?vec2(${f(GROUND_OPENINGS.pend[0])},${f(GROUND_OPENINGS.pend[1])}-dS):vec2(GW,${f(GROUND_OPENINGS.window[1])}));
    float y0=kind<.5?dS+${f(GROUND_OPENINGS.step)}:(kind<1.5?dS:${f(GROUND_OPENINGS.plinth + GROUND_OPENINGS.sill)});float ym=y0+sz.y*.5,dy=hg-ym;
    float m=kind<1.5?${f(GROUND_OPENINGS.margin)}:.024,lh=.036;
    // A door's or a pend's bay breaks the plinth: its margin comes down to the street, a door's to its step (a stone on the pavement).
    bool way=ci>-.5&&kind<1.5&&abs(dx)<sz.x*.5+m;
    if(way&&kind<.5&&hg<y0&&abs(dx)<sz.x*.5+m+.01){float st=${f(GROUND_OPENINGS.step)};col=dress*.72*(1.-.35*joint(clamp((hg-dS)/st,0.,1.),.06,a/st));return 0.;}
    // Its plinth (droved stone in blocks, plinthStone, as the lane's plinths are) and the string course over it, with its shadow under it.
    if(!way&&hg<${f(GROUND_OPENINGS.plinth)}){col=dress*.74*plinthStone(dot(vWP,wt),clamp(hg/${f(GROUND_OPENINGS.plinth)},0.,1.),vWP,a*vIX.y);col*=1.-.4*joint(clamp(hg/.06,0.,1.),.03,a/.06);return 0.;}
    if(hg>GF-.028){col=dress*(1.-.35*smoothstep(GF-.028+a,GF-.028-a,hg+.003));return 0.;}
    col*=mix(.7,1.,smoothstep(0.,.05,GF-.028-hg));
    if(ci<-.5)return 0.;
    // The surround: jambs and a lintel of dressed stone, a fine joint round it; at a window, a sill.
    float inM=INBOX(dx,dy-lh*.5,sz.x*.5+m,sz.y*.5+lh*.5);
    if(inM>0.){float jt=max(joint(clamp((dy-sz.y*.5)/lh,0.,1.),.08,a/lh),1.-smoothstep(0.,a*1.5,abs(abs(dx)-sz.x*.5-m)));col=mix(col,dress*(1.-.45*jt),inM);}
    if(kind>1.5){float sk=sillAt(dy+sz.y*.5,tv);if(sk>.5&&abs(dx)<sz.x*.5+.015)col=dress*(sk<1.5?1.18:(sk<2.5?.82:.35));
      float u=-(dy+sz.y*.5+.02);if(u>0.&&u<.04&&abs(dx)<sz.x*.5+.015)col*=mix(.6,1.,u/.04);}
    float inO=INBOX(dx,dy,sz.x*.5,sz.y*.5);if(inO<=0.)return 0.;
    vec2 q=vec2(dx/sz.x+.5,dy/sz.y+.5);vec3 oc;
    if(kind>2.5&&kind<3.5){
      // Blocked: the opening filled with other stone, laid later, set back a little from the margin: shaded under the head and at the jambs.
      oc=col*vec3(1.05,1.02,.95)*(1.-.4*(1.-smoothstep(0.,.14,1.-q.y)))*(1.-.25*(1.-smoothstep(0.,.07,min(q.x,1.-q.x))));
      col=mix(col,oc,inO);return 0.;}
    if(kind<.5){
      // A door: its leaf set .03 back in its reveal (by parallax), four sunk panels in its stiles and rails (each panel's moulding
      // shaded at its head, lit at its foot, by the light's side at its sides), a brass letterbox on the middle rail and a knob over
      // it, painted charcoal, green, oxblood or blue; a fanlight of dark glass in three lights over the transom.
      vec2 D=vec2(.03/sz.x,.03/sz.y);vec2 g=q-vt.xy/vt.z*D;
      vec3 dp=fp<.25?vec3(.075,.075,.08):(fp<.55?vec3(.08,.15,.1):(fp<.8?vec3(.3,.08,.06):vec3(.07,.11,.22)));
      if(g.y>.87){float gb=joint(fract(g.x*3.),.05,.08);oc=mix(vec3(.012,.014,.016),dp,gb);r=mix(r,mix(.06,.4,gb),inO);occ=mix(1.,.3,inO);}
      else if(g.y>.84){oc=dp*.75;r=mix(r,.4,inO);occ=mix(1.,.5,inO);}
      else{
        float lx=g.x,ly=g.y/.84;vec2 e=vec2(.06,.03);
        float px0=lx<.5?.17:.55,px1=lx<.5?.45:.83,py0=ly<.475?.12:.55,py1=ly<.475?.4:.9;vec3 c=dp;
        if(lx>px0&&lx<px1&&ly>py0&&ly<py1){
          float sh=.85;if(py1-ly<e.y)sh=.4;else if(ly-py0<e.y)sh=1.8;else if(lx-px0<e.x)sh=ls>0.?1.4:.55;else if(px1-lx<e.x)sh=ls>0.?.55:1.4;c*=sh;}
        else if(ly<.04)c*=.6;
        if(abs(lx-.5)<.13&&abs(ly-.475)<.02)c=vec3(.5,.38,.16)*(ly>.475?1.1:.55);
        if(length(vec2((lx-.5)*sz.x,(ly-.65)*sz.y*.84))<.0055)c=vec3(.6,.46,.2);
        oc=c;r=mix(r,.38,inO);occ=mix(1.,.6,inO);}
      // The reveal, the dressed stone of the margin returned into the wall: its jambs by the light's side, its head in shadow, the
      // threshold at its foot.
      if(g.x<0.||g.x>1.||g.y>1.||g.y<0.){float shade=g.y>1.?.3:(g.y<0.?.8:((g.x<0.)==(ls>0.)?.7:.45));oc=dress*shade;r=mix(r,.9,inO);occ=mix(1.,.4,inO);}
      col=mix(col,oc,inO);return inO;}
    if(kind<1.5){
      // A pend: a passage through the house, PD deep, to the court behind. The line of sight in through the opening (moving -sl
      // along the face and up it for each unit of depth) meets a wall, the setts of its floor, its vault or the court first, and
      // the light falls off along it.
      const float PD=.8;vec2 sl=vt.xy/vt.z;float ox=dx,oy=hg-dS;
      float tx=sl.x>0.?(ox+sz.x*.5)/sl.x:(sz.x*.5-ox)/max(-sl.x,1e-4),tz=sl.y>0.?oy/sl.y:(sz.y-oy)/max(-sl.y,1e-4);
      float t=min(min(tx,tz),PD);vec2 hp=vec2(ox,oy)-sl*t;vec3 pc;
      if(t>=PD)pc=vec3(.05,.055,.07);
      else if(tz<tx){
        if(sl.y>0.){vec2 sq=vec2(hp.x/.03,t/.024);float jj=max(joint(fract(sq.x+.5*floor(sq.y)),.08,.15),joint(fract(sq.y),.08,.15));
          pc=vec3(.17,.165,.155)*(1.-.55*jj)*(.8+.4*h1(vec3(floor(sq.x+.5*floor(sq.y)),floor(sq.y),3.)));}
        else pc=vec3(.1,.095,.09);}
      else pc=vec3(.22,.21,.19)*((sl.x>0.)==(ls>0.)?1.:.65)*(1.-.3*joint(fract(hp.y/.035+.5*floor(t/.05)),.06,.15));
      oc=pc*exp(-t*3.5);r=mix(r,.9,inO);occ=mix(1.,mix(.15,.5,exp(-t*8.)),inO);
      col=mix(col,oc,inO);return inO;}
    // A window (a barred one's bars are the lane's geometry).
    float key=winKey(64.+fi*3.+ci,vIP);wc.wpx=sz.x/a;Win o=winLook(q,vt,vec2(.022/sz.x,.022/sz.y),key,step(1.-uLit,key),fp,ls,step(.001,uLit),wc);sGl=o.gl*inO;
    col=mix(col,o.col/(1.-.45*uWet),inO);r=mix(r,o.r,inO);occ=mix(1.,o.occ,inO);sEm+=o.glow*inO;return inO;}
  // The storeys over the ground floor.
  float k=floor((GT-y)/st+.5),yk=GT-st*k,dy=y-yk;
  bool geo=k<GROWS;
  if(ci<-.5||k<0.||(!lw&&abs(ty-2.)<.5&&k<.5)||(!geo&&yk-GH*.5<yG+GF+GG))return 0.;
  float m=.024,lh=.036;
  // Beside a margin and under its sill the wall sees a little less sky (the dressings stand proud of the rubble or harl round them).
  {float db=max(abs(dx)-GW*.5-m,max(dy-GH*.5-lh,-dy-GH*.5-.026));cav=1.-.3*exp(-max(db,0.)/.006)*step(0.,db);}
  float inM=INBOX(dx,dy-lh*.5+.003,GW*.5+m,GH*.5+lh*.5+.003);
  if(inM>0.){float jt=max(joint(clamp((dy-GH*.5)/lh,0.,1.),.08,a/lh),1.-smoothstep(0.,a*1.5,abs(abs(dx)-GW*.5-m)));col=mix(col,dress*(1.-.45*jt),inM);}
  float ys=-GH*.5-.006;
  if(abs(dx)<GW*.5+.015){
    // Under the sill, the wall sees less of the sky.
    float u=ys-.02-dy;if(u>0.&&u<.045)col*=mix(.6,1.,u/.045);
    if(!geo){float sk=sillAt(dy-ys,tv);if(sk>.5)col=dress*(sk<1.5?1.18:(sk<2.5?.82:.35));}}
  if(geo)return 0.;
  float inO=INBOX(dx,dy,GW*.5,GH*.5);if(inO<=0.)return 0.;
  float key=winKey(64.+k*12.+fi*3.+ci,vIP);
  Win o=winLook(vec2(dx/GW+.5,dy/GH+.5),vt,WIN_D,key,step(1.-uLit,key),fp,ls,step(.001,uLit),wc);sGl=o.gl*inO;
  col=mix(col,o.col/(1.-.45*uWet),inO);r=mix(r,o.r,inO);occ=mix(1.,o.occ,inO);sEm+=o.glow*inO;return inO;
}
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec3 run=vec3(floor((vIP.x-.4)/2.3+6.),floor(floor((-vIP.z-6.5)/2.5+.5)/3.),2.384);
  // The run's family, from its column and band by whole-number arithmetic (exact in any float, so a page script can work it out too
  // and check the shares): 6 in 20 brick, 6 ashlar, 3 rubble, 5 harl.
  float fk=mod(run.x*run.x*3.+run.y*run.y*5.+run.x*run.y*7.+run.x*11.+run.y*2.+15.,20.);
  float fam=fk<6.?0.:(fk<12.?1.:(fk<15.?2.:3.));
  // The landing house (the one house not instanced: its scale is 1) is coursed sandstone.
  if(vIX.y<1.01)fam=1.;
#ifdef BRICK
  fam=0.;
#endif
  vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));float u=dot(p,t);float dTop=vIP.y-p.y;
  // Only a wall with an eave above it (a long wall: its normal along the house's own x) is sheltered and stained under the eave. A gable
  // stands above the eaves (dTop below 0) and has none: it gets the wall's own weathering, never the eaves' band stretched over it.
  float eaveWall=step(.5,abs(vLN.x))*smoothstep(-.06,0.,dTop);
  // The face's own coordinates (along it, up it) and how far they move from pixel to pixel. The point is continuous round a box's
  // corner, so these derivatives stay small there (the coordinates' own would jump, and pick the smallest mip: a seam).
  vec2 w=vec2(u,p.y),wx=vec2(dot(dFdx(p),t),dFdx(p.y)),wy=vec2(dot(dFdy(p),t),dFdy(p.y));
  vec2 off=vec2(h1(id*4.7+.3),h1(id*6.1+.9));
  // A blocked window's infill (houses.ts BLOCK_MARK) is other stone, laid later: its own courses, a little fresher in tone.
  float blk=step(19.5,vQ.x)*step(vQ.x,21.5);off+=blk*vec2(.37,.53);float sTone=1.;
  float val=1.07*mix(1.-uSpread,1.+uSpread,h1(id*3.3));
  float tint=vIX.y<1.01?.2:h1(id*1.91+.7);
  vec3 alb=vec3(.5);float ao=1.,hgt=.5,amp=0.;r=.92;vec3 dress=vec3(.68,.62,.52);
  // A stone's own value (1 but on the ashlar) and whether it is a pale indent (0 but on the ashlar), for the soot's sheets.
  float sVal=1.,sPale=0.;
  // The course a point is in (for the soot's sheets): the ashlar's own courses, else rows about 0.37 m high.
  float sRow=p.y/.075;
  if(fam<.5){
#ifdef SCAN_BRICK
    vec2 gx=wx,gy=wy;vec2 q=scanUV(w,uScanT.x,off,gx,gy);float gz=scanGraze(gx,gy);vec3 c=vec3(.3436,.2687,.183);if(gz<1.)c=mix(textureGrad(uSBrick,q,gx,gy).rgb,c,gz);
    // Red (2 runs in 4), a darker brown-purple, or yellow stock (the scan's light and dark under a yellow tint).
    float bt=mod(run.x*5.+run.y*3.+run.x*run.y+1.,4.);
#ifdef BRICK
    bt=0.;
#endif
    vec3 bc=c/uScanL.x;float bl=dot(bc,vec3(.2126,.7152,.0722));
    alb=bt<1.5?bc*vec3(.7,.35,.21):(bt<2.5?bc*vec3(.35,.25,.23):bl*vec3(.65,.44,.21));
    // Close up (a brick course over a few pixels) the lime mortar keeps its own pale grey, not the bricks' tint: the scan's mortar is
    // its pale, grey part (saturation under about 0.5 in linear light, where the bricks run 0.6 to 0.9). Far off, where the mips blend mortar into brick, the run keeps its tinted average, as before.
    float cm=max(c.r,max(c.g,c.b)),mort=(1.-smoothstep(.42,.58,(cm-min(c.r,min(c.g,c.b)))/(cm+1e-4)))*smoothstep(.85,1.25,bl)*(1.-smoothstep(.006,.02,max(length(wx),length(wy))));
    alb=mix(alb,bl*vec3(.38,.34,.29),mort);
    // Its cavities are in its colour already; its light and dark stand in for height (mortar lies back).
    hgt=clamp(dot(bc,vec3(.2126,.7152,.0722))*.5,0.,1.);r=.9;amp=.0016;sTone=dot(bc,vec3(.2126,.7152,.0722));
#endif
  }else if(fam<1.5){
#ifdef SCAN_ASHLAR
    float tc;vec2 gx=wx,gy=wy;vec2 q=scanUVc(w,uScanT.y,off,gx,gy,tc);
    // The scan's courses share one mean tone (packed so: the scan's own light and dark courses stacked up a wall a tile, about a storey,
    // apart). Each tile row starts at its own bed joint (the tile turned round on itself, joint to joint), so the courses' heights do
    // not come in the same order every tile up the wall; the row's top and foot both lie in that joint's middle, so no seam shows. Each
    // course takes its own tone, by tile row, course and house, as quarried beds differ. Once a pixel spans a good part of a course
    // (kc 1) the course tone has faded to its mean and is not worked out (it would only alias, and the far town is most of the 6 s
    // frame). The turn is made at every distance: made only near, it would jump where kc reaches 1, a line drifting across the wall.
    float kc=smoothstep(.03,.07,max(length(gx),length(gy))),ct=1.;
    float rw=floor(q.y);q.y=rw+fract(fract(q.y)+scanEdge_ashlar(h1(vec3(rw,off*13.7+5.1))));
    if(kc<1.)ct=mix(mix(.9,1.1,h1(vec3(rw*7.+scanCourse_ashlar(fract(q.y)),off*23.1+1.7))),1.,kc);
    float gz=scanGraze(gx,gy);vec4 d4=vec4(uScanL.y,.862,.664,.50196);if(gz<1.)d4=mix(textureGrad(uSAshlar,q,gx,gy),d4,gz);vec3 d=d4.rgb;
    float cv=fract(q.y);sRow=rw*7.+scanCourse_ashlar(cv);sYo=(scanMid_ashlar(cv)-cv)*uScanT.y*(1.-kc);sSoot.w=1.;
    ct=mix(ct,1.,gz);
    vec3 c=tint<.45?vec3(1.,.66,.33):(tint<.8?vec3(.95,.74,.47):vec3(.98,.56,.38));
    alb=c*ct*max(1.+1.35*(d.r/uScanL.y-1.),.15);ao=d.g;hgt=d.b;amp=.004;
    if(uWet>0.)alb=mix(alb,dot(alb,vec3(.2126,.7152,.0722))*vec3(1.1,1.,.84),.08)*1.03;
    // Stones that differ. The scan's alpha is each stone's identity (its sidecar: 0 in the joints, .10 to .45 for a stone the tile's
    // edge cuts, .55 to 1 for the rest). A stone's value is a triangle wave of its identity plus a hash of its tile (row, column,
    // house), so a stone differs from tile to tile; an edge stone's two halves lie in two tiles, so it hashes the tile edge it
    // straddles (te) instead. The wave is continuous in the identity, so a filtered identity (a stone's edge, a mip) gives a value
    // between its neighbours', never a speck; three waves (value, pick, hue) cost no trigonometry. Each stone goes up to 18% either
    // side of the mean (eased, so more stones lie toward the ends of that range than in a flat spread: a wall of near-mean stones read
    // as one sheet still), with a buff-to-grey swing in hue (as much more saturated as greyer, so the mean holds); about 1 in 20 is a
    // pale indent (a newer stone, +24%) that takes no soot. At dawn the ashlar is a little greyer as a whole (the neutral dome lifted
    // its chroma) and 3% lighter, so the soot's mean leaves the 15 s wall in its band (L* 38 to 46), at every distance. Its soot is picked later (sSoot), where the shelter is known. Once a course is
    // about a pixel high (ks 1) the wall keeps its mean; the hard tail (pale, sooted) goes sooner (kt), while a course is still 2 or 3
    // pixels high: in a mip, where identities blend, a tail caught a pixel here and there and the wall went speckled.
    float fp=max(length(gx),length(gy)),ks=max(smoothstep(.04,.15,fp),gz);
    if(ks<1.){
      float sid=(d4.a-.50196)*2.00787,te=tc+step(.5,abs(q.x));
      float hh=mix(h1(vec3(rw*1.37+te*.73,off.x*41.3+off.y*29.1,3.7)),h1(vec3(rw*.71+tc*1.93,off.x*17.3+off.y*5.1,8.9)),smoothstep(.47,.53,sid));
      vec3 sw=abs(2.*fract(vec3(2.2,3.7,1.3)*sid+vec3(1.,1.7,2.3)*hh+vec3(0.,.31,.61))-1.);
      float kt=1.-smoothstep(.025,.06,fp),pale=(1.-smoothstep(.04,.06,sw.y))*kt;
      float fv=mix(.82+.36*sw.x*sw.x*(3.-2.*sw.x),1.24,pale)/1.012,gl=dot(alb,vec3(.2126,.7152,.0722));
      vec3 sa=mix(alb,gl*vec3(1.1,1.,.84),.6*(sw.z-.5)-.25*pale)*fv;
      alb=mix(sa,alb,ks);sVal=mix(fv,1.,ks);sPale=pale*(1.-ks);sSoot.xyz=vec3(sw.y,sw.z,kt*(1.-ks));}
    sTone=d.r/uScanL.y;dress=mix(dress,c*.74,.35)*mix(1.,sTone,.3);
#endif
  }else if(fam<2.5){
#ifdef SCAN_RUBBLE
    vec2 gx=wx,gy=wy;vec2 q=scanUV(w,uScanT.z,off,gx,gy);float gz=scanGraze(gx,gy);vec3 d=vec3(uScanL.z,.883,.671);if(gz<1.)d=mix(textureGrad(uSRubble,q,gx,gy).rgb,d,gz);
    vec3 c=tint<.6?vec3(.82,.58,.36):vec3(.7,.63,.53);
    alb=c*d.r/uScanL.z;ao=d.g;hgt=d.b;amp=.005;sTone=d.r/uScanL.z;
#endif
  }else{
#ifdef SCAN_HARL
    vec2 gx=wx,gy=wy;vec2 q=scanUV(w,uScanT.w,off,gx,gy);float gz=scanGraze(gx,gy);vec3 d=vec3(uScanL.w,.827,.513);if(gz<1.)d=mix(textureGrad(uSHarl,q,gx,gy).rgb,d,gz);
    vec3 c=tint<.35?vec3(.95,.86,.7):(tint<.6?vec3(.97,.68,.36):(tint<.8?vec3(.97,.66,.56):vec3(.92,.77,.6)));
    alb=c*d.r/uScanL.w;ao=d.g;hgt=d.b;amp=.0012;r=.95;
#endif
  }
  // The scene's own tint of the family (surfaces.ts: the night's moon is blue, so the night's walls carry a warmer albedo, or every
  // family would read one blue): 1 at dawn.
  col=alb*mix(1.,ao,.88)*val*uFamT[int(fam+.5)];
  // Close up, past the scan's own grain (about 2 mm a texel), the stone's or brick's surface: chips and stains about 3 cm across, pits
  // and fire specks of a few millimetres. Each octave fades to its mean before a pixel spans half its size, so none aliases.
  {float fw0=max(length(wx),length(wy)),k1=1.-smoothstep(.25,.5,fw0*150.),k2=1.-smoothstep(.25,.5,fw0*900.);
  if(k1>0.)col*=1.+(fam<.5?1.:.75)*(.3*k1*(ns(p*150.+id)-.5)+.45*k2*(ns(p*900.+3.1)-.5));}
#ifndef BRICK
  if(vIX.y<1.01){
    // The landing house (houses.ts LANDING; vLP its own frame). Its blocked windows: the infill lies back from the margin, shaded
    // under the head and a little at the jambs.
    if(blk>.5){float iu=fract(vQ.x),iv=vQ.y;col*=vec3(1.05,1.02,.95)*(1.-.4*(1.-smoothstep(0.,.14,1.-iv)))*(1.-.25*(1.-smoothstep(0.,.07,min(iu,1.-iu))));}
    else{
    bool gab=abs(vLN.z)>.5;float e=(gab?LH:LD)-abs(gab?vLP.x:vLP.z),aa=max(fwidth(vLP.y),1e-5);
    // Quoins: dressed stones at each corner, long and short in turn (a long stone on one face sits over a short one on the other),
    // up to the eaves. Each stone its own tone, with the scan's grain and cavities faint in it, a fine joint round it.
    if(vLP.y<.02&&e<.13){float qy=vLP.y/.085,qr=floor(qy);float qw=mod(qr+(gab?0.:1.),2.)<.5?.12:.07;
      float qa=1.-smoothstep(qw-aa,qw+aa,e);
      vec3 qc=LSTONE*mix(.88,1.08,h1(vec3(qr,gab?1.:2.,sign(gab?vLP.x:vLP.z))))*mix(1.,sTone,.45)*mix(1.,ao,.5)*val;
      float qj=max(joint(fract(qy),.035,aa/.085),1.-smoothstep(0.,2.*aa,abs(e-qw)))*qa;
      col=mix(col,qc*(1.-.45*qj),qa);amp*=1.-.6*qa;}
    if(gab){
      // Under the skews: water off the copes stains the gable in a band under each rake, and runs down it in streaks.
      float dr=LR*(1.-abs(vLP.x)/LH)-vLP.y;
      if(sSoot.w>0.)sShB=max(sShB,1.-smoothstep(.1,.14,dr-sYo));
      if(dr>-.01&&vLP.y>-.8){float st=exp(-max(dr,0.)/.08)*(.6+.4*ns(vec3(vLP.x*31.,vLP.y*2.,7.)))+exp(-max(dr,0.)/.35)*smoothstep(.5,.8,ns(vec3(vLP.x*19.,vLP.y*.6,3.)))*.8;
        col*=mix(vec3(1.),vec3(.3,.31,.27),clamp(st,0.,1.)*.8);}
      // Rust run down from each tie-plate.
      float tb=.02-vLP.y,tx=abs(abs(vLP.x)-1.55);
      if(tb>0.&&tb<.4)col=mix(col,col*vec3(.72,.48,.3),exp(-tb/.16)*exp(-tx*tx/.0004)*.7);
    }}
  }
#endif
  // A crow-stepped gable (houses.ts CROW, its wall marked CMARK). Each tread's cap stone overhangs the wall under it: a band of shade
  // under every cap, deepest on the riser, which also stands in the corner its own tread and the next step make and sees less sky. The
  // cap over a point is its tread's (on a riser, the next step's up); the +z gable's top step carries the stack and no cap.
  if(abs(vQ.x-CMARK)<.25){
    float rs=step(.5,abs(vLN.x)),ax=abs(vLP.x)-.004*rs,ty=ax>CS1?CY1:(ax>CS2?CY2:CY3),lo=ax>CS1?-1.:(ax>CS2?CY1:CY2);
    float d=max(ty-vLP.y,0.),aa=max(fwidth(vLP.y),1e-5),cap=ax<=CS2&&vLP.z>0.?0.:1.;
    col*=(1.-cap*(mix(.42,.45,rs)*exp(-d/max(.01,aa))+.3*rs*exp(-d/.045)))*(1.-.22*rs*exp(-max(vLP.y-lo,0.)/.03));}
  // The house's windows, its ground floor and its dressed stone (a house body only: the landing house and the stacks are not tagged).
  float hole=0.,wocc=1.,tear=0.,cav=1.;
  if(vQ.x>39.5){vec2 fl=vec2(dot(fwidth(vLP),abs(vec3(vLN.z,0.,vLN.x))),fwidth(vLP.y));hole=townWin(p,n,dress*val,max(max(fl.x,fl.y),1e-5),col,r,wocc,tear,cav);}
  // Run-off: streaks start where water leaves the wall (in patches, not in an even comb) and fade down it; under an eave a band of grime.
  // Each streak octave fades to its mean once a pixel spans its period, and is not worked out at all past that (it would only alias).
  float fw=max(length(wx),length(wy)),k9=smoothstep(.5,1.,fw*9.),k23=smoothstep(.5,1.,fw*23.);
  float wet_=ns(vec3(u*1.7,p.y*.5,id.x+4.));
  float streak=(k9<1.?mix(ns(vec3(u*9.+2.5*wet_,p.y*.8,id.z)),.5,k9):.5)*.65+(k23<1.?mix(ns(vec3(u*23.,p.y*2.6,id.z)),.5,k23):.5)*.35;
  float under=exp(-max(dTop,0.)*3.)*eaveWall;
  float grime=clamp(.12*smoothstep(.5,.85,streak)*smoothstep(.4,.7,wet_)+.5*under*smoothstep(.3,.7,streak),0.,1.);
  col=mix(col,col*mix(vec3(.45,.43,.4),vec3(.36,.38,.3),under),grime*(fam>2.5?.6:.35));
  // Soot toward a wall's top on brick and stone (coal smoke), stronger where the run-off wets the wall (wet_), never in clouds.
  if(fam<2.5&&dTop<1.2)col*=1.-.16*smoothstep(1.2,0.,max(dTop,0.))*(.6+.4*wet_);
  // Soot in sheets on the upper storeys of some fronts (about half the brick and stone): a sheet's top and foot follow the courses,
  // and inside it the darker stones (sTone) take more of it, so it reads stone by stone. Once a pixel spans a course, the sheet
  // follows the wall's height smoothly (stepped, it would alias).
  if(fam<2.5&&h1(id*7.3+2.1)<.55&&dTop>-.3&&dTop<3.4){
    float ks=smoothstep(.02,.05,fw),rw_=mix(floor(sRow),sRow,ks);
    float sh=smoothstep(.47,.64,ns(vec3(u*1.6+rw_*.37,rw_*.53,id.x*7.+id.z*3.)));
    col*=1.-.16*sh*smoothstep(3.4,.8,dTop)*clamp(.55+.9*(1.-sTone*sVal),0.,1.4)*(1.-sPale);}
  // Tears under the sills (townWin): dark, a little green; on the openings themselves nothing.
  tear*=1.-hole;col*=mix(vec3(1.),fam<.5?vec3(.6,.58,.56):vec3(.5,.52,.47),tear);
  // Near a house's corners (its vertical edges, the body's own half widths: the tall land's gables are 0.35) the rain wets the wall
  // more and less sky reaches it in the closes between houses: a little darker within about half a metre.
  float corner=0.;
  if(vQ.x>39.5){bool lw=abs(vLN.x)>.5;float hw=lw?.5:(abs(floor((vQ.x-40.)*.5)-2.)<.5?.35:.5);corner=exp(-max(hw-abs(lw?vLP.z:vLP.x),0.)/.05);}
#ifndef BRICK
  else if(vIX.y<1.01&&blk<.5)corner=exp(-max((abs(vLN.z)>.5?LH:LD)-abs(abs(vLN.z)>.5?vLP.x:vLP.z),0.)/.08);
#endif
  col*=1.-.12*corner;
  // The street a wall stands on: a lane front stands on the pavement or the setts (houses.ts streetUnder), every other house on the
  // ground; so does every face of a lane house (onLane), so its damp goes round its corners at one height. The wall's foot, under a
  // ragged tide line about a metre up, is darker and greener (footDamp; not in its openings); the street's dirt, splashed up and
  // washed down again in streaks, reaches about 3 m (0.6 units), flecked darkest in its bottom 30 cm.
  bool onLane=vWP.z<-14.6&&vWP.z>-34.6&&abs(vWP.x-GMID)<3.3,inLane=onLane&&abs(vWP.x-GMID)<1.95&&n.x*(GMID-vWP.x)>.5;
  float hs=vWP.y-(onLane?(vIP.x<GMID?GSETT:GSTREET):-8.95);
  float foot,gr=1.-smoothstep(.05,.6,hs),kst=smoothstep(.004,.012,px);
  col*=mix(vec3(1.),footDamp(inLane?dot(vWP,t):u,hs,max(fwidth(vWP.y),1e-5),vWP,foot),1.-hole)*(1.-.35*gr*(.6+.8*mix(ns(vec3(u*28.,hs*1.4,id.x+id.z*2.)),.5,kst)));
  col*=1.-.3*smoothstep(.62,.78,ns(p*90.))*(1.-smoothstep(.0,.06,hs))*(1.-smoothstep(.004,.012,px));
#ifndef BRICK
  // The landing house's plinth: a course of droved stone at its foot, darker, its top weathered paler, a fine joint over it.
  if(vIX.y<1.01&&hs<.1){float aa=max(fwidth(vWP.y),1e-5);col*=.76*(1.+.25*exp(-pow((.1-hs)/max(.006,aa),2.)))*(1.-.4*joint(clamp(hs/.1,0.,1.),.03,aa/.1));}
#endif
  // The ashlar's sooted stones (sSoot), where water and shelter put them. Rain washes an open wall's face clean, so there a stone is
  // sooted only rarely; soot stays where the rain does not reach: under the sills, the string course and the skews (sShB), in the top
  // courses under a wall's head or eave, and down the lane, where the sky the wall sees narrows (as CANYON's sky view). The corner term
  // above is not used: on some house types it spans a whole face, and on a tower's arris, which the rain washes most, it put a
  // stripe of sooted stones. The shelter S is read at the course's middle (sYo), so it is the same along a course; it
  // lowers the pick's threshold from about 1 stone in 70 on open wall to about 1 in 3 where it is full. A stone just over its
  // threshold takes a little soot, one well over it the most, 28 to 46% darker and a little greyer, brown-black as coal soot on
  // sandstone is (a neutral grey read blue beside the buff stone).
  if(sSoot.w>0.){
    float dTc=dTop-sYo,dl=max(dTc,0.),svf=1.-dl/sqrt(dl*dl+6.76);
    float S=max(sShB,step(.5,abs(vLN.x))*step(-.06,dTc)*(1.-smoothstep(.09,.14,dTc)));
    // Down the lane the sheltered run takes soot in patches a few metres across (a course's stones together), not evenly.
    float run=inLane?.5*smoothstep(.3,.8,1.-svf)*smoothstep(.4,.62,ns(vec3(u*1.5,(p.y+sYo)*2.,id.x*3.+id.z))):0.;S=max(S,run);
    // Far off (sSoot.z 0), where single stones no longer show, the wall takes the soot's mean for its shelter instead: the share of
    // stones over the threshold, smoothstep's mean over a flat pick, times the mean depth, so the wall's level holds with distance.
    float t0=mix(.965,.58,S),t1=mix(1.,.64,S),pk=smoothstep(t0,t1,sSoot.x)*(1.-sPale),pm=1.-.5*(t0+t1);
    float dk=mix(pm*.37,pk*mix(.28,.46,sSoot.y),sSoot.z)*(1.-hole),gk=mix(pm,pk,sSoot.z)*.35*(1.-hole);
    col=mix(col,dot(col,vec3(.2126,.7152,.0722))*vec3(1.05,.97,.84),gk)*(1.-dk);}
  h=amp*(hgt-.5)*(1.-hole);
  // Soot toward the top of a stack (a house's stacks carry their mark in vQ; the landing's brick chimney is all stack).
  float stk=step(15.5,vQ.x)*step(vQ.x,17.5);
#ifdef BRICK
  stk=1.;
#endif
  if(vLP.y>.3&&stk>.5)col*=1.-.55*smoothstep(.3,.75,vLP.y)*(.6+.4*ns(p*8.+id));
  // Lead flashing where a stack comes through the slates: an apron over the slates on the faces the roof meets level, and
  // stepped flashing up the faces it climbs, its top cut into the joints a course at a time. The roof's line under the stack is its house
  // type's (houses.ts STACKS and buildHouse; the type rides in the stack's u), or the landing house's for its brick chimney (vLP is the
  // world there). Weathered lead: a pale blue-grey with a white bloom, washed darker in streaks below its top.
  if(stk>.5){
    float ry=-1e3,ry2=-1e3,un=1.,ap=.024,st=.03;vec3 lt=vec3(vLN.z,0.,-vLN.x)*.01;
#ifdef BRICK
    un=1.7;ap=.045;st=.05;
    ry=LAT.y+LR*(1.-abs(vLP.x-LAT.x)/LH)+.058;ry2=LAT.y+LR*(1.-abs(vLP.x+lt.x-LAT.x)/LH)+.058;
#else
    float ty=floor((vQ.x-16.)*5.);vec3 q=vLP,q2=vLP+lt;
    if(ty<.5){ry=.42*(1.-abs(q.x)/.5)+.046;ry2=.42*(1.-abs(q2.x)/.5)+.046;}
    else if(ty<1.5){ry=.29*(1.-max(abs(q.x)/.5,(abs(q.z)-.16)/.34));ry2=.29*(1.-max(abs(q2.x)/.5,(abs(q2.z)-.16)/.34));}
    else if(ty>2.5&&ty<3.5){ry=.5*(1.-abs(q.x)/.5)+.049;ry2=.5*(1.-abs(q2.x)/.5)+.049;}
    else if(ty>3.5){ry=.15*(1.-abs(q.x)/.45)+.032;ry2=.15*(1.-abs(q2.x)/.45)+.032;}
#endif
    float climb=abs(ry2-ry)/.01,top=climb>.2?ceil((ry+.4*st)/st)*st+.2*st:ry+ap,aa=max(fwidth(vLP.y),1e-5);
    float ld=smoothstep(-aa,aa,top-vLP.y)*step(ry-.1*un,vLP.y);
    if(ld>0.){vec3 lead=vec3(.29,.31,.325)*(.85+.3*ns(p*40.+id))*mix(1.,1.25,smoothstep(.55,.8,ns(p*vec3(60.,8.,60.)+id)));
      col=mix(col,lead,ld);h=mix(h,.0006,ld);}
  }
#ifdef CANYON
  // Less sky reaches down the gaps between houses. Down the lane (its fronts, inLane) the sky a wall sees falls with the lane's own
  // section: the open sky over the houses opposite, a lane LW wide, shrinks as 1 - sin of its edge's elevation, and near the street
  // the wet street and the opposite wall's foot fill the rest of its view; together about 2:1 from the eaves to the pavement.
  float can=mix(.6,1.,exp(-max(dTop,0.)/2.75));
  if(inLane){const float LW=2.6;float dl=max(dTop,0.),svf=1.-dl/sqrt(dl*dl+LW*LW);can=mix(.72,1.,svf)*mix(.38,1.,smoothstep(0.,.75,hs));}
  float eave=abs(vLN.x)>.5&&dTop>0.?mix(.62,1.,smoothstep(0.,.11*vIX.y,dTop)):1.;
  sAO=can*eave*mix(1.,wocc,.6)*cav*(1.-.3*corner);
#endif
  sSpec*=wocc/mix(1.,wocc,.6);
  // Rain darkens a wall (a tenth, as wet sandstone does in the references) and never makes it shine: only its level faces (the tops
  // of a parapet or a stack) take the wet sheen.
  sWet=smoothstep(.6,.9,n.y);sWetD=.22;
}`,
  // Painted timber: window frames, fascias.
  paint: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*vec3(80.,8.,80.));vec3 c=mix(vec3(.86,.84,.78),vec3(.2,.27,.24),step(.6,h1(id*2.1)));
  col=c*(.9+.15*(d-.5));h=.0004*d;r=.45+.2*d;}`,
  // Setts: stone blocks in courses across the lane (along x), each domed a little, worn smooth.
  cobble: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float W=.075,H=.05;float y=p.z/H,row=floor(y),fy=fract(y),u=p.x/W+.5*mod(row,2.)+h1(vec3(row,4.,1.))*.3;float fu=fract(u);
  float k=1.-smoothstep(.25,.7,px/H);float g=h1(vec3(floor(u),row,3.));float s=fbm(p*90.);
  float jt=max(joint(fy,.09,px/H),joint(fu,.07,px/W))*k;vec2 d=vec2(fu-.5,fy-.5);
  float tone=mix(.5,.36+.3*g+.18*(s-.5),k)-.4*jt+.12*(fbm(p*2.)-.5);
  col=mix(vec3(.1,.1,.11),vec3(.44,.42,.39),clamp(tone,0.,1.));h=k*(.004*(1.-2.*dot(d,d))*(1.-jt)+.0005*s);r=mix(.75,.6+.25*g,k)+.2*jt;}`,
  // Dressed stone in courses: walls, kerbs, the culvert's arch. Level faces take their courses from x and z.
  stone: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));bool lvl=abs(n.y)>.7;
  float H=.085,W=.19;float v=(lvl?p.z:p.y)/H,row=floor(v),u=(lvl?p.x:dot(p,t))/W+.37*mod(row,3.);
  float k=1.-smoothstep(.25,.7,px/H);float g=h1(vec3(floor(u),row,5.));float s=fbm(p*50.);float lich=smoothstep(.55,.8,fbm(p*6.+id));
  float jt=max(joint(fract(v),.05,px/H),joint(fract(u),.025,px/W))*k;
  vec3 c=mix(vec3(.36,.34,.3),vec3(.52,.49,.43),g)*(.85+.3*(s-.5));c=mix(c,vec3(.3,.33,.22),.5*lich);
  col=mix(mix(vec3(.42,.4,.36),c,k),vec3(.2,.19,.17),jt);h=k*(.003*s-.003*jt);r=.9;}`,
  // A concrete pipe seen from inside. Light reaches in only near its two ends (uA, uB). Water runs along its floor (the
  // water's level, water.ts aqLevel): at the water a bright wet line that wavers with the flow, above it a band of dark wet concrete
  // with a ragged top, and drips: thin runs down the wall toward the water, each its own length. Under the water the concrete is dark
  // and slimed. The wall keeps the dim sheen of the open sky (its environment) away from its ends; lit only by its ends
  // it went black, and the water line, the band and the drips could not show on it.
  pipe: /* glsl */ `
${LEVEL_GLSL}
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float lit=clamp(exp(-length(p-uA)*2.2)+exp(-length(p-uB)*1.7)+.015,0.,1.);
  float s=fbm(p*30.);float ring=joint(fract(length(p-uA)/.35),.03,px/.35);
  float stain=smoothstep(.4,.8,fbm(vec3(p.x*40.,p.y*4.,p.z*40.)));
  col=vec3(.42,.41,.38)*(.8+.3*(s-.5))*(1.-.35*stain)*(1.-.5*ring);
  float ab=p.y-aqLevel(p.z)-.004*sin(p.z*23.-uTime*6.)-.003*sin(p.z*41.+uTime*9.);
  float dx=p.x-uA.x,dy=p.y-aqMid(p.z);float ang=atan(dx,dy);
  float band=.04+.06*fbm(vec3(p.z*5.,ang*3.,1.));float wet=1.-smoothstep(band*.6,band,ab);
  // A drip: one run in a cell 6 cm along the pipe, a few mm wide, wavering as it runs down, ending a random length above the water.
  float cz=floor(p.z/.06+.5*step(0.,dx));float zl=(cz+.25+.5*h1(vec3(cz,1.,sign(dx))))*.06+.004*sin(ab*38.+cz);
  float len=.06+.3*h1(vec3(cz,2.,sign(dx)));float wd=.0035+.002*h1(vec3(cz,4.,sign(dx)));
  float drip=(1.-smoothstep(wd,wd+px,abs(p.z-zl)))*smoothstep(band*.5,band,ab)*(1.-smoothstep(len*.75,len,ab))*step(h1(vec3(cz,3.,sign(dx))),.55);
  float under=1.-smoothstep(-.01,.005,ab);float men=1.-smoothstep(.0,.014,abs(ab-.004));
  col*=mix(1.,.38,max(wet,under))*(1.-.5*drip);col=mix(col,vec3(.07,.09,.06),.6*under);col*=lit;
  sSpec=mix(1.,.75,wet)*(1.-.35*drip);sEm=vec3(.5,.52,.5)*.06*men*(lit+.12);
  h=.001*s-.002*ring+.0015*men+.0008*drip;r=mix(mix(mix(1.,.85,lit),.42,max(wet,men)),.7,drip);}`,
  // Water: one water from the lane to the sea. Its colour, depth, flow and reflections are worked out by aqShade (AQ_GLSL,
  // codeMaterial), which takes the place of the lit surface; surf only says it is dark and smooth.
  water: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){col=vec3(.03,.04,.04);h=0.;r=.06;}`,
  // The brook's own water, kept for the brook as the take sees it from the sea after 31.8 s (coast.ts BROOK_HELD): the coast past the
  // boat's arrival holds its pixels. Two layers of ripples carried along uFlow, and rings where rain drops land (uRain).
  brook1c: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec2 q=p.xz;vec2 f=uFlow*uTime;float k=1.-smoothstep(.2,.8,px/.04);
  float w=fbm(vec3((q-f)*vec2(7.,4.),uTime*.5))*.6+fbm(vec3((q-f*1.25)*20.,uTime*.9))*.4;
  float ring=0.;vec2 g=q/.11;vec2 c0=floor(g);
  for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){vec2 c=c0+vec2(float(a),float(b));float tt=fract(uTime*1.1+h1(vec3(c,7.)));
    vec2 o=c+vec2(h1(vec3(c,1.)),h1(vec3(c,2.)));float d=length(g-o)-tt*.8;ring+=exp(-d*d/.004)*(1.-tt);}
  col=vec3(.03,.04,.04);h=k*(.004*w+.0015*ring*uRain);r=.06;}`,
  // Grass on the banks, sand where the ground runs low toward the sea (darker where the water reaches).
  meadow: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float g=fbm(p*1.7),f=fbm(p*35.),k=1.-smoothstep(.02,.12,px);float blade=ns(p*vec3(160.,12.,160.));
  vec3 grass=mix(vec3(.13,.22,.06),vec3(.3,.38,.12),g)*(.85+.3*(f-.5))*(1.-.3*k*blade);
  float wetS=smoothstep(-10.5,-10.66,p.y);vec3 sand=mix(vec3(.6,.53,.4),vec3(.72,.64,.49),f)*(1.-.45*wetS);
  float s=smoothstep(-10.3,-10.48,p.y+.12*(g-.5));
  col=mix(grass,sand,s);h=mix(.005*k*blade+.003*f,.0015*f,s);r=mix(.95,mix(.92,.3,wetS),s);}`,
  bark: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float f=fbm(vec3(p.x*30.,p.y*3.,p.z*30.));col=vec3(.2,.15,.11)*(.7+.5*f);h=.01*f;r=.9;}`,
  // Leaves: clumps lit unevenly, with dark gaps between them.
  leaves: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float c=fbm(p*2.2+id),f=fbm(p*14.+id);float gap=smoothstep(.42,.3,f);
  col=mix(vec3(.1,.2,.05),vec3(.32,.44,.12),c)*(1.-.7*gap)*mix(1.,.8,h1(id*5.));h=.03*f;r=.8;}`,
  // Floorboards along z, each its own tone, with dark joints and grain.
  boards: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float W=.3;float u=p.x/W,b=floor(u);float L=3.+2.*h1(vec3(b,1.,1.));float v=(p.z+h1(vec3(b,2.,2.))*L)/L;
  float k=1.-smoothstep(.2,.6,px/W);float jt=max(joint(fract(u),.02,px/W),joint(fract(v),.004,px/L))*k;
  float grain=fbm(vec3(p.x*60.,p.z*3.,b));float tone=h1(vec3(b,floor(v),3.));
  col=mix(vec3(.2,.11,.06),vec3(.42,.26,.14),.4*tone+.6*grain)*(1.-.75*jt);h=.0008*grain-.0015*jt;r=.55+.2*grain;}`,
  // Limewash on an inside wall.
  limewash: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float f=fbm(p*3.),g=fbm(p*40.);col=vec3(.78,.72,.62)*(.92+.12*(f-.5));h=.002*g;r=.95;}`,
  // The sea: the waves move the vertices (WAVES); this adds fine ripples on top.
  sea: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float k=1.-smoothstep(.05,.3,px);float w=fbm(vec3(p.xz*3.-uTime*vec2(.1,.4),uTime*.5));
  col=vec3(.02,.05,.06);h=k*.006*w;r=.12;}`,
  // Oak, lifted from the throwaway code desk (its WOOD material), in metres (2.316 units a metre). GRAIN_Y / GRAIN_Z turn the grain.
  oak: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  vec3 q=p/2.316;
#if defined(GRAIN_Y)
  vec3 a=q.yxz;
#elif defined(GRAIN_Z)
  vec3 a=q.zyx;
#else
  vec3 a=q;
#endif
  float bd=floor(a.z/.15+20.);float s=h1(vec3(bd,3.,7.));a.x+=s*9.;vec3 w=a*vec3(1.6,9.,9.);
  vec2 c=vec2(a.y+.045+s*.04,fract(a.z/.15+20.)*.15-.075+(s-.5)*.06);
  float rr=length(c)*(1.+.5*(fbm(w)-.5))+.012*fbm(a*vec3(5.,30.,30.));
  float g=fract(rr*105.);float late=smoothstep(.25,.9,g)*(1.-smoothstep(.93,1.,g));float fib=ns(a*vec3(22.,650.,650.));
  float k=1.-smoothstep(.004,.02,px);float t=.68-.36*late*k+.2*(fib-.5)*k+.24*(s-.5)+.25*(fbm(a*vec3(1.,6.,6.))-.5);
  col=mix(vec3(.068,.021,.0065),vec3(.43,.188,.05),clamp(t,0.,1.));h=-.0004*late*k;r=.4+.18*fbm(q*7.);}`,
  // Dressed stone trim: sills, copings, the caps of stacks. Pale, fine-grained; cement flaunching on the stacks' caps. At night a sill
  // under a lit window catches its light (uLit: the town's lit share; the sill and its window share a key, winKey).
  dressing: /* glsl */ `
${LANDING_GLSL}
${CROW_GLSL}
${FOOT_GLSL}
const float LMID=${f(LANE_MID)},LSETT=${f(SETT_LEVEL)},LSTREET=${f(STREET_LEVEL)};
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*45.),g=ns(p*6.+id);col=vec3(.78,.76,.72)*(.86+.22*(d-.5))*(.9+.2*(g-.5));h=.0004*d;r=.82;
  if(vQ.y>CSTONE-.5){
    // A crow step's cap stone or a skewputt (houses.ts CROW_STONE): dressed sandstone in lengths of about 40 cm (0.075 units) along
    // the step, each its own tone, a fine joint between them on every face. Its tread is weathered a little greener where water
    // stands, its front darkens toward its drip edge, its underside is in shade. Joints and tone fade to the mean once a stone is
    // under a few pixels long, so a far gable's caps read as one pale band.
    const float CL=.075;float k=1.-smoothstep(.002,.006,px),q=vLP.x/CL+.37*floor(vLP.y/.05)+.5*sign(vLP.z);
    float jt=joint(fract(q),.035,max(px,1e-5)/(CL*vIX.x))*k;float tone=mix(1.,mix(.84,1.1,h1(vec3(floor(q),sign(vLP.z)*3.,id.x*.71+id.z*.37))),k);
    col*=tone*(1.-.4*jt);
    if(vLN.y>.5&&uLit<=0.)col=mix(col,col*vec3(.86,.9,.8),.5*ns(p*24.+id));
    else if(vLN.y<-.5)col*=.5;
    else{float ax=abs(vLP.x),y0=vLP.y<CY1-.01?-.035:(ax>CS1?CY1:(ax>CS2?CY2:CY3))-.002,yy=(vLP.y-y0)/(vLP.y<CY1-.01?.065:CCAP+.002);
      col*=1.-.18*smoothstep(.45,0.,yy);}
    // Under the moon the caps keep a little of the sandstone's honey, as the night's walls do (surfaces.ts NIGHT_FAMILY), or they read
    // as blue-grey as the sky.
    if(uLit>0.)col*=vec3(1.34,1.1,.78);
    h-=.0005*jt;r=.9;
  }else if(vQ.y>2.5){
    // The landing house's own dressed sandstone (houses.ts LANDING_STONE): its margins and sills, and its skews (out past the gable's
    // face, |z| over 1.71), cut in stones square to the rake (rk, along it from the apex), weathered darker than the wall and greener on
    // their tops. The ashlar scan gives the stone its grain, faint (along the rake on a skew). Divided by the material's tint, so it is
    // the stone of the wall's quoins (wall, LSTONE).
    bool sk=abs(vLP.z)>1.71;float rk=(abs(vLP.x)*LRC-(vLP.y-LR)*LRS)/.15,pr=abs(vLP.x)*LRS+(vLP.y-LR)*LRC;
    vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));vec2 w=sk?vec2(rk*.15,pr+abs(vLP.z)):vec2(dot(p,t),p.y);float tone=1.,ao=1.;
#ifdef SCAN_ASHLAR
    vec2 q=w/uScanT.y;vec3 sd=textureGrad(uSAshlar,q+id.xz,dFdx(q),dFdy(q)).rgb;tone=sd.r/uScanL.y;ao=sd.g;
#endif
    col=LSTONE/vec3(.686,.644,.552)*mix(1.,tone,sk?.4:.7)*mix(1.,ao,sk?.3:.6)*(.94+.12*(g-.5));r=.92;
    if(sk){
      float kj=1.-smoothstep(.004,.02,px);float jt=joint(fract(rk),.035,px/.15)*kj;
      col*=.7*mix(.84,1.1,h1(vec3(floor(rk),sign(vLP.x),sign(vLP.z))))*(1.-.3*jt);
      if(n.y>.5)col*=mix(vec3(1.),vec3(.5,.54,.46),.5+.4*ns(p*14.+id));h-=.0008*jt;}
    else col*=.9;
  }else if(vQ.y>1.5){
    // A lane house's plinth (houses.ts PLINTH_STONE, about half a metre, 0.1 units, tall): droved stone, a little darker than the
    // margins over it (plinthStone). Its door steps carry the same mark.
    vec3 t=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));
    col*=plinthStone(dot(vWP,t),clamp((vWP.y-(vWP.x<LMID?LSETT:LSTREET))/.1,0.,1.),vWP,px);r=.95;
  }else if(n.y>.7&&vLP.y>.25)col=mix(col,vec3(.42,.42,.4),.6);
  // Down the lane the dressings see the sky the walls round them see (wall, CANYON: the lane's section and the street near it; the
  // lane's eaves stand about -3), and near the street they share the walls' damp, darker and greener foot and their splashed dirt.
  if(vWP.z<-14.6&&vWP.z>-34.6&&abs(vWP.x-LMID)<1.95){
    float hs=vWP.y-(vWP.x<LMID?LSETT:LSTREET),dl=max(-3.-vWP.y,0.),svf=1.-dl/sqrt(dl*dl+6.76);
    // A plinth's dense dressed stone takes the damp and the dirt less than the wall over it, and stands out into a little more sky. The
    // other dressings take the damp only near the street (a door's jambs): a sill stands out of it, and its tide line would scallop it.
    bool pl=vQ.y>1.5&&vQ.y<2.5;
    col*=mix(.72,1.,svf)*mix(pl?.5:.38,1.,smoothstep(0.,.75,hs));
    float foot;col*=mix(vec3(1.),footDamp(dot(vWP,normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0))),hs,max(fwidth(vWP.y),1e-5),vWP,foot),pl?.6:1.-smoothstep(.12,.15,hs))*(1.-(pl?.25:.35)*(1.-smoothstep(.05,.6,hs))*(.6+.8*ns(vec3((vWP.x+vWP.z)*28.,hs*1.4,3.))));}
  float ws=floor(vQ.x*.5);
  if(uLit>0.&&ws>.5&&n.y>.7){float key=winKey(ws,vIP);sEm=step(1.-uLit,key)*winWarm(key)*.3;}
  // In the rain the tops of sills and copes hold water and shine; their fronts only darken.
  sWet=2.2*smoothstep(.6,.9,n.y);}`,
  // Cast iron, painted: gutters and downpipes. The colour is the tint. A downpipe (houses.ts PIPE_MARK) comes in lengths of about 1.8 m
  // (0.36 units), each socketed into the one under it: a collar at each joint, held to the wall by its bracket's ears, its lip lit from
  // the sky on top and a shadow under it. The pipe's lengths start at the house's own height (id), so neighbours' joints do not line up.
  // A downpipe is 8 units long and under a pixel wide, so its facets reach the screen as long slivers, and where one crosses the
  // picture's edge the rasterizer gave some of its pixels a depth far nearer than the pipe: a dotted line of pipe showed through the
  // roofs and walls in front of it (10 to 21 s). So a pipe's pixel whose depth (gl_FragCoord.z, back to a distance through the
  // projection) is more than 2% nearer than its own point (vViewPosition) is dropped; every true pixel of the pipe agrees to far less.
  iron: /* glsl */ `
uniform mat4 projectionMatrix;
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*30.);col=vec3(1.)*(.85+.3*(d-.5));h=.0003*d;r=.42+.15*d;
  if(vQ.x>59.5){
    if(!isOrthographic&&!(projectionMatrix[3][2]/(2.*gl_FragCoord.z-1.+projectionMatrix[2][2])>.98*vViewPosition.z))discard;
    // e: how far over the joint, in lengths (-0.5 to 0.5); the collar stands 0.018 units over it, a shadow under it.
    float L=.36,q=p.y/L+h1(id*3.7+.2),f=fract(q),e=f<.5?f:f-1.,k=1.-smoothstep(.006,.018,px),w=.004/L;
    float sock=smoothstep(-w,w,e)*(1.-smoothstep(.05-w,.05+w,e));
    float lip=exp(-pow((e-.05)/w,2.)),under=exp(-pow((e+.012)/(1.5*w),2.));
    col*=mix(1.,(1.+.35*lip)*(1.-.5*under)*(.92+.16*h1(vec3(floor(q+.5),id.xz))),k);
    h+=k*.0012*sock;r=mix(r,r+.12,sock*k);}}`,
  // Chimney pots and ridge tiles: fired clay. Each pot is terracotta, buff or dark glazed, sooted at its top; a house's ridge tiles
  // are dark grey or terracotta. The pot's number rides in its texture coordinate (houses.ts).
  clay: /* glsl */ `
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  float d=fbm(p*40.);float pi=floor(vQ.x*.5);r=.8;
  if(pi>62.5){col=h1(id*6.1)<.7?vec3(.1,.1,.105):vec3(.42,.2,.12);col*=.85+.3*(d-.5);r=.6;}
  else{float kk=h1(vec3(pi*1.7,id.x*.37+id.z*.53,2.));col=kk<.6?vec3(.5,.24,.14):(kk<.85?vec3(.6,.47,.31):vec3(.06,.05,.045));if(kk>=.85)r=.3;
    col*=(.8+.4*(d-.5))*(1.-.4*smoothstep(.5,.9,fbm(p*9.)))*(1.-.75*smoothstep(.55,1.,vQ.y));}
  h=.001*d;}`,
};

// ---- the lane's floor (LANE, the lane's StoneWet and CobbleWet; YARD, the closes' ground) ----
// The lane's numbers for its shaders: its plan across x (route.ts LANE_PLAN), the end wall and its coping, the water, the culvert's mouth.
// The fronts along each side (houses.ts laneFeet, from the town's layout) come in as uniforms, [z near, z far, x of the face, eaves y]:
// laneFoot is the distance from a level point to the foot of the nearest front on its own side (each face a segment along z, so the
// darkening rounds a house's corner) or of the end wall; laneSky the sky a level point sees between the two eave lines, Oke's canyon
// (cos b1 + cos b2) / 2, b the elevation of each side's eaves from the point, each side at its fronts' mean face and eaves (smooth along
// the lane: a close between two houses lets in no step of light).
/** The lane floor's props: up to PROP_FEET_N footprints, a manhole, a gully grate and PROP_COVERS_N covers (props.ts PropPlan). */
export const PROP_FEET_N = 8;
export const PROP_COVERS_N = 2;
const PROP_FLOOR_GLSL = /* glsl */ `
uniform vec4 uPropFoot[${PROP_FEET_N}];uniform vec3 uManhole;uniform vec4 uGully;uniform vec4 uCover[${PROP_COVERS_N}];
// The share of [x - w/2, x + w/2] (cycles) covered by bars of width d centred in each cycle: a pulse train, box-filtered over w.
float pInt(float x,float d){return floor(x)*d+clamp(fract(x)-.5*(1.-d),0.,d);}
float pulse(float x,float d,float w){w=max(w,1e-4);return(pInt(x+.5*w,d)-pInt(x-.5*w,d))/w;}
// The contact darkening at a level point: 1 in the open, about .4 at a prop's foot.
float propContact(vec2 q){float o=1.;for(int i=0;i<${PROP_FEET_N};i++){vec4 e=uPropFoot[i];if(e.z<=0.)continue;vec2 d=abs(q-e.xy)-e.zw;
  float dd=max(length(max(d,0.))+min(max(d.x,d.y),0.),0.);o*=1.-.42*exp(-dd/.012)-.18*exp(-dd/.05);}return o;}
// Cast iron on a cover: black where the feet seldom go, worn grey on its raised tops, rust where water stands.
vec3 coverIron(float top,float rust){return mix(mix(vec3(.028,.027,.026),vec3(.07,.068,.063),top),vec3(.075,.042,.022),rust);}
// A cover's frame (a band bw wide inside its edge) and its joint with the paving, for a distance de inside the edge.
void coverEdge(float de,float bw,float aa,float rust,inout vec3 col,inout float h,inout float r){
  float fr=1.-smoothstep(bw-aa,bw+aa,de);col=mix(col,coverIron(.8,rust),fr);r=mix(r,.42,fr);h+=.0004*fr;
  float gap=1.-smoothstep(.0012,.0012+1.5*aa,abs(de-bw));col*=1.-.7*gap;}
void propFloor(vec3 p,float px,float md,inout vec3 col,inout float h,inout float r,inout float con){
  vec2 q=p.xz;if(q.x<-5.2||q.x>-1.2||q.y>-26.4||q.y<-34.6)return;
  con*=propContact(q);
  float aa=max(px,1e-5);
  // The manhole: a frame ring, a cover of square bosses, two lifting keyholes; a rust stain on the setts round it.
  vec2 dm=q-uManhole.xy;float dr=length(dm),R=uManhole.z;
  if(dr<R+.02){
    float stain=smoothstep(R+.02,R,dr)*(.5+.5*md);col*=mix(vec3(1.),vec3(.78,.66,.55),.5*stain);
    if(dr<R+aa){float in_=smoothstep(R+aa,R-aa,dr),de=R-dr,rust=.35*smoothstep(.4,.8,md)+.3*smoothstep(R*.75,R,dr);
      float P=.011,k=1.-smoothstep(.25,.5,px/P);
      float b=pulse(q.x/P,.55,1.4*px/P)*pulse(q.y/P,.55,1.4*px/P);b=mix(.3,b,k);
      vec3 cc=mix(coverIron(.15,rust),coverIron(.95,rust*.6),b);float cr=mix(.55,.38,b),ch=.0005*b*k;
      vec2 kh=vec2(abs(dm.x)-R*.55,dm.y);float key=(1.-smoothstep(-aa,aa,abs(kh.x)-.006))*(1.-smoothstep(-aa,aa,abs(kh.y)-.0022));cc*=1.-.85*key;
      col=mix(col,cc,in_);r=mix(r,cr,in_);h=mix(h,ch,in_);if(in_>0.)coverEdge(de,.008,aa,rust,col,h,r);}
  }
  // The gully grate: a frame, bars across it and dark slots between, black water standing under them.
  vec2 dg=abs(q-uGully.xy)-uGully.zw;
  if(max(dg.x,dg.y)<.012){
    float stain=smoothstep(.012,0.,max(dg.x,dg.y));col*=mix(vec3(1.),vec3(.6,.58,.5),.6*stain);
    float de=-max(dg.x,dg.y);if(de>-aa){float in_=smoothstep(-aa,aa,de),rust=.4*smoothstep(.3,.8,md);
      float P=.0085,k=1.-smoothstep(.3,.6,px/P);float bar=mix(.5,pulse((q.y-uGully.y)/P,.5,1.4*px/P),k);
      vec3 cc=mix(vec3(.006,.007,.007),coverIron(.6,rust),bar);col=mix(col,cc,in_);r=mix(r,mix(.3,.45,bar),in_);h=mix(h,-.0015*(1.-bar)*k,in_);
      if(in_>0.)coverEdge(de,.005,aa,rust,col,h,r);}
  }
  // The covers: a frame and a tread of raised diamonds.
  for(int i=0;i<${PROP_COVERS_N};i++){vec4 c=uCover[i];vec2 dc=abs(q-c.xy)-c.zw;float de=-max(dc.x,dc.y);
    if(de>-aa){float in_=smoothstep(-aa,aa,de),rust=.25*smoothstep(.5,.85,md);vec2 dq=vec2(q.x+q.y,q.x-q.y)*.7071;
      float P=.0075,k=1.-smoothstep(.25,.5,px/P);float b=mix(.3,pulse(dq.x/P,.35,1.4*px/P)*pulse(dq.y/P,.6,1.4*px/P),k);
      vec3 cc=mix(coverIron(.2,rust),coverIron(.9,rust),b);col=mix(col,cc,in_);r=mix(r,mix(.55,.4,b),in_);h=mix(h,.0004*b*k,in_);
      if(in_>0.)coverEdge(de,.0045,aa,rust,col,h,r);}}
}`;
const LANE_GLSL = /* glsl */ `
const float LROAD=${f(LANE_PLAN.road)},LG0=${f(LANE_PLAN.gutter[0])},LG1=${f(LANE_PLAN.gutter[1])},LEND=${f(END_Z)},LWATER=${f(WATER_Y)},LSTREET=${f(STREET_LEVEL)},LSETT=${f(SETT_LEVEL)},LMIDX=${f(LANE_MID)},LCOPE=${f(COPE_Y)},LBORE=${f(PIPE_R + 0.02)};
const vec2 LMOUTH=vec2(${f(MOUTH[0])},${f(MOUTH[1])});
uniform vec4 uFeetS[${LANE_FEET_N}];uniform vec4 uFeetP[${LANE_FEET_N}];uniform vec4 uLaneSky;uniform vec2 uLaneEdge;
// Past .3 from the nearest face a side's fronts could have (uLaneEdge: the setts' side's furthest out, the pavement's), none darkens.
float laneFoot(vec3 p){float d=max(p.z-LEND,0.);
  if(p.x<LMIDX){if(p.x-uLaneEdge.x>.3)return min(d,.3);for(int i=0;i<${LANE_FEET_N};i++){vec4 e=uFeetS[i];d=min(d,length(vec2(p.x-e.z,p.z-clamp(p.z,e.y,e.x))));}}
  else{if(uLaneEdge.y-p.x>.3)return min(d,.3);for(int i=0;i<${LANE_FEET_N};i++){vec4 e=uFeetP[i];d=min(d,length(vec2(p.x-e.z,p.z-clamp(p.z,e.y,e.x))));}}
  return d;}
float laneSky(vec3 p){float d1=max(p.x-uLaneSky.x,.03),e1=max(uLaneSky.y-p.y,0.),d2=max(uLaneSky.z-p.x,.03),e2=max(uLaneSky.w-p.y,0.);
  return .5*(d1*inversesqrt(d1*d1+e1*e1)+d2*inversesqrt(d2*d2+e2*e2));}
// A vertical face's sky in the lane, as the walls' (wall, CANYON): its depth under the lane's roofline (about -3), a slot LW wide, and
// less again near the street (hs its height over it).
float laneWallSky(float y,float hs,float LW){float dl=max(-3.-y,0.),svf=1.-dl/sqrt(dl*dl+LW*LW);return mix(.72,1.,svf)*mix(.38,1.,smoothstep(0.,.75,hs));}
// The stones, linear albedo, dry (the rain wets them). A sett: grey whin (dolerite, the setts of Edinburgh's closes and lanes), from a
// cool grey to a warm one by a; its value is laneFinish's tone. No pink granite: a mix of pink and grey read as a speckled carpet.
vec3 settStone(float a){return mix(vec3(.203,.2,.193),vec3(.222,.206,.182),a);}
// A flag: buff-grey sandstone, its shade by b; now and then (a) a greyer flag put back.
vec3 flagStone(float a,float b){return .62*(a<.86?mix(vec3(.284,.231,.176),vec3(.344,.281,.214),b):mix(vec3(.27,.231,.196),vec3(.314,.273,.236),b));}
// A kerb stone: dark whin, a little warm (the kerbs of the Old Town's lanes), darker than the flags it edges.
vec3 kerbStone(float b){return .82*mix(vec3(.15,.148,.142),vec3(.2,.196,.186),b);}
// A course of units along s, each about L long: each joint stands up to .2 of L off its even place (the slate's jl and jr), so units run
// .6 to 1.4 L and no course repeats. The unit's number along the course, and the distance to its nearer end (world units).
vec2 laneUnit(float s,float L,float c,float salt){
  float u=s/L+h1(vec3(c,salt,3.1))*7.;float c0=floor(u),fu=fract(u);
  float jl=.4*(h1(vec3(c,c0,salt))-.5),jr=.4*(h1(vec3(c,c0+1.,salt))-.5);float dl=fu-jl,dr=1.+jr-fu;
  return vec2(dl<0.?c0-1.:(dr<0.?c0+1.:c0),min(abs(dl),abs(dr))*L);}
// The pick of a unit: mostly by its patch (a few units along, two courses across), so stones put back in a repair come in runs; now and
// then one unit on its own.
float lanePick(vec3 uid){return mix(h1(vec3(floor(uid.x*.25),floor(uid.y*.5),uid.z+.7)),h1(uid+1.9),.3);}
// A unit's finish, shared by flags, setts, kerbs and the end wall's blocks. base: its stone; t: its tone (0 to 1: +-28%); de: the
// distance to its nearest joint; R: how far its arris is worn round (setts: domed); jw: where the joints' dirt reaches up that rounding;
// md: a mid noise (3.6 cm), g1, g2: the mottle and the grain, already faded with the pixel; wl: the walking line (paler, smoother,
// cleaner joints); strip: the dirt and moss along a wall's foot; pt: paint on the stone (rgb, cover), under the joints' dirt. The joints
// are height-blended: dirt fills wherever the worn edge plus the noise falls below jw, so they run uneven, 10 to 15 L* under the unit,
// and grime lies in a soft margin inside each unit's edge. Stains (water, oil) cross the joints. Far off (the arris under a pixel) a
// joint fades to its share. The dirt's edge is spread over about three pixels (aa), so the smaller units do not flicker as the camera moves.
void laneFinish(vec3 base,float t,float de,float R,float jw,float md,float g1,float g2,float wl,float strip,vec4 pt,float px,float ur,out vec3 col,out float h,out float r){
  float dome=clamp(de/R,0.,1.),aa=clamp(1.6*px/R,.05,1.),kj=1.-smoothstep(.45,1.3,px/R);
  float jt=mix(.12,1.-smoothstep(jw-aa,jw+aa,dome+.55*(md-.5)+.3*(g1-.5)),kj)*(1.-.5*wl);
  col=base*(.72+.56*t)*(1.+.32*(g1-.5)+.6*(g2-.5))*(1.+.16*wl)*mix(.8,1.,smoothstep(0.,2.5*R,de+.01*(md-.5)));
  col=mix(col,pt.rgb*(1.+.3*(g1-.5)),pt.a);
  col*=1.-.28*smoothstep(.6,.85,md)*smoothstep(.3,.7,ur);
  col=mix(col,col*vec3(.34,.33,.28),jt);
  col=mix(col,vec3(.03,.04,.022)*(.7+.6*g1),.62*strip);
  h=.0016*sqrt(dome)*kj+.0005*(g1-.5);
  r=.82+.14*(ur-.5)+.12*jt-.22*wl+.08*strip-.25*pt.a;}
// ---- the lane's props on its floor (props.ts propPlan, set at load by setPropFloor) ----
// Each prop standing on the floor darkens it toward its footprint (its contact shadow under an overcast sky: a tight core, a wider
// skirt). The covers are painted here, not modelled, so they never fight the paving for depth: a round manhole in the setts, a gully
// grate at a downpipe's shoe, a utility cover and a stopcock's. Every fine pattern (a tread's bosses, a grate's slots) is a box-filtered
// pulse train over the pixel's footprint, and fades to its mean once a cycle is under a few pixels, so nothing crawls as the camera moves.
${PROP_FLOOR_GLSL}
`;
// The lane's fine noise: faded once a pixel spans .35 to .7 of its cycle (the town's surfaces fade at .25 to .5), so the grain keeps some
// of its strength at two to three pixels a cycle, where most of a stone's fine texture is; not worked out at all once faded.
const LANE_NOISE = /* glsl */ `float k1=1.-smoothstep(.35,.7,px*90.),k2=1.-smoothstep(.3,.6,px*250.);
  float g1=k1>0.?mix(.5,ns(p*90.),k1):.5,g2=k2>0.?mix(.5,ns(p*250.+3.7),k2):.5,md=ns(p*28.+1.3),lo=ns(vec3(p.x*3.,p.y*3.,p.z*1.5));`;
// ---- the rain: wet slates, setts, flags and kerbs ----
// A RAIN surface (Coded.rain) works out its own wetness in surf, with uWet as how soaked it is: it darkens its own colour and sets its
// own roughness (sWetD and sWet go to 0, so codeMaterial's even wetting is off), and says how much of it is under a film of water
// (sRef, 0 dry to 1 standing water). The film's reflection is added after the bump (rainEnv, below the body): Fresnel (water, F0 0.02)
// times what the reflected ray meets, the sky dome, the lane's walls or the town's skyline. The PBR highlight fades where the film
// takes over, so the dome is not reflected twice. Drops ring the standing water and splash on it and on the slates, on the take's clock.
/** The dawn's lighting dome's zenith radiance, linear (take.ts DAWN reads it): the sky the rain's reflections show. */
export const DAWN_ZENITH = [0.672, 0.727, 0.786] as const;
const RAIN_GLSL = /* glsl */ `
const vec3 RZ=vec3(${DAWN_ZENITH.map(f).join(",")});
float sRef=0.,sF0=.05,sBlur=.04,sPx=0.,sFlat=0.,sRing=0.;vec3 sTilt=vec3(0.);vec3 sSplash=vec3(0.);
// Rings where drops land in standing water: each cell (C wide, 30 cm) has a drop every 1/1.3 s at its own place and phase; the ring
// runs out to about two thirds of the cell as it fades; it opens from nothing (a ring born at full strength was a dot). A crest with a trough inside it. The crest is never drawn under about a pixel
// wide: past that it widens and dims by the same share (so from the roofs it still shows, a soft ring, and never aliases), and the
// whole fades once a cell is under about four pixels. Signed, crest up; the four nearest cells, whose drops are the only ones that reach.
float rainRings(vec2 q,float px){
  const float C=.06;float k=1.-smoothstep(.15,.3,px/C);if(k<=0.)return 0.;
  float w0=.067,w=max(w0,1.1*px/C),am=w0/w,iw=1./(w*w);
  vec2 g=q/C,b=floor(g-.5);float s=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){vec2 c=b+vec2(float(i),float(j));
    float a=fract(uTime*1.3+h1(vec3(c,17.)));vec2 o=c+.2+.6*vec2(h1(vec3(c,18.)),h1(vec3(c,19.)));
    float d=length(g-o)-.08-a*.58,d2=d+1.5*w;s+=(exp(-d*d*iw)-.6*exp(-d2*d2*iw))*smoothstep(0.,.12,a)*(1.-a)*(1.-a);}
  return s*k*am;}
// A drop's splash: a speck that flashes for about two frames (0.06 / 1.7 s) where it lands, each cell (C wide, 40 cm) under two times
// a second. 0 to 1, its size conserved down to a pixel.
float rainSplash(vec2 q,float px){
  const float C=.08;vec2 g=q/C,c=floor(g);float a=fract(uTime*1.7+h1(vec3(c,23.)))/.06;if(a>1.)return 0.;
  vec2 o=c+.25+.5*vec2(h1(vec3(c,24.)),h1(vec3(c,25.)));float rr=.02+.05*a,w=max(px/C,.01);
  return (1.-smoothstep(rr-w,rr+w,length(g-o)))*min(1.,rr/w)*(1.-.6*a);}
`;
const RAIN_ENV = /* glsl */ `
// A facade as wet ground sees it: a wet wall in the canyon's even light, a neutral grey (brick and sandstone mixed in the water's
// sheen; a tan mean read as a stain of dirt), paler than the wet stone, so a puddle under a wall reads as a pale smooth sheet. Its tone varies along the wall only (the rain's ripples smear a reflection up and down into vertical
// streaks), with darker windows. a: the distance along the wall, y: the height on it, s: which wall, b: the blur (world units; the film
// is not a mirror, so the further the ray runs, the softer what it shows: the windows fade to their share).
vec3 rainFacade(float a,float y,float s,float b){float v=ns(vec3(a*2.5,s*3.1,s));
  float fa=fract(a/.36+s*.37),fy=fract(y/.55+s*.21),bb=max(b,1e-3);
  float wa=smoothstep(.55-bb/.36,.55+bb/.36,fa)*(1.-smoothstep(.95-bb/.36,.95+bb/.36,fa)),wy=smoothstep(.3-bb/.55,.3+bb/.55,fy)*(1.-smoothstep(.9-bb/.55,.9+bb/.55,fy));
  float w=mix(.24,wa*wy,1.-smoothstep(.05,.15,b));
  return mix(vec3(.13,.134,.14),vec3(.2,.202,.205),v)*(1.-.5*w);}
// What a reflected ray R from P meets: the dome (CIE overcast, as the town's light) and the houses.
// LANE: the lane's own fronts (setLaneFeet: each a face along z up to its eaves, so the closes between them let the sky through) and
// the end wall. YARD: the houses round the point (setYardFeet's grid, the 4 x 4 cells round it, each a box up to its top) and the
// landing house. The slates: the town's roofline, a band of houses round the horizon.
// Every wall's edges (its ends and its eaves) are soft over the blur b, never a step: a step drew straight seams through the puddles. The
// fronts are summed by their cover (each hit's share of the blur), so where two fronts meet their tones blend and no seam shows; the end
// wall and the sky lie behind them.
vec3 rainEnv(vec3 P,vec3 R){
  // A ray tipped under the horizon (a slate's twist at a glance) meets the town's houses, as one just over it does: no step to a dark
  // ground there (it drew a hard line up the roofs at 13 s).
  R.y=max(R.y,1e-3);
  // The overcast's own structure: soft cloud on a plane overhead (water shows it, where the lit dome is smooth).
  vec3 c=RZ*(1.+2.*R.y)/3.*(1.+.6*(fbm(vec3(R.xz/(R.y+.15)*4.,3.))-.5));
  vec3 fs=vec3(0.);float ws=0.;
#if defined(LANE)&&!defined(YARD)
  if(R.z<-1e-4){float tt=(LEND-P.z)/R.z;vec3 H=P+tt*R;float b=sBlur*tt+2.*sPx;c=mix(c,rainFacade(H.x,H.y,3.,b),smoothstep(-b,b,uLaneSky.y-H.y));}
  if(abs(R.x)>1e-4){float ir=1./R.x;
  for(int i=0;i<${LANE_FEET_N};i++){
    vec4 e=uFeetS[i];float tt=(e.z-P.x)*ir;
    if(tt>0.){vec3 H=P+tt*R;float b=sBlur*tt+2.*sPx,w=smoothstep(-b,b,e.x-H.z)*smoothstep(-b,b,H.z-e.y)*smoothstep(-b,b,e.w-H.y);
      if(w>0.){fs+=w*rainFacade(H.z,H.y,1.,b);ws+=w;}}
    e=uFeetP[i];tt=(e.z-P.x)*ir;
    if(tt>0.){vec3 H=P+tt*R;float b=sBlur*tt+2.*sPx,w=smoothstep(-b,b,e.x-H.z)*smoothstep(-b,b,H.z-e.y)*smoothstep(-b,b,e.w-H.y);
      if(w>0.){fs+=w*rainFacade(H.z,H.y,2.,b);ws+=w;}}}}
#elif defined(YARD)
  // A box's cover: on the face the ray enters by, how far inside the face's other extent the hit lies, and under the box's top.
  vec2 ir=1./R.xz;
  vec2 cr=floor(vec2((P.x-.4)/2.3+5.5,(-P.z-6.5)/2.5));
  for(int j=-1;j<3;j++)for(int i=-1;i<3;i++){
    vec4 e=texelFetch(uFeet,clamp(ivec2(cr)+ivec2(i,j),ivec2(0),ivec2(${GROUND_GRID.cols - 1},${GROUND_GRID.rows - 1})),0);if(e.z<=0.)continue;
    vec2 hb=vec2(floor(e.z)*.001,fract(e.z)),t0=(e.xy-hb-P.xz)*ir,t1=(e.xy+hb-P.xz)*ir,tn=min(t0,t1);
    float ta=max(tn.x,tn.y);if(ta>0.){vec3 H=P+ta*R;float b=sBlur*ta+2.*sPx;vec2 m=hb-abs(H.xz-e.xy);
      float w=smoothstep(-b,b,tn.x>tn.y?m.y:m.x)*smoothstep(-b,b,e.w-H.y);if(w>0.){fs+=w*rainFacade(tn.x>tn.y?H.z:H.x,H.y,5.,b);ws+=w;}}}
  {vec2 t0=(uLand.xy-uLand.zw-P.xz)*ir,t1=(uLand.xy+uLand.zw-P.xz)*ir,tn=min(t0,t1);
    float ta=max(tn.x,tn.y);if(ta>0.){vec3 H=P+ta*R;float b=sBlur*ta+2.*sPx;vec2 m=uLand.zw-abs(H.xz-uLand.xy);
      float w=smoothstep(-b,b,tn.x>tn.y?m.y:m.x)*smoothstep(-b,b,uLandTop-H.y);if(w>0.){fs+=w*rainFacade(tn.x>tn.y?H.z:H.x,H.y,6.,b);ws+=w;}}}
#else
  // The town's lands stand tall round every roof: up to about 25 degrees, their skyline rising and falling smoothly round the horizon
  // and soft (in steps, each slate's twist flipped it between land and sky, a checker of dark and pale slates). Read off the ray's
  // heading as a direction, not an angle: an angle jumps where it wraps, and drew a seam up the roof.
  vec2 dh=normalize(R.xz+1e-5);float top=.12+.3*ns(vec3(dh*2.5,7.));
  ws=smoothstep(-.15,.15,top-R.y);fs=ws*rainFacade(dh.x*3.1+dh.y*5.3,R.y*12.,5.,.04+sBlur);
#endif
  if(ws>0.)c=mix(c,fs/ws,min(ws,1.));
  return c;}
`;
/** The film's reflection and the splashes, after the bump (codeMaterial puts it after the emissive map). */
const RAIN_LIGHT = /* glsl */ `
#ifdef RAIN
totalEmissiveRadiance+=sSplash;
if(sRef>.002){vec3 wn=normalize(mix((vec4(normal,0.)*viewMatrix).xyz,normalize(vWN),sFlat)+sTilt);vec3 V=normalize(vWP-cameraPosition);float c=clamp(-dot(V,wn),0.,1.);
vec3 env=rainEnv(vWP,reflect(V,wn));
// A ring's crest tips toward the open sky and its trough away, so a ring shows pale on dark water and dark on bright.
env=mix(env,RZ*.6,.4*clamp(sRing,0.,1.))*(1.-.4*clamp(-sRing,0.,1.));
// What the water's face reflects it does not let through: the stone under it gives way by the same share (at a glance, a puddle is a
// mirror, not stone with a sheen laid over it).
float fr=sRef*(sF0+(1.-sF0)*pow(1.-c,5.));diffuseColor.rgb*=1.-fr;
totalEmissiveRadiance+=fr*env;}
#endif`;
// The lane's and the closes' floor in the rain. Water stands wherever the stone lies under the water's level L (world units over the
// stone's bed): with L low it fills only the joints, round the domed crowns; in a hollow, a sunken flag or along the setts' low edge it
// covers the stones, a flat surface (the bump goes) with rings on it. dry: shelter (under the eaves); kj: how much of the stones' relief
// is still drawn (far off, the comparison takes the relief's mean, so the joints' water fades to its share). The highlight and the
// smoothness go only where the water is deep (dp): taken in the joints-only rim, they drew a dark halo round every puddle. gr: the grain's share of h;
// the water's edge follows the stones' form, not their grain (the grain's pixel-scale noise frayed every edge into dots), and is spread
// over the relief's change across a pixel, so it never stair-steps. A crown drains: it stays a little paler than its joints.
const RAIN_FLOOR = /* glsl */ `
void rainFloor(vec3 p,float px,float R,float L,float dry,float film,float so,float gr,inout vec3 col,inout float h,inout float r){
  float kj=1.-smoothstep(.45,1.3,px/R),hc=h-gr;float hh=mix(.0007,hc+so,kj),e=max(mix(.0012,.00012,kj),.0016*px/R);
  float wc=smoothstep(-e,e,L-hh)*(1.-dry),dp=smoothstep(.0012,.002,L);float soak=uWet*(1.-.75*dry);
  float cr=kj*smoothstep(.0005,.0015,hc)*(1.-wc);
  // Wet stone darkens; under standing water it gives way to the water's reflection (RAIN_LIGHT), not to a darker ring round it.
  col*=mix(1.,.42,soak*(1.-.35*cr));
  // The water lies flat (the bump goes). Its rings are drawn in the light (sRing), not in the bump: a bump two pixels wide tipped the
  // normal pixel by pixel, and the reflection flickered between wall and sky in blocks.
  float rg=rainRings(p.xz,px)*dp;h=mix(h,0.,wc);
  r=mix(mix(r,.36,soak),.05,wc*dp);
  // The joints' water is a thin line of tiny mirrors (far off, a share of each pixel): it shows the sky and the houses only dimly.
  sRef=max(wc*mix(.3,1.,dp),.25*film*soak);sF0=mix(.04,.25,wc*dp);sBlur=mix(.08,.004,wc);sPx=px;sSpec*=1.-wc*dp;sWetD=0.;sWet=0.;
  // The rain keeps the water's face moving: a soft wobble (25 cm) breaks any straight line the puddle reflects; the rings ride on it.
  sTilt=.018*wc*dp*vec3(ns(vec3(p.x*20.,1.,p.z*20.))-.5,0.,ns(vec3(p.x*20.,4.,p.z*20.))-.5);sRing=rg*wc;
  sSplash=vec3(.5)*rainSplash(p.xz,px)*wc*dp;}
`;
// The lane's floor and end wall. Every term is under LANE, so the coast's Stone and CottageWall (the same kind, no LANE) compile from
// the same source as before. sAO carries the sky the point sees and its contact darkening (codeMaterial applies it to the indirect light).
const LANE_KINDS: Record<string, string> = {
  // The pavement: a kerb course of long granite stones along its gutter edge, then courses of buff-grey sandstone flags (now and then a
  // greyer flag or a concrete slab put back), each its own shade; the kerb's face is the kerb stones' face; the end wall across the lane.
  stone: /* glsl */ `
#ifdef LANE
${LANE_GLSL}
${FOOT_GLSL}
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  ${LANE_NOISE}
  float con=1.,sky=1.,de,R=.01,jw=.22,wl=0.,strip=0.,face=0.,crack=0.,fy=0.,t,fd=1.,xk=1.,c=0.,th=0.;vec3 base,uid;vec2 fce=vec2(0.);
  if(n.y>.7&&p.y<-8.7){
    // The pavement (and the gutter's bed, under the water).
    float dc,L;xk=p.x-LG1;
    if(xk<.065){c=-1.;dc=min(xk,.065-xk);L=.2;}else{float q=(xk-.065)/.13;c=floor(q);dc=min(fract(q),1.-fract(q))*.13;L=.16;}
    vec2 un=laneUnit(p.z,L,c,11.);de=min(un.y,dc);uid=vec3(un.x,c,2.);t=h1(uid+9.1);fce=vec2(LG1+.065+(c+.5)*.13,(un.x+.5-h1(vec3(c,11.,3.1))*7.)*L);
    base=c<-.5?kerbStone(h1(uid+5.3)):flagStone(lanePick(uid),h1(uid+5.3));
    if(c>-.5&&h1(uid+13.7)<.045){base=vec3(.29,.282,.266);t=.5;g1=mix(g1,.5,.6);}
    fd=laneFoot(p);strip=1.-smoothstep(.03,.1,fd+.06*(lo-.5));
    wl=exp(-pow((p.x+2.02)/.07,2.))*(.6+.4*lo)*(1.-strip);
    // About one flag in five is cracked across, through a point near its middle; the crack wanders, and fades as it thins under a pixel.
    if(c>-.5&&h1(uid+21.)<.22){float th=h1(uid+23.)*3.1416;vec2 ce=vec2(LG1+.065+(c+.5)*.13,(un.x+.5-h1(vec3(c,11.,3.1))*7.)*L)+.03*(vec2(h1(uid+25.),h1(uid+27.))-.5);
      float dcr=abs(dot(p.xz-ce,vec2(cos(th),sin(th)))+.006*(md-.5)),wc=.0011;crack=(1.-smoothstep(wc-px,wc+px,dcr))*min(1.,2.*wc/px);}
    con=1.-.45*exp(-fd/.05);sky=mix(.36,1.,laneSky(p));
  }else if(n.z>.7&&p.z>LEND-.01&&p.y<LCOPE+.001){
    // The end wall's face: coursed blocks, each its own mix of grey and buff sandstone, many sooted, most under the coping that shelters
    // the top courses from the rain that washes the rest; in runs (a repair).
    face=2.;float v=(p.y-LWATER+.02)/.085,c=floor(v),dc=min(fract(v),1.-fract(v))*.085;
    vec2 un=laneUnit(p.x,.19,c,17.);de=min(un.y,dc);uid=vec3(un.x,c,4.);float a=lanePick(uid),b=h1(uid+5.3);t=h1(uid+9.1);
    float shel=exp(-max(LCOPE-p.y,0.)/.25);
    base=mix(mix(vec3(.3,.27,.22),vec3(.42,.32,.19),a),vec3(.1,.095,.085),min(b*b*(.7+.6*shel),.95));R=.012;jw=.28;
    fy=p.x>LG1?LSTREET:(p.x<LG0?LSETT:LWATER);float hs=p.y-fy;sky=laneWallSky(p.y,hs,2.6);
    // Run-off from the coping: darker in streaks down the face, most just under it.
    base*=1.-.5*smoothstep(.45,.8,ns(vec3(p.x*30.,p.y*1.5,2.)))*exp(-max(LCOPE-p.y,0.)/.4);
    con=(1.-.55*exp(-max(LCOPE-p.y,0.)/.03))*(1.-.45*exp(-max(hs,0.)/.04))*(1.-.4*exp(-max(length(p.xy-LMOUTH)-LBORE,0.)/.03));
  }else if(abs(n.x)>.7&&p.y<LSTREET+.001){
    // The kerb's face: the kerb top's stones (the same numbers), one course down to the water; its top arris worn round and pale.
    face=1.;vec2 un=laneUnit(p.z,.2,-1.,11.);de=min(un.y,LSTREET-p.y);uid=vec3(un.x,-1.,2.);
    base=kerbStone(h1(uid+5.3))*(1.+.3*exp(-(LSTREET-p.y)/.004));t=h1(uid+9.1);R=.006;
    // Its face is a low one over the gutter: the light the lane's floor and walls throw back fills it, so the walls' near-street
    // darkening (laneWallSky's hs) is not taken, only a little darkening at the water.
    float hs=p.y-LWATER;sky=laneWallSky(p.y,1.,2.1);con=1.-.3*exp(-max(hs,0.)/.02);
  }else{
    // The coping, the bore's lining and the slabs' ends: dressed stone in courses, each block its own shade.
    vec3 tt=normalize(cross(vec3(0,1,0),n)+vec3(1e-4,0,0));bool lvl=abs(n.y)>.7;
    float v=(lvl?p.z:p.y)/.085,c=floor(v),dc=min(fract(v),1.-fract(v))*.085;
    vec2 un=laneUnit(lvl?p.x:dot(p,tt),.19,c,19.);de=min(un.y,dc);uid=vec3(un.x,c,8.);
    base=mix(vec3(.26,.25,.23),vec3(.32,.29,.24),h1(uid));t=h1(uid+9.1);sky=laneWallSky(p.y,1.,2.6);
  }
  laneFinish(base,t,de,R,jw,md,g1,g2,wl,strip,vec4(0.),px,h1(uid+2.2),col,h,r);
  col*=1.-.6*crack;h-=.0006*crack;
  if(face<.5&&n.y>.7&&p.y<-8.7)propFloor(p,px,md,col,h,r,con);
#ifdef RAIN
  if(face<.5&&n.y>.7&&p.y<-8.7){
    // The pavement in the rain: water in the joints; about one flag in nine sunk and holding a puddle; hollows; a thread of run-off
    // along the kerb's inside edge, moving down the lane; a pool at the gully; drier under the eaves, and blotchy where the flags drain.
    // The water's level is read from noise filtered to the pixel (a level that changed within a pixel dithered every puddle's edge).
    float Lw=.00035+.0003*(mix(.5,md,1.-smoothstep(.3,.6,px*28.))-.5),film=.22;
    if(c<-.5){Lw=.0002;film=.4;}
    else{float sk=h1(uid+31.);if(sk<.11)Lw+=.0026*clamp(.35+dot(p.xz-fce,vec2(cos(sk*57.),sin(sk*57.)))/.09+.15*(mix(.5,ns(p*40.),1.-smoothstep(.3,.6,px*40.))-.5),0.,1.);
      Lw+=.003*smoothstep(.62,.7,ns(vec3(p.x*6.,p.z*4.,8.)));
      th=exp(-pow((xk-.08-.009*(ns(vec3(p.z*12.,0.,3.))-.5))/(.008+.003*ns(vec3(p.z*7.,2.,3.))),2.));Lw+=th*(.0018+.0005*(1.-smoothstep(.3,.6,px*300.))*ns(vec3(xk*300.,(p.z+uTime*.3)*50.,1.)));}
    Lw+=.003*exp(-length(p.xz-uGully.xy)/.04);
    float bl=smoothstep(.45,.75,ns(vec3(p.x*11.,p.z*9.,6.)));
    rainFloor(p,px,R,Lw,max(.85*(1.-smoothstep(.03,.16,fd+.05*(lo-.5))),.45*bl),film*(.25+.75*h1(uid+41.)),.0006*(h1(uid+43.)-.5),.0005*(g1-.5),col,h,r);
    // The run-off is a thin moving stream: dark and glossy from above (water's own F0), bright only where it catches the light at a glance.
    sF0=mix(sF0,.03,th);
  }else if(face>.5&&face<1.5){
    // The kerb's face: darker, and a thin film that glints at a glancing view.
    col*=mix(1.,.45,uWet);r=mix(r,.45,uWet);sRef=.14*uWet;sSpec*=.6;sWetD=0.;sWet=0.;
  }else{
    // The end wall, the coping and the bore's lining keep an even wetting (soaked 0.45), beside the pipe: the rain on them waits
    // for the walls' own round.
    sWetD=.2025/uWet;sWet=.45/uWet;}
#endif
  if(face>.5){
    // At the water: a green-black band of slime 10 to 25 cm up the stone, its top ragged; slick.
    float wb=1.-smoothstep(0.,.006,p.y-LWATER-(face>1.5?.02+.03*lo:.006+.01*lo));col=mix(col,vec3(.016,.024,.013),.85*wb);r=mix(r,.45,wb);}
  if(face>1.5){
    // Over the street and the setts the walls' damp foot (FOOT_GLSL), its tide line ragged, darker and greener under it.
    if(fy>LWATER+.01){float dmp;col*=footDamp(p.x,p.y-fy,max(fwidth(p.y),1e-5),p,dmp);}
    // A flood's mark higher up: silt-dulled stone under a faint tide line. Pale lime leachate run down from a few bed joints.
    float fl=LWATER+.3+.06*(ns(vec3(p.x*4.,1.,3.))-.5);col*=mix(vec3(1.),vec3(.84,.86,.8),smoothstep(0.,.03,fl-p.y))*(1.-.28*exp(-pow((p.y-fl)/.005,2.)));
    float cx=floor(p.x/.07);if(h1(vec3(cx,9.,4.))<.2){float xs=(cx+.25+.5*h1(vec3(cx,3.,4.)))*.07,y0=LWATER-.02+.085*(4.+floor(h1(vec3(cx,5.,4.))*9.));
      if(p.y<y0){float w=.004+.002*(y0-p.y);float s=exp(-pow((p.x-xs+.003*sin(p.y*37.))/w,2.))*exp(-(y0-p.y)/.18)*min(1.,w/max(px,1e-5));col=mix(col,vec3(.44,.44,.41),.55*s);}}}
  sAO=sky*con;}
#endif`,
  // Setts across the lane: each about 19 cm by 12.5 (rows along z), its length jittered as the flags', grey whin, cool to warm, each its
  // own value, in runs where a patch was relaid; domed and worn round, with dirt in the joints, a worn walking line down the lane's middle
  // and dirt and moss along the fronts' feet; two worn primrose-yellow lines along the edge over the gutter. Their side over the gutter is
  // the setts' ends, down to the water. YARD: the closes between the houses, the same setts older and darker, their joints mossed,
  // darkening toward every house's foot and under the sky its walls leave (houses.ts groundFeet).
  cobble: /* glsl */ `
#ifdef LANE
${LANE_GLSL}
#ifdef YARD
uniform highp sampler2D uFeet;uniform vec4 uLand;uniform float uLandTop;
// The distance from a level point to the nearest house's foot, and the sky its walls leave it: each house of the 2 x 2 grid cells round
// the point (and the landing house) takes the share of the sky a wall of its height takes at that distance, (1 - cos b) / 2.
float yardFoot(vec3 p,out float sky){
  vec2 cr=floor(vec2((p.x-.4)/2.3+5.5,(-p.z-6.5)/2.5));float d=1e3,occ=0.;
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    ivec2 c=clamp(ivec2(cr)+ivec2(i,j),ivec2(0),ivec2(${GROUND_GRID.cols - 1},${GROUND_GRID.rows - 1}));vec4 e=texelFetch(uFeet,c,0);
    if(e.z<=0.)continue;vec2 q=abs(p.xz-e.xy)-vec2(floor(e.z)*.001,fract(e.z));float dd=length(max(q,0.));d=min(d,dd);
    float H=max(e.w-p.y,0.);occ+=.5*(1.-dd*inversesqrt(dd*dd+H*H+1e-6));}
  vec2 q=abs(p.xz-uLand.xy)-uLand.zw;float dd=length(max(q,0.));d=min(d,dd);float H=max(uLandTop-p.y,0.);occ+=.5*(1.-dd*inversesqrt(dd*dd+H*H+1e-6));
  sky=clamp(1.-occ,0.,1.);return d;}
#endif
void surf(vec3 p,vec3 n,vec3 id,float px,out vec3 col,out float h,out float r){
  ${LANE_NOISE}
  float con=1.,sky=1.,de,wl=0.,strip=0.,fd=1.;vec3 uid;vec4 pt=vec4(0.);
#ifdef YARD
  float H=.026,v=(p.z+.008*(lo-.5))/H,c=floor(v),dc=min(fract(v),1.-fract(v))*H;
  vec2 un=laneUnit(p.x,.034,c,31.);de=min(un.y,dc);uid=vec3(un.x,c,9.);
  float sv;fd=yardFoot(p,sv);strip=1.-smoothstep(.03,.12,fd+.08*(lo-.5));
  con=1.-.55*exp(-fd/.06);sky=mix(.3,1.,sv);
  laneFinish(settStone(lanePick(uid))*.64,h1(uid+9.1),de,.008,.4,md,g1,g2,0.,strip,pt,px,h1(uid+2.2),col,h,r);
  // Moss in the joints where feet seldom go: green-black, more toward the walls.
  float mo=(1.-smoothstep(.15,.5,de/.008))*smoothstep(.35,.7,lo+.4*(1.-sv))*(1.-smoothstep(.6,1.6,px/.008));col=mix(col,vec3(.03,.045,.02),.6*mo);
  propFloor(p,px,md,col,h,r,con);
#ifdef RAIN
  // The closes' old setts in the rain: their mossed joints full, hollows of standing water, drier along every house's foot.
  {float Lw=.0005+.0003*(mix(.5,md,1.-smoothstep(.3,.6,px*28.))-.5)+.005*smoothstep(.58,.68,.8*ns(vec3(p.x*3.5,p.z*3.5,9.))+.2*ns(vec3(p.x*17.,p.z*15.,2.3)));
  rainFloor(p,px,.008,Lw,.85*(1.-smoothstep(.03,.2,fd+.06*(lo-.5))),.25*(.25+.75*h1(uid+41.)),.0005*(h1(uid+43.)-.5),.0005*(g1-.5),col,h,r);}
#endif
#else
  if(n.y>.7){
    // Hand-set: the rows wander a little.
    float H=.025,v=(p.z+.006*(lo-.5))/H,c=floor(v),dc=min(fract(v),1.-fract(v))*H;
    vec2 un=laneUnit(p.x,.038,c,23.);de=min(un.y,dc);uid=vec3(un.x,c,6.);
    fd=laneFoot(p);strip=1.-smoothstep(.03,.1,fd+.06*(lo-.5));
    wl=exp(-pow((p.x+3.7)/.22,2.))*(.6+.4*lo)*(1.-strip);
    con=1.-.45*exp(-fd/.05);sky=mix(.36,1.,laneSky(p));
    // The double yellow lines (no waiting), primrose, 75 mm wide and 75 mm apart, 100 mm in from the setts' edge over the gutter. Each
    // line is the box filter of its band over two and a half pixels (fwidth across it; narrower, the edges flickered on the moving camera at 18 s), so it never stair-steps and thins to its share far off. The
    // paint is worn: gone in patches along the line, scuffed, and thinner on the setts' worn tops than in their dirt.
    float xe=LG0-p.x,aa=max(2.5*fwidth(xe),1e-5);
    float ln=clamp((xe-.02)/aa+.5,0.,1.)-clamp((xe-.035)/aa+.5,0.,1.)+clamp((xe-.05)/aa+.5,0.,1.)-clamp((xe-.065)/aa+.5,0.,1.);
    if(ln>0.){float wear=(1.-smoothstep(.62,.78,ns(vec3(p.z*2.3,xe*6.,7.))+.2*(md-.5)))*(1.-.4*smoothstep(.45,.75,ns(vec3(p.z*16.,xe*40.,2.))));
      pt=vec4(vec3(.68,.55,.14),ln*wear*.8);}
  }else{
    vec2 un=laneUnit(p.z,.025,0.,29.);de=min(un.y,LSETT-p.y);uid=vec3(un.x,-1.,6.);
    float hs=p.y-LWATER;sky=laneWallSky(p.y,1.,2.1);con=1.-.3*exp(-max(hs,0.)/.02);
  }
  laneFinish(settStone(lanePick(uid)),h1(uid+9.1),de,.007,.3,md,g1,g2,wl,strip,pt,px,h1(uid+2.2),col,h,r);
  if(n.y>.7)propFloor(p,px,md,col,h,r,con);
#ifdef RAIN
  if(n.y>.7){
    // The setts in the rain: water in the joints round the crowns; hollows; a thread of run-off inside the low edge over the gutter,
    // moving down the lane (no puddle on that edge: it drains into the gutter); drier under the eaves.
    float xe=LG0-p.x,Lw=.0004+.0003*(mix(.5,md,1.-smoothstep(.3,.6,px*28.))-.5)+.005*smoothstep(.62,.72,.8*ns(vec3(p.x*3.5,p.z*2.6,4.2))+.2*ns(vec3(p.x*17.,p.z*13.,1.1)));
    float th=exp(-pow((xe-.011-.007*(ns(vec3(p.z*14.,1.,5.))-.5))/(.006+.003*ns(vec3(p.z*6.,4.,5.))),2.));Lw+=th*(.0018+.0005*(1.-smoothstep(.3,.6,px*300.))*ns(vec3(xe*300.,(p.z+uTime*.3)*50.,1.)));
    rainFloor(p,px,.007,Lw,.85*(1.-smoothstep(.03,.16,fd+.05*(lo-.5))),.25*(.2+.8*h1(uid+41.)),.0005*(h1(uid+43.)-.5),.0005*(g1-.5),col,h,r);
    sF0=mix(sF0,.03,th);
  }else{col*=mix(1.,.5,uWet);r=mix(r,.45,uWet);sRef=.14*uWet;sWetD=0.;sWet=0.;}
#endif
  if(n.y<.7&&p.x>LG0-.01){float wb=1.-smoothstep(0.,.006,p.y-LWATER-.006-.01*lo);col=mix(col,vec3(.016,.024,.013),.85*wb);r=mix(r,.45,wb);}
#endif
  sAO=sky*con;}
#endif`,
};

/** The sea's swells, [amplitude, wavelength, direction x, direction z, phase]: the vertex shader and seaHeight() share them. Units, by eye. */
export const WAVES: [number, number, number, number, number][] = [
  [0.1, 11, 0.12, 1, 0],
  [0.05, 6.2, -0.45, 1, 1.7],
  [0.028, 3.6, 0.6, 1, 4.1],
  [0.014, 3.1, -0.9, 0.45, 2.3],
];
const G = 22.7; // gravity in coast units (2.316 units a metre), for deep-water wave speed
const waveTerms = WAVES.map(([a, l, dx, dz, ph]) => {
  const d = Math.hypot(dx, dz);
  const k = (2 * Math.PI) / l;
  return { a, k, dx: dx / d, dz: dz / d, w: Math.sqrt(G * k), ph };
});
/** The sea's height above its rest level at (x, z) and time t. */
export function seaHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const q of waveTerms) h += q.a * Math.sin((q.dx * x + q.dz * z) * q.k - q.w * t + q.ph);
  return h;
}
const WAVE_GLSL = `float seaH(vec2 q,float t,out vec2 g){float h=0.,s;g=vec2(0.);
${waveTerms.map((q) => `s=dot(vec2(${f(q.dx)},${f(q.dz)}),q)*${f(q.k)}-${f(q.w)}*t+${f(q.ph)};h+=${f(q.a)}*sin(s);g+=${f(q.a * q.k)}*cos(s)*vec2(${f(q.dx)},${f(q.dz)});`).join("\n")}
return h;}`;

// ---- one water ----
// The lane's gutter, the culvert and the brook are one water (water.ts holds the level they share). One rule for all of it:
// - its level: the strip's own height (water.ts waterLevel, brookLift), plus the swell toward the sea (WAVES, the sea's own), plus a
//   rise round the letter so it rides in the water, never on it (aqHump: the keel sits SINK under the surface);
// - its surface: ripples carried along the flow (fast down the pipe's slope, fanning out and slowing past the outlet, longer toward the
//   sea), rain rings in the lane that fade a unit into the pipe, drips in the pipe, the boat's wake;
// - its colour: what the water shows of its bed (the gutter's stone, the pipe's concrete, the brook's silt) through its depth, and the
//   sea's own colour where it is deep, each under the light of its place, then the reflection by Fresnel's rule;
// - its reflections, worked out in the shader (no extra pass): the sky's dome, the lane's walls and its end wall with the culvert's
//   dark mouth, the pipe's wall and the daylight of its far end, the brook's banks and trees, and the sun's glint.
/** The water's uniforms, beyond every code surface's: the letter on it (aqHump), its place's sky and light. */
export type WaterUniforms = {
  uBoat: { value: T.Vector4 };
  uBoatR: { value: T.Vector4 };
  /** The letter's half width and half length on the water: [flat x, flat z, boat x, boat z], units (water.ts BOAT_FOOT). */
  uBoatF: { value: T.Vector4 };
  /** The letter's size against the take's, unused, and the strength of the small rings it sends out. Read only where BOAT_REAL is defined
   * (`?look=real`, take.ts makeTown): every other look compiles the shader it always had. */
  uBoatS: { value: T.Vector3 };
  uSkyZ: { value: T.Color };
  uSkyH: { value: T.Color };
  uSkyG: { value: T.Color };
  uSunD: { value: T.Vector3 };
  uSunC: { value: T.Color };
  uAmb: { value: T.Color };
  uEnvI: { value: number };
  uLightB: { value: T.Color };
  uOutZ: { value: T.Color };
  uOutH: { value: T.Color };
};
const AQ_UNIFORMS = "uniform vec4 uBoat;uniform vec4 uBoatR;\n#ifdef BOAT_REAL\nuniform vec4 uBoatF;uniform vec3 uBoatS;\n#endif\nuniform vec3 uSkyZ;uniform vec3 uSkyH;uniform vec3 uSkyG;uniform vec3 uSunD;uniform vec3 uSunC;uniform vec3 uAmb;uniform float uEnvI;uniform vec3 uLightB;uniform vec3 uOutZ;uniform vec3 uOutH;";
// Shared by the vertex and the fragment shader: the rise round the letter, and how much of the sea's swell the brook takes at z.
const AQ_SHARED = /* glsl */ `
${AQ_UNIFORMS}
// The letter's frame: along its heading (a, + ahead) and across (c); e its footprint's distance (1 at its edge). uBoat: x, keel y, z,
// on the water; uBoatR: heading, pitch (nose down), boat (0 the flat sheet, 1 the boat), speed.
vec3 aqFrame(vec2 q){vec2 hd=vec2(sin(uBoatR.x),cos(uBoatR.x));vec2 d=q-uBoat.xz;float a=dot(d,hd),c=d.x*hd.y-d.y*hd.x;
  
#ifdef BOAT_REAL
vec2 hs=mix(uBoatF.xy,uBoatF.zw,uBoatR.z);
#else
vec2 hs=mix(vec2(.26,.33),vec2(.075,.34),uBoatR.z);
#endif
return vec3(a,c,length(vec2(c/hs.x,a/hs.y)));}
float aqHump(vec2 q,float y){
#ifdef BOAT_REAL
return 0.;
#endif
if(uBoat.w<=0.)return 0.;vec3 f=aqFrame(q);
  float tgt=uBoat.y-f.x*sin(uBoatR.y)+mix(-.02,${f(SINK)},uBoatR.z);return max(tgt-y,-.03*uBoatR.z)*(1.-smoothstep(.7,1.2,f.z))*uBoat.w;}
float aqSwellW(float z){return 1.-smoothstep(${f(BROOK.sea[1])},${f(BROOK.sea[0])},z);}
// Where it runs out over the sea the brook stands a little above it (the sea's 1-unit grid lifts its troughs by up to 2.5 cm, the letter sinks it by up to 3).
float aqOver(float z){return ${f(BROOK.over)}*aqSwellW(z);}
`;
const AQ_VERTEX = /* glsl */ `{float b=transformed.y;
#ifndef TOWN
vec2 sg0;b+=seaH(vWP.xz,uTime,sg0)*aqSwellW(vWP.z)+aqOver(vWP.z);
#endif
b+=aqHump(vWP.xz,b);float dy=b-transformed.y;transformed.y+=dy;vWP.y+=dy;}`;
const AQ_GLSL = /* glsl */ `
${LEVEL_GLSL}
const float AQ_LX=${f(LANE_X)},AQ_R=${f(PIPE_R)},AQ_SEA=${f(SEA_Y)},AQ_OZ=${f(OUTLET[2])},AQ_END=${f(END_Z)};
// Value noise with its slope (iq): x the value, yz its derivatives.
vec3 aqN(vec2 x){vec2 i=floor(x),f=fract(x);vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
  float a=h1(vec3(i,.5)),b=h1(vec3(i+vec2(1,0),.5)),c=h1(vec3(i+vec2(0,1),.5)),d=h1(vec3(i+vec2(1,1),.5));
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx));}
// The surface's height at q, without its ripples: the strip's level (the brook's tongue out of the pipe) and the swell. The letter's
// rise (aqHump) moves the vertices only: it lies under the hull, and in the shading its slopes showed as a dark ring round the boat.
// The tongue out of the pipe tips the shading's normal by only .4 of its slope: in full, the banks' reflections bent round it in arcs.
float aqS(vec2 q){
#ifdef TOWN
  float b=aqLevel(q.y);
#else
  float w=.42+.9*smoothstep(0.,2.5,AQ_OZ-q.y);float dd=(q.x-AQ_LX)/w;float b=AQ_SEA+.4*(aqLevel(q.y)-AQ_SEA)*exp(-dd*dd);
  vec2 sg;b+=seaH(q,uTime,sg)*aqSwellW(q.y);
#endif
  return b;}
// The slope of ripples carried along fd at speed sp (two phases, each restarting while the other is at full weight), stretched along
// the flow by st (1 round, .5 twice as long along it); sc their scale (per unit), amp their height.
vec2 aqRip(vec2 q,vec2 fd,float sp,float sc,float amp,float st){vec2 rt=vec2(fd.y,-fd.x);vec2 G=vec2(0.);vec2 k=vec2(sc,sc*st);
  for(int i=0;i<2;i++){float ph=fract(uTime*.5+float(i)*.5);float wt=1.-abs(2.*ph-1.);vec2 o=q-fd*sp*ph*2.;
    vec2 l=vec2(dot(o,rt),dot(o,fd))*k+float(i)*vec2(17.3,9.1);vec3 a=aqN(l),b=aqN(l*2.3+3.7);vec2 g=a.yz*k+.4*b.yz*k*2.3;
    G+=wt*(g.x*rt+g.y*fd);}
  return G*amp;}
// The slope of rings where drops land: cells of size cell, a share dens of them live, each ring every 1/rate s.
vec2 aqRings(vec2 q,float cell,float rate,float dens,float seed){vec2 g=q/cell,c0=floor(g);vec2 G=vec2(0.);
  for(int a=-1;a<2;a++)for(int b=-1;b<2;b++){vec2 c=c0+vec2(float(a),float(b));if(h1(vec3(c,seed+5.))>dens)continue;
    float tt=fract(uTime*rate+h1(vec3(c,seed+7.)));vec2 v=g-c-vec2(h1(vec3(c,seed+1.)),h1(vec3(c,seed+2.)));float r=max(length(v),1e-4);
    float d=r-tt*.8;G+=exp(-d*d/.004)*(1.-tt)*(-2.*d/.004)*v/r;}
  return G/cell;}
// The boat's wake: two arms at Kelvin's angle and short waves across its track behind it, steady in its own frame.
float aqWake(vec2 q){vec3 f=aqFrame(q);
#ifdef BOAT_REAL
f.xy/=uBoatS.x;
#endif
float bh=-f.x;if(bh<=0.)return 0.;float c=abs(f.y);float arm=c-bh*.36;float w=.012+.05*bh;
  float e=exp(-arm*arm/(w*w))*exp(-bh*1.1)+.6*exp(-c*c/(.004+.03*bh))*exp(-bh*2.2);return e*sin((bh+.5*c)*52.)*smoothstep(0.,.1,bh);}
// The sky's dome as its place draws it (coast.ts sky, take.ts skyDome), as the environment reflects it.
vec3 aqSky(vec3 d,vec3 zen,vec3 hor){float y=max(d.y,0.);vec3 c=mix(hor,zen,pow(y,.45));float s=max(dot(d,uSunD),0.);
  return c+uSkyG*(pow(s,6.)*.5+pow(s,40.))*smoothstep(-.2,.05,d.y+.1);}
// The light at p, the light under which its water and its bed are seen.
vec3 aqLight(vec3 p,float inP){
#ifdef TOWN
  return mix(uAmb,uAmb*(exp(-length(p-uA)*2.2)+.015)+uLightB*exp(-length(p-uB)*1.7),inP);
#else
  return uAmb+uSunC*max(uSunD.y,0.)/3.14159;
#endif
}
// What the brook reflects along d from p, under the light L: the sky, the banks either side where a ray runs low across, the trees
// above them, and toward the sea the open sky. Each edge is softened by how far off it is seen, so the ripples do not comb it.
vec3 aqCoast(vec3 p,vec3 d,vec3 zen,vec3 hor,vec3 L,float envK){
  vec3 c=aqSky(d,zen,hor)*envK;
  if(abs(d.x)>1e-4){float dx=p.x-AQ_LX;float shore=1.-smoothstep(-78.,-68.,p.z);
    float t=(sign(d.x)*3.3-dx)/d.x;vec3 h=p+d*t;float top=AQ_SEA+(.55+.3*sin(h.z*.37+sign(d.x)))*(1.-shore);float soft=.04+.03*max(t,0.);
    vec3 g=mix(vec3(.13,.21,.06),vec3(.26,.33,.11),ns(vec3(h.z*.6,h.y*4.,1.)));
    g=mix(g,vec3(.42,.38,.29),(1.-smoothstep(AQ_SEA,top-.2,h.y))*.6)*L*.3;
    float onBank=t>0.?smoothstep(-soft,soft,top-h.y):0.;
    float t2=(sign(d.x)*11.-dx)/d.x;vec3 h2=p+d*t2;float tr=smoothstep(-72.,-69.,h2.z)*(1.-smoothstep(-45.,-42.,h2.z))*(1.-shore)*step(0.,t2);
    float s2=.1+.03*max(t2,0.);float leaf=smoothstep(.35,.6,fbm(vec3(h2.yz*.45,sign(d.x)*3.)));
    float crown=smoothstep(AQ_SEA+4.8-s2,AQ_SEA+5.6+s2,h2.y)*(1.-smoothstep(AQ_SEA+10.-s2,AQ_SEA+11.+s2,h2.y));
    float trunk=(1.-smoothstep(AQ_SEA+5.-s2,AQ_SEA+5.5+s2,h2.y))*smoothstep(.62,.78,ns(vec3(h2.z*1.3,0.,2.)));
    c=mix(c,vec3(.06,.11,.03)*L*.35,leaf*crown*tr);c=mix(c,vec3(.12,.09,.06)*L*.25,trunk*tr);
    c=mix(c,g,onBank);}
  return c;}
// What the water reflects along d from p.
vec3 aqEnv(vec3 p,vec3 d,float inP){
#ifdef TOWN
  vec3 sky=aqSky(d,uSkyZ,uSkyH);
  // The lane: its two rows of fronts, their eaves, their windows; the end wall, its coping and the culvert's mouth in it.
  vec3 lane=sky;float tb=1e9;
  if(abs(d.x)>1e-4){float xw=d.x<0.?${f(LANE_PLAN.road - 0.15)}:${f(LANE_PLAN.houseBack - 0.2)};float t=(xw-p.x)/d.x;vec3 h=p+d*t;
    if(t>0.&&h.y<-2.9+.4*h1(vec3(floor(h.z/2.3),3.,1.))&&h.z>AQ_END){tb=t;
      float win=step(.55,fract(h.z/1.15+.3))*step(.35,fract((h.y+8.95)/1.25))*step(-8.2,h.y);
      vec3 st=mix(vec3(.16,.13,.1),vec3(.2,.1,.07),step(.5,h1(vec3(floor(h.z/2.3),xw,2.))));
      lane=st*(.45+.55*smoothstep(-9.,-4.,h.y))*mix(1.,.35,win)*uAmb*.6;}}
  // The pipe: its wall, lit as the wall is (near its ends, with its dim sheen of the sky), or its far end's daylight where the outlet
  // is in sight. Worked out in the lane too, just short of the mouth: there the culvert's opening in the end wall shows it.
  vec3 pipe=vec3(0.);
  if(inP>0.||(p.z<AQ_END+1.5&&d.z<0.)){float s=(aqMid(p.z+.1)-aqMid(p.z-.1))/.2;vec3 A=normalize(vec3(0.,-s,-1.));vec3 o=p-vec3(AQ_LX,aqMid(p.z),p.z);
    vec3 oP=o-dot(o,A)*A,rP=d-dot(d,A)*A;float a=max(dot(rP,rP),1e-5),b=2.*dot(oP,rP),c=dot(oP,oP)-AQ_R*AQ_R;
    float t=(-b+sqrt(max(b*b-4.*a*c,0.)))/(2.*a);vec3 h=p+d*t;
    float hab=h.y-aqLevel(h.z);pipe=vec3(.42,.41,.38)*.9*uAmb*(clamp(exp(-length(h-uA)*2.2)+exp(-length(h-uB)*1.7)+.015,0.,1.)+.1)*mix(.45,1.,smoothstep(.02,.1,hab));
    if(d.z<-1e-4){float to=(AQ_OZ-p.z)/d.z;vec3 q=p+d*to;float rq=length(q.xy-uB.xy);if(to>0.&&rq<AQ_R){
      float vis=1.-smoothstep(AQ_R*.93,AQ_R,rq);
      for(int i=1;i<6;i++){vec3 m=p+d*to*float(i)/6.;vis*=1.-smoothstep(AQ_R*.9,AQ_R*.98,length(vec2(m.x-AQ_LX,m.y-aqMid(m.z))));}
      pipe=mix(pipe,aqCoast(q,d,uOutZ,uOutH,uLightB,1.),vis);}}}
  if(d.z<-1e-4){float t=(AQ_END-p.z)/d.z;vec3 h=p+d*t;
    if(t>0.&&t<tb&&h.y<${f(COPE_Y + 0.09)}+1.2&&h.x>${f(LANE_PLAN.road - 0.4)}&&h.x<${f(LANE_PLAN.kerb + 0.6)}){
      float m=length(h.xy-vec2(AQ_LX,${f(MOUTH[1])}));
      lane=h.y<${f(COPE_Y + 0.09)}?vec3(.15,.14,.12)*uAmb*.55*(.55+.45*smoothstep(-9.,-7.4,h.y)):vec3(.11,.1,.09)*uAmb*.5;
      lane=mix(pipe,lane,smoothstep(AQ_R-.02,AQ_R+.06,m));}}
  return mix(lane,pipe,inP);
#else
  return aqCoast(p,d,uSkyZ,uSkyH,aqLight(p,0.),mix(1.,uEnvI,aqSwellW(p.z)));
#endif
}
// The bed under p: its height and colour (the gutter's wet stone, the pipe's slimed concrete, the brook's silt and pebbles).
float aqBed(vec3 p,float inP,out vec3 col){
#ifdef TOWN
  float s=fbm(vec3(p.xz*14.,2.));
  float dx=p.x-AQ_LX;float pf=aqMid(p.z)-sqrt(max(AQ_R*AQ_R-dx*dx,0.));
  col=mix(vec3(.05,.048,.045)*(.8+.4*s),vec3(.09,.1,.075)*(.75+.5*s),inP);return mix(${f(STREET_Y - 0.02)},pf,inP);
#else
  float off=abs(p.x-AQ_LX);float bank=clamp((off-2.)/2.,0.,1.);float b=bank*bank*(3.-2.*bank);
  float g=-10.85+b*(1.25+.5*sin(p.x*.21+1.)*sin(p.z*.17)*min(off/10.,1.));float sh=clamp((-70.-p.z)/9.,0.,1.);sh=sh*sh*(3.-2.*sh);
  float pb=smoothstep(.55,.75,ns(vec3(p.xz*9.,4.)));float s=fbm(vec3(p.xz*3.,5.));
  col=mix(vec3(.2,.16,.1),vec3(.3,.27,.22),pb)*(.7+.6*s);col=mix(col,vec3(.11,.14,.07),.5*smoothstep(.5,.7,fbm(vec3(p.xz*1.3,6.))));
  return g+(-10.5-.12*max(-74.-p.z,0.)-g)*sh;
#endif
}
/** The water at p seen from the camera (linear, before fog), and how much of it covers (the brook fades out over the sea). */
vec3 aqShade(vec3 p,out float alpha){
  vec2 q=p.xz;alpha=1.;
#ifdef TOWN
  float inP=1.-smoothstep(AQ_END-.02,AQ_END+.25,p.z);float slope=(aqLevel(q.y+.1)-aqLevel(q.y-.1))/.2;
  vec2 fd=vec2(0.,-1.);float sp=1.6+5.5*slope;
  // In the lane small ripples under the rain. Down the pipe's slope the water runs fast and broken (no mirror holds on it); at the
  // slope's foot it boils white. Rain rings fade out a unit into the pipe; drips from the crown ring the water now and then.
  float rush=smoothstep(.12,.4,slope);float foot=smoothstep(.12,.4,aqLevel(q.y+.7)-aqLevel(q.y))*(1.-rush);
  float out_=exp(-max(p.z-AQ_OZ,0.)*1.4);
  // The lip: at the culvert's mouth the lane's water drops over the gutter's edge into the pipe and runs fast and broken for a
  // metre or so, streaked with foam that the lane's daylight through the mouth lights.
  float lip=smoothstep(AQ_END-1.9,AQ_END-.6,p.z)*(1.-smoothstep(AQ_END-.05,AQ_END+.35,p.z));
  vec2 G=aqRip(q,fd,sp+3.*lip,mix(9.,mix(6.,11.,rush),inP),mix(.0022,.006+.03*rush+.012*foot+.009*out_,inP)+.012*lip,mix(.5,.35,rush)-.15*lip);
  float rain=smoothstep(AQ_END-1.,AQ_END+.3,p.z);
  vec2 Gr=.0016*rain*aqRings(q,.11,1.1,.6,0.)+.0016*(1.-rain)*inP*aqRings(q,.42,.3,.35,11.);G+=Gr;
  float murk=1.,deep=0.;
#else
  float inP=0.;float dz=max(AQ_OZ-q.y,0.);
  // Out of the pipe the flow fans out and slows; its ripples, rough at the outlet, calm and lengthen toward the sea. The silt the
  // rain brought down settles out along the brook, so the water clears toward the sea.
  vec2 fd=normalize(vec2((q.x-AQ_LX)*.45*exp(-dz/3.),-1.));float sp=mix(2.4,.6,smoothstep(0.,14.,dz));
  float sea=aqSwellW(q.y);float foot=exp(-dz*1.4)*exp(-pow((q.x-AQ_LX)/(.4+.4*dz),2.));
  vec2 G=aqRip(q,fd,sp,mix(6.,2.6,sea),mix(.0018+.009*foot,.004,sea),mix(.5,.85,smoothstep(0.,4.,dz)));
  float murk=1.-smoothstep(1.,22.,dz);vec2 Gr=vec2(0.);
  // Toward the sea the water deepens into the sea's own look (dark): its reflection weakens as it goes, to the sea's
  // own brightness where it runs out over the sea (else the brook's end stood three times as bright as the sea, a seam at 29 s).
  float deep=1.-smoothstep(-74.,-50.,q.y);
#endif
  // The letter: its wake (steady in its frame) and the water's rise round it.
  float e=.012;
  // In the pipe and just out of it (z over -44) the wake is a third as strong: right behind the boat, under the camera, its curved
  // crests bent the banks' reflections into arcs round the frame's foot at 24.5 s.
  if(uBoat.w>0.){float wk=min(uBoatR.w/2.,1.)*uBoat.w*uBoatR.z*.0025*mix(.35,1.,1.-smoothstep(-46.,-44.,q.y));

#ifdef BOAT_REAL
    float ew=e*uBoatS.x;G+=wk*uBoatS.x*vec2(aqWake(q+vec2(ew,0.))-aqWake(q-vec2(ew,0.)),aqWake(q+vec2(0.,ew))-aqWake(q-vec2(0.,ew)))/(2.*ew);
    if(uBoatS.z>0.){vec2 bd=q-uBoat.xz;float m=aqFrame(q).z;G+=uBoatS.z*uBoat.w*smoothstep(.95,1.2,m)*exp(-max(m-1.,0.)*1.1)*cos(m*9.-uTime*7.)*bd/max(length(bd),1e-4);}
#else
    G+=wk*vec2(aqWake(q+vec2(e,0.))-aqWake(q-vec2(e,0.)),aqWake(q+vec2(0.,e))-aqWake(q-vec2(0.,e)))/(2.*e);
#endif
}
  float sx=(aqS(q+vec2(e,0.))-aqS(q-vec2(e,0.)))/(2.*e),sz=(aqS(q+vec2(0.,e))-aqS(q-vec2(0.,e)))/(2.*e);
  vec3 n=normalize(vec3(-sx-G.x,1.,-sz-G.y));
  vec3 v=normalize(cameraPosition-p);if(dot(n,v)<.02)n=normalize(n+v*(.02-dot(n,v)));
  vec3 rd=reflect(-v,n);float nv=max(dot(n,v),0.);float F=.02+.98*pow(1.-nv,5.);
  vec3 L=aqLight(p,inP);
  // Through the water: its bed, dimmed by the depth it is seen through, and the water's own colour where deep: a dark silted grey
  // where the rain has stirred it (the lane, the pipe, the brook's first stretch), the sea's own colour where it has cleared.
  vec3 bed;float depth=max(p.y-aqBed(p,inP,bed),0.);float path=depth*(1.+1./max(nv,.08));
  vec3 tr=exp(-mix(vec3(7.,4.2,3.6),vec3(11.,10.5,10.),murk)*path);
  vec3 body=bed*tr+mix(vec3(.02,.05,.06),vec3(.014,.016,.015),murk)*(1.-tr);
#ifdef TOWN
  // The lane's water is deep in silt and seen from above it is near black (it would read grey from the drop at 17 s). In the pipe the
  // runoff is churned, a grey-brown cloud of silt that the daylight from either end lights (it was black, and the boat rode on a void).
  body=mix(body*.4,bed*tr+vec3(.07,.066,.055)*(1.-tr),inP);
#endif
#ifdef TOWN
  body=mix(body,vec3(.32,.33,.32),.5*foot*smoothstep(.5,.75,fbm(vec3(q*vec2(16.,5.)-vec2(0.,uTime*2.5),uTime)))*inP);
  body*=1.+.6*rush*inP*smoothstep(.45,.7,fbm(vec3(q*vec2(22.,4.)-vec2(0.,uTime*4.),uTime*.7)));
  if(lip>0.){float fm=smoothstep(.5,.78,fbm(vec3(q.x*34.,q.y*3.5-uTime*3.2,uTime*.9)))*(.6+.4*ns(vec3(q*vec2(60.,9.)-vec2(0.,uTime*3.2),2.)));
    body=mix(body,vec3(.34,.33,.3),.6*fm*lip);}
#endif
  vec3 env=aqEnv(p,rd,inP);
  // The letter's own reflection: where the reflected ray crosses the upright plane through it (square to the view), inside its
  // outline as seen from here (stern on, a narrow hull under a peak; side on, the long hull), the water shows the paper.
  if(uBoat.w>0.){vec3 bp=vec3(uBoat.x,uBoat.y,uBoat.z);vec2 tc=cameraPosition.xz-bp.xz;vec3 nb=vec3(normalize(tc+vec2(1e-4,0.)),0.).xzy;
    float dn=dot(rd,nb);if(dn<-1e-3){float t=dot(bp-p,nb)/dn;if(t>0.){vec3 h=p+rd*t;vec2 hd=vec2(sin(uBoatR.x),cos(uBoatR.x));
      float side=abs(hd.x*nb.z-hd.y*nb.x);float u=abs(dot(h.xz-bp.xz,vec2(-nb.z,nb.x)));float y=h.y-bp.y;
#ifdef BOAT_REAL
u/=uBoatS.x;y/=uBoatS.x;
#endif

      float hull=mix(.135,.36,side),keel=mix(.0,.16,side)*uBoatR.z;float sail=mix(.31,.2,side)*uBoatR.z+.004;
      float w=y<.11?mix(keel,hull,clamp(y/.11,0.,1.)):hull*max(1.-(y-.11)/max(sail-.11,.01),0.);w=mix(mix(.25,.33,side),w,uBoatR.z);
      float k=(1.-smoothstep(-.006,.006,u-w))*step(-.01,y)*step(y,max(sail,.02))*uBoat.w;
      vec3 paper=vec3(.62,.6,.55)*aqLight(bp,inP)*${f(Math.PI)};env=mix(env,paper,k*.85);}}}
  vec3 col=body*L*(1.-F)+env*F*(1.-.98*deep);
  // A ring's near flank, tipped toward the eye, mirrors the sky higher up than the flat water round it: a bright arc on the black
  // (seen from above the rain-struck lane reads by its rings). Its far flank mirrors the fronts and stays dark.
  col+=aqSky(vec3(0.,1.,0.),uSkyZ,uSkyH)*min(max(dot(Gr,normalize(v.xz+vec2(1e-4,0.))),0.)*.6,.2);
#ifdef TOWN
  // In the pipe the flowing surface catches the light of its two ends: glints that run with the water.
  vec3 hm=normalize(normalize(uA-p)+v),ho=normalize(normalize(uB-p)+v);
  col+=(uAmb*pow(max(dot(n,hm),0.),90.)*exp(-length(p-uA)*.5)+uLightB*pow(max(dot(n,ho),0.),90.)*exp(-length(p-uB)*.5))*1.2*inP;
#endif
  // The meniscus: a thin bright line where the water climbs the letter.
  if(uBoat.w>0.){float m=aqFrame(q).z;col+=aqEnv(p,normalize(rd+vec3(0.,.25,0.)),inP)*.05*exp(-pow((m-1.02)/.06,2.))*uBoat.w*uBoatR.z;}
#ifndef TOWN
  // The sun's glint (as the sea's: GGX, roughness .12).
  vec3 hv=normalize(uSunD+v);float nh=max(dot(n,hv),0.),nl=max(dot(n,uSunD),0.);float a2=.0002;float dg=nh*nh*(a2-1.)+1.;
  col+=uSunC*(a2/(3.14159*dg*dg))*(.02+.98*pow(1.-max(dot(v,hv),0.),5.))*.25*nl/max(nv,.1);
  alpha=smoothstep(${f(BROOK.fade[1])},${f(BROOK.fade[0])},q.y);
#endif
  return col;}
`;

/** The scans a wall can read (surfaces.ts SCANS), in the order of the shader's uScanL and uScanT. */
/** The noise and the scans' reading (NOISE), for the old town's surfaces (oldtown-look.ts). */
export const CODE_NOISE = NOISE;
export const WALL_SCANS = ["brick", "ashlar", "rubble", "harl"] as const;
export type WallScan = (typeof WALL_SCANS)[number];
/** The loaded scans: each set's textures (in its files' order), the mean of its tone, one tile's size in the scene's units and, for a
 * coursed scan, where its bed joints fall up the tile (surfaces.ts SCANS). */
export type ScanInput = Partial<Record<WallScan, { tex: T.Texture[]; meanL: number; tile: number; courses?: readonly number[] }>>;
// The scans' samplers: one picture each (brick its colour, the others a detail picture).
const SCAN_SAMPLERS: Record<WallScan, string[]> = { brick: ["uSBrick"], ashlar: ["uSAshlar"], rubble: ["uSRubble"], harl: ["uSHarl"] };

/** `window` is the town's window pane (windowMaterial); every other kind is a surface in KINDS. */
export type CodeKind = (keyof typeof KINDS & string) | "window";

// The town's slates: at dawn (wet, uWet > 0) the roof's second family is a blue-grey, not purple (a* +0.1, b* -2.6, C* 2.6
// under neutral light); under the overcast dome's light (take.ts DAWN) its purple read violet across the 15 s roof. The night's slate
// keeps its colour. The cottage's slates at the coast keep the plain slate's program byte for byte, so the town's are a program of their
// own (define TOWN), its one line swapped here rather than an #ifdef in the shared text.
const SLATE_FAM2 = "fam<.8?vec3(.17,.145,.178):";
// The town's slates in the rain (RAIN). A wet roof is one dark slate, its sheen whole: every slate darkens alike (only a
// tenth apart), and each lies a little twisted, so the sky's reflection breaks slate by slate without the roof turning into a patchwork
// of glossy and dull slates. Water sheets down the fall line in runs a hand wide, moving down, flat and glossier than the slate round
// them; they fade to their share once a run is under about two pixels. The eaves' last course carries the most water and glints. Lichen
// and moss drink the rain and stay duller, a little. Drops splash. Far off (k 0) the roof takes the slates' mean.
const SLATE_RAIN = /* glsl */ `
#ifdef RAIN
  {float hs=h1(vec3(row,sl,id.z+11.));
  float ks=1.-smoothstep(.3,.7,px*14.);
  float sheet=ks*smoothstep(.52,.75,ns(vec3(ut*14.,p.y*1.5+uTime*.6,id.x*5.+id.z)));
  float eavw=exp(-max(eav,0.)/.035),lip=.7*exp(-max(eav,0.)/.006);
  float film=max(clamp(.72+.16*(hs-.5)*k+.25*sheet,0.,1.)*(1.-.25*lich)*(1.-.45*moss),eavw);
  col*=mix(1.,.3*(1.+.1*(hs-.5)*k)*(1.-.3*sheet),uWet);r=mix(r,.25,uWet);
  sTilt=k*(1.-sheet)*(1.-eavw)*.04*vec3(h1(vec3(row,sl,id.x+13.))-.5,0.,h1(vec3(row,sl,id.x+15.))-.5);
  // The eaves' lip is rounded and full of water: some of it always faces between the eye and the open sky, so it glints along the roof.
  sTilt+=3.*lip*normalize(normalize(cameraPosition-vWP)+vec3(0.,1.,0.));
  // The film lies smooth over the slate's grain: its reflection takes the slate's twist, not the fine bump.
  sRef=uWet*film;sF0=.1+.15*sheet+.35*eavw;sFlat=.85;sSpec*=1.-.7*sRef;sWetD=0.;sWet=0.;
  sSplash=vec3(.22)*rainSplash(vec2(ut,p.y*1.6),px)*k;}
#endif`;
const TOWN_SLATE = ((): string => {
  const k = KINDS["slate"]!;
  if (k.split(SLATE_FAM2).length !== 2) throw new Error("bar 02: the slate's second family is not where the town's slate swaps it");
  const end = "r=sqrt(r*r+.04*(1.-k));}";
  if (k.split(end).length !== 2) throw new Error("bar 02: the slate's end is not where the town's rain goes");
  return k.replace(SLATE_FAM2, "fam<.8?(uWet>0.?vec3(.151,.157,.17):vec3(.17,.145,.178)):").replace(end, "r=sqrt(r*r+.04*(1.-k));" + SLATE_RAIN + "\n}");
})();
/** `canyon`: the town's walls darken in the gaps between houses (sky occlusion, indirect light only). `lit`: the share of the town's windows lit.
 * `scans`: the scanned walls (SCANS) the surface reads; each compiles in its own branch (SCAN_<SET>). */
/** A wall's tint of each family (brick, ashlar, rubble, harl, linear channel gains) and the spread of its houses' tone (0.12: from
 * 0.88 to 1.12 of the mean), both uniforms, so the night's walls and the dawn's share one program. */
export type FamilyTint = { fam: readonly (readonly [number, number, number])[]; spread: number };
/** `lane`: the lane's floor and end wall (StoneWet, CobbleWet): per-unit paving, the lane's sky and contact darkening (LANE_KINDS), the
 * fronts' feet set at load (setLaneFeet). `yard` (with `lane`, on the cobble): the closes' ground, darkening toward every house's foot
 * (setYardFeet). */
export type Coded = { kind: CodeKind; wet?: number; town?: boolean; brick?: boolean; tint?: number; grain?: "y" | "z"; scale?: number; canyon?: boolean; lit?: number; scans?: readonly WallScan[]; family?: FamilyTint; lane?: boolean; yard?: boolean; rain?: boolean };
/** No tint: every family as the code draws it. */
export const FAMILY_PLAIN: FamilyTint = { fam: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]], spread: 0.12 };
/** Every code material carries these: the scene's clock, which way its water runs, how hard it rains, two points (the pipe's ends). */
export type CodeUniforms = { uTime: { value: number }; uFlow: { value: T.Vector2 }; uRain: { value: number }; uA: { value: T.Vector3 }; uB: { value: T.Vector3 }; uWet: { value: number }; uS: { value: number }; uLit: { value: number } };

/** The defines a code surface compiles with, all in one object (grain once replaced brick). The program's key names every one. */
export function codeDefines(c: Coded): Record<string, string> {
  const d: Record<string, string> = {};
  if (c.brick) d["BRICK"] = "";
  if (c.grain) d["GRAIN_" + c.grain.toUpperCase()] = "";
  if (c.canyon) d["CANYON"] = "";
  if (c.town) d["TOWN"] = "";
  for (const set of c.scans ?? []) d["SCAN_" + set.toUpperCase()] = "";
  if (c.lane) d["LANE"] = "";
  if (c.lane && c.yard) d["YARD"] = "";
  if (c.rain) d["RAIN"] = "";
  return d;
}
/** The program key of a code surface: its kind and every define. Wetness, tint and scale are uniforms, so they share it. */
export function codeKey(c: Coded): string {
  if (c.kind === "window") return "window-" + (c.lit ?? 0);
  return "code-" + c.kind + Object.keys(codeDefines(c)).sort().map((k) => "-" + k).join("");
}

// What every code surface knows of its point. vWP, vWN: the world point and its face's normal (under instancing, the normal goes through the
// inverse transpose of the instance's turn and scale, as three.js's own does, so a house scaled per axis still lights right). vIP: the
// piece's origin. vLP: the point in the piece's own frame, before its instance matrix (a house's own storeys and faces). vIX: the
// instance's scale on each axis (1 for a plain mesh).
const VARY = "varying vec3 vWP;varying vec3 vWN;flat varying vec3 vIP;varying vec3 vLP;flat varying vec3 vIX;varying vec3 vLN;varying vec2 vQ;";
const PLACE = /* glsl */ `#ifdef USE_INSTANCING
mat4 cw=modelMatrix*instanceMatrix;mat3 cim=mat3(instanceMatrix);vec3 con=cim*(objectNormal/vec3(dot(cim[0],cim[0]),dot(cim[1],cim[1]),dot(cim[2],cim[2])));
vWN=normalize(mat3(modelMatrix)*con);vIX=vec3(length(cim[0]),length(cim[1]),length(cim[2]));
#else
mat4 cw=modelMatrix;vWN=normalize(mat3(cw)*objectNormal);vIX=vec3(1.);
#endif
vWP=(cw*vec4(transformed,1.)).xyz;vIP=(cw*vec4(0,0,0,1)).xyz;vLP=transformed;vLN=objectNormal;vQ=uv;`;

// vIP (the piece's origin) is passed flat: blended between vertices it wobbled in its last digits, and a piece whose origin sat on a
// whole step of the id grid (the cottage door, x 5.0) flipped id from pixel to pixel, so its colour came out as a grid of dots.
/** A lit material whose colour, bumps and roughness come from `kind`. `wet` (0 to 1) darkens it and makes it shine. */
export function codeMaterial(THREE: typeof T, c: Coded, scan: ScanInput = {}): T.MeshStandardMaterial {
  if (c.kind === "window") return windowMaterial(THREE, c.lit ?? 0);
  const kind = c.kind;
  const body = c.lane ? LANE_KINDS[kind] : c.town && kind === "slate" ? TOWN_SLATE : KINDS[kind];
  if (body === undefined) throw new Error("bar 02: no surface code for " + kind + (c.lane ? " on the lane" : ""));
  const m = new THREE.MeshStandardMaterial({ color: c.tint ?? 0xffffff, roughness: 1, metalness: 0 });
  const defs = codeDefines(c);
  if (Object.keys(defs).length) m.defines = { ...m.defines, ...defs };
  const u: CodeUniforms = { uTime: { value: 0 }, uFlow: { value: new THREE.Vector2() }, uRain: { value: 0 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uWet: { value: c.wet ?? 0 }, uS: { value: c.scale ?? 1 }, uLit: { value: c.lit ?? 0 } };
  m.userData["u"] = u;
  // The scans: one sampler per picture, and each set's tone mean and tile size (scene units) in WALL_SCANS order.
  const su: Record<string, { value: unknown }> = { uScanL: { value: new THREE.Vector4(1, 1, 1, 1) }, uScanT: { value: new THREE.Vector4(1, 1, 1, 1) } };
  let scanDecl = "uniform vec4 uScanL;uniform vec4 uScanT;";
  if (kind === "wall") {
    const ft = c.family ?? FAMILY_PLAIN;
    if (ft.fam.length !== WALL_SCANS.length) throw new Error("bar 02: a wall's family tint needs one gain per family");
    su["uFamT"] = { value: ft.fam.map(([r, g, b]) => new THREE.Vector3(r, g, b)) };
    su["uSpread"] = { value: ft.spread };
  }
  if (c.lane) {
    // The fronts' feet and the lane's mean sides (setLaneFeet), and the closes' grid of feet (setYardFeet): set once, at load.
    const far = (): T.Vector4 => new THREE.Vector4(1e3, 1e3, 1e3, 0);
    su["uFeetS"] = { value: Array.from({ length: LANE_FEET_N }, far) };
    su["uFeetP"] = { value: Array.from({ length: LANE_FEET_N }, far) };
    su["uLaneSky"] = { value: new THREE.Vector4(-1e3, 0, 1e3, 0) };
    su["uLaneEdge"] = { value: new THREE.Vector2(-1e3, 1e3) };
    // The props on the floor (setPropFloor): none until set.
    su["uPropFoot"] = { value: Array.from({ length: PROP_FEET_N }, () => new THREE.Vector4(1e3, 1e3, 0, 0)) };
    su["uManhole"] = { value: new THREE.Vector3(1e3, 1e3, 0) };
    su["uGully"] = { value: new THREE.Vector4(1e3, 1e3, 0, 0) };
    su["uCover"] = { value: Array.from({ length: PROP_COVERS_N }, () => new THREE.Vector4(1e3, 1e3, 0, 0)) };
    if (c.yard) {
      const none = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
      su["uFeet"] = { value: none };
      su["uLand"] = { value: new THREE.Vector4(1e3, 1e3, 0, 0) };
      su["uLandTop"] = { value: 0 };
    }
    m.userData["lane"] = su;
  }
  if (kind === "water") {
    const C = (): T.Color => new THREE.Color(0, 0, 0);
    const wu: WaterUniforms = {
      uBoat: { value: new THREE.Vector4() },
      uBoatR: { value: new THREE.Vector4() },
      uBoatF: { value: new THREE.Vector4(...BOAT_FOOT) },
      uBoatS: { value: new THREE.Vector3(1, 1, 0) },
      uSkyZ: { value: C() },
      uSkyH: { value: C() },
      uSkyG: { value: C() },
      uSunD: { value: new THREE.Vector3(0, 1, 0) },
      uSunC: { value: C() },
      uAmb: { value: C() },
      uEnvI: { value: 1 },
      uLightB: { value: C() },
      uOutZ: { value: C() },
      uOutH: { value: C() },
    };
    Object.assign(su, wu);
    m.userData["water"] = wu;
  }
  for (const set of c.scans ?? []) {
    const e = scan[set];
    if (!e) throw new Error("bar 02: the scan " + set + " was not loaded");
    const k = WALL_SCANS.indexOf(set);
    (su["uScanL"]!.value as T.Vector4).setComponent(k, e.meanL);
    (su["uScanT"]!.value as T.Vector4).setComponent(k, e.tile);
    // A coursed scan's course number within its tile (0 at the tile's foot), from its bed joints: scanCourse_<set>(v), v 0 to 1. And
    // one of its bed joints (the tile's edge, 0, among them), picked by h (0 to 1): scanEdge_<set>(h).
    const cs = e.courses ?? [];
    scanDecl += "float scanCourse_" + set + "(float v){return " + (cs.length ? cs.map((c) => "step(" + f(c) + ",v)").join("+") : "0.") + ";}";
    scanDecl += "float scanEdge_" + set + "(float h){float i=floor(h*" + f(cs.length + 1) + ");return " + cs.map((c, i) => "i>" + f(i + 0.5) + "?" + f(c) + ":").reverse().join("") + "0.;}";
    // And the middle of the course v lies in, as v (scanMid_<set>), so a weathering term can be read once per course, not cut across it.
    if (cs.length) scanDecl += "float scanMid_" + set + "(float v){float a=0.,b=1.;" + cs.map((c) => "if(v>=" + f(c) + ")a=" + f(c) + ";else b=min(b," + f(c) + ");").join("") + "return .5*(a+b);}";
    SCAN_SAMPLERS[set].forEach((name, i) => {
      su[name] = { value: e.tex[i] };
      scanDecl += "uniform sampler2D " + name + ";";
    });
  }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, su);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\n" + VARY + "uniform float uTime;\n" + (kind === "sea" ? WAVE_GLSL : "") + (kind === "water" ? WAVE_GLSL + AQ_SHARED : ""))
      .replace(
        "#include <beginnormal_vertex>",
        kind === "sea"
          ? "vec2 sg;vec3 sw=(modelMatrix*vec4(position,1.)).xyz;float sh0=seaH(sw.xz,uTime,sg);vec3 objectNormal=normalize(vec3(-sg.x,1.,-sg.y));\n#ifdef USE_TANGENT\nvec3 objectTangent=vec3(tangent.xyz);\n#endif"
          : "#include <beginnormal_vertex>",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
${kind === "sea" ? "transformed.y+=sh0;" : ""}
${PLACE}${kind === "water" ? "\n" + AQ_VERTEX : ""}`,
      );
    if (kind === "wall") s.fragmentShader = s.fragmentShader.replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n" + WIN_LIGHTS);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + VARY + "uniform float uTime;uniform vec2 uFlow;uniform float uRain;uniform vec3 uA;uniform vec3 uB;uniform float uWet;uniform float uS;uniform float uLit;" + scanDecl + "\nvec3 sEm=vec3(0.);float sAO=1.;float sSpec=1.;float sWet=1.,sWetD=.45;vec3 sLD=vec3(0.,1.,0.);\n" + NOISE + (c.rain ? RAIN_GLSL + RAIN_FLOOR : "") + body + (c.rain ? RAIN_ENV : "") + (kind === "water" ? WAVE_GLSL + AQ_SHARED + AQ_GLSL : ""))
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#if NUM_DIR_LIGHTS>0
sLD=normalize((vec4(directionalLights[0].direction,0.)*viewMatrix).xyz);
#endif
vec3 sc;float sh,sr;float spx=max(length(fwidth(vWP)),1e-5);surf(vWP*uS,normalize(vWN),floor(vIP*8.)/8.,spx*uS,sc,sh,sr);sh/=uS;
diffuseColor.rgb*=sc*(1.-sWetD*uWet);`,
      )
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor=clamp(mix(sr,.16,min(uWet*sWet,1.)),.05,1.);`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sEm;" + (c.rain ? RAIN_LIGHT : ""))
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.directSpecular*=sSpec;reflectedLight.indirectSpecular*=sSpec;\n" + (c.lane ? "#if defined(CANYON)||defined(LANE)" : "#ifdef CANYON") + "\nreflectedLight.indirectDiffuse*=sAO;reflectedLight.indirectSpecular*=sAO;\n#endif" + (kind === "wall" ? "\nreflectedLight.indirectSpecular*=1.-sGl;" : ""))
      // The bump (the height's slope across the pixel tips the normal). On a sliver thinner than a pixel (a downpipe's facet seen edge-on)
      // the point's slopes come out zero and the tipped normal has no length: there the untipped normal stands, not a black NaN.
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 sp=-vViewPosition;vec3 dx=dFdx(sp),dy=dFdy(sp);vec2 dh=clamp(vec2(dFdx(sh),dFdy(sh)),vec2(-.5*spx),vec2(.5*spx));
vec3 r1=cross(dy,normal),r2=cross(normal,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dh.x*r1+dh.y*r2);vec3 bn=abs(det)*normal-g;normal=dot(bn,bn)>0.?normalize(bn):normal;}`,
      );
    // The water works out its own colour (aqShade), in place of the lit surface's; fog and the rest follow as for any surface.
    if (kind === "water") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "{float aqA;outgoingLight=aqShade(vWP,aqA);diffuseColor.a=aqA;}\n#include <opaque_fragment>");
  };
  // Wetness and pattern scale are uniforms, so every surface of one kind shares one program.
  const key = codeKey(c);
  m.customProgramCacheKey = () => key;
  m.name = kind;
  return m;
}

/** The lane's fronts (houses.ts laneFeet) into a lane surface's uniforms: each side's feet, and each side's mean face and eaves for the
 * lane's sky. Once, at load. */
export function setLaneFeet(m: T.MeshStandardMaterial, feet: { setts: readonly LaneFoot[]; pavement: readonly LaneFoot[] }): void {
  const u = m.userData["lane"] as Record<string, { value: unknown }> | undefined;
  if (!u) throw new Error("bar 02: " + m.name + " is not a lane surface");
  const mean = (rows: readonly LaneFoot[], i: number): number => rows.reduce((a, r) => a + r[i]!, 0) / rows.length;
  for (const [name, rows] of [["uFeetS", feet.setts], ["uFeetP", feet.pavement]] as const) {
    const vs = u[name]!.value as T.Vector4[];
    if (rows.length > vs.length || rows.length === 0) throw new Error("bar 02: a lane side needs 1 to " + vs.length + " fronts");
    vs.forEach((v, i) => (rows[i] ? v.set(...rows[i]) : v.set(1e3, 1e3, 1e3, 0)));
  }
  (u["uLaneSky"]!.value as T.Vector4).set(mean(feet.setts, 2), mean(feet.setts, 3), mean(feet.pavement, 2), mean(feet.pavement, 3));
  (u["uLaneEdge"]!.value as T.Vector2).set(Math.max(...feet.setts.map((r) => r[2])), Math.min(...feet.pavement.map((r) => r[2])));
}
/** The town's feet (houses.ts groundFeet, GROUND_GRID) and the landing house's into the closes' ground. Once, at load. */
export function setYardFeet(THREE: typeof T, m: T.MeshStandardMaterial, grid: Float32Array<ArrayBuffer>, landing: Foot): void {
  const u = m.userData["lane"] as Record<string, { value: unknown }> | undefined;
  if (!u?.["uFeet"]) throw new Error("bar 02: " + m.name + " is not a yard surface");
  const t = new THREE.DataTexture(grid, GROUND_GRID.cols, GROUND_GRID.rows, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  u["uFeet"]!.value = t;
  (u["uLand"]!.value as T.Vector4).set(landing.x, landing.z, landing.hx, landing.hz);
  u["uLandTop"]!.value = landing.top;
}

/** A place's light for its water (coded.ts aqSky, aqLight): its sky dome's zenith, horizon and glow, the sun's direction and its colour
 * times its intensity, the sky's light (the hemisphere's sky colour times its intensity, plus the environment's), and how strongly the
 * environment reflects (the scene's environmentIntensity, which the sea's own reflection takes). */
export type WaterLight = { skyZ: T.Color; skyH: T.Color; skyG: T.Color; sun: T.Vector3; sunC: T.Color; amb: T.Color; envI: number };
/** Set a water surface's light. `outlet`: the light beyond the pipe's far end (the town's water only: the coast's midday). */
export function setWaterLight(m: T.MeshStandardMaterial, l: WaterLight, outlet?: WaterLight): void {
  const u = m.userData["water"] as WaterUniforms | undefined;
  if (!u) throw new Error("bar 02: " + m.name + " is not a water surface");
  u.uSkyZ.value.copy(l.skyZ);
  u.uSkyH.value.copy(l.skyH);
  u.uSkyG.value.copy(l.skyG);
  u.uSunD.value.copy(l.sun);
  u.uSunC.value.copy(l.sunC);
  u.uAmb.value.copy(l.amb);
  u.uEnvI.value = l.envI;
  if (outlet) {
    u.uOutZ.value.copy(outlet.skyZ);
    u.uOutH.value.copy(outlet.skyH);
    u.uLightB.value.copy(outlet.sunC).multiplyScalar(Math.max(outlet.sun.y, 0) / Math.PI).add(outlet.amb);
  }
}

/**
 * A town window seen from outside: its pane, with its reveal, sashes and glass drawn by WIN_GLSL (winLook), as the wall's shader draws
 * the storeys below. The window's number in its house rides in its texture coordinate (houses.ts), so the sill under it agrees on
 * whether it is lit (winKey). Its reveal and sash see less of the sky (winLook's occ), and less again down a wall (canyonAt), as the
 * wall round it does. An unlit pane's glass takes its light from winGlass (the facade opposite, the street or the sky, and a room),
 * not from the environment, so its environment specular is off there (wGl).
 */
export function windowMaterial(THREE: typeof T, lit: number): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0 });
  const L = lit.toFixed(3);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + VARY).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + PLACE);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + VARY + "float wR=.5;float wOcc=1.;float wCan=1.;float wGl=0.;vec2 wTilt=vec2(0.);\n" + NOISE + GRID_GLSL + WIN_GLSL)
      .replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n" + WIN_LIGHTS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float ws=floor(vQ.x*.5);vec2 q=vec2(vQ.x-2.*ws,vQ.y);float key=winKey(ws,vIP);float on=step(1.-${L},key)*step(.5,ws);
vec3 wn=normalize(vWN);vec3 wt=normalize(cross(vec3(0,1,0),wn)+vec3(1e-4,0,0));vec3 vv=normalize(cameraPosition-vWP);
vec3 vt=vec3(dot(vv,wt),vv.y,max(dot(vv,wn),.08));float ls=0.;
#if NUM_DIR_LIGHTS>0
ls=dot(normalize((vec4(directionalLights[0].direction,0.)*viewMatrix).xyz),wt);
#endif
bool lane=vWP.z<-14.6&&vWP.z>-34.6&&abs(vWP.x-GMID)<1.95&&wn.x*(GMID-vWP.x)>.5;
WC wc=WC(wt,wn,vIP.y-vWP.y,vWP.y-(lane?GSTREET:-8.95),lane?2.6:.8,vIX.y,dot(vWP,wt),1./max(fwidth(q.x),1e-4),length(cameraPosition-vWP));
Win o=winLook(q,vt,WIN_D,key,on,h1(floor(vIP*8.)*.37+4.1),ls,${lit > 0 ? "1." : "0."},wc);
diffuseColor.rgb=o.col;wR=o.r;wTilt=o.tilt;wOcc=o.occ;wGl=o.gl;wCan=canyonAt(vIP.y-vWP.y);vec3 glowOut=o.glow;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=wR;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(wt*wTilt.x+vec3(0,1,0)*wTilt.y,0.)).xyz);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glowOut;")
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectSpecular*=wOcc*wCan*(1.-wGl);reflectedLight.indirectDiffuse*=mix(1.,wOcc,.6)*wCan;");
  };
  m.customProgramCacheKey = () => "window-" + lit;
  m.name = "window";
  return m;
}

/** The moon: a disc far above white, with darker seas and a dimmer rim. */
export function moonMaterial(THREE: typeof T): T.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vON;varying vec3 vVN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvON=normal;vVN=normalize(normalMatrix*normal);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vON;varying vec3 vVN;\n" + NOISE)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float sea=smoothstep(.45,.7,fbm(vON*2.2+3.));float pit=smoothstep(.72,.8,ns(vON*14.));float rim=pow(max(vVN.z,0.),.35);
diffuseColor.rgb=vec3(1.7,1.72,1.78)*(1.-.32*sea-.1*pit)*(.55+.45*rim);`,
      );
  };
  m.customProgramCacheKey = () => "moon";
  return m;
}

/** The props on the lane's floor (props.ts propPlan) into a lane surface's uniforms: their footprints, the manhole, the gully grate and
 * the covers. Once, at load. */
export function setPropFloor(m: T.MeshStandardMaterial, feet: readonly (readonly [number, number, number, number])[], decals: { manhole: readonly [number, number, number]; gully: readonly [number, number, number, number]; covers: readonly (readonly [number, number, number, number])[] }): void {
  const u = m.userData["lane"] as Record<string, { value: unknown }> | undefined;
  if (!u?.["uPropFoot"]) throw new Error("bar 02: " + m.name + " is not a lane surface");
  const fv = u["uPropFoot"].value as T.Vector4[];
  if (feet.length > fv.length) throw new Error("bar 02: more prop footprints than the lane floor's shader reads");
  fv.forEach((v, i) => (feet[i] ? v.set(...feet[i]) : v.set(1e3, 1e3, 0, 0)));
  (u["uManhole"]!.value as T.Vector3).set(...decals.manhole);
  (u["uGully"]!.value as T.Vector4).set(...decals.gully);
  const cv = u["uCover"]!.value as T.Vector4[];
  if (decals.covers.length > cv.length) throw new Error("bar 02: more covers than the lane floor's shader reads");
  cv.forEach((v, i) => (decals.covers[i] ? v.set(...decals.covers[i]) : v.set(1e3, 1e3, 0, 0)));
}

// ---- the lane's props (props.ts) ----
/** How a prop surface is drawn. solid: hand-built pieces, their colour, roughness and metalness per vertex (the bins' plastic, the
 * lanterns' iron and glass). bag: the trashbag's own pictures. plate: the plate picture (name plate, numbers, a white patch for plain
 * iron) tinted per vertex, cut out by its alpha. cards: the weeds' atlas on crossed and lying cards, cut out by its alpha. */
export type PropKind = "solid" | "bag" | "plate" | "cards" | "shell" | "wire";
/**
 * A prop's material. Cut-out surfaces (plate, cards) use alpha to coverage (the view's targets are multisampled), with three.js's own
 * sharpening of the alpha over a pixel (alphaTest with alphaToCoverage), so a card's edge is antialiased and does not fizz as it moves.
 * A card's alpha is scaled up with its mip level (Castano's coverage-preserving fix, done here in the shader), so a tuft keeps its body
 * far off instead of thinning to nothing. Their colour is written without touching the target's alpha (the town's alpha marks its
 * openings, take.ts): a coverage-weighted alpha under 1 would let the next place show through a leaf's edge. Cards are lit as foliage:
 * one normal, leaning up, on both faces.
 */
export function propMaterial(THREE: typeof T, kind: PropKind): T.MeshStandardMaterial {
  if (kind === "wire") return wireMaterial(THREE);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind === "bag" ? 0.38 : 1, metalness: 0, vertexColors: kind !== "bag" });
  if (kind === "plate" || kind === "cards") {
    m.alphaTest = kind === "cards" ? 0.42 : 0.5;
    m.alphaToCoverage = true;
    m.blending = THREE.CustomBlending;
    m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.ZeroFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  if (kind === "plate") {
    // A centimetre off its wall or bin: nearer by a few depth steps, so it never fights the face it sits on.
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -4;
  }
  if (kind === "cards" || kind === "shell") m.side = THREE.DoubleSide;
  if (kind !== "bag")
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 rm;varying vec2 vRM;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRM=rm;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vRM;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=vRM.x;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor=vRM.y;");
      if (kind === "cards")
        s.fragmentShader = s.fragmentShader
          .replace(
            "#include <map_fragment>",
            "#include <map_fragment>\n#ifdef USE_MAP\n{vec2 tx=dFdx(vMapUv)*512.,ty=dFdy(vMapUv)*512.;float lod=max(.5*log2(max(dot(tx,tx),dot(ty,ty))),0.);diffuseColor.a*=1.+.22*lod;}\n#endif",
          )
          .replace("#include <normal_fragment_begin>", "float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;");
    };
  m.customProgramCacheKey = () => "prop-" + kind;
  m.name = "prop-" + kind;
  return m;
}

/** The least width a ribbon is drawn on screen, in pixels (wireMaterial). */
export const WIRE_MIN_PX = 1.2;
/**
 * A ribbon's material (props.ts rodGeometry): wires, aerials' rods, lashings and washing lines. Each strip is turned in the
 * vertex shader to face the camera across its own line and drawn at least WIRE_MIN_PX wide (plus half a pixel each side for its edge);
 * its alpha is the share of that width its real width fills, so a wire far off is as dark on average as it is in life and never breaks
 * into dashes as it moves. Its normal is the one of a round rod that faces the camera, so it is lit as a rod. It writes no depth and
 * leaves the target's alpha alone (the town's alpha marks its openings, take.ts). uRes is the size of the target it is drawn into (set
 * by the mesh before each draw).
 */
export function wireMaterial(THREE: typeof T): T.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.blending = THREE.CustomBlending;
  m.blendEquation = m.blendEquationAlpha = THREE.AddEquation;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  const u = { uRes: { value: new THREE.Vector2(1280, 800) }, uMinPx: { value: WIRE_MIN_PX } };
  m.userData["u"] = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 rodDir;attribute vec2 rodSide;uniform vec2 uRes;uniform float uMinPx;varying float vEdge,vCore,vCov;")
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);
vec3 tv=normalize((modelViewMatrix*vec4(rodDir,0.)).xyz);
vec4 c0=projectionMatrix*mvPosition;
vec4 c1=projectionMatrix*vec4(mvPosition.xyz+tv*(.01*max(-mvPosition.z,.05)),1.);
vec2 sd=(c1.xy/c1.w-c0.xy/c0.w)*uRes*.5;float sl=length(sd);vec2 nr=sl>1e-6?vec2(-sd.y,sd.x)/sl:vec2(1.,0.);
float wpx=rodSide.y*projectionMatrix[1][1]*uRes.y*.5/max(c0.w,1e-4);float core=max(wpx,uMinPx),hw=.5*core+.5;
vEdge=rodSide.x*hw;vCore=.5*core;vCov=min(wpx/core,1.);
c0.xy+=nr*rodSide.x*hw*2./uRes*c0.w;
gl_Position=c0;
#ifndef FLAT_SHADED
vec3 vd=normalize(-mvPosition.xyz);vec3 nv=cross(cross(tv,vd),tv);vNormal=dot(nv,nv)>1e-8?normalize(nv):vd;
#endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vEdge,vCore,vCov;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a*=clamp(vCore+.5-abs(vEdge),0.,1.)*vCov;")
      .replace("#include <normal_fragment_begin>", "float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;");
  };
  m.customProgramCacheKey = () => "prop-wire";
  m.name = "prop-wire";
  return m;
}

/** The rain's drops and the wet ground's facades, for the kit proof's lane end (?look=kit, kitlane.ts): the noise, rainRings and
 * rainSplash (on the shader's uTime) and rainFacade, the same code the code lane's floor reads. Declares no uniform; the user declares
 * `uniform float uTime`. */
export const KIT_RAIN_GLSL = NOISE + RAIN_GLSL + RAIN_ENV;
