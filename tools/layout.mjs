// Crossword layout: places words so that every word crosses another one.
function layout(words){
  const g=new Map(),pl=[];let best=null,bs=1e9,nodes=0,sols=0;
  const K=(r,c)=>r+','+c;
  function fits(w,r,c,d){
    const dr=d?1:0,dc=d?0:1;let cross=0;
    if(g.has(K(r-dr,c-dc))||g.has(K(r+dr*w.length,c+dc*w.length)))return -1;
    for(let i=0;i<w.length;i++){
      const rr=r+dr*i,cc=c+dc*i,x=g.get(K(rr,cc));
      if(x){if(x.ch!==w[i]||x[d])return -1;cross++}
      else if(g.has(K(rr+dc,cc+dr))||g.has(K(rr-dc,cc-dr)))return -1;
    }
    return cross;
  }
  function put(w,r,c,d){const dr=d?1:0,dc=d?0:1,made=[];
    for(let i=0;i<w.length;i++){const k=K(r+dr*i,c+dc*i);let x=g.get(k);if(!x){x={ch:w[i],0:0,1:0};g.set(k,x);made.push(k)}x[d]=1}
    pl.push({w,r,c,d});return made}
  function undo(made){const p=pl.pop(),dr=p.d?1:0,dc=p.d?0:1;
    for(let i=0;i<p.w.length;i++){const x=g.get(K(p.r+dr*i,p.c+dc*i));if(x)x[p.d]=0}
    made.forEach(k=>g.delete(k))}
  function box(){let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const k of g.keys()){const[r,cc]=k.split(',').map(Number);a=Math.min(a,r);b=Math.max(b,r);c=Math.min(c,cc);d=Math.max(d,cc)}return[a,b,c,d]}
  function score(){const[a,b,c,d]=box(),R=b-a+1,C=d-c+1;return Math.max(R,C*.9)*100+R*C}
  function dfs(i){
    if(++nodes>6000||sols>40)return;
    if(i===words.length){sols++;const s=score();if(s<bs){bs=s;best=pl.map(p=>({...p}))}return}
    const w=words[i],cand=[];
    for(const p of pl)for(let a=0;a<w.length;a++)for(let b=0;b<p.w.length;b++){
      if(w[a]!==p.w[b])continue;
      const d=p.d?0:1,r=d?p.r-a:p.r+b,c=d?p.c+b:p.c-a;
      if(fits(w,r,c,d)>0){const m=put(w,r,c,d);cand.push({r,c,d,s:score()});undo(m)}
    }
    cand.sort((x,y)=>x.s-y.s);
    for(const q of cand){const m=put(w,q.r,q.c,q.d);dfs(i+1);undo(m)}
  }
  put(words[0],0,0,0);dfs(1);
  if(!best)return null;
  let r0=1e9,c0=1e9,r1=-1e9,c1=-1e9;
  for(const p of best){const L=p.w.length-1;r0=Math.min(r0,p.r);c0=Math.min(c0,p.c);r1=Math.max(r1,p.d?p.r+L:p.r);c1=Math.max(c1,p.d?p.c:p.c+L)}
  return{rows:r1-r0+1,cols:c1-c0+1,words:best.map(p=>({w:p.w,r:p.r-r0,c:p.c-c0,d:p.d}))};
}
export { layout };
