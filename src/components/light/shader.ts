// The objects that turn on a screen (a ball, a shoe, a dumbbell…), as distance fields: one fragment shader, compiled
// once for each object (OBJ) and sample count (AA). object.ts draws them live; scripts/sprites.ts renders each as a
// strip of frames for the rows (src/assets/sprites).

import type { ObjectName } from '../../lib/objects'

export const GLSL = String.raw`
precision highp float;
uniform vec2 uRes; uniform float uRot, uTilt, uZoom;
out vec4 frag;
#define PI 3.14159265
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
float cap2(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}
float ell(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/k1;}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float hexp(vec3 p,vec2 h,float r){const vec3 k=vec3(-.8660254,.5,.57735);p=abs(p);p.xy-=2.*min(dot(k.xy,p.xy),0.)*k.xy;vec2 d=vec2(length(p.xy-vec2(clamp(p.x,-k.z*(h.x-r),k.z*(h.x-r)),h.x-r))*sign(p.y-h.x+r),p.z-h.y+r);return min(max(d.x,d.y),0.)+length(max(d,0.))-r;}
float cyl(vec3 p,float r,float h,float e){vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float tor(vec3 p,float R,float r){return length(vec2(length(p.xy)-R,p.z))-r;}
float rb2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec2 u(vec2 a,vec2 b){return a.x<b.x?a:b;}
mat3 M;
#if OBJ==0
// football: which panel, and how near its seam
vec2 panel(vec3 d){
  float g=1.618034; float best=-1.,sec=-1.; float pent=0.;
  vec3 v[3]; v[0]=normalize(vec3(0,1,g)); v[1]=normalize(vec3(1,g,0)); v[2]=normalize(vec3(g,0,1));
  float Dp=2.32744,Dh=2.26728;
  for(int i=0;i<3;i++){ for(int s=0;s<4;s++){ vec3 n=v[i]; vec3 sg=vec3((s&1)==0?1.:-1.,(s&2)==0?1.:-1.,1.); vec3 q=n; if(i==0){q.y*=sg.x;q.z*=sg.y;} if(i==1){q.x*=sg.x;q.y*=sg.y;} if(i==2){q.x*=sg.x;q.z*=sg.y;} float t=dot(d,q)/Dp; if(t>best){sec=best;best=t;pent=1.;}else if(t>sec)sec=t; } }
  for(int s=0;s<8;s++){ vec3 q=normalize(vec3((s&1)==0?1.:-1.,(s&2)==0?1.:-1.,(s&4)==0?1.:-1.)); float t=dot(d,q)/Dh; if(t>best){sec=best;best=t;pent=0.;}else if(t>sec)sec=t; }
  vec3 h[3]; h[0]=normalize(vec3(0,g,1./g)); h[1]=normalize(vec3(1./g,0,g)); h[2]=normalize(vec3(g,1./g,0));
  for(int i=0;i<3;i++){ for(int s=0;s<4;s++){ vec3 q=h[i]; float a1=(s&1)==0?1.:-1.,a2=(s&2)==0?1.:-1.; if(i==0){q.y*=a1;q.z*=a2;} if(i==1){q.x*=a1;q.z*=a2;} if(i==2){q.x*=a1;q.y*=a2;} float t=dot(d,q)/Dh; if(t>best){sec=best;best=t;pent=0.;}else if(t>sec)sec=t; } }
  return vec2(pent,(best-sec)*2.3);
}
vec2 obj(vec3 p){ float R=.92,l=length(p); if(l>R*1.2) return vec2(l-R,1.); vec2 k=panel(p/l); float s=smoothstep(0.,.055,k.y); float r=R*(1.-.035*(1.-s)); return vec2((l-r)*.8,1.); }
vec3 tint(float m,vec3 q){ vec2 k=panel(normalize(q)); return mix(vec3(.17,.17,.2),mix(vec3(.94),vec3(.04,.042,.05),k.x),smoothstep(.006,.022,k.y)); }
#elif OBJ==1
vec2 obj(vec3 p){
  vec3 q=vec3(p.y,p.z,p.x); float ax=q.z; q.z=abs(q.z)-.62; vec2 d=vec2(hexp(q,vec2(.44,.25),.06),4.);
  float ring=cyl(vec3(q.xy,q.z-.25),.25,.02,.012); d=u(d,vec2(ring,5.));
  float gr=.012*sin(ax*70.)*sin(atan(q.x,q.y)*18.); float hd=length(q.xy)-(.115+.02*cos(ax*3.2)); hd=max(hd,abs(ax)-.5); return u(d,vec2((hd-gr*.35)*.8,6.)); }
vec3 tint(float m,vec3 q){ return m<4.5?vec3(.085,.085,.11):(m<5.5?vec3(.56,.47,.92):vec3(.62,.63,.68)); }
#elif OBJ==2
vec2 obj(vec3 p){
  p.y+=.42; vec3 a=vec3(-.72,0,0),b=vec3(.74,0,.03);
  vec2 pa=p.xz-a.xz,ba=b.xz-a.xz; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); float fp=length(pa-ba*h)-mix(.27,.35,h)+.05*exp(-pow((h-.45)*5.,2.));
  float toe=.09*smoothstep(.55,1.15,p.x); float y=p.y-toe; vec2 e=vec2(fp+.02,abs(y-.07)-.085+.02); float sole=min(max(e.x,e.y),0.)+length(max(e,0.))-.02;
  float up=cap2(vec3(p.x,p.y-toe*.8,p.z*1.05),vec3(-.68,.2,0),vec3(.68,.16,.02),.255,.25);
  up=smin(up,cap2(vec3(p.x,p.y,p.z*1.1),vec3(-.62,.3,0),vec3(-.6,.62,0),.24,.215),.12);
  up=smin(up,cap2(p,vec3(-.42,.66,0),vec3(.34,.33,0),.15,.15),.16);
  up=max(up,-(p.y-.06)); float hole=ell(p-vec3(-.56,.86,0),vec3(.27,.36,.155)); up=max(up,-hole);
  float m=7.; float s1=abs(p.x+.05+.55*(p.y-.35)); if(abs(p.z)>.12&&p.y<.5&&p.y>.14&&(abs(s1-.02)<.045||abs(p.x-.16+.55*(p.y-.35))<.045||abs(p.x-.34+.55*(p.y-.35))<.04)) m=8.; if(p.x>.62) m=10.; if(p.x<-.78&&p.y<.5) m=8.; if(hole<.03) m=11.;
  vec2 d=vec2(up*.85,m); d=u(d,vec2(sole*.85,p.y<.05+toe?8.:9.));
  for(int i=0;i<5;i++){ float t=float(i)/4.; vec3 c=mix(vec3(-.26,.735,0),vec3(.28,.52,0),t); d=u(d,vec2(cap(p,c+vec3(0,-.045,-.13),c+vec3(.05,0,0),.022),9.)); d=u(d,vec2(cap(p,c+vec3(0,-.045,.13),c+vec3(.05,0,0),.022),9.)); }
  return d; }
vec3 tint(float m,vec3 q){ return m<7.5?vec3(.10,.52,.94):(m<8.5?vec3(.03,.09,.26):(m<9.5?vec3(.93):(m<10.5?vec3(.07,.40,.82):vec3(.02)))); }
#elif OBJ==3
vec2 obj(vec3 p){ float l=length(p.xy); vec2 q=vec2(l-.86,p.z); vec2 d=vec2(length(q)-.085,4.); d=u(d,vec2(length((vec2(l-.76,p.z))*vec2(1.,.8))-.05,12.)); d=u(d,vec2(cyl(p,.12,.12,.03),13.)); float a=atan(p.y,p.x); float n=14.; float s=mod(a+PI/n,2.*PI/n)-PI/n; vec2 r=vec2(cos(s),sin(s))*l; float side=mod(floor((a+PI/n)/(2.*PI/n)),2.)*2.-1.; float sp=cap(vec3(r,p.z),vec3(.1,0,.09*side),vec3(.74,0,0),.014); return u(d,vec2(sp*.8,13.)); }
vec3 tint(float m,vec3 q){ return m<4.5?vec3(.07,.07,.09):(m<12.5?vec3(.30,.50,.96):vec3(.75,.77,.8)); }
#elif OBJ==4
vec2 obj(vec3 p){ p.y+=.06; p.z*=1.5; vec3 q=vec3(sqrt(p.x*p.x+.0045),p.y,p.z);
  float a=length(q-vec3(.335,.30,0.))-.455; float b=cap2(q,vec3(.25,.15,0.),vec3(0.,-.70,0.),.43,.035);
  return vec2(smin(a,b,.17)*.6,18.); }
vec3 tint(float m,vec3 q){ return vec3(.94,.13,.36); }
#elif OBJ==5
vec2 obj(vec3 p){ p.y+=.1; float a=length(p-vec3(0,-.3,0))-.56; float b=cap2(p,vec3(0,-.1,0),vec3(0,.93,0),.40,.012); return vec2(smin(a,b,.24)*.8,19.); }
vec3 tint(float m,vec3 q){ return vec3(.10,.60,.95); }
#elif OBJ==6
vec2 obj(vec3 p){ p.y+=.04; float h=clamp((p.y+.62)/1.4,0.,1.); float r=mix(.47,.085,h);
  vec2 e=vec2((length(p.xz)-r)*.96,abs(p.y-.08)-.70); float c=min(max(e.x,e.y),0.)+length(max(e,0.))-.025;
  float base=rbox(p-vec3(0,-.68,0),vec3(.64,.045,.64),.04);
  float m=(abs(p.y-.36)<.10||abs(p.y+.06)<.10)?22.:21.; return u(vec2(c*.85,m),vec2(base,21.)); }
vec3 tint(float m,vec3 q){ return m<21.5?vec3(.74,.90,.16):vec3(.95); }
#elif OBJ==7
// kettlebell: an iron ball with a flat foot, a band of colour round it and a steel handle
vec2 obj(vec3 p){ p/=1.08; p.y+=.02;
  float body=max(length(p-vec3(0.,-.3,0.))-.62,-(p.y+.84));
  float o=rb2(p.xy-vec2(0.,.5),vec2(.37,.31),.2); float h=length(vec2(o,p.z))-.082;
  float m=h<body?6.:(abs(p.y+.3)<.1?5.:4.); return vec2(smin(body,h,.07)*.95,m); }
vec3 tint(float m,vec3 q){ return m<4.5?vec3(.085,.085,.11):(m<5.5?vec3(.56,.47,.92):vec3(.62,.63,.68)); }
#elif OBJ==8
// a weight plate: rubber with a steel hub, three grips cut through it and a ring of colour
vec2 obj(vec3 p){ float l=length(p.xy);
  float d=cyl(p,.93,.125,.04); d=max(d,-max(abs(l-.57)-.17,.075-abs(p.z))); d=max(d,.11-l);
  float a=atan(p.y,p.x),s=mod(a+PI/3.,2.*PI/3.)-PI/3.; vec2 r=l*vec2(cos(s),sin(s));
  d=max(d,-rb2(r-vec2(.57,0.),vec2(.075,.2),.075));
  float m=l<.3?6.:((abs(l-.835)<.045&&abs(p.z)>.1)?5.:4.); return vec2(d*.9,m); }
vec3 tint(float m,vec3 q){ return m<4.5?vec3(.085,.085,.11):(m<5.5?vec3(.56,.47,.92):vec3(.62,.63,.68)); }
#elif OBJ==9
// gymnastic rings: two rings on straps from a bar
vec2 obj(vec3 p){ p.y+=.07; mat2 rr=rot(.5);
  vec3 a=p-vec3(-.4,-.5,0.); a.xz=rr*a.xz; vec3 b=p-vec3(.4,-.5,0.); b.xz=rr*b.xz;
  vec2 d=vec2(min(tor(a,.3,.058),tor(b,.3,.058)),23.);
  float sx=abs(p.x)-.4; vec2 e=vec2(abs(sx)-.052,abs(p.y-.37)-.63);
  d=u(d,vec2(max(max(e.x,e.y),abs(p.z)-.016),5.));
  d=u(d,vec2(rbox(vec3(sx,p.y-.16,p.z),vec3(.08,.055,.035),.015),6.));
  return u(d,vec2(cap(p,vec3(-.68,1.,0.),vec3(.68,1.,0.),.045),6.)); }
vec3 tint(float m,vec3 q){ return m<5.5?vec3(.56,.47,.92):(m<6.5?vec3(.62,.63,.68):vec3(.9,.86,.76)); }
#elif OBJ==10
// a drinks bottle: a squeezy body with a waist, a label, a screw cap and a pull spout
vec2 obj(vec3 p){ p.y+=.02; float l=length(p.xz),an=atan(p.x,p.z);
  float R=.37-.05*exp(-pow((p.y+.02)/.2,2.));
  float body=rb2(vec2(l,p.y+.28),vec2(R,.68),.1); body=smin(body,cap2(p,vec3(0.,.3,0.),vec3(0.,.56,0.),.3,.2),.08);
  float top=rb2(vec2(l,p.y-.68),vec2(.255+.008*sin(an*26.),.12),.035);
  float sp=min(rb2(vec2(l,p.y-.87),vec2(.1,.1),.03),rb2(vec2(l,p.y-.98),vec2(.145,.04),.03));
  float m=19.; if(abs(an)<1.25&&p.y>-.8&&p.y<-.3&&l>.2) m=(abs(p.y+.48)<.035||abs(p.y+.6)<.035)?8.:9.;
  vec2 d=vec2(body*.85,m); d=u(d,vec2(top*.85,8.)); return u(d,vec2(sp,9.)); }
vec3 tint(float m,vec3 q){ return m<8.5?vec3(.03,.09,.26):(m<9.5?vec3(.93):vec3(.10,.52,.94)); }
#elif OBJ==11
// a stopwatch: a steel case, a white face with its marks and hand, a crown with a ring through it and two buttons
vec2 obj(vec3 p){ p.y+=.23; float l=length(p.xy);
  float c=cyl(p,.7,.15,.06); c=max(c,-max(l-.57,.11-abs(p.z)));
  float m=13.; vec2 f=vec2(p.z>0.?p.x:-p.x,p.y);
  if(l<.585){ m=9.; float a=atan(f.x,f.y),s=abs(mod(a+PI/12.,PI/6.)-PI/12.)*l; if(l>.43&&l<.53&&s<.017) m=8.;
    vec2 h=vec2(sin(.7),cos(.7)); float t=clamp(dot(f,h),-.08,.44); if(length(f-h*t)<.024) m=7.; if(l<.05) m=8.; }
  else if(abs(p.z)>.1&&l<.7) m=12.;
  vec2 d=vec2(c,m);
  d=u(d,vec2(cap(p,vec3(0.,.68,0.),vec3(0.,.8,0.),.085),13.));
  d=u(d,vec2(rb2(vec2(length(p.xz),p.y-.86),vec2(.14,.07),.03)-.006*sin(atan(p.x,p.z)*22.),13.));
  d=u(d,vec2(tor(p-vec3(0.,1.02,0.),.11,.028),13.));
  d=u(d,vec2(cap(vec3(abs(p.x),p.y,p.z),vec3(.46,.55,0.),vec3(.585,.7,0.),.07),13.));
  return vec2(d.x*.9,d.y); }
vec3 tint(float m,vec3 q){ return m<7.5?vec3(.10,.52,.94):(m<8.5?vec3(.03,.09,.26):(m<9.5?vec3(.95):(m<12.5?vec3(.10,.52,.94):vec3(.66,.69,.76)))); }
#elif OBJ==12
// a running track: the oval with its lanes and a line across each straight
vec2 obj(vec3 p){ vec2 q=vec2(max(abs(p.x)-.36,0.),p.z); float c=length(q)-.45;
  vec2 e=vec2(abs(c)-.2,abs(p.y)-.04)+.02; float d=min(max(e.x,e.y),0.)+length(max(e,0.))-.02;
  float m=8.; if(p.y>0.){ m=7.; float k=abs(fract((c+.2)/.1+.5)-.5)*.1; if(k<.012||(abs(abs(p.x)-.1)<.016&&p.x*p.z>0.)) m=9.; }
  return vec2(d,m); }
vec3 tint(float m,vec3 q){ return m<7.5?vec3(.10,.48,.92):(m<8.5?vec3(.03,.09,.26):vec3(.95)); }
#elif OBJ==13
// a medal: a gold disc with a star on each face, on a ribbon
float star(vec2 p,float R,float Ri){ float a=atan(p.x,p.y),s=abs(mod(a+PI/5.,2.*PI/5.)-PI/5.); vec2 q=length(p)*vec2(sin(s),cos(s)),t=vec2(0.,R),e=Ri*vec2(sin(PI/5.),cos(PI/5.))-t; return dot(q-t,normalize(vec2(-e.y,e.x))); }
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
vec2 obj(vec3 p){ p.y+=.03; vec3 q=p-vec3(0.,-.4,0.);
  float disc=min(cyl(q,.52,.055,.03),tor(q,.47,.05)),st=max(star(q.xy,.3,.125),abs(q.z)-.085);
  vec2 d=u(vec2(disc,14.),vec2(st,14.3)); d=u(d,vec2(tor(p-vec3(0.,.17,0.),.07,.022),13.));
  float s1=seg(p.xy,vec2(0.,.22),vec2(-.4,1.)),s2=seg(p.xy,vec2(0.,.22),vec2(.4,1.));
  d=u(d,vec2(max(max(s1-.125,abs(p.z-.02)-.014),p.y-.98),s1<.04?9.:7.));
  return u(d,vec2(max(max(s2-.125,abs(p.z+.02)-.014),p.y-.98),s2<.04?9.:7.)); }
vec3 tint(float m,vec3 q){ return m<7.5?vec3(.10,.48,.92):(m<9.5?vec3(.95):(m<13.5?vec3(.66,.69,.76):(m<14.15?vec3(1.,.76,.2):vec3(1.,.9,.5)))); }
#endif
vec2 map(vec3 p){ return obj(M*p); }
vec3 nrm(vec3 p){ const vec2 e=vec2(.0014,-.0014); return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x); }
float ao(vec3 p,vec3 n){ float o=0.,s=1.; for(int i=0;i<4;i++){ float h=.03+.16*float(i); o+=(h-map(p+n*h).x)*s; s*=.7; } return clamp(1.-1.25*o,0.,1.); }
float box(vec3 rd,vec3 c,vec3 uu,vec3 vv,float w,float h,float soft){ vec3 n=normalize(c); float d=dot(rd,n); if(d<=0.) return 0.; vec3 q=rd/d-n; float x=abs(dot(q,uu)),y=abs(dot(q,vv)); return smoothstep(w+soft,w-soft,x)*smoothstep(h+soft,h-soft,y); }
vec3 env(vec3 rd){ vec3 c=mix(vec3(.012),vec3(.33),smoothstep(-.4,.9,rd.y));
  c+=vec3(1.,.98,.95)*2.6*box(rd,vec3(-.35,1.,.35),normalize(vec3(1,.35,0)),normalize(vec3(0,-.35,1)),.75,.5,.06);
  c+=vec3(.86,.93,1.)*2.0*box(rd,vec3(1.,.25,.35),normalize(vec3(-.35,0,1)),vec3(0,1,0),.16,.9,.04);
  c+=vec3(1.,.9,.85)*1.1*box(rd,vec3(-1.,.15,.6),normalize(vec3(.6,0,1)),vec3(0,1,0),.09,.7,.04); return c; }
vec4 ray(vec2 px){
  const float el=.22; vec3 ro=vec3(0.,sin(el),cos(el))*7.; vec3 f=normalize(-ro),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f); vec3 rd=normalize(f*2.6+px.x*r+px.y*up);
  float b=dot(ro,rd),c=dot(ro,ro)-1.5,h=b*b-c; if(h<0.) return vec4(0.);
  h=sqrt(h); float t=-b-h,t1=-b+h,w=uZoom/uRes.y/2.6,m=1e9,tm=t,mat=0.; bool hit=false;
  for(int i=0;i<90;i++){ vec2 d=map(ro+rd*t); float q=d.x/(t*w); if(q<m){m=q;tm=t;mat=d.y;} if(q<.25){hit=true;break;} t+=d.x; if(t>t1) break; }
  float al=hit?1.:1.-smoothstep(0.,1.4,m); if(al<=0.) return vec4(0.);
  vec3 p=ro+rd*tm,n=nrm(p); vec3 L=normalize(vec3(-.55,.85,.75)),F=normalize(vec3(.9,.1,.4)); vec3 a=tint(mat,M*p);
  float d=max(dot(n,L),0.),fl=max(dot(n,F),0.); vec3 rf=reflect(rd,n); bool metal=(mat>5.5&&mat<6.5)||(mat>12.5&&mat<14.5); bool gloss=mat>17.5&&mat<19.5;
  float sp=pow(max(dot(rf,L),0.),metal?28.:(gloss?70.:42.)); vec3 col=a*(.26+.95*d+.3*fl*vec3(.75,.85,1.)); col+=sp*(metal?.95:(gloss?.9:.55));
  float fr=pow(1.-max(dot(n,-rd),0.),3.); col+=fr*(gloss?.5:.3)*vec3(.78,.88,1.); if(metal) col=mix(col,mat>13.5?env(rf)*a*1.25+a*.42:env(rf)*.55+a*.25,.5); if(gloss) col+=.2*pow(max(dot(rf,L),0.),5.)*vec3(1.,.96,.98);
  col*=mix(.55,1.,ao(p,n)); col=pow(clamp(col,0.,1.),vec3(.4545*1.12)); return vec4(col*al,al); }
void main(){
  float e=.22; M=mat3(1.); float ct=cos(uTilt),st=sin(uTilt),cr=cos(uRot),sr=sin(uRot);
  M=mat3(cr,0.,sr, 0.,1.,0., -sr,0.,cr)*mat3(1.,0.,0., 0.,ct,st, 0.,-st,ct);
  vec4 tot=vec4(0.);
  for(int i=0;i<AA;i++) for(int j=0;j<AA;j++){ vec2 px=(gl_FragCoord.xy+(vec2(i,j)+.5)/float(AA)-.5-.5*uRes)/uRes.y*uZoom; tot+=ray(px); }
  frag=tot/float(AA*AA); }
`

