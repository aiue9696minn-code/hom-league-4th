import {MELD_TILE_TYPES} from "./observed-tiles.js";
const prefixes={m:"Man",p:"Pin",s:"Sou"};
const honors=["Ton","Nan","Shaa","Pei","Haku","Hatsu","Chun"];
const base="https://aiue9696minn-code.github.io/hom-league-4th/live-system/tiles-v2/";
const names=id=>id?.[1]==="z"?"東南西北白發中"[Number(id[0])-1]:id?(id[0]==="0"?"赤五":"一二三四五六七八九"[Number(id[0])-1])+({m:"萬",p:"筒",s:"索"}[id[1]]||""):"?";
const files=id=>id[1]==="z"?honors[Number(id[0])-1]+".png":prefixes[id[1]]+(id[0]==="0"?"5-Dora":id[0])+".png";
const classic=new URLSearchParams(location.search).get("tileart")==="classic";
const loaded=new Map();
let preloading;
export function preloadTiles(){
 if(!classic)return Promise.resolve();
 if(!preloading)preloading=Promise.allSettled(MELD_TILE_TYPES.map(async id=>{
  const response=await fetch(base+files(id),{referrerPolicy:"no-referrer",credentials:"omit"});
  if(!response.ok)throw Error("牌画像");
  const blob=await response.blob();
  if(blob.type!=="image/png")throw Error("牌画像");
  loaded.set(id,URL.createObjectURL(blob));
 }));
 return preloading;
}
export function art(id,back=false){
 const wrap=document.createElement("span");wrap.className="tile"+(back?" face-down":"");
 if(back){wrap.setAttribute("aria-label","暗槓の裏面");return wrap;}
 const src=classic?loaded.get(id):vectorTileURL(id);
 if(!src){wrap.textContent=names(id);return wrap;}
 const img=document.createElement("img");img.src=src;img.alt=names(id);img.draggable=false;wrap.append(img);return wrap;
}

// Original, high-contrast traditional tile faces. SVG stays sharp at any
// display scale; no image upscaling, fonts downloaded or extra inference.
const kanji="一二三四五六七八九",honorGlyphs="東南西北白發中";
const dark="#182832",green="#14643f",red="#b62029",blue="#204c83";
const patterns={
 1:[[48,58]],2:[[48,32],[48,84]],3:[[26,31],[48,58],[70,85]],
 4:[[29,32],[67,32],[29,84],[67,84]],
 5:[[29,30],[67,30],[48,58],[29,86],[67,86]],
 6:[[29,23],[67,23],[29,58],[67,58],[29,93],[67,93]],
 7:[[21,19],[48,31],[75,43],[29,66],[67,66],[29,96],[67,96]],
 8:[[29,20],[67,20],[29,45],[67,45],[29,70],[67,70],[29,95],[67,95]],
 9:[[23,25],[48,25],[73,25],[23,58],[48,58],[73,58],[23,91],[48,91],[73,91]]
};
const text=(t,y,size,color)=>`<text x="48" y="${y}" text-anchor="middle" font-family="Yu Gothic,Meiryo,MS Gothic,Noto Sans CJK JP,sans-serif" font-size="${size}" font-weight="bold" fill="${color}" stroke="${color}" stroke-width=".5" paint-order="stroke">${t}</text>`;
const ring=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r*.62}" fill="#fffdf4"/><circle cx="${x}" cy="${y}" r="${r*.34}" fill="${c}"/>`;
const bamboo=(x,y,c,h)=>`<g stroke="${c}" stroke-width="5.3" stroke-linecap="round"><path d="M${x-3} ${y-h}v${h*2}m6 ${-h*2}v${h*2}"/><path d="M${x-6} ${y-h*.28}h12M${x-6} ${y+h*.28}h12" stroke-width="3"/></g>`;
// Simple original bird motif for 一索, with a red crest and green plumage.
const bird='<g stroke="#184f36" stroke-width="3" stroke-linejoin="round"><path d="M43 80C20 74 16 52 24 37L39 51 49 37 56 61 75 75 63 96 45 89Z" fill="#23834d"/><path d="M45 83 30 109 53 99 72 109 65 91" fill="#1b6541"/><path d="M46 55q-6-26 10-33 15-5 18 11l-3 13-16 18" fill="#f2e0ad"/><path d="M69 31l14 6-13 6" fill="#b62029"/><circle cx="64" cy="32" r="2" fill="#182832"/><path d="M49 21l5-9 6 9 8-6 3 11" fill="#b62029" stroke="#b62029"/></g>';
const cache=new Map();
export function vectorTileURL(id){
 if(cache.has(id))return cache.get(id);
 if(!/^(?:[0-9][mps]|[1-7]z)$/.test(id))return null;
 const suit=id[1],aka=id[0]==="0",n=aka?5:Number(id[0]);let face="";
 if(suit==="m")face=text(kanji[n-1],53,48,aka?red:dark)+text("萬",105,48,red);
 if(suit==="z"){
  face=n===5?'<rect x="16" y="18" width="64" height="82" rx="5" fill="none" stroke="#204c83" stroke-width="5"/>':text(honorGlyphs[n-1],81,64,n===6?green:n===7?red:dark);
 }
 if(suit==="p"){
  const r=n===1?33:n===2?18:n<=5?13:n<=7?11:n===8?9.7:10;
  face=patterns[n].map(([x,y],i)=>ring(x,y,r,aka||n===5&&i===2||n===9&&i>=6||n===7&&i>=3?red:n===1||n===2&&i===0||n===3&&i===0||n===6&&i<2||n===9&&i<3?blue:green)).join("");
 }
 if(suit==="s"){
  face=n===1?bird:(n===7?[[48,18],[29,44],[67,44],[29,70],[67,70],[29,96],[67,96]]:patterns[n]).map(([x,y],i)=>bamboo(x,y,aka||n===5&&i===2||n===7&&i===0||n===9&&i>=3&&i<6?red:green,n<=5?15:n===6?12:8.5)).join("");
 }
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="128" viewBox="0 0 96 128"><rect x="1" y="1" width="94" height="126" rx="7" fill="#a77c42"/><rect x="1.5" y="1.5" width="93" height="115" rx="6" fill="#fffdf4" stroke="#c6b99d" stroke-width="2"/>${face}</svg>`;
 const url="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);cache.set(id,url);return url;
}
