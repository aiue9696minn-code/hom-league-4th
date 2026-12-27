import {MELD_TILE_TYPES} from "./observed-tiles.js";
const prefixes={m:"Man",p:"Pin",s:"Sou"};
const honors=["Ton","Nan","Shaa","Pei","Haku","Hatsu","Chun"];
const base="https://aiue9696minn-code.github.io/hom-league-4th/live-system/tiles-v2/";
const names=id=>id?.[1]==="z"?"東南西北白發中"[Number(id[0])-1]:id?(id[0]==="0"?"赤五":"一二三四五六七八九"[Number(id[0])-1])+({m:"萬",p:"筒",s:"索"}[id[1]]||""):"?";
const files=id=>id[1]==="z"?honors[Number(id[0])-1]+".png":prefixes[id[1]]+(id[0]==="0"?"5-Dora":id[0])+".png";
const loaded=new Map();
let preloading;
export function preloadTiles(){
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
 const src=loaded.get(id);
 if(!src){wrap.textContent=names(id);return wrap;}
 const img=document.createElement("img");img.src=src;img.alt=names(id);img.draggable=false;wrap.append(img);return wrap;
}
