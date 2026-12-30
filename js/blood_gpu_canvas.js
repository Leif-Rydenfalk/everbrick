// Everbrick v6.0 Thin WebGL2 GPU Presenter (Zero Three.js, Zero JS Physics, Zero JS Worldgen).
// Renders the unified native WASM engine (eb_urb_* + eb_gp_* ABI) at 60-120 FPS on Desktop, iPad & Phone.

export const SHAPE_COUNT = 21;
export const INST_STRIDE = 16; // 16 f32 = 64 bytes = 4 vec4 attributes
export const VERT_STRIDE = 8;  // 8 f32 = 32 bytes: [px,py,pz, nx,ny,nz, ao, detail_tag]
export const TIER_CAPS = Object.freeze([32000, 65000, 150000]); // 0=Phone, 1=iPad, 2=Desktop
const TIER_BASE_CAPS = Object.freeze([18000, 32000, 65000]);    // Legacy fallback scale baseline
export const DETAIL_MIN = 0.15;
export const DETAIL_MAX = 4.0;
export const TARGET_FPS_MIN = 30.0;
export const TARGET_FPS_MAX = 240.0;
export const DETAIL_REBUILD_EPS = 0.04;

// Gameplay v6.0 state word offsets (exact match to everbrick_gameplay_v5.blood)
const GP_PLAYER_X = 16;
const GP_PLAYER_Y = 17;
const GP_PLAYER_Z = 18;
const GP_JET = 20;
const GP_BLAST_SERIAL = 33;
const GP_POSE_SERIAL = 53;
const GP_BLAST_BASE = 56;
const GP_VEHICLE_BASE = 766;
const GP_VEHICLE_STRIDE = 14;
const GP_VEHICLE_KIND = 7;
const GP_VEHICLE_YAW = 9;
const GP_VEHICLE_PITCH = 10;

export const WARP_TARGETS = Object.freeze([
  { id: 0, label: 'Metropolis' }, { id: 1, label: 'Vitruvian' }, { id: 2, label: 'Harbor Bridge' },
  { id: 3, label: 'Spaceport' }, { id: 4, label: 'Alpine' }, { id: 5, label: 'Giza' },
  { id: 6, label: 'Orbit' }, { id: 7, label: 'Moon' }, { id: 8, label: 'Solar System' },
].map((t) => Object.freeze(t)));

export const GAME_MODES = Object.freeze([
  { id: 0, label: 'Survival', icon: '🛡️' },
  { id: 1, label: 'Creative', icon: '🧱' },
  { id: 2, label: 'Chaos Arena', icon: '🔥' },
].map((m) => Object.freeze(m)));

export const TOOLS = Object.freeze([
  { id: 0, label: 'Build', icon: '🧱', chaosOnly: false },
  { id: 1, label: 'Mine', icon: '⛏️', chaosOnly: false },
  { id: 2, label: 'Dynamite', icon: '🧨', chaosOnly: false },
  { id: 3, label: 'C4', icon: '💣', chaosOnly: false },
  { id: 4, label: 'Blaster', icon: '🔫', chaosOnly: false },
  { id: 5, label: 'Rocket', icon: '🚀', chaosOnly: false },
  { id: 6, label: 'Magnet', icon: '🧲', chaosOnly: false },
  { id: 7, label: 'Freeze', icon: '❄️', chaosOnly: false },
  { id: 8, label: 'Jetpack', icon: '🎒', chaosOnly: false },
  { id: 9, label: 'Black Hole', icon: '🕳️', chaosOnly: true },
  { id: 10, label: 'Tornado', icon: '🌪️', chaosOnly: true },
  { id: 11, label: 'Meteor', icon: '☄️', chaosOnly: true },
].map((t) => Object.freeze(t)));

export const MISSIONS = Object.freeze([
  { id: 0, label: 'Collect Studs', goal: 5 },
  { id: 1, label: 'Build Bricks', goal: 3 },
  { id: 2, label: 'Tag Raiders', goal: 2 },
  { id: 3, label: 'Take a Ride', goal: 1 },
  { id: 4, label: 'Freeze a Foe', goal: 1 },
  { id: 5, label: 'Jetpack Boost', goal: 1 },
  { id: 6, label: 'Mine Bricks', goal: 2 },
  { id: 7, label: 'Mega Boom', goal: 1 },
].map((m) => Object.freeze(m)));

const BLAST_TOOL_SPECS = Object.freeze({
  2: { dist: 16.0, radius: 10.0 },
  3: { dist: 6.0, radius: 14.0 },
  5: { dist: 18.0, radius: 12.0 },
  9: { dist: 16.0, radius: 14.0 },
  11: { dist: 26.0, radius: 22.0 },
});

const AGX_GLSL = `
vec3 agxTonemap(vec3 v){
  const mat3 M=mat3(.842479,.042328,.042376,.078434,.878469,.078434,.079224,.079166,.879143);
  const mat3 MI=mat3(1.196879,-.052897,-.052972,-.098021,1.151903,-.098043,-.099030,-.098961,1.151074);
  v=(clamp(log2(M*max(v,vec3(1e-6))),-12.47393,4.026069)+12.47393)/16.5;
  vec3 x2=v*v,x4=x2*x2;
  return clamp(MI*(15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232),0.0,1.0);
}`;

const SKY_VERT = `#version 300 es
precision highp float; out vec2 vUv;
void main(){
  vec2 p=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
  gl_Position=vec4(p,.9999,1.0); vUv=p*.5+.5;
}`;

const SKY_FRAG = `#version 300 es
precision highp float; in vec2 vUv; out vec4 fragColor;
uniform mat4 uInvViewProj; uniform vec3 uCamPos,uSunDir; uniform float uAltitude,uTime;
${AGX_GLSL}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vnoise(vec3 p){
  vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(
    mix(mix(hash33(i).x,hash33(i+vec3(1.0,0.0,0.0)).x,f.x),mix(hash33(i+vec3(0.0,1.0,0.0)).x,hash33(i+vec3(1.0,1.0,0.0)).x,f.x),f.y),
    mix(mix(hash33(i+vec3(0.0,0.0,1.0)).x,hash33(i+vec3(1.0,0.0,1.0)).x,f.x),mix(hash33(i+vec3(0.0,1.0,1.0)).x,hash33(i+vec3(1.0,1.0,1.0)).x,f.x),f.y),f.z);
}
float fbm3(vec3 p){return vnoise(p)*.55+vnoise(p*2.03+1.7)*.30+vnoise(p*4.07-2.3)*.15;}
vec3 starLayer(vec3 d,float sc,float den,float br,float t){
  vec3 p=d*sc,r=hash33(floor(p)); if(r.x<den) return vec3(0.0);
  float dist=length(fract(p)-.5-(r-.5)*.62),tw=.80+.20*sin(t*(1.8+r.y*4.5)+r.z*62.83);
  float mag=pow(max((r.x-den)/(1.0-den),1e-4),2.2);
  vec3 tint=mix(mix(vec3(.72,.86,1.0),vec3(1.0,.90,.72),r.y),vec3(1.0,.72,.55),step(.86,r.z)*.65);
  return tint*(exp(-dist*dist*190.0)+exp(-dist*18.0)*.22)*(.30+1.95*mag)*br*tw;
}
void main(){
  vec4 wp=uInvViewProj*vec4(vUv*2.0-1.0,1.0,1.0);
  float invW=1.0/(wp.w>=0.0?max(wp.w,1e-5):min(wp.w,-1e-5));
  vec3 dir=normalize(wp.xyz*invW-uCamPos),sun=normalize(uSunDir);
  float sdot=max(dot(dir,sun),1e-4),y=clamp(dir.y,-.25,1.0),sb=smoothstep(140.0,260.0,uAltitude);
  // Golden-hour Bricksburg sky: warm golden horizon glow, luminous sun halo & sunlit cloud wisps
  float horWarm=pow(sdot,2.2)*(1.0-smoothstep(0.0,.38,max(y,0.0)));
  vec3 hor=mix(vec3(.76,.85,.97),vec3(1.06,.84,.58),horWarm*.72);
  vec3 day=mix(mix(hor,vec3(.16,.50,.92),smoothstep(-.04,.12,y)),vec3(.042,.20,.66),smoothstep(.12,.56,y));
  day+=vec3(1.18,.74,.36)*exp(-abs(y)*9.5)*(.26+.74*pow(sdot,2.4))*.42;
  day+=vec3(1.28,.74,.32)*pow(sdot,5.0)*.68+vec3(2.35,1.66,.92)*pow(sdot,76.0)*1.25+vec3(6.2,4.9,3.4)*smoothstep(.9984,.9996,sdot);
  if(dir.y>.015&&sb<.995){
    vec2 cuv=dir.xz/(dir.y+.20)*.82+vec2(uTime*.0042,-uTime*.0020);
    float c1=vnoise(vec3(cuv,1.3))*.64+vnoise(vec3(cuv*2.15+vec2(4.1,-2.7),2.7))*.36;
    float wisp=smoothstep(.55,.84,c1)*smoothstep(.015,.22,dir.y)*(1.0-smoothstep(.52,.92,dir.y));
    vec3 cloudCol=mix(vec3(.92,.95,1.0),vec3(1.52,1.16,.72),pow(sdot,3.0)*.72+.28*exp(-dir.y*4.5));
    day=mix(day,cloudCol,wisp*.40);
  }
  if(dir.y<-.002){
    vec3 R=reflect(dir,vec3(0.0,1.0,0.0));
    float fres=.04+.96*pow(max(1.0-max(-dir.y,.01),1e-4),4.0),glint=pow(max(dot(R,sun),1e-4),110.0)*3.6;
    day=mix(day,mix(vec3(.015,.12,.36),hor*.94,clamp(fres*.68,0.0,.88))+vec3(1.85,1.38,.88)*glint,smoothstep(.002,.04,-dir.y));
  }
  vec3 space=vec3(.0022,.0044,.0135);
  float mwLat=abs(dot(dir,normalize(vec3(.32,.80,-.50)))),mwBand=exp(-mwLat*mwLat*11.0);
  float neb1=fbm3(dir*3.8+vec3(1.4,-2.1,.8)),neb2=fbm3(dir*7.6+vec3(-4.2,3.3,2.7));
  vec3 mwCol=mix(vec3(.014,.024,.068),vec3(.052,.036,.088),neb1)+vec3(.032,.054,.086)*smoothstep(.48,.82,neb1);
  space+=mwCol*mwBand*(1.0-.50*smoothstep(.42,.74,neb2));
  space+=starLayer(dir,230.0,.902,.78,uTime)+starLayer(dir,122.0,.930,1.32,uTime)
        +starLayer(dir,56.0,.956,2.45,uTime)+starLayer(dir+vec3(.11),310.0,.855,.62,uTime)*mwBand;
  space+=vec3(.18,.11,.04)*pow(sdot,16.0)+vec3(.65,.44,.20)*pow(sdot,140.0);
  fragColor=vec4(agxTonemap(mix(day,space,sb)*1.15),1.0);
}`;

