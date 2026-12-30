import {auth} from "./firebase-config.js";
import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {watchDisplaySettings,saveDisplaySettings} from "./obs-display-settings.js?v=1";
import {normalizeDisplaySettings} from "./obs-display-settings-core.js?v=1";
const $=id=>document.getElementById(id);
const rehearsal=new URLSearchParams(location.search).get("rehearsal")==="1";
const season=$("obs-display-season"),stage=$("obs-display-stage"),status=$("obs-display-status"),save=$("obs-display-save"),copy=$("obs-display-copy");
let unsubscribe=null,dirty=false,ready=false,busy=false,authEpoch=0,currentKey="";
const label=v=>({regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"})[v]||v;
const formValue=()=>normalizeDisplaySettings({season:Number(season.value),stage:stage.value},rehearsal);
const key=value=>value?value.season+"|"+value.stage:"";
function buttons(){save.disabled=!ready||busy||!formValue();copy.disabled=!ready||busy;}
function change(){dirty=true;buttons();}
season.readOnly=rehearsal;
if(rehearsal)season.value="4";
$("obs-display-scope").textContent=rehearsal?"模擬用（4th Season固定）":"本番用（A卓・B卓共通）";
season.addEventListener("input",change);stage.addEventListener("change",change);
copy.onclick=()=>{
 const s=rehearsal?4:Number($("competition-season").value),t=$("competition-stage").value;
 if(!normalizeDisplaySettings({season:s,stage:t},rehearsal)){status.textContent="現在の試合設定を取り込めません。";return}
 season.value=String(s);stage.value=t;change();status.textContent="試合設定を取り込みました。保存するとOBSへ反映します。";
};
onAuthStateChanged(auth,user=>{
 const epoch=++authEpoch;unsubscribe?.();unsubscribe=null;ready=false;busy=false;dirty=false;currentKey="";buttons();
 if(!user){status.textContent="ログイン待ち";return}
 status.textContent="配信設定を確認中…";
 unsubscribe=watchDisplaySettings((value,empty)=>{
  if(epoch!==authEpoch)return;
  ready=!!value||empty;currentKey=key(value);
  if(value&&!dirty){season.value=String(value.season);stage.value=value.stage}
  status.textContent=value?"保存済み：第"+value.season+"期 / "+label(value.stage)+(dirty?"（入力中）":""):empty?"未設定：保存するとOBSが追従します。":"保存内容が不正です。";
  buttons();
 },error=>{
  if(epoch!==authEpoch)return;
  ready=false;buttons();status.textContent="配信設定の読み込みに失敗しました。Firebaseの権限を確認してください。";
 });
});
save.onclick=async()=>{
 const value=formValue();if(!ready||busy||!value)return;
 if(!rehearsal&&!confirm("本番のOBS全体（A卓・B卓）の表示を第"+value.season+"期 / "+label(value.stage)+" に変更します。対局・成績データは変更しません。よろしいですか？"))return;
 const epoch=authEpoch;busy=true;buttons();status.textContent="保存中…";
 try{await saveDisplaySettings(value);if(epoch===authEpoch){dirty=false;currentKey=key(value);status.textContent="保存完了：第"+value.season+"期 / "+label(value.stage)+"。OBSの表示を確認してください。";}}
 catch(e){if(epoch===authEpoch)status.textContent="保存できませんでした。Firebaseの書き込み権限・通信を確認してください。";}
 finally{if(epoch===authEpoch){busy=false;buttons()}}
};
buttons();
