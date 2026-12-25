// Display-only labels and ordering for public pre-match cards.
const REGISTERED_3=["ツキMAKURI","ストラスギア","絆","Resurge","Mavericks","The Unstoppables","Undefeated Victors","ブライト・イグニッション"];
const READINGS={"ツキMAKURI":"つきまくり","ストラスギア":"すとらすぎあ","絆":"きずな","Resurge":"りさーじ","Mavericks":"まーべりっくす","The Unstoppables":"じあんすとっぱぶるず","Undefeated Victors":"あんでぃふぃーてっどびくたーず","ブライト・イグニッション":"ぶらいといぐにっしょん"};
const ja=new Intl.Collator("ja",{numeric:true,sensitivity:"base"});
const name=p=>String(p.teamName||"");
const reading=p=>String(p.teamReading||READINGS[name(p)]||name(p)).normalize("NFKC");
const oldOrder=p=>{const ix=REGISTERED_3.indexOf(name(p));return ix>=0?ix+1:Number.isFinite(p.teamOrder)?p.teamOrder:9999};
export function sortPublicPlayers(players,season){
 return [...players].sort((a,b)=>(season===3?oldOrder(a)-oldOrder(b):ja.compare(reading(a),reading(b)))||ja.compare(name(a),name(b))||ja.compare(String(a.name),String(b.name))||String(a.id).localeCompare(String(b.id)));
}
export function matchCardPosition(m){
 const n=Number(m.matchNumber),legacy=m.season===3&&m.stage==="regular";
 const section=Number.isInteger(m.section)&&m.section>0?m.section:Math.ceil(n/(legacy?4:2));
 const game=Number.isInteger(m.gameInSection)&&[1,2].includes(m.gameInSection)?m.gameInSection:legacy&&n<=96?Math.floor(((n-1)%4)/2)+1:(n-1)%2+1;
 return {section,game,sectionLabel:"第"+section+"節",gameLabel:"第"+game+"試合"};
}

export function matchNumberFor({season,stage,section,game,table}){
 section=Number(section);game=Number(game);
 if(!Number.isInteger(section)||section<1||![1,2].includes(game))throw new Error("節・試合番号を確認してください");
 if(Number(season)===3&&stage==="regular")return (section-1)*4+(section<=24?(game-1)*2+(table==="B"?2:1):(table==="B"?2:0)+game);
 return (section-1)*2+game;
}

// OBS uses the requested broadcast lineup order, independent of seat assignment.
export function sortObsPlayers(players){
 const broadcastOrder=p=>{const ix=REGISTERED_3.indexOf(name(p));return ix>=0?ix:REGISTERED_3.length+(Number.isFinite(p.teamOrder)?Math.max(0,p.teamOrder):9999)};
 return [...players].sort((a,b)=>broadcastOrder(a)-broadcastOrder(b)||ja.compare(reading(a),reading(b))||ja.compare(String(a.name),String(b.name))||String(a.id).localeCompare(String(b.id)));
}
