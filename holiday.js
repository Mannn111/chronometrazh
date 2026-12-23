/* Holiday decoration only. Does not read or write journal/cloud records. */
(()=>{
'use strict';
const themeBtn=document.getElementById('ny-theme'),snowBtn=document.getElementById('ny-snow-toggle');
if(!themeBtn||!snowBtn)return;
const key='takt.holiday.v1',ns='http://www.w3.org/2000/svg';
const seasonal=(d=new Date())=>d.getMonth()===11&&d.getDate()>=20||d.getMonth()===0&&d.getDate()<=14;
let prefs={theme:null,snow:true};
try{const v=JSON.parse(localStorage.getItem(key)||'null');if(v&&typeof v==='object'){if(typeof v.theme==='boolean')prefs.theme=v.theme;if(typeof v.snow==='boolean')prefs.snow=v.snow}}catch(_){}
function save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch(_){}}
const el=(tag,attrs={})=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const garland=document.createElement('div');garland.id='ny-garland';garland.setAttribute('aria-hidden','true');
const snow=document.createElement('div');snow.id='ny-snow';snow.setAttribute('aria-hidden','true');
document.body.prepend(garland,snow);
const colors=['#F86169','#FFCB65','#65D6A0','#66ADFA','#BC8AEC'];
let lastWidth=0;
function drawGarland(){
 const w=Math.max(1,Math.round(document.documentElement.clientWidth));
 if(w===lastWidth&&garland.firstChild)return;lastWidth=w;
 const svg=el('svg',{viewBox:'0 0 '+w+' 27',preserveAspectRatio:'none',focusable:'false'});
 const y=x=>3+6*Math.sin(x/w*Math.PI)**2;
 let path='M0 '+y(0);for(let i=1;i<=80;i++){const x=w*i/80;path+=' L'+x.toFixed(2)+' '+y(x).toFixed(2)}
 svg.append(el('path',{d:path,stroke:'#777B73','stroke-width':1.1,fill:'none'}));
 const defs=el('defs');colors.forEach((c,i)=>{const grad=el('radialGradient',{id:'ny-halo-'+i});grad.append(el('stop',{offset:'0','stop-color':c,'stop-opacity':.6}),el('stop',{offset:'1','stop-color':c,'stop-opacity':0}));defs.append(grad)});svg.append(defs);
 const count=Math.max(6,Math.round(w/46));for(let i=0;i<count;i++){const x=w*(i+.48)/count,yy=y(x),c=colors[i%colors.length];svg.append(el('circle',{cx:x,cy:yy+9,r:10,class:'ny-light-glow',style:'--ny-light-delay:'+(-((i*0.49)%4.1)).toFixed(2)+'s;--ny-light-duration:'+(3.6+(i%5)*.24).toFixed(2)+'s',fill:'url(#ny-halo-'+i%colors.length+')'}),el('rect',{x:x-2.4,y:yy+1,width:4.8,height:4,rx:1.5,fill:'#676A63'}),el('ellipse',{cx:x,cy:yy+10,rx:3.3,ry:5.7,fill:c}),el('ellipse',{cx:x-1,cy:yy+8,rx:.7,ry:1.7,fill:'#FFF5E7','fill-opacity':.8}))}
 garland.replaceChildren(svg);
}
let generatedCount=0;
function buildSnow(){
 const count=document.documentElement.clientWidth<600?14:28;if(generatedCount===count)return;generatedCount=count;snow.replaceChildren();
 for(let i=0;i<count;i++){const f=document.createElement('i');f.className='ny-flake';const dur=15+((i*7)%13);
 const v={'--x':((i*37.7+7)%100).toFixed(2)+'%','--size':(1.3+i%4*.45)+'px','--opacity':(.16+i%5*.055).toFixed(2),'--duration':dur+'s','--delay':-((i*3.7)%dur).toFixed(2)+'s','--drift':((i%5)-2)*13+'px','--still':((i*17.4+3)%100).toFixed(2)+'%'};
 for(const [k,val] of Object.entries(v))f.style.setProperty(k,val);snow.append(f)
 }
}
function apply(){
 const active=prefs.theme??seasonal(),snowOn=active&&prefs.snow;
 document.body.classList.toggle('ny-active',active);document.body.classList.toggle('ny-snow-on',snowOn);
 themeBtn.setAttribute('aria-pressed',String(active));snowBtn.setAttribute('aria-pressed',String(snowOn));snowBtn.disabled=!active;
 if(active)drawGarland();if(snowOn)buildSnow();
}
themeBtn.addEventListener('click',()=>{prefs.theme=!(prefs.theme??seasonal());save();apply()});
snowBtn.addEventListener('click',()=>{if(!(prefs.theme??seasonal()))return;prefs.snow=!prefs.snow;save();apply()});
window.addEventListener('resize',()=>{if(document.body.classList.contains('ny-active'))drawGarland();if(document.body.classList.contains('ny-snow-on'))buildSnow()},{passive:true});
apply();
})();
