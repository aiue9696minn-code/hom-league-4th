// Ranked, per-label distances; unknown results are never counted as confirmed.
export function rankTileCandidates(feature,examples,eligible=()=>true){
 const by=new Map();
 for(const sample of examples){
  if(!eligible(sample)||sample.f.length!==feature.length)continue;
  let sum=0;for(let i=0;i<feature.length;i++){const d=feature[i]-sample.f[i];sum+=d*d;}
  const distance=Math.sqrt(sum/feature.length)/255;
  if(distance<(by.get(sample.id)??Infinity))by.set(sample.id,distance);
 }
 return [...by].sort((a,b)=>a[1]-b[1]).map(([id,distance])=>({id,distance}));
}
export function decideTile(ranked,limit,margin=.025){
 const [best,next]=ranked;
 return best&&best.distance<=limit&&(!next||next.distance-best.distance>=margin)?best:null;
}
