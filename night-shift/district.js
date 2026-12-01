import {stations,trace,bridge} from "./case.js";

export const sites=stations.flatMap(s=>[
 {id:s.id,kind:"person",name:s.person+" · "+s.role,x:s.x-2.6,z:s.z+s.d/2+2.2},
 {id:s.id,kind:"device",name:s.device,x:s.x+2.6,z:s.z+s.d/2+2.2}
]).concat([{...trace,kind:"device"},{...bridge,kind:"bridge"}]);
const blocks=[...stations];
const steel=["#6d8091","#435766","#283f50"];
let seed=841;
function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
for(let i=-4;i<=5;i++){
 const h=5+rand()*11;
 blocks.push({x:i*9,z:-25-rand()*4,w:6+rand()*2,d:6,h,color:steel[i%2===0?1:2]});
}
export function canWalk(x,z){
 return x>=-26&&x<=27&&z>=-20&&z<=19&&!blocks.some(b=>Math.abs(x-b.x)<b.w/2+.4&&Math.abs(z-b.z)<b.d/2+.4);
}
const trees=[[-23,5],[-21,-6],[-8,-12],[10,-14],[24,8],[20,14],[-12,15],[-16,14],[-23,13]];
const lamps=[[-22,8],[-9,8],[10,8],[24,8],[-5,-7],[11,-7],[-17,17],[17,17]];
const shades=new Map();
function tone(hex,k){
 const key=hex+k;if(shades.has(key))return shades.get(key);
 const value="#"+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k)).toString(16).padStart(2,"0")).join("");
 shades.set(key,value);return value;
}
export class District{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext("2d");this.cx=0;this.cz=0;this.close=false;this.hit=[]}
 project(x,z,y=0){return [this.ox+((x-this.cx)*.86-(z-this.cz)*.51)*this.scale,this.oy+(((x-this.cx)*.51+(z-this.cz)*.86)*.49-y*.87)*this.scale]}
 poly(points,color){const g=this.ctx;g.fillStyle=color;g.beginPath();points.forEach(([x,z,y],i)=>{const p=this.project(x,z,y);i?g.lineTo(...p):g.moveTo(...p)});g.closePath();g.fill()}
 rect(x,z,w,d,y,col){this.poly([[x-w/2,z-d/2,y],[x+w/2,z-d/2,y],[x+w/2,z+d/2,y],[x-w/2,z+d/2,y]],col)}
 box(x,z,w,d,h,col,y=0){
 const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,t=y+h;
 this.poly([[a,e,y],[b,e,y],[b,e,t],[a,e,t]],tone(col,.72));
 this.poly([[b,e,y],[b,c,y],[b,c,t],[b,e,t]],tone(col,.48));
 this.rect(x,z,w,d,t,col);
 }
 label(x,z,y,str,color,bg,font=12){
 const g=this.ctx,[px,py]=this.project(x,z,y);g.font="600 "+font+"px Consolas, monospace";const w=g.measureText(str).width+14;
 g.fillStyle=bg;g.fillRect(px-w/2,py-13,w,20);g.fillStyle=color;g.textAlign="center";g.fillText(str,px,py+1);return {px,py,w};
 }
 building(b){
 const {x,z,w,d,h,color:c}=b;
 this.box(x,z,w+.7,d+.7,.4,"#607174");this.box(x,z,w,d,h,c,.4);
 this.box(x,z,w+.4,d+.4,.23,tone(c,1.07),h+.4);
 this.box(x-.7,z-.6,w*.44,d*.46,.65,tone(c,.7),h+.65);
 this.box(x+.8,z-.5,1.3,1,.8,"#829596",h+.65);
 const face=z+d/2+.01,side=x+w/2+.01;
 for(let floor=1;floor<h-.55;floor+=1.65){
  for(let i=-w/2+.6;i<w/2-.65;i+=1.4){
   const l=x+i,lit=Math.sin(i*41+floor*8+x)>-.25;
   this.poly([[l,face,floor],[l+.88,face,floor],[l+.88,face,floor+.86],[l,face,floor+.86]],lit?(b.name?"#f2c99c":"#8ba3a7"):"#314650");
  }
  for(let j=-d/2+.65;j<d/2-.7;j+=1.55){
   const l=z+j;this.poly([[side,l,floor],[side,l+.9,floor],[side,l+.9,floor+.82],[side,l,floor+.82]],Math.sin(j+floor)>0?"#9caeae":"#273d4a");
  }
 }
 if(b.name){this.box(x,z+d/2+.4,w*.76,1.25,.26,tone(c,1.08),2.85);this.label(x,face,h-.6,b.name.toUpperCase(),"#f2e5c8","#203339",Math.max(10,Math.min(15,this.scale*.76)))}
 }
 avatar(x,z,c,walk=0){
 const stride=Math.sin(walk)*.16;
 this.box(x-.19,z+stride,.23,.32,.63,"#2e4054");this.box(x+.19,z-stride,.23,.32,.63,"#2e4054");
 this.box(x,z,.78,.48,.82,c,.58);this.box(x,z,.48,.44,.48,"#c3987c",1.4);this.box(x,z-.02,.55,.48,.16,"#34343a",1.85);
 }
 draw(player,active,near,found,t,dt){
 const canvas=this.canvas,g=this.ctx,W=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,1.6);
 if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr)}
 g.setTransform(dpr,0,0,dpr,0,0);
 const sky=g.createLinearGradient(0,0,0,H);sky.addColorStop(0,"#283451");sky.addColorStop(.29,"#8a7883");sky.addColorStop(.52,"#627784");sky.addColorStop(1,"#172f40");g.fillStyle=sky;g.fillRect(0,0,W,H);
 const tracking=active&&this.close, ease=1-Math.exp(-dt*6);
 this.cx+=((tracking?player.x:0)-this.cx)*ease;this.cz+=((tracking?player.z:0)-this.cz)*ease;
 this.scale=tracking?Math.max(17,Math.min(35,W/28,H/17)):Math.max(6,Math.min(W/(active?60:51),H/32));
 this.ox=W*(active?.5:.64);this.oy=H*(active?.52:.57);
 // Quayside with parallel tide lines, masonry, sidewalks and painted lane markings.
 this.rect(0,0,170,110,-.42,"#34596a");
 for(let i=0;i<100;i++){const x=((i*37)%105)-50,z=21+((i*19)%32);this.rect(x+Math.sin(t*.4+i)*.6,z,1+(i%4),.06,-.35,i%3?"#57808a":"#88a1a3")}
 this.box(0,-11,58,62,.52,"#4a5c60",-.52);this.rect(0,-9,55,55,.02,"#647777");this.rect(0,8,55,4.4,.03,"#354852");this.rect(-5,-6,4.2,30,.03,"#354852");
 for(let i=-25;i<26;i+=4){this.rect(i,8,1.8,.09,.04,"#b8bba5")}
 for(let j=-19;j<5;j+=4){this.rect(-5,j,.09,1.8,.04,"#b8bba5")}
 for(let i=0;i<7;i++){this.rect(-5,6+i*.57,2,.23,.05,"#bcc5b6")}
 this.rect(0,17,56,3,.03,"#988e7c");
 // Warm pools of street light and soft contact shadows anchor the miniatures.
 for(const [x,z] of lamps){
  const [px,py]=this.project(x,z),r=this.scale*2.6;
  g.save();g.translate(px,py);g.scale(1,.43);
  const glow=g.createRadialGradient(0,0,0,0,0,r);glow.addColorStop(0,"#ffd49448");glow.addColorStop(1,"#ffd49400");g.fillStyle=glow;g.fillRect(-r,-r,2*r,2*r);g.restore();
 }
 for(const b of blocks)this.rect(b.x+.55,b.z+.65,b.w+.65,b.d+.65,.09,"#12273246");
 const actors=[],add=(x,z,draw)=>actors.push({depth:x*.51+z*.86,draw});
 for(const [x,z,c] of [[-14,9.35,"#66808c"],[14,9.35,"#956f65"],[-20,9.35,"#697c7c"]]){
  add(x,z,()=>{this.box(x,z,2.8,1.18,.48,c,.17);this.box(x-.08,z,1.45,1.08,.41,"#516770",.65);
  this.box(x+1.4,z-.31,.04,.22,.13,"#ffe7b5",.43);this.box(x+1.4,z+.31,.04,.22,.13,"#ffe7b5",.43);
  this.box(x-.83,z+.58,.45,.12,.34,"#293944",.05);this.box(x+.83,z+.58,.45,.12,.34,"#293944",.05)});
 }
 blocks.forEach(b=>add(b.x,b.z,()=>this.building(b)));
 for(const [x,z] of trees)add(x,z,()=>{this.box(x,z,.42,.42,1.8,"#806e59");this.box(x,z,2.28,2,1.4,"#496e64",1.4);this.box(x-.08,z,1.65,1.6,1,"#638373",2.65)});
 for(const [x,z] of lamps)add(x,z,()=>{this.box(x,z,.12,.12,3.1,"#445662");this.box(x,z,.55,.55,.25,"#f8deb0",3.1)});
 for(const s of sites)add(s.x,s.z,()=>{if(s.kind==="person"&&!s.unstaffed){this.avatar(s.x,s.z,"#bc8865");return}
 this.box(s.x,s.z,1.25,.8,.9,"#394e57");this.box(s.x,s.z,1.3,.6,.8,"#749399",.9);this.box(s.x,s.z+.32,.98,.05,.42,s.kind==="bridge"?"#fac18a":"#b2e3c3",1.1)});
 add(player.x,player.z,()=>{this.rect(player.x,player.z,1.1,.84,.08,"#a7efc6");this.avatar(player.x,player.z,"#9aecc0",player.walk)});
 actors.sort((a,b)=>a.depth-b.depth).forEach(a=>a.draw());
 this.hit=[];
 if(active)for(const s of sites){
 const label=s===near?s.name:(s.kind==="person"?"●":s.kind==="bridge"?"HQ":found.has(s.id)?"✓":"◇");
 const {px,py,w}=this.label(s.x,s.z,2.85+Math.sin(t*2)*.1,label,s===near?"#102a20":"#eaffef",s===near?"#a9efc9":"#183c3c",13);
 this.hit.push({s,px,py,w});
 }
 }
}
