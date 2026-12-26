// Whole detector on streamed audio, with simulated players built from real recordings.
const fs=require('fs'),S=require('./sounds.js'),rd=require('./wav.js'),words=JSON.parse(fs.readFileSync('/tmp/w/js/words.json'));
const half=s=>{let h=7;for(const c of s)h=(h*33+c.charCodeAt(0))>>>0;return h%2};
const D='/tmp/w/deeply/dataset/',C='/tmp/w/sc/';const ls=(d,n=1e9)=>fs.readdirSync(d).filter(f=>f.endsWith('.wav')).slice(0,n).map(f=>d+'/'+f);
const h7=f=>{let h=7;for(const c of f.split('/').pop().split('_')[0])h=(h*33+c.charCodeAt(0))>>>0;return h};let seed=5;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const quiet=(ms)=>Float32Array.from({length:ms*16},()=>(rnd()-.5)*.0012);
const cat=l=>{const o=new Float32Array(l.reduce((a,b)=>a+b.length,0));let p=0;for(const x of l){o.set(x,p);p+=x.length}return o};
const norm=(x,pk)=>{let m=0;for(const v of x)m=Math.max(m,Math.abs(v));return x.map(v=>v*pk/m)};
function bursts(f){const x=norm(rd(f),.4),o=[],d=new S.Detector(e=>e.kind=='burst'&&o.push(e));d.push(quiet(400));d.push(x);const mx=Math.max(...o.map(e=>e.pk));return o.filter(e=>e.pk>mx-12).map(e=>{const s=(e.on-400)*16;return x.slice(Math.max(0,s-1200),s+2600)})}
function hissCut(f){const x=norm(rd(f),.3);let best=null;const d=new S.Detector(e=>{if(e.kind=='run'&&(!best||e.ms>best.ms))best=e});d.push(quiet(400));d.push(x);d.push(quiet(100));if(!best||best.ms<110)return null;const a=((best.on-400)|0)*16;return x.slice(Math.max(0,a),a+best.ms*16)}
function sustain(c,ms){const n=ms*16,core=c.slice(c.length*.25|0,c.length*.75|0),fd=320,o=new Float32Array(n);const st=core.length-fd;for(let p=0;p<n;p+=st)for(let i=0;i<core.length&&p+i<n;i++){const w=Math.min(1,i/fd,(core.length-i)/fd);o[p+i]+=core[i]*Math.sqrt(w)}for(let i=0;i<480;i++){o[i]*=i/480;o[n-1-i]*=i/480}return o}
const clicks=ls(D+'tongue-clicking').map(bursts).filter(b=>b.length>=9),pops=ls(D+'lip-popping').flatMap(bursts);
const by={};for(const [w,c] of [['six','s'],['house','s'],['sheila','h']])for(const f of ls(C+w)){const k=f.split('/').pop().split('_')[0];((by[k]??={s:[],h:[]})[c]).push(f)}
const hs=Object.values(by).map(b=>({s:b.s.map(hissCutSafe).filter(Boolean),h:b.h.length>1?b.h.map(hissCutSafe).filter(Boolean):[]})).filter(b=>b.s.length>=3&&b.h.length>=3);
function hissCutSafe(f){try{return hissCut(f)}catch{return null}}
console.log('players: clicks',clicks.length,'pops',pops.length,'hiss speakers',hs.length);
const W=['on','off','up','down','left','right','go','no','two','stop','six','_unknown_'],tw={};for(const w of W)tw[w]=ls(C+w).filter(f=>(h7(f)%2==1&&(h7(f)>>>5)%2==(process.argv[3]=='final'?0:1))).slice(0,120);
const NP=clicks.length;
function player(i){const k=clicks[i],h=hs[i%hs.length],pp=pops.slice((i*4)%(pops.length-12),(i*4)%(pops.length-12)+12);const ex={click:[],pop:[],sss:[],shh:[]};
 const coll=(name,l)=>{for(const x of l){const o=[],r=[];const d=new S.Detector(e=>{if(e.kind=='burst')o.push(e);if(e.kind=='run')r.push(e)});d.push(cat([quiet(400),x,quiet(300)]));if(name=='click'||name=='pop'){o.sort((a,b)=>b.pk-a.pk);if(o[0])ex[name].push({...o[0].x,pk:o[0].pk})}else{r.sort((a,b)=>b.ms-a.ms);if(r[0])ex[name].push(r[0].ex)}}};
 const cut=l=>{const n=Math.ceil(l.length/2);return[l.slice(0,n),l.slice(n)]};
 const [ks,kt]=[k.slice(0,5),k.slice(5,10)],[ps,pt]=[pp.slice(0,6),pp.slice(6)],[ss,st]=cut(h.s.slice(0,6)),[hs1,ht]=cut(h.h.slice(0,6));
 coll('click',ks);coll('pop',ps);coll('sss',ss.map(c=>sustain(c,700)));coll('shh',hs1.map(c=>sustain(c,700)));
 return{ex,test:{click:kt,pop:pt,sss:st.map(c=>sustain(c,700)),shh:ht.map(c=>sustain(c,700))}}}
const P=Array.from({length:NP},(_,i)=>player(i));
for(const opt of JSON.parse(process.argv[2]||'[{}]')){
 const r={},dl={},fwT={},fwH={},n={};
 for(const p of P){const m=S.build(p.ex,words,opt);
  for(const c in p.test)for(const x of p.test[c]){const ev=[];const d=new S.Detector(e=>{if(e.kind=='tap'||e.kind=='down')ev.push(e)});d.model=m;d.push(cat([quiet(400),x,quiet(300)]));
   const o=r[c]??={n:0,ok:0,mix:0,extra:0};o.n++;const got=ev.filter(e=>e.name==c);if(got.length){o.ok++;(dl[c]??=[]).push(got[0].at-got[0].on)}if(ev.some(e=>e.name!=c))o.mix++;if(got.length>1)o.extra++}
  for(const w of W)tw[w].forEach((f,i)=>{if(i%4!=P.indexOf(p)%4)return;let t=0,h=0;const d=new S.Detector(e=>{if(e.kind=='tap')t=1;if(e.kind=='down')h=1});d.model=m;d.push(quiet(300));d.push(norm(rd(f),.3*(opt.loud||1)));d.push(quiet(100));n[w]=(n[w]||0)+1;fwT[w]=(fwT[w]||0)+t;fwH[w]=(fwH[w]||0)+h})}
 console.log(JSON.stringify(opt),Object.entries(r).map(([c,o])=>`${c} ${(100*o.ok/o.n).toFixed(0)}% mix ${(100*o.mix/o.n).toFixed(0)}% rep ${o.extra} (n${o.n}, ${dl[c]?(dl[c].reduce((a,b)=>a+b)/dl[c].length).toFixed(0):'-'}ms)`).join(' | '));
{const s=o=>Object.values(o).reduce((a,b)=>a+b,0);console.log(`   ALL WORDS tap ${(100*s(fwT)/s(n)).toFixed(1)}% hold ${(100*s(fwH)/s(n)).toFixed(1)}% of ${s(n)}`)}
 console.log('   false tap/hold % :',W.map(w=>`${w} ${(100*fwT[w]/n[w]).toFixed(0)}/${(100*fwH[w]/n[w]).toFixed(0)}`).join('  '));
}