const BRICK_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNorm; layout(location=2) in vec2 aAoTag;
layout(location=3) in vec4 iV0;  layout(location=4) in vec4 iV1;
layout(location=5) in vec4 iV2;  layout(location=6) in vec4 iV3;
uniform mat4 uViewProj;
out vec3 vWPos,vWNorm,vLocalPos,vHalfExt; out vec4 vColor,vMeta; out vec2 vInstInfo;
vec3 rotYP(vec3 v,float yaw,float pitch){
  float cp=cos(pitch),sp=sin(pitch),cy=cos(yaw),sy=sin(yaw);
  vec3 p=vec3(v.x,v.y*cp-v.z*sp,v.y*sp+v.z*cp);
  return vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);
}
void main(){
  vec3 he=max(vec3(iV0.w,iV1.x,iV1.y)*.5,vec3(.01));
  vWPos=iV0.xyz+rotYP(aPos*he,iV1.z,iV1.w);
  vec3 rawN=rotYP(aNorm/he,iV1.z,iV1.w);
  vWNorm=rawN/max(length(rawN),1e-5);
  vLocalPos=aPos; vHalfExt=he;
  vColor=iV2; vMeta=vec4(aAoTag.x,aAoTag.y,iV3.y,iV3.x);
  float h=fract(float(gl_InstanceID)*.75487766+dot(iV0.xyz,vec3(.1031,.1030,.0973)));
  h=fract(h*(h+33.33));
  vInstInfo=vec2(fract(h*(h+h)),iV3.z);
  gl_Position=uViewProj*vec4(vWPos,1.0);
}`;

const BRICK_FRAG = `#version 300 es
precision highp float;
in vec3 vWPos,vWNorm,vLocalPos,vHalfExt; in vec4 vColor,vMeta; in vec2 vInstInfo;
out vec4 fragColor;
uniform vec3 uCamPos,uSunDir; uniform float uAltitude; uniform int uPass;
${AGX_GLSL}
float ggxD(float ndh,float r){float a=r*r,a2=a*a,d=ndh*ndh*(a2-1.0)+1.0;return a2/(3.14159265*d*d+1e-5);}
void main(){
  vec3 N=vWNorm/max(length(vWNorm),1e-5),toCam=uCamPos-vWPos;
  float dist=length(toCam);
  vec3 V=toCam/max(dist,1e-4),L=uSunDir/max(length(uSunDir),1e-5);
  float ao=clamp(vMeta.x,.25,1.0),dtag=vMeta.y,mt=vMeta.z,shapeId=vMeta.w,emA=vColor.w;
  float vMoldHash=vInstInfo.x,lodTier=vInstInfo.y;
  float closeW=1.0-smoothstep(14.0,88.0,dist);
  // Per-brick subtle injection-mold tint (0.985..1.015) matching Vulkan
  vec3 moldTint=vec3(.985+.030*fract(vMoldHash*3.7),.988+.024*fract(vMoldHash*7.3),.985+.030*fract(vMoldHash*11.1));
  vec3 albedo=pow(clamp(vColor.rgb,1e-4,1.0),vec3(2.2))*moldTint;
  float sb=smoothstep(140.0,260.0,uAltitude);
  // Material table (0=ABS,1=Glass,2=Water,3=Emissive,4=Rubber,5=Metal,6=Foliage,7=Stone)
  float isAbs=step(mt,.5);
  float isGlass=step(abs(mt-1.0),.5);
  float isWater=(uPass==1&&mt>1.5&&mt<2.5)?1.0:0.0;
  float isSmoke=(uPass==1&&isWater<.5)?1.0:0.0;
  float metal=(mt>4.5&&mt<5.5)?.88:0.0;
  float isEmissive=step(abs(mt-3.0),.5);
  float isTile=(uPass==0)?step(abs(shapeId-3.0),.5)*(1.0-metal)*(1.0-isEmissive):0.0;
  float isLod0=step(lodTier,.5);
  float isStudBrick=(uPass==0)?isLod0*(step(shapeId,2.5)+step(19.5,shapeId))*(1.0-isEmissive):0.0;
  float isBrick1to1=(uPass==0)?isLod0*(step(shapeId,2.5)+step(19.5,shapeId)+step(abs(shapeId-8.0),.5))*(1.0-isEmissive):0.0;
  float isFig=step(11.5,shapeId)*step(shapeId,16.5);
  float chroma=max(albedo.r,max(albedo.g,albedo.b))-min(albedo.r,min(albedo.g,albedo.b));
  float smokeMix=isSmoke*mix(.86,.45,isGlass*smoothstep(.12,.42,chroma));
  // Deepen translucent LEGO water absorption tint into vivid Trans-Dark-Blue / Medium Azure
  float wLuma=clamp(dot(albedo,vec3(.2126,.7152,.0722)),.20,1.0);
  vec3 waterTint=mix(vec3(.03,.28,.68),vec3(.08,.52,.92),clamp(.22+.58*vMoldHash+.20*wLuma,0.0,1.0));
  albedo=mix(albedo,waterTint,isWater);
  // Shared exact-stud brick/tile edge metrics (vLocalPos in [-1,1], vHalfExt in studs)
  vec3 absLp=abs(vLocalPos);
  float topY=(shapeId<2.5)?.92:(abs(shapeId-8.0)<.5?.45:(shapeId>19.5?1.0:.98));
  vec3 edgeD=vec3(
    max(.985-absLp.x,0.0)*vHalfExt.x,
    min(max(topY-vLocalPos.y,0.0),max(vLocalPos.y+1.0,0.0))*vHalfExt.y,
    max(.985-absLp.z,0.0)*vHalfExt.z
  );
  float edgeXZ=min(edgeD.x,edgeD.z);
  float seamW=clamp(min(vHalfExt.x,vHalfExt.z)*.22,.022,.11);
  float topMask=smoothstep(.45,.80,abs(N.y));
  // Glossy smooth-tile recessed seams, razor-thin bevel catchlights & subtle seating tilt (Bricksburg streets)
  float tileSeam=isTile*(1.0-smoothstep(0.0,seamW,edgeXZ))*topMask;
  float tileLip=isTile*smoothstep(seamW*.32,seamW*.88,edgeXZ)*(1.0-smoothstep(seamW*.88,seamW*1.65,edgeXZ))*topMask;
  float tileSide=isTile*(1.0-topMask);
  float tileFace=isTile*(1.0-tileSeam);
  // Translucent LEGO water tile recessed seams & crisp bevel catchlight
  float waterSeam=isWater*(1.0-smoothstep(0.0,seamW,edgeXZ))*topMask;
  float waterLip=isWater*smoothstep(seamW*.32,seamW*.92,edgeXZ)*(1.0-smoothstep(seamW*.92,seamW*1.75,edgeXZ))*topMask;
  float waterFace=isWater*(1.0-waterSeam);
  float glossyFace=max(tileFace,waterFace);
  // Recessed brick-to-brick joint contact AO & bevel catchlights on opaque 1:1 modular bricks
  float minHe=min(vHalfExt.x,min(vHalfExt.y,vHalfExt.z));
  float jW=clamp(minHe*.26,.018,.082);
  float edSide=(absLp.x>absLp.z)?min(edgeD.y,edgeD.z):min(edgeD.x,edgeD.y);
  float sideMask=1.0-topMask;
  float jointSeam=isBrick1to1*(1.0-smoothstep(0.0,jW,edSide))*sideMask*closeW;
  float botGroove=isBrick1to1*(1.0-smoothstep(0.0,jW*1.20,max(vLocalPos.y+1.0,0.0)*vHalfExt.y))*sideMask*closeW;
  float jointLip=isBrick1to1*smoothstep(jW*.38,jW*.92,edSide)*(1.0-smoothstep(jW*.92,jW*1.72,edSide))*sideMask*closeW;
  float onDeck=step(vLocalPos.y,topY+.04)*topMask;
  float topJoint=isBrick1to1*(1.0-smoothstep(0.0,jW,edgeXZ))*onDeck*closeW;
  float topLip=isBrick1to1*smoothstep(jW*.40,jW*.96,edgeXZ)*(1.0-smoothstep(jW*.96,jW*1.75,edgeXZ))*onDeck*closeW;
  // Sharpened close-up stud-top specular collar rings & stud-base deck contact AO on 1:1 bricks
  float studGridOk=isStudBrick*step(vHalfExt.x,2.15)*step(vHalfExt.z,2.15)*closeW;
  vec2 studHalfN=(shapeId<.5)?vec2(2.0,1.0):((shapeId<1.5)?vec2(1.0,1.0):((shapeId<2.5)?vec2(1.0,.5):vec2(.5,.5)));
  float studRad=(shapeId<.5)?.1525:((shapeId>19.5)?.60:.305);
  vec2 dStud=(fract((vLocalPos.xz+1.0)*studHalfN)-.5)/studHalfN;
  float srNorm=length(dStud)/studRad;
  float studBaseAo=studGridOk*onDeck*smoothstep(1.42,1.06,srNorm)*(1.0-smoothstep(1.02,.90,srNorm));
  float onStudCap=studGridOk*step(topY+.04,vLocalPos.y)*smoothstep(.45,.85,N.y);
  float studCollarRing=onStudCap*smoothstep(.68,.84,srNorm)*(1.0-smoothstep(.92,1.08,srNorm));
  float studInnerMicro=onStudCap*smoothstep(.64,.54,srNorm)*(1.0-smoothstep(.46,.36,srNorm));
  float isStudCollar=clamp(step(1.12,dtag)+studCollarRing,0.0,1.0);
  dtag=max(dtag,max(max(jointLip*.82,topLip*.80),max(tileLip*1.05,tileSide*.88)));
  ao*=mix(1.0,.42,tileSeam)*mix(1.0,.74,tileSide)*mix(1.0,.36,waterSeam)
     *mix(1.0,.64,jointSeam)*mix(1.0,.76,botGroove)*mix(1.0,.74,topJoint)
     *(1.0-.26*studBaseAo)*(1.0-.06*studInnerMicro);
  albedo*=mix(1.0,.56,tileSeam)*mix(1.0,.46,waterSeam)*mix(1.0,.86,jointSeam*.5+botGroove*.5);
  // Subtle per-tile seating tilt + analytic micro-scratch normal & roughness breakup (zero texture fetches)
  vec3 lp=vLocalPos*vHalfExt;
  float scA=sin(lp.x*24.0+lp.z*13.0+vMoldHash*6.2831)*sin(lp.y*19.0-lp.x*16.0+vMoldHash*11.7);
  float scB=sin((lp.x*11.0-lp.z*23.0)*1.3+lp.y*15.0+vMoldHash*19.3);
  float microScr=(scA*.65+scB*.35)*closeW;
  vec3 tileTilt=vec3(fract(vMoldHash*5.3)-.5,0.0,fract(vMoldHash*13.7)-.5)*(.015*tileFace*closeW);
  vec3 nPert=(vec3(scA,0.0,scB)*(.007*isAbs*closeW)+tileTilt)*(1.0-isSmoke);
  N=(N+nPert)/max(length(N+nPert),1e-5);
  vec3 hv=V+L;
  vec3 H=hv/max(length(hv),1e-5);
  float rawNdl=dot(N,L),ndl=clamp(rawNdl,0.0,1.0),ndv=clamp(dot(N,V),.001,1.0),ndh=clamp(dot(N,H),0.0,1.0),vdh=clamp(dot(V,H),0.0,1.0);
  float scratchVar=microScr*.042;
  float baseR=(mt>6.5)?.58:(mt>5.5)?.34:(mt>4.5)?.22:(mt>3.5)?.64:(mt>.5&&mt<2.5)?.09:.15;
  float rough=mix(baseR,.072,tileFace);
  rough=mix(rough,.068,waterFace);
  rough=mix(rough,.28,smokeMix);
  rough=mix(rough,.46,max(tileSeam,jointSeam));
  rough=clamp(rough-(dtag>=.45?.038:0.0)-isStudCollar*.035*closeW+scratchVar*(1.0-metal*.45),.045,.74);
  vec3 F0=mix(vec3(mix(.046,.062,tileFace)),albedo,metal),F=F0+(1.0-F0)*pow(max(1.0-vdh,1e-4),5.0);
  float k=(rough+1.0)*(rough+1.0)*.125,G=(ndv/(ndv*(1.0-k)+k))*(ndl/(ndl*(1.0-k)+k));
  vec3 spec=(ggxD(ndh,rough)*G*F)/max(4.0*ndv*ndl,.001);
  // Glossy ABS clearcoat (0.54), smooth-tile polish (0.90), water polish (0.90), razor-crisp stud collar & bevel glints
  float moldSheen=mix(.93,1.07,fract(vMoldHash*3.73));
  float cc=(mt<2.5)?.54:(mt>5.5&&mt<6.5?.20:.09);
  cc=mix(cc,.90,tileFace);
  cc=mix(cc,.90,waterFace);
  cc=mix(cc,.24,smokeMix)*moldSheen*(1.0-metal)*(1.0-max(max(tileSeam,waterSeam),jointSeam)*.85);
  float Fc=.04+.96*pow(max(1.0-vdh,1e-4),5.0);
  float ccRough=mix(mix(.064,.036,glossyFace),.028,isStudCollar*closeW);
  float bevelGain=mix(dtag>=.45?1.36:(1.0+(tileLip+waterLip)*.36),1.82,isStudCollar);
  spec=(spec*(1.0-Fc*cc)+vec3(ggxD(ndh,ccRough)*Fc*(.30+.24*glossyFace+.18*isStudCollar)*cc))*bevelGain;
  // Animal Logic golden-hour lighting: cerulean sky shadows + punchy golden sun + warm tactile ABS SSS glow
  vec3 ambSky=mix(mix(vec3(.10,.16,.30),vec3(.22,.50,.96),N.y*.5+.5),vec3(.04,.05,.09),sb);
  float fill=max(dot(N,normalize(vec3(-L.x,.36,-L.z))),0.0);
  vec3 sunCol=mix(vec3(2.42,1.82,1.18),vec3(1.95,1.85,1.72),sb),diff=albedo*(1.0-metal);
  // Warm translucent ABS glow boosted on bright yellow/red/orange bricks & minifigures (ref_minifig_anim_01.jpg)
  vec3 linCol=clamp(albedo,0.0,1.0);
  float warmHue=clamp((linCol.r-linCol.b)*1.35+(linCol.g-linCol.b)*.45,0.0,1.0);
  float warmBright=smoothstep(.08,.55,linCol.r*.65+linCol.g*.35);
  float warmAbs=isAbs*(1.0-isSmoke)*clamp(warmHue*warmBright*(.75+.45*isFig)+isFig*.22*warmBright,0.0,1.25);
  float wrapAmt=mix(.34,.46,clamp(warmAbs*.8,0.0,1.0));
  float wrapNdl=clamp((rawNdl+wrapAmt)/(1.0+wrapAmt),0.0,1.0);
  float diffNdl=mix(ndl,wrapNdl,max(isAbs,isSmoke));
  float sssBand=max(wrapNdl-ndl,0.0);
  float backLight=pow(max(dot(V,normalize(-L+N*.45)),1e-4),2.6);
  float rimTrans=pow(max(1.0-ndv,1e-4),2.4)*(.30+.70*clamp(rawNdl*.5+.5,0.0,1.0));
  vec3 deepAlb=mix(albedo,albedo*albedo*1.55,.52);
  vec3 sssTint=mix(deepAlb*vec3(1.14,.94,.76),deepAlb*vec3(1.38,.86,.34),clamp(warmAbs*.75,0.0,1.0));
  float sssBoost=1.0+warmAbs*.82;
  vec3 sss=isAbs*(1.0-isSmoke)*sssTint*sunCol*(sssBand*(.24+.14*warmAbs)+backLight*(.20+.22*warmAbs)+rimTrans*(.12+.14*warmAbs))*sssBoost*(.45+.55*ao)*(1.0-.65*sb);
  vec3 col=(ambSky*.36+vec3(.30,.23,.18)*(fill*.24+(1.0-(N.y*.5+.5))*.09)*(1.0-sb))*diff*ao
          +(diff*(1.0-F)/3.14159265*diffNdl+spec*ndl)*sunCol*ao+sss;
  // LEGO Movie Smoke/Fog bricks (uPass==1, mt!=2): warm sunlit cream top (#FFF5E4) + cool blue-grey shadow underside + plastic SSS
  if(smokeMix>.01){
    float sTop=smoothstep(-.38,.62,N.y*.65+rawNdl*.35);
    vec3 smokeHem=mix(vec3(.13,.19,.32),vec3(1.0,.92,.78)*1.12,sTop);
    float sWrap=clamp((rawNdl+.48)/1.48,0.0,1.0);
    float sBack=pow(max(dot(V,normalize(-L+N*.42)),1e-4),2.3);
    float sRim=pow(max(1.0-ndv,1e-4),2.2);
    vec3 smokeLit=albedo*(smokeHem*.74+vec3(1.0,.916,.782)*sunCol*(sWrap*.20+sBack*.25+sRim*.14)*(1.0-.60*sb))*ao+spec*ndl*sunCol*.42*ao;
    col=mix(col,smokeLit,smokeMix);
  }
  // Fresnel sky + sun reflection (boosted on glossy smooth-tile Bricksburg streets, stud collars & translucent LEGO water)
  float fres=pow(max(1.0-ndv,1e-4),mix(3.8,2.65,glossyFace));
  float surfFres=mix(fres,.12+.88*fres,glossyFace);
  vec3 R=reflect(-V,N);
  vec3 skyRefl=mix(vec3(.70,.85,1.06),vec3(.14,.48,.96),smoothstep(0.0,.54,clamp(R.y,0.0,1.0)));
  float rSun=max(dot(R,L),1e-4);
  vec3 env=skyRefl+vec3(1.68,1.16,.62)*pow(rSun,4.5)*.74+vec3(3.2,2.34,1.42)*pow(rSun,44.0)*(.30+1.08*glossyFace+.42*isStudCollar*closeW);
  float envStr=mix(mix(dtag>=.45?.26:.16,.38,isStudCollar*closeW),.76,tileFace);
  envStr=mix(envStr,.58,waterFace)*(1.0-max(max(tileSeam,waterSeam),jointSeam)*.85)*(1.0-smokeMix*.45);
  col+=env*mix(vec3(1.0),albedo,metal)*(surfFres*(1.0-metal)+metal*.52)*envStr*ao*(1.0-.65*sb);
  // Translucent LEGO Brick Water: deep Trans-Dark-Blue/Medium Azure absorption, crisp bevel seams, turquoise edge refraction & sparkling golden sun glints (pow 190)
  if(isWater>.5){
    float wSub=(.28+.72*wrapNdl)*(.38+.62*pow(max(1.0-ndv,1e-4),1.7))+backLight*.46;
    vec3 wEdgeRefr=vec3(.06,.80,.96)*(waterLip*.88+pow(max(1.0-ndv,1e-4),2.4)*.42);
    col=col*.78+(waterTint*wSub*.38+wEdgeRefr*(.36+.64*wrapNdl))*sunCol*ao*(1.0-.65*sb);
    col+=vec3(5.6,4.3,2.5)*pow(rSun,190.0)*(.80+.65*vMoldHash+.60*waterLip)*(1.0-waterSeam)*(1.0-.70*sb);
  }
  // LEGO Movie Volumetric Fire/Explosions: crisp brick-edge & stud contrast inside incandescent fireball bricks
  if(uPass==0&&(emA>.05||isEmissive>.5)){
    float emStrength=max(emA,1.0);
    float edge3=min(min(edgeD.x,edgeD.y),edgeD.z);
    float fireW=clamp(minHe*.24,.018,.09);
    float fireEdge=smoothstep(0.0,fireW,edge3);
    float studShade=mix(.74,1.10,clamp(ao*.62+ndv*.38,0.0,1.0));
    float brickPulse=mix(.86,1.14,vMoldHash);
    float detailRim=(isStudCollar>.5)?.80:(dtag>=.45)?.88:1.0;
    float edgeContrast=mix(.44,1.0,fireEdge)*detailRim;
    vec3 coreCol=mix(albedo*vec3(1.18,.54,.18),albedo*vec3(1.24,1.06,.76),fireEdge*clamp(ndv*.65+.35,0.0,1.0));
    col+=coreCol*(emStrength*2.40*edgeContrast*studShade*brickPulse);
  }else if(uPass==0&&emA>.001){
    col+=albedo*(emA*2.8);
  }
  // Warm golden Mie sun-haze blending into sunlit sky blue down city canyons
  float mieHaze=pow(max(dot(-V,L),1e-4),5.0);
  float fogAmt=clamp((dist-190.0)/1200.0,0.0,.42)*(1.0-sb);
  float canyonHaze=(1.0-smoothstep(10.0,145.0,vWPos.y))*clamp((dist-75.0)/540.0,0.0,.32)*mieHaze*(1.0-sb);
  vec3 hazeCol=mix(vec3(.56,.74,.95),vec3(1.38,.96,.54),clamp(mieHaze*.85+.10,0.0,1.0));
  col=mix(col,hazeCol,clamp(fogAmt+canyonHaze,0.0,.54));
  col=agxTonemap(col*1.15);
  col=clamp(col*col*(3.0-2.0*col)*.14+col*.86,0.0,1.0);
  float luma=dot(col,vec3(.2126,.7152,.0722));
  vec3 warmHi=mix(vec3(1.0),vec3(1.035,1.008,.962),smoothstep(.45,.95,luma));
  col=clamp(mix(vec3(luma),col,1.20)*warmHi,0.0,1.0);
  float baseAlpha=clamp(max(-emA,.12)+fres*.38,.12,.96);
  float waterAlpha=clamp(max(-emA,.56)+surfFres*.34+waterSeam*.18,.46,.96);
  float smokeAlpha=clamp(max(-emA,.40)+fres*.22,.28,.94);
  float outAlpha=(uPass==1)?mix(mix(baseAlpha,smokeAlpha,smokeMix),waterAlpha,isWater):1.0;
  fragColor=vec4(col,outAlpha);
}`;

function compileProgram(gl, vsSrc, fsSrc) {
  const mk = (type, src) => {
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { const e = gl.getShaderInfoLog(sh) || 'shader error'; gl.deleteShader(sh); throw new Error(e); }
    return sh;
  };
  const vs = mk(gl.VERTEX_SHADER, vsSrc), fs = mk(gl.FRAGMENT_SHADER, fsSrc), p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const e = gl.getProgramInfoLog(p) || 'link error'; gl.deleteProgram(p); throw new Error(e); }
  return p;
}

function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy * 0.5), nf = 1 / (near - far); out.fill(0);
  out[0] = f / Math.max(aspect, 0.05); out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
}

// Matches unified_render_bridge: fwd=(cos(yaw)cos(pitch), sin(pitch), sin(yaw)cos(pitch)), right=(-sin(yaw), 0, cos(yaw))
function viewFromYawPitch(out, x, y, z, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const rx = -sy, ry = 0, rz = cy, ux = -cy * sp, uy = cp, uz = -sy * sp, bx = -cy * cp, by = -sp, bz = -sy * cp;
  out[0] = rx; out[4] = ry; out[8] = rz;  out[12] = -(rx * x + ry * y + rz * z);
  out[1] = ux; out[5] = uy; out[9] = uz;  out[13] = -(ux * x + uy * y + uz * z);
  out[2] = bx; out[6] = by; out[10] = bz; out[14] = -(bx * x + by * y + bz * z);
  out[3] = 0;  out[7] = 0;  out[11] = 0;  out[15] = 1;
}

function mulMat4(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const k = c * 4, b0 = b[k], b1 = b[k + 1], b2 = b[k + 2], b3 = b[k + 3];
    out[k] = a[0]*b0 + a[4]*b1 + a[8]*b2 + a[12]*b3;   out[k+1] = a[1]*b0 + a[5]*b1 + a[9]*b2 + a[13]*b3;
    out[k+2] = a[2]*b0 + a[6]*b1 + a[10]*b2 + a[14]*b3; out[k+3] = a[3]*b0 + a[7]*b1 + a[11]*b2 + a[15]*b3;
  }
}

function invertMat4(out, m) {
  const [a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33] = m;
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
  const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let d = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
  if (!Number.isFinite(d) || Math.abs(d) < 1e-12) { out.fill(0); out[0]=out[5]=out[10]=out[15]=1; return; }
  d = 1 / d;
  out[0]=(a11*b11-a12*b10+a13*b09)*d; out[1]=(a02*b10-a01*b11-a03*b09)*d; out[2]=(a31*b05-a32*b04+a33*b03)*d; out[3]=(a22*b04-a21*b05-a23*b03)*d;
  out[4]=(a12*b08-a10*b11-a13*b07)*d; out[5]=(a00*b11-a02*b08+a03*b07)*d; out[6]=(a32*b02-a30*b05-a33*b01)*d; out[7]=(a20*b05-a22*b02+a23*b01)*d;
  out[8]=(a10*b10-a11*b08+a13*b06)*d; out[9]=(a01*b08-a00*b10-a03*b06)*d; out[10]=(a30*b04-a31*b02+a33*b00)*d; out[11]=(a21*b02-a20*b04-a23*b00)*d;
  out[12]=(a11*b07-a10*b09-a12*b06)*d; out[13]=(a00*b09-a01*b07+a02*b06)*d; out[14]=(a31*b01-a30*b03-a32*b00)*d; out[15]=(a20*b03-a21*b01+a22*b00)*d;
}

const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
function detectDeviceTier() {
  if (typeof navigator === 'undefined') return 2; // Desktop default
  const ua = navigator.userAgent || '';
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  return /iPhone|Android.*Mobile/i.test(ua) ? 0 : (/iPad|Tablet/i.test(ua) || (coarse && (navigator.maxTouchPoints || 0) > 1)) ? 1 : 2;
}

// Zero-asset procedural Web Audio retro brick SFX (muted cleanly until first user gesture)
class BrickSfx {
  constructor(enabled = true) {
    this.enabled = Boolean(enabled);
    this._ctx = null;
    this._unlocked = false;
    this._noiseBuf = null;
  }

  unlock() {
    if (!this.enabled || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this._ctx) {
      try { this._ctx = new AC(); } catch { return; }
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    this._unlocked = true;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.enabled) this.unlock();
  }

  _noise(ctx) {
    if (this._noiseBuf) return this._noiseBuf;
    const len = Math.max(1024, (ctx.sampleRate * 0.35) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }

  play(kind) {
    if (!this.enabled || !this._unlocked || !this._ctx || this._ctx.state !== 'running') return;
    const ctx = this._ctx, now = ctx.currentTime;
    try {
      if (kind === 'snap') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1450, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.055);
      } else if (kind === 'blaster') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.11);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.125);
      } else if (kind === 'boom') {
        const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), gn = ctx.createGain();
        src.buffer = this._noise(ctx);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(520, now);
        flt.frequency.exponentialRampToValueAtTime(85, now + 0.30);
        gn.gain.setValueAtTime(0.24, now);
        gn.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        src.connect(flt).connect(gn).connect(ctx.destination);
        src.start(now); src.stop(now + 0.33);
        const sub = ctx.createOscillator(), sg = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(135, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + 0.28);
        sg.gain.setValueAtTime(0.22, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
        sub.connect(sg).connect(ctx.destination);
        sub.start(now); sub.stop(now + 0.31);
      } else if (kind === 'coin') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(988, now);
        osc.frequency.setValueAtTime(1319, now + 0.055);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.165);
      } else if (kind === 'freeze') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1600, now);
        osc.frequency.exponentialRampToValueAtTime(3100, now + 0.14);
        g.gain.setValueAtTime(0.10, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.165);
      } else if (kind === 'vehicle') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(310, now + 0.14);
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.165);
      } else if (kind === 'whoosh') {
        const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = this._noise(ctx);
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(420, now);
        flt.frequency.exponentialRampToValueAtTime(1350, now + 0.18);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        src.connect(flt).connect(g).connect(ctx.destination);
        src.start(now); src.stop(now + 0.22);
      } else if (kind === 'wave') {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(554, now + 0.07);
        osc.frequency.setValueAtTime(659, now + 0.14);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.26);
      }
    } catch { /* ignore audio graph errors */ }
  }

  dispose() {
    if (this._ctx) {
      try { this._ctx.close(); } catch { /* ignore */ }
      this._ctx = null;
    }
    this._noiseBuf = null;
    this._unlocked = false;
  }
}

export class UnifiedGpuPresenter {
  constructor(canvas, wasmExports, opts = {}) {
    if (!canvas) throw new Error('Canvas is required');
    const api = wasmExports?.exports || wasmExports;
    for (const fn of ['memory','eb_urb_version','eb_urb_shape_count','eb_urb_mesh_budget','eb_urb_build_meshes','eb_urb_state_words','eb_urb_init','eb_urb_tick','eb_urb_warp','eb_urb_blast','eb_urb_build_frame']) {
      if (api?.[fn] == null) throw new Error(`Missing unified WASM export: ${fn}`);
    }
    this.canvas = canvas; this.api = api;
    this.seed = (opts.seed ?? 1337) >>> 0;
    this.deviceTier = Math.max(0, Math.min(2, (opts.deviceTier ?? detectDeviceTier()) | 0));
    this.maxInstances = Math.max(256, (opts.maxInstances ?? TIER_CAPS[this.deviceTier]) | 0);
    this.camLayout = opts.cameraLayout || { x: 0, y: 1, z: 2, yaw: 6, pitch: 7, mode: 8 };
    this.version = api.eb_urb_version() >>> 0;
    this.shapeCount = Math.min(SHAPE_COUNT, Math.max(1, api.eb_urb_shape_count() >>> 0));
    this.gl = canvas.getContext('webgl2', { antialias: opts.antialias ?? true, alpha: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
    if (!this.gl) throw new Error('WebGL2 context unavailable');

    this._allocs = []; this._listeners = []; this._keys = new Set();
    this._yawDelta = 0; this._pitchDelta = 0; this._fireQueued = 0; this._modeReq = -1;
    this._touchMoveX = 0; this._touchMoveZ = 0; this._leftTouch = null; this._rightTouch = null;
    this._dragging = false; this._lastMouseX = 0; this._lastMouseY = 0;
    this._time = 0; this._rafId = 0; this._lastTs = 0; this._disposed = false;
    this._sfx = new BrickSfx(opts.sound !== false);

    // Preallocated zero-GC math & shape-bucketing scratch arrays
    this._matProj = new Float32Array(16); this._matView = new Float32Array(16);
    this._matVP = new Float32Array(16);   this._matInvVP = new Float32Array(16);
    // Golden-hour Bricksburg grazing sun direction matching Vulkan: normalize(0.68, 0.44, 0.58)
    this._sunDir = new Float32Array([0.6826, 0.4417, 0.5822]);
    this._opaqueScratch = new Float32Array(this.maxInstances * INST_STRIDE);
    this._transScratch = new Float32Array(this.maxInstances * INST_STRIDE);
    this._opaqueCounts = new Uint32Array(SHAPE_COUNT);  this._transCounts = new Uint32Array(SHAPE_COUNT);
    this._opaqueOffsets = new Uint32Array(SHAPE_COUNT); this._transOffsets = new Uint32Array(SHAPE_COUNT);
    this._opaqueCursor = new Uint32Array(SHAPE_COUNT);  this._transCursor = new Uint32Array(SHAPE_COUNT);
    this._transRemap = new Uint8Array(SHAPE_COUNT);
    this._slices = new Uint32Array(SHAPE_COUNT * 3);
    this._cam = { x: 0, y: 12, z: 0, yaw: 0, pitch: -0.15, alt: 12, mode: 0 };

    // Unified Gameplay v6.0 capability detection & state
    this._hasGameplay = typeof api.eb_gp_state_words === 'function'
      && typeof api.eb_gp_init === 'function'
      && typeof api.eb_gp_step === 'function'
      && typeof api.eb_gp_emit_instances === 'function'
      && typeof api.eb_gp_get_hud === 'function';
    this.gpVersion = (this._hasGameplay && typeof api.eb_gp_version === 'function') ? (api.eb_gp_version() >>> 0) : 0;
    this._gameMode = Math.max(0, Math.min(2, (opts.gameMode ?? 1) | 0)); // Default 1 = Creative
    this._activeTool = 0;
    this._lastGpBlastSerial = 0;
    this._lastGpPoseSerial = 0;
    this._lastGpCoins = 0;
    this._gpStateSlot = null;
    this._gpHudSlot = null;

    const defaultTargetFps = this.deviceTier === 0 ? 60 : 120;
    const initTargetFps = opts.targetFps !== undefined
      ? (finite(opts.targetFps, 0) > 0 ? Math.max(TARGET_FPS_MIN, Math.min(TARGET_FPS_MAX, finite(opts.targetFps, defaultTargetFps))) : 0)
      : defaultTargetFps;
    this._detailScale = Math.max(DETAIL_MIN, Math.min(DETAIL_MAX, finite(opts.detailScale, 1.0)));
    this._targetFps = initTargetFps;
    this._autoMode = initTargetFps > 0;
    this._emaFrameMs = initTargetFps > 0 ? (1000.0 / initTargetFps) : (1000.0 / 60.0);
    this._actualFps = initTargetFps > 0 ? initTargetFps : 60.0;
    this._hasNativeDetail = typeof api.eb_urb_set_detail === 'function' && typeof api.eb_urb_auto_tune_detail === 'function';
    this._lastBuiltDetailScale = this._detailScale;
    this._lastBuiltCam = { x: NaN, y: NaN, z: NaN, yaw: NaN, pitch: NaN };
    this._lastBuildTime = -1;
    this._frameCacheDirty = true;
    this._lastTotalOpaque = 0;
    this._lastTotalTrans = 0;
    this._lastCount = 0;
    this._lastWorldCount = 0;
    this._lastGpCount = 0;
    this._telemetry = {
      version: this.version, gpVersion: this.gpVersion, shapeCount: this.shapeCount, deviceTier: this.deviceTier,
      totalInstances: 0, worldInstances: 0, gpInstances: 0, lod0Bricks: 0, macroInstances: 0, planetInstances: 0,
      activeCityId: 0, localG: 9.81, camAlt: 12, verified1to1: 0,
      opaqueInstances: 0, transInstances: 0, opaqueDrawCalls: 0, transDrawCalls: 0,
      instancedDrawCalls: 0, totalVerts: 0, totalIndices: 0, frameMs: 0, activeTargetId: 0,
      detailScale: this._detailScale, targetFps: this._targetFps, autoMode: this._autoMode,
      emaFrameMs: this._emaFrameMs, actualFps: this._actualFps,
    };
    this._initGpuResources();
    this._initWasmBuffersAndMeshes();
    this._syncNativeDetail();
    this.resize();
    if (opts.attachInput !== false) this._attachInput();
  }

  _allocSlot(name, Ctor, len) {
    const bytes = len * Ctor.BYTES_PER_ELEMENT, align = Math.max(16, Ctor.BYTES_PER_ELEMENT);
    const ptr = typeof this.api.blood_alloc === 'function' ? (this.api.blood_alloc(bytes, align) >>> 0)
      : typeof this.api.malloc === 'function' ? (this.api.malloc(bytes) >>> 0) : 0;
    if (!ptr) throw new Error(`WASM alloc failed for ${name} (${bytes} B)`);
    const slot = { name, Ctor, ptr, len, bytes, view: new Ctor(this.api.memory.buffer, ptr, len) };
    this._allocs.push(slot);
    return slot;
  }

  _view(slot) {
    if (slot.view.buffer !== this.api.memory.buffer) slot.view = new slot.Ctor(this.api.memory.buffer, slot.ptr, slot.len);
    return slot.view;
  }

  _initGpuResources() {
    const gl = this.gl, u = (p, n) => gl.getUniformLocation(p, n);
    this._skyProg = compileProgram(gl, SKY_VERT, SKY_FRAG);
    this._brickProg = compileProgram(gl, BRICK_VERT, BRICK_FRAG);
    this._uSky = { invVP: u(this._skyProg, 'uInvViewProj'), camPos: u(this._skyProg, 'uCamPos'), sunDir: u(this._skyProg, 'uSunDir'), alt: u(this._skyProg, 'uAltitude'), time: u(this._skyProg, 'uTime') };
    this._uBrick = { vp: u(this._brickProg, 'uViewProj'), camPos: u(this._brickProg, 'uCamPos'), sunDir: u(this._brickProg, 'uSunDir'), alt: u(this._brickProg, 'uAltitude'), pass: u(this._brickProg, 'uPass') };
    this._skyVao = gl.createVertexArray(); this._vao = gl.createVertexArray();
    this._vbo = gl.createBuffer(); this._ebo = gl.createBuffer(); this._instVbo = gl.createBuffer();
    gl.bindVertexArray(this._vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this._ebo);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxInstances * INST_STRIDE * 4, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
  }

  _initWasmBuffersAndMeshes() {
    const { api, gl } = this;
    const budget = this._allocSlot('budget', Uint32Array, 4);
    api.eb_urb_mesh_budget(budget.ptr, 4);
    const bv = this._view(budget);
    const reqVerts = Math.max(24, bv[0] >>> 0), reqIdx = Math.max(3, bv[1] >>> 0), reqSlices = Math.max(65, bv[2] >>> 0);
    const vSlot = this._allocSlot('verts', Float32Array, reqVerts);
    const iSlot = this._allocSlot('indices', Uint32Array, reqIdx);
    const sSlot = this._allocSlot('slices', Uint32Array, reqSlices);
    api.eb_urb_build_meshes(vSlot.ptr, reqVerts, iSlot.ptr, reqIdx, sSlot.ptr, reqSlices);

    const verts = this._view(vSlot), slices = this._view(sSlot);
    const idxCopy = new Uint32Array(reqIdx); idxCopy.set(this._view(iSlot));
    for (let s = 0; s < this.shapeCount; s++) {
      const fi = slices[s * 3] >>> 0, ic = slices[s * 3 + 1] >>> 0, baseV = slices[s * 3 + 2] >>> 0;
      this._slices[s * 3] = fi; this._slices[s * 3 + 1] = ic; this._slices[s * 3 + 2] = 0;
      if (baseV > 0 && ic > 0 && fi + ic <= idxCopy.length) {
        for (let k = fi, end = fi + ic; k < end; k++) idxCopy[k] = (idxCopy[k] + baseV) >>> 0;
      }
    }
    this._telemetry.totalVerts = (slices[63] || (reqVerts / VERT_STRIDE)) >>> 0;
    this._telemetry.totalIndices = (slices[64] || reqIdx) >>> 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this._ebo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxCopy, gl.STATIC_DRAW);

    const stateWords = Math.max(16, api.eb_urb_state_words() >>> 0);
    this._stateSlot = this._allocSlot('state', Float64Array, stateWords);
    this._inputsSlot = this._allocSlot('inputs', Float64Array, 12);
    this._statsSlot = this._allocSlot('stats', Float64Array, 8);
    this._instSlot = this._allocSlot('instances', Float32Array, this.maxInstances * INST_STRIDE);
    if (typeof api.eb_urb_camera === 'function') this._camSlot = this._allocSlot('camera', Float64Array, 8);
    api.eb_urb_init(this._stateSlot.ptr, stateWords, this.seed);

    if (this._hasGameplay) {
      const gpWords = Math.max(64, api.eb_gp_state_words() >>> 0);
      this._gpStateSlot = this._allocSlot('gp_state', Float64Array, gpWords);
      this._gpHudSlot = this._allocSlot('gp_hud', Float64Array, 16);
      api.eb_gp_init(this._gpStateSlot.ptr, gpWords, this.seed, this._gameMode);
      const gp = this._view(this._gpStateSlot);
      this._lastGpBlastSerial = Math.round(finite(gp[GP_BLAST_SERIAL], 0));
      this._lastGpPoseSerial = Math.round(finite(gp[GP_POSE_SERIAL], 0));
      this._lastGpCoins = Math.round(finite(gp[2], 0));
    }
    this._syncCamera(this._view(this._statsSlot));
  }

  _syncCamera(stats) {
    const cam = this._cam;
    if (this._camSlot) {
      this.api.eb_urb_camera(this._stateSlot.ptr, this._stateSlot.len, this._camSlot.ptr, 8);
      const cv = this._view(this._camSlot);
      cam.x = finite(cv[0], 0); cam.y = finite(cv[1], 12); cam.z = finite(cv[2], 0);
      cam.yaw = finite(cv[3], 0); cam.pitch = Math.max(-1.48, Math.min(1.48, finite(cv[4], 0)));
    } else {
      const sv = this._view(this._stateSlot), L = this.camLayout;
      cam.x = finite(sv[L.x], 0); cam.y = finite(sv[L.y], 12); cam.z = finite(sv[L.z], 0);
      cam.yaw = finite(sv[L.yaw], 0); cam.pitch = Math.max(-1.48, Math.min(1.48, finite(sv[L.pitch], 0)));
      cam.mode = finite(sv[L.mode], 0) | 0;
    }
    cam.alt = finite(stats[6], cam.y);
  }

  resize(width, height) {
    if (this._disposed) return;
    const dpr = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, this.deviceTier === 0 ? 1.5 : 2.0);
    const w = Math.max(1, Math.round(Math.max(1, width ?? this.canvas.clientWidth ?? this.canvas.width ?? 1280) * dpr));
    const h = Math.max(1, Math.round(Math.max(1, height ?? this.canvas.clientHeight ?? this.canvas.height ?? 720) * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.gl.viewport(0, 0, w, h);
  }

  _syncNativeDetail() {
    if (typeof this.api.eb_urb_set_detail === 'function') {
      this.api.eb_urb_set_detail(this._stateSlot.ptr, this._stateSlot.len, this._detailScale, this._targetFps);
    }
    this._telemetry.detailScale = this._detailScale;
    this._telemetry.targetFps = this._targetFps;
    this._telemetry.autoMode = this._autoMode;
    this._telemetry.emaFrameMs = this._emaFrameMs;
    this._telemetry.actualFps = this._actualFps;
  }

  setTargetFps(targetFps) {
    if (this._disposed) return this.getDetailState();
    const raw = finite(targetFps, 0);
    if (raw > 0) {
      this._targetFps = Math.max(TARGET_FPS_MIN, Math.min(TARGET_FPS_MAX, raw));
      this._autoMode = true;
      this._emaFrameMs = 1000.0 / this._targetFps;
      this._actualFps = this._targetFps;
    } else {
      this._targetFps = 0;
      this._autoMode = false;
    }
    this._frameCacheDirty = true;
    this._syncNativeDetail();
    return this.getDetailState();
  }

  setDetailScale(detailFloat, keepAuto = false) {
    if (this._disposed) return this.getDetailState();
    const clamped = Math.max(DETAIL_MIN, Math.min(DETAIL_MAX, finite(detailFloat, this._detailScale)));
    this._detailScale = clamped;
    if (!keepAuto) {
      this._targetFps = 0;
      this._autoMode = false;
    } else if (this._targetFps > 0) {
      this._emaFrameMs = 1000.0 / this._targetFps;
      this._actualFps = this._targetFps;
    }
    this._frameCacheDirty = true;
    this._syncNativeDetail();
    return this.getDetailState();
  }

  getDetailState() {
    return {
      detailScale: this._detailScale,
      targetFps: this._targetFps,
      autoMode: this._autoMode,
      emaFrameMs: this._emaFrameMs,
      actualFps: this._actualFps,
    };
  }

  _autoTuneDetail(frameMs) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return this._detailScale;
    const safeMs = Math.max(0.5, Math.min(250.0, frameMs));
    this._emaFrameMs = this._emaFrameMs > 0 ? (this._emaFrameMs * 0.85 + safeMs * 0.15) : safeMs;
    this._actualFps = this._emaFrameMs > 0.01 ? (1000.0 / this._emaFrameMs) : 0;

    if (typeof this.api.eb_urb_auto_tune_detail === 'function') {
      const next = this.api.eb_urb_auto_tune_detail(this._stateSlot.ptr, this._stateSlot.len, safeMs);
      if (this._autoMode && Number.isFinite(next)) {
        this._detailScale = Math.max(DETAIL_MIN, Math.min(DETAIL_MAX, next));
      }
      return this._detailScale;
    }

    if (!this._autoMode || this._targetFps <= 0) return this._detailScale;
    const targetMs = 1000.0 / this._targetFps;
    if (this._emaFrameMs > targetMs * 1.06) {
      const over = Math.min(2.5, (this._emaFrameMs - targetMs) / targetMs);
      const stepDown = Math.max(0.012, Math.min(0.10, over * 0.065));
      this._detailScale = Math.max(DETAIL_MIN, this._detailScale * (1.0 - stepDown));
    } else if (this._emaFrameMs < targetMs * 0.88) {
      const head = Math.min(1.0, (targetMs - this._emaFrameMs) / targetMs);
      const stepUp = Math.max(0.008, Math.min(0.06, head * 0.055));
      this._detailScale = Math.min(DETAIL_MAX, this._detailScale * (1.0 + stepUp));
    }
    return this._detailScale;
  }

  // --- Gameplay v6.0 Controls (100% Unified WASM eb_gp_* + eb_urb_blast) ---

  unlockAudio() { this._sfx.unlock(); }
  setAudioEnabled(on) { this._sfx.setEnabled(on); }
  isAudioEnabled() { return this._sfx.enabled; }

  setGameMode(mode) {
    if (this._disposed) return this.getGameplayHud();
    const m = Math.max(0, Math.min(2, mode | 0));
    this._gameMode = m;
    if (m === 0 && this._activeTool >= 9) this._activeTool = 0;
    if (this._hasGameplay && typeof this.api.eb_gp_set_mode === 'function') {
      this.api.eb_gp_set_mode(this._gpStateSlot.ptr, this._gpStateSlot.len, m);
    }
    this._frameCacheDirty = true;
    return this.getGameplayHud();
  }

  selectTool(toolId) {
    const id = Math.max(0, Math.min(11, toolId | 0));
    if (this._gameMode === 0 && id >= 9) return this._activeTool;
    this._activeTool = id;
    return this._activeTool;
  }

  useActiveTool(overrideToolId = null) {
    if (this._disposed) return 0;
    this._sfx.unlock();
    const toolId = overrideToolId == null ? this._activeTool : Math.max(0, Math.min(11, overrideToolId | 0));
    if (this._gameMode === 0 && toolId >= 9) return 0;
    this._activeTool = toolId;

    const { x, y, z, yaw, pitch } = this._cam;
    const cp = Math.cos(pitch);
    const dx = Math.cos(yaw) * cp, dy = Math.sin(pitch), dz = Math.sin(yaw) * cp;

    let ok = 0;
    if (this._hasGameplay && typeof this.api.eb_gp_use_tool === 'function') {
      ok = this.api.eb_gp_use_tool(this._gpStateSlot.ptr, this._gpStateSlot.len, toolId, x, y, z, dx, dy, dz) >>> 0;
    }

    const blastSpec = BLAST_TOOL_SPECS[toolId];
    if (blastSpec && (ok > 0 || !this._hasGameplay)) {
      this.api.eb_urb_blast(
        this._stateSlot.ptr, this._stateSlot.len,
        x + dx * blastSpec.dist, y + dy * blastSpec.dist, z + dz * blastSpec.dist,
        blastSpec.radius,
      );
    }

    if (ok > 0 || !this._hasGameplay) {
      if (toolId === 0 || toolId === 1) this._sfx.play('snap');
      else if (toolId === 4) this._sfx.play('blaster');
      else if (toolId === 7) this._sfx.play('freeze');
      else if (toolId === 6 || toolId === 8 || toolId === 10) this._sfx.play('whoosh');
      else this._sfx.play('boom');
      this._frameCacheDirty = true;
    }
    return ok;
  }

  toggleVehicle() {
    if (this._disposed || !this._hasGameplay || typeof this.api.eb_gp_toggle_vehicle !== 'function') return -1;
    this._sfx.unlock();
    const { x, y, z } = this._cam;
    const slot = this.api.eb_gp_toggle_vehicle(this._gpStateSlot.ptr, this._gpStateSlot.len, x, y, z) | 0;
    const gp = this._view(this._gpStateSlot);
    const poseSerial = Math.round(finite(gp[GP_POSE_SERIAL], 0));
    if (slot < 0 && poseSerial !== this._lastGpPoseSerial) {
      const urb = this._view(this._stateSlot);
      urb[0] = finite(gp[GP_PLAYER_X], urb[0]);
      urb[1] = finite(gp[GP_PLAYER_Y], urb[1] - 3.2) + 3.2;
      urb[2] = finite(gp[GP_PLAYER_Z], urb[2]);
      urb[18] = urb[1];
      this._lastGpPoseSerial = poseSerial;
      this._syncCamera(this._view(this._statsSlot));
    }
    this._sfx.play('vehicle');
    this._frameCacheDirty = true;
    return slot;
  }

  spawnEnemyWave(count = null) {
    if (this._disposed || !this._hasGameplay || typeof this.api.eb_gp_spawn_wave !== 'function') return 0;
    this._sfx.unlock();
    const { x, y, z } = this._cam;
    const n = count != null ? Math.max(1, Math.min(24, count | 0)) : (this._gameMode === 2 ? 24 : 8);
    const floorY = Math.max(0, y - 3.2);
    const made = this.api.eb_gp_spawn_wave(this._gpStateSlot.ptr, this._gpStateSlot.len, x, floorY, z, n) >>> 0;
    if (made > 0) {
      this._sfx.play('wave');
      this._frameCacheDirty = true;
    }
    return made;
  }

  triggerMegaExplosion(power = 26.0, distance = 18.0) {
    if (this._disposed) return 0;
    this._sfx.unlock();
    const { x, y, z, yaw, pitch } = this._cam, cp = Math.cos(pitch);
    const cx = x + Math.cos(yaw) * cp * distance;
    const cy = y + Math.sin(pitch) * distance;
    const cz = z + Math.sin(yaw) * cp * distance;
    const pwr = Math.max(4.0, Math.min(64.0, finite(power, 26.0)));
    let gpRes = 0;
    if (this._hasGameplay && typeof this.api.eb_gp_trigger_explosion === 'function') {
      gpRes = this.api.eb_gp_trigger_explosion(this._gpStateSlot.ptr, this._gpStateSlot.len, cx, cy, cz, pwr) >>> 0;
      const gp = this._view(this._gpStateSlot);
      this._lastGpBlastSerial = Math.round(finite(gp[GP_BLAST_SERIAL], this._lastGpBlastSerial));
    }
    const urbRes = this.api.eb_urb_blast(this._stateSlot.ptr, this._stateSlot.len, cx, cy, cz, Math.max(4.0, pwr * 0.65)) >>> 0;
    this._sfx.play('boom');
    this._frameCacheDirty = true;
    return gpRes || urbRes;
  }

  getGameplayHud() {
    if (!this._hasGameplay || this._disposed) {
      return {
        hp: 100, score: 0, coins: 0, combo: 0, wave: 0, aliveEnemies: 0, aliveNpcs: 0,
        activeVehicleSlot: -1, vehicleSpeed: 0, activeTool: this._activeTool, mode: this._gameMode,
        activeVfxBricks: 0, activeDebris: 0, missionId: 0, missionProgress: 0, activeOmrSetIdx: -1,
      };
    }
    this.api.eb_gp_get_hud(this._gpStateSlot.ptr, this._gpStateSlot.len, this._gpHudSlot.ptr, 16);
    const h = this._view(this._gpHudSlot);
    return {
      hp: Math.round(finite(h[0], 100)),
      score: Math.round(finite(h[1], 0)),
      coins: Math.round(finite(h[2], 0)),
      combo: Math.round(finite(h[3], 0)),
      wave: Math.round(finite(h[4], 0)),
      aliveEnemies: Math.round(finite(h[5], 0)),
      aliveNpcs: Math.round(finite(h[6], 0)),
      activeVehicleSlot: Math.round(finite(h[7], -1)),
      vehicleSpeed: +finite(h[8], 0).toFixed(1),
      activeTool: this._activeTool,
      mode: Math.round(finite(h[10], this._gameMode)),
      activeVfxBricks: Math.round(finite(h[11], 0)),
      activeDebris: Math.round(finite(h[12], 0)),
      missionId: Math.round(finite(h[13], 0)),
      missionProgress: Math.round(finite(h[14], 0)),
      activeOmrSetIdx: Math.round(finite(h[15], -1)),
    };
  }

  warpTo(targetId) {
    if (this._disposed) return 0;
    const id = Math.max(0, Math.min(WARP_TARGETS.length - 1, targetId | 0));
    if (this._hasGameplay && typeof this.api.eb_gp_toggle_vehicle === 'function') {
      const gp = this._view(this._gpStateSlot);
      if (Math.round(finite(gp[7], -1)) >= 0) {
        this.api.eb_gp_toggle_vehicle(this._gpStateSlot.ptr, this._gpStateSlot.len, this._cam.x, this._cam.y, this._cam.z);
        this._lastGpPoseSerial = Math.round(finite(this._view(this._gpStateSlot)[GP_POSE_SERIAL], this._lastGpPoseSerial));
      }
    }
    this._telemetry.activeTargetId = id;
    this._frameCacheDirty = true;
    const res = this.api.eb_urb_warp(this._stateSlot.ptr, this._stateSlot.len, id) >>> 0;
    this._syncCamera(this._view(this._statsSlot));
    return res;
  }

  blastAhead(radius = 8.0, distance = 18.0) {
    if (this._disposed) return 0;
    const { x, y, z, yaw, pitch } = this._cam, cp = Math.cos(pitch);
    const cx = x + Math.cos(yaw) * cp * distance;
    const cy = y + Math.sin(pitch) * distance;
    const cz = z + Math.sin(yaw) * cp * distance;
    const r = Math.max(1.0, finite(radius, 8.0));
    this._frameCacheDirty = true;
    if (this._hasGameplay && typeof this.api.eb_gp_trigger_explosion === 'function') {
      this.api.eb_gp_trigger_explosion(this._gpStateSlot.ptr, this._gpStateSlot.len, cx, cy, cz, Math.max(8.0, r * 1.5));
      this._lastGpBlastSerial = Math.round(finite(this._view(this._gpStateSlot)[GP_BLAST_SERIAL], this._lastGpBlastSerial));
    }
    this._sfx.play('boom');
    return this.api.eb_urb_blast(this._stateSlot.ptr, this._stateSlot.len, cx, cy, cz, r) >>> 0;
  }

  setVirtualMove(mx, mz) { this._touchMoveX = Math.max(-1, Math.min(1, finite(mx, 0))); this._touchMoveZ = Math.max(-1, Math.min(1, finite(mz, 0))); }
  addLookDelta(dyaw, dpitch) { this._yawDelta += finite(dyaw, 0); this._pitchDelta += finite(dpitch, 0); }

  _stepGameplayAndSyncCamera(safeDt, moveFwd, moveRight, moveUp) {
    if (!this._hasGameplay) return;
    const { api } = this;
    const cam = this._cam;
    const feetY = Math.max(0.0, cam.y - 3.2);
    api.eb_gp_step(
      this._gpStateSlot.ptr, this._gpStateSlot.len, safeDt,
      cam.x, feetY, cam.z, cam.yaw, cam.pitch, moveFwd, moveRight, moveUp,
    );

    const gp = this._view(this._gpStateSlot);
    const urb = this._view(this._stateSlot);

    // Forward any delayed blasts (dynamite/C4/rocket/black hole/meteor) into world crater pass
    const blastSerial = Math.round(finite(gp[GP_BLAST_SERIAL], 0));
    if (blastSerial > this._lastGpBlastSerial) {
      const start = Math.max(this._lastGpBlastSerial + 1, blastSerial - 7);
      for (let s = start; s <= blastSerial; s++) {
        const slot = (s - 1) % 8;
        const b = GP_BLAST_BASE + slot * 5;
        if (Math.round(finite(gp[b + 4], 0)) === s) {
          const r = Math.max(2.0, Math.min(36.0, finite(gp[b + 3], 12.0) * 0.65));
          api.eb_urb_blast(this._stateSlot.ptr, this._stateSlot.len, finite(gp[b], 0), finite(gp[b + 1], 0), finite(gp[b + 2], 0), r);
        }
      }
      this._lastGpBlastSerial = blastSerial;
      this._frameCacheDirty = true;
      this._sfx.play('boom');
    }

    // Play coin pickup chime when studs increase
    const coins = Math.round(finite(gp[2], 0));
    if (coins > this._lastGpCoins) this._sfx.play('coin');
    this._lastGpCoins = coins;

    // Sync camera smoothly to driving/flying vehicle, jetpack, or exit/respawn transitions
    const seat = Math.round(finite(gp[7], -1));
    const poseSerial = Math.round(finite(gp[GP_POSE_SERIAL], 0));
    if (seat >= 0 && seat < 16) {
      const vb = GP_VEHICLE_BASE + seat * GP_VEHICLE_STRIDE;
      const vx = finite(gp[vb], cam.x), vy = finite(gp[vb + 1], cam.y), vz = finite(gp[vb + 2], cam.z);
      const vKind = finite(gp[vb + GP_VEHICLE_KIND], 0);
      const vYaw = finite(gp[vb + GP_VEHICLE_YAW], cam.yaw);
      const vPitch = Math.max(-1.2, Math.min(1.2, finite(gp[vb + GP_VEHICLE_PITCH], 0)));
      const isAir = vKind === 4 || vKind === 5 || vKind === 7;
      const backDist = isAir ? 15.0 : 11.5;
      const upOff = isAir ? 6.0 : 5.2;
      const cp = Math.cos(vPitch), sp = Math.sin(vPitch);
      const tx = vx - Math.cos(vYaw) * cp * backDist;
      const ty = Math.max(vy + 2.2, vy + upOff - sp * backDist * 0.45);
      const tz = vz - Math.sin(vYaw) * cp * backDist;
      const alpha = (poseSerial !== this._lastGpPoseSerial) ? 1.0 : Math.min(1.0, safeDt * 10.0);
      urb[0] = finite(urb[0], tx) + (tx - finite(urb[0], tx)) * alpha;
      urb[1] = finite(urb[1], ty) + (ty - finite(urb[1], ty)) * alpha;
      urb[2] = finite(urb[2], tz) + (tz - finite(urb[2], tz)) * alpha;
      urb[18] = urb[1];
      this._lastGpPoseSerial = poseSerial;
      this._frameCacheDirty = true;
    } else if (poseSerial !== this._lastGpPoseSerial) {
      urb[0] = finite(gp[GP_PLAYER_X], urb[0]);
      urb[1] = finite(gp[GP_PLAYER_Y], urb[1] - 3.2) + 3.2;
      urb[2] = finite(gp[GP_PLAYER_Z], urb[2]);
      urb[18] = urb[1];
      this._lastGpPoseSerial = poseSerial;
      this._frameCacheDirty = true;
    } else if (finite(gp[GP_JET], 0) > 0.01) {
      urb[1] = finite(gp[GP_PLAYER_Y], urb[1] - 3.2) + 3.2;
      urb[18] = urb[1];
      this._frameCacheDirty = true;
    }
  }

  // Ensures total opaque + translucent shape buckets stay <= SHAPE_COUNT (21) with zero dropped instances
  _compactTranslucentBuckets(oc, tc, sc) {
    const remap = this._transRemap;
    for (let s = 0; s < sc; s++) remap[s] = s;
    let opActive = 0, trActive = 0;
    for (let s = 0; s < sc; s++) {
      if (oc[s] > 0) opActive++;
      if (tc[s] > 0) trActive++;
    }
    if (opActive + trActive <= sc) return;

    const mergeGroup = (members, fallbackTarget) => {
      let target = tc[fallbackTarget] > 0 ? fallbackTarget : -1;
      if (target < 0) {
        for (const m of members) { if (m < sc && tc[m] > 0) { target = m; break; } }
      }
      if (target < 0) return;
      for (const m of members) {
        if (m < sc && m !== target && tc[m] > 0) {
          tc[target] += tc[m];
          tc[m] = 0;
          remap[m] = target;
          trActive--;
        }
      }
    };

    // 1. Coalesce translucent box/brick/mist shapes onto a single rectangular translucent shape
    mergeGroup([0, 1, 2, 3, 8, 20], 3);
    if (opActive + trActive <= sc) return;

    // 2. Coalesce translucent round/smoke shapes onto cylinder (11)
    mergeGroup([9, 10, 11], 11);
    if (opActive + trActive <= sc) return;

    // 3. Final safety cap: fold smallest translucent buckets into primary translucent shape
    let primary = tc[3] > 0 ? 3 : -1;
    if (primary < 0) { for (let s = 0; s < sc; s++) { if (tc[s] > 0) { primary = s; break; } } }
    if (primary >= 0) {
      for (let s = 0; s < sc && opActive + trActive > sc; s++) {
        if (s !== primary && tc[s] > 0) {
          tc[primary] += tc[s];
          tc[s] = 0;
          for (let k = 0; k < sc; k++) if (remap[k] === s) remap[k] = primary;
          trActive--;
        }
      }
    }
  }

  stepFrame(dt = 1 / 60, overrideInputs = null, measuredFrameMs = null) {
    if (this._disposed) return this._telemetry;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Math.max(1e-4, Math.min(0.1, finite(dt, 1 / 60)));
    this._time += safeDt;
    const inp = this._view(this._inputsSlot);
    if (overrideInputs) {
      for (let i = 0; i < 12; i++) inp[i] = finite(overrideInputs[i], i === 6 ? -1 : 0);
    } else {
      const k = this._keys;
      inp[0] = Math.max(-1, Math.min(1, (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this._touchMoveZ));
      inp[1] = Math.max(-1, Math.min(1, (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + this._touchMoveX));
      inp[2] = (k.has('Space') || k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
      inp[3] = Math.max(-6, Math.min(6, this._yawDelta / safeDt));
      inp[4] = Math.max(-6, Math.min(6, this._pitchDelta / safeDt));
      inp[5] = (k.has('ShiftLeft') || k.has('ShiftRight')) ? 1 : 0;
      inp[6] = this._modeReq; inp[7] = this._fireQueued; inp[8] = inp[9] = inp[10] = inp[11] = 0;
      this._yawDelta = this._pitchDelta = this._fireQueued = 0; this._modeReq = -1;
    }

    const moveFwd = inp[0], moveRight = inp[1], moveUp = inp[2];
    const { api, gl } = this;
    api.eb_urb_tick(this._stateSlot.ptr, this._stateSlot.len, safeDt, this._inputsSlot.ptr, 12);

    const tuneMs = (measuredFrameMs != null && Number.isFinite(measuredFrameMs) && measuredFrameMs > 0)
      ? measuredFrameMs
      : (safeDt * 1000.0);
    this._autoTuneDetail(tuneMs);

    const stats = this._view(this._statsSlot);
    this._syncCamera(stats);
    this._stepGameplayAndSyncCamera(safeDt, moveFwd, moveRight, moveUp);
    this._syncCamera(stats);

    const cam = this._cam, lcam = this._lastBuiltCam;
    const moved = !Number.isFinite(lcam.x)
      || Math.abs(cam.x - lcam.x) > 0.05 || Math.abs(cam.y - lcam.y) > 0.05 || Math.abs(cam.z - lcam.z) > 0.05
      || Math.abs(cam.yaw - lcam.yaw) > 0.01 || Math.abs(cam.pitch - lcam.pitch) > 0.01
      || inp[7] > 0.5 || inp[8] > 0.5;
    const detailShifted = Math.abs(this._detailScale - this._lastBuiltDetailScale) >= DETAIL_REBUILD_EPS;
    const animDue = (this._time - this._lastBuildTime) >= 0.033;
    const needRebuild = this._frameCacheDirty || detailShifted || moved || animDue;

    const oc = this._opaqueCounts, tc = this._transCounts, oo = this._opaqueOffsets, to = this._transOffsets;
    const oScr = this._opaqueScratch, tScr = this._transScratch;
    let totalOpaque = this._lastTotalOpaque, totalTrans = this._lastTotalTrans;
    let count = this._lastCount, worldCount = this._lastWorldCount, gpCount = this._lastGpCount;

    if (needRebuild) {
      const gpReserve = this._hasGameplay ? Math.min(4096, Math.max(1024, (this.maxInstances * 0.12) | 0)) : 0;
      const reqMaxInst = this._hasNativeDetail
        ? (this.maxInstances - gpReserve)
        : Math.max(256, Math.min(this.maxInstances - gpReserve, Math.round(TIER_BASE_CAPS[this.deviceTier] * this._detailScale)));
      worldCount = Math.min(this.maxInstances - gpReserve, api.eb_urb_build_frame(
        this._stateSlot.ptr, this._stateSlot.len, this.deviceTier,
        this._instSlot.ptr, this._instSlot.len, reqMaxInst, this._statsSlot.ptr, 8,
      ) >>> 0);

      gpCount = 0;
      if (this._hasGameplay) {
        const remInst = Math.max(0, this.maxInstances - worldCount);
        if (remInst > 0) {
          const gpOutPtr = (this._instSlot.ptr + worldCount * INST_STRIDE * 4) >>> 0;
          gpCount = Math.min(remInst, api.eb_gp_emit_instances(
            this._gpStateSlot.ptr, this._gpStateSlot.len,
            cam.x, cam.y, cam.z, this._detailScale,
            gpOutPtr, remInst * INST_STRIDE, remInst,
          ) >>> 0);
        }
      }
      count = worldCount + gpCount;

      const inst = this._view(this._instSlot);
      this._syncCamera(stats);

      // Zero-alloc counting sort by shape_id (0..20) into opaque & translucent passes (strictly <= 21 draw calls)
      const ocur = this._opaqueCursor, tcur = this._transCursor, sc = this.shapeCount;
      oc.fill(0); tc.fill(0);
      for (let i = 0; i < count; i++) {
        const b = i * INST_STRIDE; let sid = inst[b + 12] | 0;
        if (sid < 0 || sid >= sc) sid = 0;
        if (inst[b + 11] < 0) tc[sid]++; else oc[sid]++;
      }
      this._compactTranslucentBuckets(oc, tc, sc);
      const tRemap = this._transRemap;
      totalOpaque = 0; totalTrans = 0;
      for (let s = 0; s < sc; s++) { oo[s] = ocur[s] = totalOpaque; totalOpaque += oc[s]; to[s] = tcur[s] = totalTrans; totalTrans += tc[s]; }
      for (let i = 0; i < count; i++) {
        const src = i * INST_STRIDE; let sid = inst[src + 12] | 0;
        if (sid < 0 || sid >= sc) sid = 0;
        const tr = inst[src + 11] < 0;
        const bucket = tr ? tRemap[sid] : sid;
        const dst = (tr ? tcur[bucket]++ : ocur[bucket]++) * INST_STRIDE, out = tr ? tScr : oScr;
        for (let k = 0; k < INST_STRIDE; k++) out[dst + k] = inst[src + k];
      }
      this._lastTotalOpaque = totalOpaque; this._lastTotalTrans = totalTrans;
      this._lastCount = count; this._lastWorldCount = worldCount; this._lastGpCount = gpCount;
      this._lastBuiltDetailScale = this._detailScale; this._lastBuildTime = this._time;
      this._frameCacheDirty = false;
      lcam.x = cam.x; lcam.y = cam.y; lcam.z = cam.z; lcam.yaw = cam.yaw; lcam.pitch = cam.pitch;
    }

    const aspect = (this.canvas.width || 1280) / Math.max(1, this.canvas.height || 720);
    perspective(this._matProj, 1.0472, aspect, cam.alt >= 220 ? Math.max(0.5, cam.alt * 0.002) : 0.2, cam.alt >= 220 ? Math.max(28000, cam.alt * 42) : 6500);
    viewFromYawPitch(this._matView, cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
    mulMat4(this._matVP, this._matProj, this._matView); invertMat4(this._matInvVP, this._matVP);

    // 1. Dual-Mode Sky Pass (daylight atmosphere <-> Milky Way cosmic void)
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.useProgram(this._skyProg);
    gl.uniformMatrix4fv(this._uSky.invVP, false, this._matInvVP); gl.uniform3f(this._uSky.camPos, cam.x, cam.y, cam.z);
    gl.uniform3fv(this._uSky.sunDir, this._sunDir); gl.uniform1f(this._uSky.alt, cam.alt); gl.uniform1f(this._uSky.time, this._time);
    gl.bindVertexArray(this._skyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Shape-Bucketed Instanced Brick Passes (Opaque, then Translucent) — Unified World + Gameplay!
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this._brickProg); gl.uniformMatrix4fv(this._uBrick.vp, false, this._matVP);
    gl.uniform3f(this._uBrick.camPos, cam.x, cam.y, cam.z); gl.uniform3fv(this._uBrick.sunDir, this._sunDir);
    gl.uniform1f(this._uBrick.alt, cam.alt); gl.bindVertexArray(this._vao);

    let opaqueDraws = 0, transDraws = 0;
    if (totalOpaque > 0) {
      gl.depthMask(true); gl.uniform1i(this._uBrick.pass, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this._instVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, oScr, 0, totalOpaque * INST_STRIDE); opaqueDraws = this._drawBuckets(oc, oo);
    }
    if (totalTrans > 0) {
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(this._uBrick.pass, 1); gl.bindBuffer(gl.ARRAY_BUFFER, this._instVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, tScr, 0, totalTrans * INST_STRIDE); transDraws = this._drawBuckets(tc, to);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    gl.bindVertexArray(null);

    const tel = this._telemetry;
    tel.worldInstances = worldCount; tel.gpInstances = gpCount;
    tel.totalInstances = worldCount + gpCount;
    tel.lod0Bricks = finite(stats[1], 0) + gpCount;
    tel.macroInstances = finite(stats[2], 0);     tel.planetInstances = finite(stats[3], 0);
    tel.activeCityId = finite(stats[4], tel.activeTargetId) | 0; tel.localG = finite(stats[5], 9.81);
    tel.camAlt = cam.alt; tel.verified1to1 = finite(stats[7], 0) | 0;
    tel.opaqueInstances = totalOpaque; tel.transInstances = totalTrans;
    tel.opaqueDrawCalls = opaqueDraws; tel.transDrawCalls = transDraws; tel.instancedDrawCalls = opaqueDraws + transDraws;
    tel.frameMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    tel.detailScale = this._detailScale; tel.targetFps = this._targetFps;
    tel.autoMode = this._autoMode; tel.emaFrameMs = this._emaFrameMs; tel.actualFps = this._actualFps;
    return tel;
  }

  _drawBuckets(counts, offsets) {
    const gl = this.gl; let draws = 0;
    for (let s = 0; s < this.shapeCount; s++) {
      const n = counts[s], ic = this._slices[s * 3 + 1];
      if (n === 0 || ic === 0) continue;
      const base = offsets[s] * 64;
      for (let a = 0; a < 4; a++) gl.vertexAttribPointer(3 + a, 4, gl.FLOAT, false, 64, base + a * 16);
      gl.drawElementsInstanced(gl.TRIANGLES, ic, gl.UNSIGNED_INT, this._slices[s * 3] * 4, n);
      draws++;
    }
    return draws;
  }

  _attachInput() {
    const cv = this.canvas, win = typeof window !== 'undefined' ? window : null;
    if (!cv?.addEventListener) return;
    const on = (t, ev, fn, opt) => { t?.addEventListener?.(ev, fn, opt); this._listeners.push([t, ev, fn, opt]); };
    on(win, 'keydown', (e) => {
      this._sfx.unlock();
      this._keys.add(e.code);
      if (e.code === 'KeyF') this._modeReq = this._cam.mode === 1 ? 0 : 1;
      else if (e.code === 'KeyV') this.toggleVehicle();
      else if (e.code === 'KeyN') this.spawnEnemyWave();
      else if (e.code === 'KeyX') this.triggerMegaExplosion();
      else if (e.code?.startsWith('Digit')) { const d = Number(e.code.slice(5)) - 1; if (d >= 0 && d < WARP_TARGETS.length) this.warpTo(d); }
    });
    on(win, 'keyup', (e) => this._keys.delete(e.code));
    on(win, 'resize', () => this.resize());
    on(cv, 'mousedown', (e) => {
      this._sfx.unlock();
      if (e.button === 0 && typeof document !== 'undefined' && document.pointerLockElement === cv) { this._fireQueued = 1; this.useActiveTool(); }
      else { this._dragging = true; this._lastMouseX = e.clientX; this._lastMouseY = e.clientY; if (e.detail === 2 && cv.requestPointerLock) cv.requestPointerLock(); }
    });
    on(win, 'mouseup', () => { this._dragging = false; });
    on(win, 'mousemove', (e) => {
      if (typeof document !== 'undefined' && document.pointerLockElement === cv) this.addLookDelta((e.movementX || 0) * 0.0024, -(e.movementY || 0) * 0.0024);
      else if (this._dragging) { this.addLookDelta((e.clientX - this._lastMouseX) * 0.004, -(e.clientY - this._lastMouseY) * 0.004); this._lastMouseX = e.clientX; this._lastMouseY = e.clientY; }
    });
    // Multi-touch virtual left move stick + right look pad (pinch-safe)
    on(cv, 'touchstart', (e) => {
      this._sfx.unlock();
      if (e.touches.length > 2) return;
      const half = (cv.clientWidth || cv.width || 800) * 0.5;
      for (const t of e.changedTouches) {
        if (t.clientX < half && !this._leftTouch) this._leftTouch = { id: t.identifier, sx: t.clientX, sy: t.clientY };
        else if (t.clientX >= half && !this._rightTouch) this._rightTouch = { id: t.identifier, lx: t.clientX, ly: t.clientY };
      }
    }, { passive: true });
    on(cv, 'touchmove', (e) => {
      if (e.touches.length > 2) return;
      for (const t of e.changedTouches) {
        if (this._leftTouch?.id === t.identifier) {
          const dx = (t.clientX - this._leftTouch.sx) / 56, dy = (this._leftTouch.sy - t.clientY) / 56, len = Math.hypot(dx, dy);
          this.setVirtualMove(len > 0.12 ? dx / Math.max(1, len) : 0, len > 0.12 ? dy / Math.max(1, len) : 0);
        } else if (this._rightTouch?.id === t.identifier) {
          this.addLookDelta((t.clientX - this._rightTouch.lx) * 0.0055, -(t.clientY - this._rightTouch.ly) * 0.0055);
          this._rightTouch.lx = t.clientX; this._rightTouch.ly = t.clientY;
        }
      }
    }, { passive: true });
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (this._leftTouch?.id === t.identifier) { this._leftTouch = null; this.setVirtualMove(0, 0); }
        if (this._rightTouch?.id === t.identifier) this._rightTouch = null;
      }
    };
    on(cv, 'touchend', endTouch, { passive: true }); on(cv, 'touchcancel', endTouch, { passive: true });
  }

  start() {
    if (this._rafId || this._disposed || typeof requestAnimationFrame !== 'function') return;
    this._lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const loop = (ts) => {
      if (this._disposed) return;
      const frameMs = Math.max(0.5, ts - this._lastTs);
      this.stepFrame(frameMs * 0.001, null, frameMs);
      this._lastTs = ts;
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  stop() { if (this._rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._rafId); this._rafId = 0; }
  getTelemetry() { return { ...this._telemetry }; }

  dispose() {
    if (this._disposed) return;
    this._disposed = true; this.stop();
    this._sfx.dispose();
    for (const [t, ev, fn, opt] of this._listeners) t?.removeEventListener?.(ev, fn, opt);
    this._listeners.length = 0;
    const gl = this.gl;
    gl.deleteBuffer(this._vbo); gl.deleteBuffer(this._ebo); gl.deleteBuffer(this._instVbo);
    gl.deleteVertexArray(this._vao); gl.deleteVertexArray(this._skyVao);
    gl.deleteProgram(this._skyProg); gl.deleteProgram(this._brickProg);
    if (typeof this.api.blood_free === 'function') for (const s of this._allocs) this.api.blood_free(s.ptr, s.bytes);
    this._allocs.length = 0;
  }
}

export async function mountUnifiedEngine(canvas, wasmExports, opts = {}) {
  let exportsObj = wasmExports?.exports || wasmExports;
  if (exportsObj instanceof Uint8Array || exportsObj instanceof ArrayBuffer) {
    const inst = await WebAssembly.instantiate(exportsObj, {});
    exportsObj = inst.instance.exports; exportsObj.__wasm_call_ctors?.();
  }
  const presenter = new UnifiedGpuPresenter(canvas, exportsObj, opts);
  if (opts.autoStart !== false && !opts.headless && typeof requestAnimationFrame === 'function') presenter.start();
  return {
    presenter,
    stepFrame: (dt, inp, frameMs) => presenter.stepFrame(dt, inp, frameMs),
    warpTo: (id) => presenter.warpTo(id),
    blastAhead: (r, d) => presenter.blastAhead(r, d),
    setGameMode: (mode) => presenter.setGameMode(mode),
    selectTool: (toolId) => presenter.selectTool(toolId),
    useActiveTool: (toolId) => presenter.useActiveTool(toolId),
    toggleVehicle: () => presenter.toggleVehicle(),
    spawnEnemyWave: (count) => presenter.spawnEnemyWave(count),
    triggerMegaExplosion: (power, dist) => presenter.triggerMegaExplosion(power, dist),
    getGameplayHud: () => presenter.getGameplayHud(),
    unlockAudio: () => presenter.unlockAudio(),
    setAudioEnabled: (on) => presenter.setAudioEnabled(on),
    isAudioEnabled: () => presenter.isAudioEnabled(),
    setTargetFps: (fps) => presenter.setTargetFps(fps),
    setDetailScale: (scale, keepAuto) => presenter.setDetailScale(scale, keepAuto),
    getDetailState: () => presenter.getDetailState(),
    getTelemetry: () => presenter.getTelemetry(),
    resize: (w, h) => presenter.resize(w, h),
    dispose: () => presenter.dispose(),
  };
}
