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
    const topRanks=new Map(),worstRanks=new Map();
    values.forEach(({value},i)=>{
      const v=score(value);
      if(!topRanks.has(v))topRanks.set(v,i+1);
      // For ties, the last occurrence is closest to the bottom of the ranking.
      worstRanks.set(v,values.length-i);
    });
    for(const {row,value} of values){
      const v=score(value),top=topRanks.get(v),worst=worstRanks.get(v);
      if((top<=k)!==(worst<=k)){
        result.get(row).set(key,top<=k?"stat-top-"+top:"stat-worst-"+worst);
      }
    }
  }
  return result;
}

// Keep the original value and its text color; attach only a small rank marker.
export function decorateMetricCell(cell,rankClass){
  const match=/^stat-(top|worst)-([123])$/.exec(rankClass||"");
  if(!match)return;
  const value=document.createElement("span");
  value.className="stat-mark";
  value.title=(match[1]==="top"?"上位":"下から")+match[2]+"位";
  value.append(...cell.childNodes);
  cell.classList.add(rankClass);
  cell.append(value);
}
