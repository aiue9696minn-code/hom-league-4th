// HOM.LEAGUE — two-step roster and seat assignment.
// Published cards are unordered; the seat order is kept locally until match start.
import { auth } from "./firebase-config.js";
import { loadMasterData } from "./master-sync.js?v=3";

function activeRoster(data) {
  const teams=data.teams.filter(t=>t.active!==false&&!t.deleted);
  const ids=new Set(teams.map(t=>t.id));
  const players=data.players.filter(p=>p.active!==false&&!p.deleted&&ids.has(p.teamId));
  return {teams,players};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
function playerInfo(p,t){return {id:p.id,name:p.name,teamId:t.id,teamName:t.name,teamColor:t.color||"#808080",teamLogo:t.logo||"",teamReading:t.reading||"",teamOrder:Number.isInteger(t.order)?t.order:9999};}

export function createRosterFields(container,winds,seatPanel,{getMatchId=()=>"",onUpdate=()=>{}}={}) {
  container.replaceChildren();
  const seatContent=seatPanel.querySelector(".seat-content");
  let teams=[],players=[],selected=[],published=null,seats=winds.map(()=>null),key=getMatchId();
  let fetching=false;
  const toolbar=el("div","roster-toolbar");
  const refreshButton=el("button",null,"選手マスターを更新");refreshButton.type="button";
  const editButton=el("button",null,"出場選手を変更");editButton.type="button";
  const message=el("p","roster-message");message.setAttribute("role","status");
  const count=el("p","roster-count");count.setAttribute("role","status");
  const summary=el("div","roster-summary");
  const teamGrid=el("div","roster-teams");
  toolbar.append(refreshButton,editButton,message);container.append(toolbar,count,summary,teamGrid);
  function lookup(id){const p=players.find(x=>x.id===id),t=p&&teams.find(x=>x.id===p.teamId);return p&&t?playerInfo(p,t):null;}
  function clearSeats(){seats=winds.map(()=>null);}
  function invalidate(){published=null;clearSeats();}
  function keyChanged(){
    const next=getMatchId();
    if(next===key)return false;
    key=next;selected=selected.filter(id=>!!lookup(id));invalidate();render();return true;
  }
  function locked(){return !!published&&published.matchId===getMatchId()&&published.matchId===key;}
  function render(){
    const fixed=locked();
    const valid=selected.map(lookup).filter(Boolean);
    count.textContent=fixed?"出場選手確定・公開済み（席順未公開）":"出場選手 "+valid.length+" / 4 人";
    editButton.hidden=!fixed;
    refreshButton.disabled=fetching;
    summary.replaceChildren(...valid.map(p=>{const n=el("span","roster-chip",p.name);n.style.setProperty("--roster-color",p.teamColor);return n;}));
    teamGrid.hidden=fixed;
    teamGrid.replaceChildren();
    if(!fixed){
      for(const team of teams){
        const group=el("section","roster-team");group.style.setProperty("--roster-color",/^#[0-9a-f]{6}$/i.test(team.color||"")?team.color:"#808080");
        const heading=el("h3",null,team.name);
        const list=el("div","roster-team-players");
        for(const p of players.filter(p=>p.teamId===team.id)){
          const b=el("button","roster-pick",p.name);b.type="button";const chosen=selected.includes(p.id);
          b.classList.toggle("selected",chosen);b.setAttribute("aria-pressed",String(chosen));
          b.disabled=fetching||(!chosen&&selected.length>=4);
          b.onclick=()=>{keyChanged();if(locked()||fetching)return;if(selected.includes(p.id))selected=selected.filter(x=>x!==p.id);else if(selected.length<4)selected=[...selected,p.id];render();};
          list.append(b);
        }
        if(list.childElementCount){group.append(heading,list);teamGrid.append(group);}
      }
    }
    seatPanel.hidden=!fixed;
    seatContent.replaceChildren();
    if(fixed){
      const next=seats.findIndex(x=>x===null);
      const note=el("p","roster-message",next<0?"4人全員の席順が確定しました。試合開始を押してください。":winds[next]+"家に座る選手を選択してください。");
      note.setAttribute("role","status");
      const slots=el("div","seat-slots");
      seats.forEach((id,i)=>{
        const p=lookup(id);const b=el("button","seat-slot");b.type="button";
        b.append(el("strong",null,winds[i]+"家"),el("span",null,p?.name||"未設定"));
        b.classList.toggle("selected",id!==null);b.classList.toggle("next-seat",next===i);
        b.disabled=id===null;b.title=id!==null?"割り当てを解除":"未設定";
        b.onclick=()=>{if(!locked())return;seats[i]=null;render();};slots.append(b);
      });
      const options=el("div","seat-options");
      valid.forEach(p=>{
        const b=el("button","roster-pick",p.name);b.type="button";b.style.setProperty("--roster-color",p.teamColor);b.disabled=seats.includes(p.id)||next<0;
        b.onclick=()=>{if(!locked()||seats.includes(p.id))return;const free=seats.findIndex(x=>x===null);if(free>=0){seats[free]=p.id;render();}};options.append(b);
      });
      const reset=el("button","seat-reset","席順をリセット");reset.type="button";reset.disabled=seats.every(x=>x===null);reset.onclick=()=>{clearSeats();render();};
      seatContent.append(note,slots,options,reset);
    }
    const canStart=fixed&&seats.every(Boolean)&&new Set(seats).size===4;
    onUpdate({selected:valid.length,published:fixed,canStart,fetching});
  }
  async function refresh(){
    const uid=auth.currentUser?.uid;
    if(!uid){message.textContent="ログインしてください";return false;}
    if(fetching)return false;
    fetching=true;message.textContent="マスターを取得中…";render();
    try{
      const data=await loadMasterData();
      if(auth.currentUser?.uid!==uid||!container.contains(toolbar))return false;
      ({teams,players}=activeRoster(data));
      const remaining=selected.filter(id=>!!lookup(id));
      if(remaining.length!==selected.length){selected=remaining;invalidate();}
      message.textContent=teams.length+"チーム・"+players.length+"選手";
      return true;
    }catch(e){message.textContent="取得失敗："+e.message;return false;}
    finally{fetching=false;if(container.contains(toolbar))render();}
  }
  refreshButton.onclick=refresh;
  editButton.onclick=()=>{invalidate();message.textContent="公開済みカードは再確定するまでそのまま表示されます。変更後に再度公開確定してください。";render();};
  async function readPlayers({seatOrder=false,matchId=getMatchId()}={}){
    const uid=auth.currentUser?.uid;
    if(!uid)throw Error("ログインしてください");
    keyChanged();if(matchId!==key)throw Error("試合設定が変更されました。現在の試合設定を確認してください");
    if(selected.length!==4||new Set(selected).size!==4)throw Error("出場選手を4人選択してください");
    if(seatOrder&&(!locked()||seats.some(x=>!x)||new Set(seats).size!==4))throw Error("出場選手を公開確定し、東南西北の席順を設定してください");
    const list=(seatOrder?seats:selected).slice();
    const original=new Map(list.map(id=>[id,lookup(id)?.teamId]));
    const data=activeRoster(await loadMasterData());
    if(auth.currentUser?.uid!==uid||!container.contains(toolbar)||getMatchId()!==matchId)throw Error("ログインまたは試合設定が変更されました");
    return list.map(id=>{const p=data.players.find(x=>x.id===id),t=p&&data.teams.find(x=>x.id===p.teamId);if(!p||!t||p.teamId!==original.get(id))throw Error("選手マスターが変更されました。更新してください");return playerInfo(p,t);});
  }
  function confirmPublished(record){
    if(record.matchId!==key||record.matchId!==getMatchId()||record.players.length!==4||
       new Set(record.players.map(p=>p.id)).size!==4||record.players.some(p=>!selected.includes(p.id)||lookup(p.id)?.teamId!==p.teamId))throw Error("登録された対戦カードが現在の選択と一致しません");
    published=record;clearSeats();render();
  }
  async function applySelections(record){
    const id=record?.matchId;
    if(!id||id!==getMatchId()||!Array.isArray(record.players)||record.players.length!==4||new Set(record.players.map(p=>p?.id)).size!==4)throw Error("登録済みカードの選手情報が不正です");
    if(!await refresh())throw Error("選手マスターを取得できませんでした");
    if(id!==getMatchId())throw Error("試合設定が変更されました");
    if(!record.players.every(p=>lookup(p.id)?.teamId===p.teamId))throw Error("登録済みカードの選手が現在のマスターと一致しません");
    key=id;selected=record.players.map(p=>p.id);confirmPublished(record);
  }
  render();
  if(auth.currentUser)void refresh();else message.textContent="ログイン待機中";
  return {readPlayers,applySelections,confirmPublished,resetPublication(){invalidate();render();},keyChanged};
}
