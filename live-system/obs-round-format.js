// Presentation only: source numbers and match calculations stay unchanged.
export function fullWidthDigits(value){return String(value??"").replace(/[0-9]/g,d=>String.fromCharCode(d.charCodeAt(0)+0xFEE0));}
export function formatObsRound(value){return String(value??"").replace(/([東南西北])([0-9]+)(局)/g,(_,wind,num,suffix)=>wind+fullWidthDigits(num)+suffix).replace(/([0-9]+)(本場)/g,(_,num,suffix)=>fullWidthDigits(num)+suffix);}
