// Presentation only: source numbers and match calculations stay unchanged.
export function fullWidthDigits(value){return String(value??"").replace(/[0-9]/g,d=>String.fromCharCode(d.charCodeAt(0)+0xFEE0));}
export function formatObsRound(value){return String(value??"").replace(/([東南西北])([0-9]+)(局)/g,(_,wind,num,suffix)=>wind+fullWidthDigits(num)+suffix).replace(/([0-9]+)(本場)/g,(_,num,suffix)=>fullWidthDigits(num)+suffix);}

// Fullwidth characters remain available to accessible text; the visual digit
// uses the existing Orbitron ASCII glyph in exactly one fullwidth em.
export function renderObsRound(node,value){
 if(!node)return;
 const label=String(value??"");
 const doc=node.ownerDocument||document;
 if(!doc.getElementById("obs-fullwidth-digit-style")){
  const style=doc.createElement("style");style.id="obs-fullwidth-digit-style";
  style.textContent=".obs-fw-digit{display:inline-block;position:relative;inline-size:1em;text-align:center;vertical-align:baseline;line-height:inherit}.obs-fw-original{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.obs-fw-glyph{font-family:var(--league-number,Orbitron,sans-serif);font-variant-numeric:tabular-nums;display:inline-block;line-height:inherit}";
  doc.head.append(style);
 }
 node.replaceChildren();
 for(const part of label.split(/([０-９])/)){
  if(!part)continue;
  if(!/^[０-９]$/.test(part)){node.append(doc.createTextNode(part));continue;}
  const box=doc.createElement("span"),original=doc.createElement("span"),glyph=doc.createElement("span");
  box.className="obs-fw-digit";original.className="obs-fw-original";original.textContent=part;
  glyph.className="obs-fw-glyph";glyph.setAttribute("aria-hidden","true");glyph.textContent=String.fromCharCode(part.charCodeAt(0)-0xFEE0);
  box.append(original,glyph);node.append(box);
 }
}
// SVG uses Orbitron ASCII glyphs with additional spacing, retaining the
// original fullwidth label in aria-label.
export function renderObsRoundSvg(node,value){
 const label=formatObsRound(value);node.textContent="";node.setAttribute("aria-label",label);
 for(const part of label.split(/([０-９])/)){
  if(!part)continue;
  const t=node.ownerDocument.createElementNS("http://www.w3.org/2000/svg","tspan");
  if(/^[０-９]$/.test(part)){t.textContent=String.fromCharCode(part.charCodeAt(0)-0xFEE0);t.setAttribute("font-family","Orbitron");t.setAttribute("dx","2");}
  else t.textContent=part;node.append(t);
 }
 return node;
}
