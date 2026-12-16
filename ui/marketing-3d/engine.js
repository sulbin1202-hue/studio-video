'use strict';
const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(!gl){document.querySelector('aside').textContent='WebGL2 chưa sẵn sàng. Hãy mở bằng trình duyệt có tăng tốc phần cứng.';throw Error('WebGL2')}
const program=gl.createProgram();
function shader(kind,source){
 const s=gl.createShader(kind);gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+source);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s);
}
shader(gl.VERTEX_SHADER,`
layout(location=0)in vec3 pos;layout(location=1)in vec3 norm;layout(location=2)in vec3 color;layout(location=3)in float mat;layout(location=4)in vec2 uv;
uniform vec3 eye,right,up,dir;uniform vec2 zoom;
out vec3 p,n,c;flat out int m;out vec2 t;out vec3 rp;out float sh;
layout(location=6)in vec2 normAnchor;
${rigShader}
void main(){vec3 a=posePoint(pos)-eye;float w=dot(a,dir);gl_Position=vec4(dot(a,right)*zoom.x,dot(a,up)*zoom.y,1.001*w-.08,w);p=pos;n=norm;c=color;m=int(mat);t=uv;rp=pos;sh=0.;}`);
const fragmentSource=`
flat in int personID;uniform int focusId;uniform float clockSec,animate;uniform vec4 action[8];uniform sampler2D surfaces;
in vec3 p,n,c;flat in int m;in vec2 t;in vec3 rp;in float sh;out vec4 frag;
uniform vec3 eye;uniform float dusk;uniform sampler2D atlas,panorama;uniform int quality;
float hash(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
float h3(vec3 q){return fract(sin(dot(q,vec3(127.1,311.7,74.7)))*43758.5453);}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 vec3 N=normalize(n),V=normalize(eye-p),L=normalize(vec3(-.55,.88,-.6));
 vec3 col=c;float alpha=1.;
 if(eye.y>3.45&&(m==17||p.y>3.43))discard;
 if(m==12){
  float X=abs(t.x),Y=t.y,id=float(personID);
  vec3 skin=c*mix(.87,1.03,smoothstep(-.6,.45,N.y+N.z*.7));
  if(N.z>0.){
   vec3 ink=vec3(.16,.09,.17);
   skin=mix(skin,vec3(1.,.42,.46),.4*(1.-smoothstep(.0,1.,length(vec2((X-.059)/.033,(Y+.042)/.015)))));
   float blink=animate*smoothstep(.982,1.,cos(clockSec*1.54+id*2.3));
   vec2 q=vec2((X-.042)/.026,(Y+.016)/.019);
   q.y-=q.x*.12;
   float brow=abs(q.y-1.72+.36*q.x*q.x);
   if(abs(q.x)<.89 && brow<.095)skin=ink;
   float openEye=1.-.96*blink;
   float arc=sqrt(max(0.,1.-q.x*q.x));
   if(abs(q.x)<1. && q.y<arc*openEye && q.y>-.87*arc*openEye){
    skin=vec3(1.,.98,.98);
    vec2 iris=vec2(q.x*1.44,q.y-.09);
    float r=length(iris);
    if(r<1.)skin=ink;
    if(r<.87)skin=mix(vec3(.17,.11,.24),.58+.34*cos(vec3(1.,3.,5.)+id*2.),smoothstep(-.12,.87,-iris.y));
    if(r<.49)skin=ink;
    if(length(iris-vec2(-.29,.39))<.21||length(iris-vec2(.31,-.48))<.1)skin=vec3(1.);
   }
   if(abs(q.x)<1. && abs(q.y-arc*openEye)<.13+.068*q.x)skin=ink;
   if(q.x>.87&&q.x<1.24&&abs(q.y-(q.x-.9)*1.56)<.15)skin=ink;
   if(X<.02 && abs(Y+.065-11.*X*X)<.0016)skin=vec3(.59,.19,.26);
   if(X<.003 && abs(Y+.041)<.0016)skin=vec3(.88,.51,.4);
  }
  frag=vec4(skin*mix(vec3(1.),vec3(.96,.87,.88),dusk),1.);return;
 }
 if(m==18&&N.z>0.){
  float x=abs(t.x),y=t.y;
  float seam=(y-.795)*.32;
  if(x<seam+.024 && y>.79)col=mix(c,vec3(.15,.18,.28),.42);
  if(abs(x-seam-.023)<.0016&&y>.79)col=vec3(.9,.71,.48);
  if(x<seam)col=vec3(1.,.97,.94);
  if(y>.906&&y<1.054&&x<min((y-.906)*1.2,.011+.075*abs(y-1.018)+.007*smoothstep(1.028,1.04,y)))col=vec3(.52,.16,.24);
  if(length(vec2(x,y-.772))<.007||length(vec2(x,y-.721))<.007)col=vec3(.94,.74,.38);
 }
 if(m==13){
  vec3 city=texture(panorama,t).rgb;
  vec3 night=city*vec3(.19,.30,.49)+vec3(.01,.025,.058);
  if(quality>0 && t.y>.66 && t.y<.84)night+=vec3(.75,.48,.2)*smoothstep(.95,1.,hash(floor(t*vec2(450.,130.))));
  frag=vec4(mix(city*.9+.1,night,dusk),1.);return;
 }
 if(m==6){frag=vec4(mix(mix(vec3(.99,.83,.68),vec3(.53,.75,.93),t.y),mix(vec3(.86,.51,.32),vec3(.06,.13,.33),t.y),dusk),1.);return;}
 if(m==5){vec4 tex=texture(atlas,t);if(tex.a<.4)discard;frag=vec4(tex.rgb,1.);return;}
 if(m==7){float r=length(t*2.-1.);frag=vec4(.13,.07,.04,.39*pow(max(0.,1.-r*r),2.));return;}
 if(m>=19&&m<=23){
  float h=hash(floor(t*(m==19?210.:m==20?150.:60.)));
  vec3 base=c*(m==20?.95+.06*h+.03*sin(t.x*260.)*sin(t.y*260.):1.);
  if(m==19||m==23){
   // Fur: base skin of dense dark roots (19) + shells (23) cut into tapering strands by 3D noise
   // anchored to the rest pose, so the coat stays put while the body moves.
   float hh=m==23?sh:0.,fn=.55*vn(rp*260.)+.45*vn(rp*610.+7.),cut=.28+.64*hh;
   if(m==23){
    // Far away the strands get smaller than a pixel: fade to the average coverage instead of aliasing into bands.
    float far=smoothstep(.3,.9,length(fwidth(rp))*260.);
    float a=mix(smoothstep(cut-.05,cut+.05,fn),smoothstep(.85,.3,cut),far);if(a<.04)discard;alpha=a;}
   float tone=.86+.26*h3(floor(rp*230.));
   base=c*tone*mix(.8,1.06,hh);
   base=mix(base,min(vec3(1.),c*1.16+.05),.4*smoothstep(.55,1.,hh));
  }
  float wrap=max(0.,(dot(N,L)+.45)/1.45),rim=pow(1.-max(0.,dot(N,V)),2.6);
  vec3 amb=mix(vec3(.62,.62,.66),vec3(.34,.36,.47),dusk)+vec3(.13,.11,.09)*max(0.,N.y);
  vec3 lit=amb+wrap*mix(vec3(.62,.58,.52),vec3(.22,.21,.26),dusk);
  float lamp=exp(-.26*pow(abs(p.z),2.)-.35*p.x*p.x)+exp(-.4*pow(abs(p.x+4.),2.)-.7*pow(abs(p.z-2.),2.));
  lit+=vec3(1.,.71,.42)*(.08+.4*dusk)*lamp;
  if(m==19||m==22||m==23)lit+=mix(vec3(.24,.23,.21),vec3(.1,.1,.13),dusk)*max(0.,dot(N,normalize(vec3(.25,.35,1.))));
  vec3 col2=base*lit;
  if(m==19||m==23){col2+=rim*mix(vec3(.5,.46,.4),vec3(.3,.27,.34),dusk)*c+rim*.05;
   float th=dot(N,normalize(V+L));col2+=c*.1*pow(sqrt(max(0.,1.-th*th)),30.);}
  if(m==20)col2+=rim*.05;
  float sp=pow(max(0.,dot(N,normalize(V+L))),m==21?70.:24.);
  col2+=sp*(m==21?.7:m==22?.1:.035);
  if(m==21)col2+=.06*pow(1.-max(0.,dot(N,V)),3.);
  frag=vec4(col2,alpha);return;
 }
 vec2 q=vec2(p.x+p.z*.35,p.y+p.z*.76);
 float noise=hash(floor(q*630.))-.5;
 if(m==1){float u=q.y*145.+sin(q.x*4.+q.y)*1.4+sin(q.x*2.);col*=.97+.04*sin(u)+.03*sin(u*3.1)+noise*.06;}
 if(m==2)col*=.98+noise*.085+.022*sin(q.y*48.+sin(q.x*4.));
 if(m==3)col*=1.+noise*.12;
 if(m==1||m==2||m==3||m==15||m==11){
  vec2 st=abs(N.y)>.6?p.xz:vec2(p.x+p.z,p.y);
  vec2 uv=.01+.48*abs(fract(st*(m==3?2.6:.22)) *2.-1.);
  if(m==2||m==15||m==11)uv.x+=.5;
  if(m==3||m==15)uv.y+=.5;
  vec3 sampleRGB=texture(surfaces,uv).rgb;
  if(m==15)col=sampleRGB;else col=mix(col,col*sampleRGB*(m==1?2.05:1.25),m==11?.17:m==3?.27:.68);
 }
 if(m==16){
  float signal=action[max(0,personID-1)].w;
  col=personID==focusId?vec3(.22,.61,1.):signal>.8?vec3(.98,.36,.14):signal>.0?vec3(.97,.73,.38):c;
 }
 float spec=pow(max(0.,dot(N,normalize(V+L))),m==4?40.:16.);
 float sun=max(0.,dot(N,L));
 vec3 light=mix(vec3(.79,.78,.76)+sun*vec3(.36,.4,.48),vec3(.4,.43,.53)+sun*.14,dusk);
 float lamp=exp(-.26*pow(abs(p.z),2.)-.35*p.x*p.x)+exp(-.4*pow(abs(p.x+4.),2.)-.7*pow(abs(p.z-2.),2.));
 light+=vec3(1.,.71,.42)*(.11+.45*dusk)*lamp;
 light*=1.-.16*exp(-abs(p.y)*5.)-.12*exp(-abs(p.z+2.1)*3.);
 light+=vec3(1.,.65,.34)*(.1+.36*dusk)*smoothstep(2.4,3.4,p.y);
 if(quality>0){
  float edge=pow(1.-abs(dot(N,V)),3.);
  if(m==3)col+=edge*vec3(.09,.08,.064);
  if(m==1||m==2||m==11){
   float window=clamp(.48+.56*cos(p.x*6.28+p.z*2.),0.,1.);
   light+=window*max(0.,N.y)*(.12-.105*dusk);
   if(quality>1)col+=.025*sin(q.y*195.+sin(q.x*6.)*2.)+noise*.028;
  }
  if(quality>=2&&m==4)col+=vec3(.28,.22,.16)*pow(abs(dot(normalize(V+N),vec3(0.,1.,0.))),6.);
  if(quality==3)light+=.06*vec3(.6,.78,.97)*pow(1.-abs(dot(N,V)),2.);
 }
 if(m==11||m==15){
  float stripes=smoothstep(.035,.06,abs(fract(p.x*.84-p.z*.29)-.5));
  light*=.89+.16*stripes*(1.-dusk);
 }
 if(m==8){alpha=.14+.28*pow(1.-abs(dot(V,N)),3.);light=vec3(1.);}
 if(m==9)light=vec3(1.1,1.04,.98);
 if(m==10)light=mix(vec3(1.),vec3(.25,.29,.44),dusk);
 if(m==11){float a=abs(fract(p.x/1.2)-.5),b=abs(fract(p.z/1.2)-.5);col*=1.-.1*smoothstep(.496,.5,max(a,b));col+=noise*.025;}
 frag=vec4(col*light+spec*(m==4?.44:.038),alpha);
}`;
shader(gl.FRAGMENT_SHADER,fragmentSource);
gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
const U=k=>gl.getUniformLocation(program,k),pi=Math.PI,cos=Math.cos,sin=Math.sin;
const sub=(a,b)=>a.map((x,i)=>x-b[i]),unit=a=>a.map(x=>x/(Math.hypot(...a)||1)),cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
class MeshData{
 constructor(){this.data=new Float32Array(65536);this.length=0}
 push(...args){if(this.length+args.length>this.data.length){const next=new Float32Array(this.data.length*2);next.set(this.data);this.data=next}
 for(const a of args)this.data[this.length++]=a}
}
let opaque=new MeshData(),transparent=new MeshData(),offsetZ=0,person=0,joint=0,center=0;
let vertexWarp=null,vertexXform=null,furMesh=null,furLength=null;
// Characters: vertexXform rotates a part (ears, glasses) with its normals; fur (19) goes to its own
// range so it can be drawn again as instanced shells, and u carries the local fur length in metres.
function vertex(p,n,k,m,u,v){if(vertexWarp)p=vertexWarp(p);if(vertexXform)[p,n]=vertexXform(p,n);if(m===19&&furLength)u=furLength(p);
 (m===19&&furMesh?furMesh:m===7||m===8?transparent:opaque).push(p[0],p[1],p[2]+offsetZ,...n,(k>>16)/255,((k>>8)&255)/255,(k&255)/255,m,u,v,person,joint,center,offsetZ-.14)}