/** How an object sits in its frame: its number in the shader, zoom, tilt, where the turn starts, and how far it turns before it looks the same again. */
export interface ObjectShape {
  n: number
  zoom: number
  tilt: number
  rot: number
  sweep: number
}

export const OBJECTS = {
  ball: { n: 0, zoom: 0.86, tilt: 0.3, rot: 0, sweep: Math.PI },
  dumb: { n: 1, zoom: 0.86, tilt: 0.35, rot: 0.4, sweep: Math.PI },
  shoe: { n: 2, zoom: 0.9, tilt: 0.12, rot: 0.4, sweep: Math.PI * 2 },
  wheel: { n: 3, zoom: 0.86, tilt: 0.12, rot: 0.4, sweep: Math.PI },
  heart: { n: 4, zoom: 0.8, tilt: 0.1, rot: 0, sweep: Math.PI },
  drop: { n: 5, zoom: 0.86, tilt: 0.05, rot: 0, sweep: 0 },
  cone: { n: 6, zoom: 0.86, tilt: 0.2, rot: 0.3, sweep: Math.PI / 2 },
  kett: { n: 7, zoom: 0.86, tilt: 0.16, rot: 0.5, sweep: Math.PI },
  plate: { n: 8, zoom: 0.86, tilt: 0.14, rot: 0.5, sweep: Math.PI },
  rings: { n: 9, zoom: 0.88, tilt: 0.08, rot: 0.35, sweep: Math.PI },
  bottle: { n: 10, zoom: 0.88, tilt: 0.06, rot: 0, sweep: Math.PI * 2 },
  stop: { n: 11, zoom: 0.88, tilt: 0.1, rot: 0.35, sweep: Math.PI },
  oval: { n: 12, zoom: 0.9, tilt: -0.42, rot: 0.3, sweep: Math.PI },
  medal: { n: 13, zoom: 0.88, tilt: 0.08, rot: 0.35, sweep: Math.PI },
} satisfies Record<ObjectName, ObjectShape>
