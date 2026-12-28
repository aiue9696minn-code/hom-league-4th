// Rehearsal-only visual timing, independent of AI recognition.
export const RESULT_TIMING=Object.freeze({hide:950,gain:950,loss:3450,count:6200,countEnd:9400,yaku:10500,restore:18100,end:19100,drawRestore:9800,drawEnd:10800});
export function resultFrame(kind,elapsed){
 const t=RESULT_TIMING,isWin=kind==="win",end=isWin?t.end:t.drawEnd;
 const linear=Math.min(1,Math.max(0,(elapsed-t.count)/(t.countEnd-t.count)));
 return {done:elapsed>=end,waitHidden:elapsed>=0&&elapsed<(isWin?t.restore:t.drawRestore),gains:elapsed>=t.gain,losses:elapsed>=t.loss,progress:linear,
  showWin:isWin&&elapsed>=t.yaku&&elapsed<t.restore,restore:elapsed>=(isWin?t.restore:t.drawRestore)};
}
