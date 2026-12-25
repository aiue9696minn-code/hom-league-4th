// HOM.LEAGUE - Shared stage standings v1.0
// All league points are integer tenths until display time.

export const SEASON3_TEAMS = Object.freeze({
  "ツキMAKURI": {color:"#AD00FF", logo:"tsukimakuri"},
  "ストラスギア": {color:"#0038FF", logo:"strasgear"},
  "絆": {color:"#007E66", logo:"kizuna"},
  "Resurge": {color:"#FFC519", logo:"resurge"},
  "Mavericks": {color:"#D9D9D9", logo:"mavericks"},
  "The Unstoppables": {color:"#FF3131", logo:"unstoppables"},
  "Undefeated Victors": {color:"#8497FE", logo:"undefeated-victors"},
  "ブライト・イグニッション": {color:"#FF741F", logo:"bright-ignition"}
});

export const SEASON3_REGULAR_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vR5zf2HvJGhj2EXRquM5qMdypZpoALCTsZsOpg4O_mU-DbYUIvJWMlrksOVAcK7UwaO0AZxBS-SRLob/pub?gid=1001379806&single=true&output=csv";

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i+1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cell); cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell]); row = []; cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (quoted) throw new Error("レギュラーデータの形式が不正です");
  if (row.length || cell) rows.push([...row, cell]);
  return rows;
}

export function readSeason3Regular(text) {
  const [header, ...rows] = parseCSV(text);
  const col = name => header?.findIndex(v =>
    v.replace(/^\uFEFF/, "").trim() === name
  ) ?? -1;
  const [game, team, pt, player] =
    ["試合番号","チーム","リーグポイント","選手"].map(col);
  if ([game,team,pt,player].includes(-1)) {
    throw new Error("レギュラーデータの列が見つかりません");
  }

  const totals = new Map(Object.keys(SEASON3_TEAMS).map(t => [t,0]));
  const matches = new Map(), people = new Map();
  for (const r of rows) {
    const n = Number(r[game]), t = r[team]?.trim(), p = r[player]?.trim();
    const raw = r[pt]?.trim().replaceAll(",", "");
    const points = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 112 ||
        !totals.has(t) || !p || !raw || !Number.isFinite(points)) continue;
    if (!matches.has(n)) matches.set(n, new Map());
    const g = matches.get(n);
    if (g.has(t)) throw new Error("レギュラー試合記録が重複しています");
    const units = Math.round(points * 10);
    g.set(t, {name:p,team:t,points10:units});
  }

  if (matches.size !== 112 || [...matches.values()].some(g => g.size !== 4)) {
    throw new Error("レギュラー112試合の確定結果を確認できません");
  }
  for (const g of matches.values()) {
    for (const x of g.values()) {
      totals.set(x.team, totals.get(x.team) + x.points10);
      const key = x.team + "\u0000" + x.name;
      if (!people.has(key)) people.set(key, {...x, points10:0, games:0});
      const p = people.get(key);
      p.points10 += x.points10; p.games++;
    }
  }
  const order = [...totals].sort((a,b) => b[1]-a[1]);
  // Preserve only validated match-by-match point deltas for the public trend chart.
  const teamMatches=[...matches.entries()].sort(([a],[b])=>a-b).map(([matchNumber,entries])=>({
    matchNumber,teams:[...entries].map(([teamId,p])=>({teamId,points10:p.points10}))
  }));
  return {order, people:[...people.values()], matches:matches.size, teamMatches};
}

export function finalCarry(regular) {
  if (!regular?.order || regular.order.length < 5 ||
      regular.order[3][1] === regular.order[4][1]) {
    throw new Error("FINAL進出チームの確定結果を確認してください");
  }
  return new Map(regular.order.slice(0,4).map(([t,p]) => [
    t, Math.ceil(p/2)
  ]));
}

const SUM_FIELDS = [
  "rounds","wins","deals","riichiCount","openRounds","winPointsRecorded",
  "dealPoints","riichiWins","openWins","damatenWins"
];

function total(a,b) {
  return Number.isFinite(a) && Number.isFinite(b) ? a+b : null;
}

function ranks(rows, equal, active = true) {
  let place = 0;
  return rows.map((r,i) => {
    if (i===0 || !equal(r,rows[i-1])) place=i+1;
    return {...r, rank:active ? place : null};
  });
}