function quad(a,b,c,d,k,m=0,row=-1){
 const N=unit(cross(sub(b,a),sub(d,a))),v=row<0?0:row/8,w=row<0?1:(row+1)/8;
 for(const [p,x,y] of [[a,0,v],[b,1,v],[c,1,w],[a,0,v],[c,1,w],[d,0,w]])vertex(p,N,k,m,x,y)
}
function box(x,y,z,w,h,d,k,m=0){
 const a=x-w/2,b=x+w/2,l=y-h/2,r=y+h/2,s=z-d/2,t=z+d/2;
 const A=[a,l,t],B=[b,l,t],C=[b,r,t],D=[a,r,t],E=[a,l,s],F=[b,l,s],G=[b,r,s],H=[a,r,s];
 for(const face of [[A,B,C,D],[F,E,H,G],[D,C,G,H],[E,F,B,A],[B,F,G,C],[E,A,D,H]])quad(...face,k,m)
}
function shade(x,y,z,w,d){quad([x-w,y,z-d],[x+w,y,z-d],[x+w,y,z+d],[x-w,y,z+d],0,7)}
function ball(x,y,z,a,b,c,k,m=0,s=14){
 const rows=Math.ceil(s*.65);
 function pt(i,j){const u=i*2*pi/s,v=j*pi/rows-pi/2,X=cos(v)*cos(u),Y=sin(v),Z=cos(v)*sin(u);return [[x+a*X,y+b*Y,z+c*Z],unit([X/a,Y/b,Z/c])]}
 let last;
 for(let j=0;j<=rows;j++){
  const row=Array.from({length:s+1},(_,i)=>pt(i,j));
  if(j)for(let i=0;i<s;i++)for(const p of [last[i],row[i],row[i+1],last[i],row[i+1],last[i+1]])vertex(...p,k,m,0,0);
  last=row;
 }
}
function rod(a,b,r,k,m=0,end=r,s=12){
 const axis=unit(sub(b,a)),u=unit(cross(axis,Math.abs(axis[1])>.95?[1,0,0]:[0,1,0])),v=cross(axis,u);
 const circle=i=>u.map((x,j)=>x*cos(i*2*pi/s)+v[j]*sin(i*2*pi/s));
 const ring=(p,R,n)=>p.map((x,j)=>x+R*n[j]);
 for(let i=0;i<s;i++){
  const n=circle(i),o=circle(i+1),A=ring(a,r,n),B=ring(a,r,o),C=ring(b,end,o),D=ring(b,end,n);
  for(const [p,N] of [[A,n],[B,o],[C,o],[A,n],[C,o],[D,n],[b,axis],[D,axis],[C,axis],[a,axis.map(x=>-x)],[B,axis.map(x=>-x)],[A,axis.map(x=>-x)]])vertex(p,N,k,m,0,0)
 }
}
function panel(x,y,z,w,h,row){
 quad([x-w/2,y+h/2,z],[x+w/2,y+h/2,z],[x+w/2,y-h/2,z],[x-w/2,y-h/2,z],0,5,row)
}
function upload(atlas){
 for(const [idx,key,src] of [[2,'panorama',horizon],[3,'surfaces',materials]]){
  gl.activeTexture(gl.TEXTURE0+idx);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.uniform1i(U(key),idx);
 }
 gl.activeTexture(gl.TEXTURE0);
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);gl.generateMipmap(gl.TEXTURE_2D);
 window.updateAtlas=()=>{
  g.fillStyle='#192c42';g.fillRect(0,512,1024,512);
  line(1,office.demo?'THỬ NGHIỆM':office.online?'BẢNG VIỆC':'ĐIỀU PHỐI',85,45);
  if(office.online)office.rows.forEach((r,i)=>{
    g.textAlign='left';g.fillStyle='#f6ebdb';g.font='29px Segoe UI';
    g.fillText(seats[i][0]+' · '+stateNames[r.state],38+(i%2)*497,680+Math.floor(i/2)*86,455);
  });else line(1,'Chưa kết nối dự án',250,50);
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);gl.generateMipmap(gl.TEXTURE_2D);
 };
 buildNav([opaque,transparent]);
 initCharacters(fragmentSource);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 const data=new Float32Array(opaque.length+transparent.length);data.set(opaque.data.subarray(0,opaque.length));data.set(transparent.data.subarray(0,transparent.length),opaque.length);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 [3,3,3,1,2,2,2].forEach((n,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,64,[0,12,24,36,40,48,56][i])});
 const count=opaque.length/16,total=data.length/16;opaque=transparent=null;
 gl.enable(gl.DEPTH_TEST);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 return (eye,dir,right,up,zoom,dusk)=>{
  const quality=document.getElementById("quality").selectedIndex;
  gl.uniform1i(U("quality"),quality);
  gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.76-.61*dusk,.81-.63*dusk,.86-.56*dusk,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  for(const [k,a] of Object.entries({eye,dir,right,up}))gl.uniform3fv(U(k),a);
  gl.uniform2fv(U('zoom'),zoom);gl.uniform1f(U('dusk'),dusk);
  gl.drawArrays(gl.TRIANGLES,0,count);
  const u={eye,dir,right,up,zoom,dusk,quality,clock:motion?performance.now()/1000:0,animate:motion?1:0};
  drawCharacters('opaque',u);
  gl.depthMask(false);gl.enable(gl.BLEND);drawCharacters('transparent',u);gl.drawArrays(gl.TRIANGLES,count,total-count);gl.disable(gl.BLEND);gl.depthMask(true);
 }
}
