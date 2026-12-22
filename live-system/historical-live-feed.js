// Shared realtime subscriptions for history ranking and player profile.
import {startPublicFeed,readRegularLive} from "./public-stats-feed.js";
import {updateHistoricalSources,setHistoricalLiveStatus} from "./historical-stats-engine.js";
export function watchHistoricalUpdates(render){
  let official="公式成績を接続中…",legacy="3期REGULARを更新中…",busy=false;
  const paint=()=>{setHistoricalLiveStatus(official+" ／ "+legacy);render();};
  const feed=startPublicFeed({keys:["results"],
    onData(key,records,live){
      updateHistoricalSources({records});
      official=live?"公式試合確定時にリアルタイム反映":"公式成績を定期更新中";
      paint();
    },
    onError(){official="公式成績の接続に失敗（表示済みデータを維持）";paint();}
  });
  async function refresh(){
    if(busy)return;busy=true;
    try{const regular=await readRegularLive();if(regular.fullStats){
      updateHistoricalSources({regular});legacy=regular.regularMeta?.partialHandData?"3期REGULAR 112試合・一部局データ未確認":"3期REGULAR 全112試合";
    }else legacy="3期詳細成績は第27節まで（公開データ未確認）";}
    catch{legacy="3期REGULARの取得に失敗（表示済みデータを維持）";}
    finally{busy=false;paint();}
  }
  refresh();const timer=setInterval(()=>{if(!document.hidden)refresh();},60000);
  return ()=>{clearInterval(timer);feed.stop();};
}
