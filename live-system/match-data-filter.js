import {matchCardPosition} from "./match-card-format.js";
export const FIELDS=[["team","チーム"],["player","選手"],["section","節"],["game","試合"],["table","卓"]];
const ja=new Intl.Collator("ja",{numeric:true,sensitivity:"base"});
const clean=v=>String(v??"").trim();
export function matchFacets(m){
 const {section,game}=m.archive?{}:matchCardPosition(m);
 const players=Object.values(m.players||{});
 return {
 team:players.filter(p=>clean(p.teamName)).map(p=>[clean(p.teamName),clean(p.teamName)]),
 player:players.filter(p=>clean(p.name)).map(p=>[clean(p.id)||clean(p.name),clean(p.name)+(p.teamName?" / "+p.teamName:"")]),
 section:Number.isInteger(section)&&section>0?[[String(section),"第"+section+"節"]]:[],
 game:[1,2].includes(game)?[[String(game),"第"+game+"試合"]]:[],
 table:clean(m.table)?[[clean(m.table).normalize("NFKC").replace(/卓$/,""),clean(m.table).normalize("NFKC").replace(/卓$/,"")+"卓"]]:[]
 };
}
export function getFilterOptions(items){
 const maps=Object.fromEntries(FIELDS.map(([k])=>[k,new Map()]));
 for(const m of items){const facets=matchFacets(m);for(const [k] of FIELDS)for(const [value,label] of facets[k])maps[k].set(value,label);}
 return Object.fromEntries(FIELDS.map(([k])=>[k,[...maps[k]].sort((a,b)=>ja.compare(a[1],b[1]))]));
}
export function matchesFilter(m,filters,allParticipants=false){
 const facets=matchFacets(m);
 return FIELDS.every(([key])=>{
 const selected=filters[key];if(!selected?.size)return true;
 const values=new Set(facets[key].map(([v])=>v));
 return allParticipants&&["team","player"].includes(key)?[...selected].every(v=>values.has(v)):[...selected].some(v=>values.has(v));
 });
}
export function matchLabel(m){
 if(m.archive)return "対局ID "+m.matchNumber+(m.partial?"（一部欠損）":"");
 const {sectionLabel,gameLabel}=matchCardPosition(m);
 const table=matchFacets(m).table[0]?.[1];
 return [sectionLabel,table,gameLabel].filter(Boolean).join(" ");
}
