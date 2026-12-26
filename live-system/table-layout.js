// Keep pinned columns adjacent even when fonts, headers or viewport change.
const pinnedObservers=new WeakMap();
export function syncPinnedRank(container,table){
  pinnedObservers.get(container)?.disconnect();
  const cell=table?.tHead?.rows[0]?.cells[0];
  if(!cell)return;
  const update=()=>{
    const width=cell.getBoundingClientRect().width;
    if(width>0)table.style.setProperty("--pinned-rank-width",width+"px");
  };
  update();
  if(typeof ResizeObserver!=="undefined"){
    const observer=new ResizeObserver(update);
    observer.observe(cell);
    pinnedObservers.set(container,observer);
  }
}
