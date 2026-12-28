// Rehearsal-only visual timing, independent of AI recognition.
export const RESULT_TIMING=Object.freeze({hide:950,gain:950,loss:2950,count:4950,countEnd:5950,yaku:6350,restore:13950,end:14950,drawRestore:6350,drawEnd:7350});
export function resultFrame(kind,elapsed){
 const t=RESULT_TIMING,isWin=kind==="win",end=isWin?t.end:t.drawEnd;
 const linear=Math.min(1,Math.max(0,(elapsed-t.count)/(t.countEnd-t.count)));
 return {done:elapsed>=end,waitHidden:elapsed>=0&&elapsed<(isWin?t.restore:t.drawRestore),gains:elapsed>=t.gain,losses:elapsed>=t.loss,progress:linear*linear*(3-2*linear),
  showWin:isWin&&elapsed>=t.yaku&&elapsed<t.restore,restore:elapsed>=(isWin?t.restore:t.drawRestore)};
}

// Static phases only wake at their next visual boundary; 30 Hz for the
// single second of score animation, independent of the OBS render FPS.
export function resultDelay(kind,elapsed){
 const t=RESULT_TIMING,bounds=[0,t.gain,t.loss,t.count,t.countEnd,...(kind==="win"?[t.yaku,t.restore,t.end]:[t.drawRestore,t.drawEnd])];
 if(elapsed>=t.count&&elapsed<t.countEnd)return Math.max(1,Math.min(33,t.countEnd-elapsed));
 return Math.max(1,(bounds.find(x=>x>elapsed)??elapsed+1000)-elapsed);
}