export function aggregateStage({season,stage,records=[],schedule=[],carry=null,teamRoster=[]}) {
  const teams = new Map(), players = new Map(), games = [];
  const final3 = season===3 && stage==="final";
  const teamKey = p => final3 ? p.teamName : p.teamId;
  const ensureTeam = p => {
    const key = teamKey(p);
    if (!key) return null;
    if (carry && !carry.has(p.teamName)) return null;
    if (!teams.has(key)) {
      teams.set(key,{id:key,name:p.teamName,teamColor:p.teamColor||"",
        teamLogo:p.teamLogo||"",points10:0,carry10:carry?.get(p.teamName)??0,games:0});
    }
    const t=teams.get(key);
    if (p.teamColor) t.teamColor=p.teamColor;
    if (p.teamLogo) t.teamLogo=p.teamLogo;
    return t;
  };
  if (carry) for (const [name,points10] of carry) ensureTeam({teamName:name,teamId:name});
  if(season>=4&&stage==="regular"&&Array.isArray(teamRoster))for(const t of teamRoster)if(t?.teamId&&t?.teamName)ensureTeam(t);
  for (const card of schedule) {
    if (card?.season===season && card.stage===stage && card.official===true &&
        Array.isArray(card.players)) card.players.forEach(ensureTeam);
  }
  const seen=new Set();
  for (const m of records) {
    if (m?.season!==season || m.stage!==stage || m.official!==true) continue;
    if (!m.matchId || seen.has(m.matchId) || !Array.isArray(m.players) ||
        m.players.length!==4 || new Set(m.players.map(p=>p?.id)).size!==4 ||
        m.players.some(p=>!p?.id||!p.name||!p.teamId||!p.teamName||
          !Number.isSafeInteger(p.points10)||!Number.isInteger(p.score)||
          !Number.isInteger(p.rank)||p.rank<1||p.rank>4) ||
        (final3 && (new Set(m.players.map(p=>p.teamName)).size!==4 ||
          (carry && m.players.some(p=>!carry.has(p.teamName)))))) {
      throw new Error("試合結果の形式が不正です：" + (m.matchId||"不明"));
    }
    seen.add(m.matchId); games.push(m);
    const appeared=new Set();
    for (const x of m.players) {
      const t=ensureTeam(x);
      if (!t) throw new Error("進出チームと一致しない試合があります");
      t.points10+=x.points10;
      if (!appeared.has(t.id)) {t.games++; appeared.add(t.id);}
      if (!players.has(x.id)) {
        players.set(x.id,{id:x.id,name:x.name,team:x.teamName,teamId:x.teamId,
          games:0,points10:0,rankCounts:[0,0,0,0],highestScore:null,
          ...Object.fromEntries(SUM_FIELDS.map(k=>[k,0]))});
      }
      const p=players.get(x.id);
      if (p.teamId!==x.teamId) throw new Error("選手の所属チームが試合間で不一致です");
      p.games++; p.points10+=x.points10; p.rankCounts[x.rank-1]++;
      p.highestScore=p.highestScore===null?x.score:Math.max(p.highestScore,x.score);
      for (const k of SUM_FIELDS) p[k]=total(p[k],x[k]);
    }
  }
  const teamRows=[...teams.values()].map(t=>({...t,total10:t.points10+t.carry10}))
    .sort((a,b)=>b.total10-a.total10||a.name.localeCompare(b.name,"ja"));
  const playerRows=[...players.values()].map(p=>({...p,
    fourthAvoidance:(p.games-p.rankCounts[3])/p.games,
    averageRank:p.rankCounts.reduce((n,count,i)=>n+count*(i+1),0)/p.games,
    winRate:p.rounds>0&&p.wins!==null?p.wins/p.rounds:null,
    dealRate:p.rounds>0&&p.deals!==null?p.deals/p.rounds:null,
    riichiRate:p.rounds>0&&p.riichiCount!==null?p.riichiCount/p.rounds:null,
    averageWinPoints:p.wins>0&&p.winPointsRecorded!==null?p.winPointsRecorded/p.wins:null,
    averageDealPoints:p.deals>0&&p.dealPoints!==null?p.dealPoints/p.deals:null
  })).sort((a,b)=>b.points10-a.points10||a.games-b.games||
    b.rankCounts[0]-a.rankCounts[0]||a.name.localeCompare(b.name,"ja"));
  return {
    teams:ranks(teamRows,(a,b)=>a.total10===b.total10,!!carry||games.length>0),
    players:ranks(playerRows,(a,b)=>a.points10===b.points10&&
      a.games===b.games&&a.rankCounts[0]===b.rankCounts[0]),
    games:games.sort((a,b)=>a.matchNumber-b.matchNumber)
  };
}

export function regularStageRows(regular) {
  const teams=regular.order.map(([name,total10])=>({
    id:name,name,total10,points10:total10,carry10:0,games:null
  }));
  const people=(regular.fullStats?Object.values(regular.fullStats).map(p=>({
    ...p,
    fourthAvoidance:p.games>0&&p.rankCounts?(p.games-p.rankCounts[3])/p.games:null,
    averageRank:p.games>0&&p.rankCounts?p.rankCounts.reduce((n,c,i)=>n+c*(i+1),0)/p.games:null,
    winRate:p.rounds>0&&Number.isFinite(p.wins)?p.wins/p.rounds:null,
    dealRate:p.rounds>0&&Number.isFinite(p.deals)?p.deals/p.rounds:null,
    riichiRate:p.rounds>0&&Number.isFinite(p.riichiCount)?p.riichiCount/p.rounds:null,
    averageWinPoints:p.wins>0&&Number.isFinite(p.winPointsRecorded)?p.winPointsRecorded/p.wins:null,
    averageDealPoints:p.deals>0&&Number.isFinite(p.dealPoints)?p.dealPoints/p.deals:null
  })):regular.people).slice().sort((a,b)=>b.points10-a.points10||
    a.games-b.games||a.name.localeCompare(b.name,"ja"));
  return {
    teams:ranks(teams,(a,b)=>a.total10===b.total10),
    players:ranks(people,(a,b)=>a.points10===b.points10&&a.games===b.games),
    games:null
  };
}
