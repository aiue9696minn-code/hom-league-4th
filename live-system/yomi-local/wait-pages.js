// Independent paging per spectator card. Counts do not reset the timer.
export const PAGE_SIZE=5,PAGE_MS=3000;
export function setWaitPage(previous,waits,now){
 const ids=waits.map(w=>w.id),key=JSON.stringify(ids);
 if(previous&&previous.key===key)return previous;
 return {key,ids,page:0,due:now+PAGE_MS};
}
export function advanceWaitPage(state,now){
 if(!state||state.ids.length<=PAGE_SIZE||now<state.due)return state;
 return {...state,page:(state.page+1)%Math.ceil(state.ids.length/PAGE_SIZE),due:now+PAGE_MS};
}
export function visibleWaitIds(state){
 return state?.ids.slice(state.page*PAGE_SIZE,(state.page+1)*PAGE_SIZE)??[];
}
