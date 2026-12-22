// Shared per-metric highlighting, independent of the displayed sorting or filter.
const LOWER=new Set(["rank","averageRank","fourthCount","deals","dealRate","riichiDealRate","averageDealPoints","maxDealPoints"]);
export const lowerIsBetter=key=>LOWER.has(key);
export function metricHighlights(rows,metrics){
  const result=new Map(rows.map(row=>[row,new Map()]));
  for(const {key,read=(r=>r[key]),lower=lowerIsBetter(key)} of metrics){
    const values=rows.map(row=>({row,value:read(row)})).filter(({value})=>typeof value==="number"&&Number.isFinite(value));
    if(values.length<2)continue;
    const score=v=>lower?-v:v;
    values.sort((a,b)=>score(b.value)-score(a.value));
    const k=Math.min(3,Math.floor(values.length/2));
    const upper=score(values[k-1].value),bottom=score(values[values.length-k].value);
    for(const {row,value} of values){
      const v=score(value),top=v>=upper,worst=v<=bottom;
      if(top!==worst)result.get(row).set(key,top?"stat-top3":"stat-worst3");
    }
  }
  return result;
}
