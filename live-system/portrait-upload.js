import {auth} from "./firebase-config.js";
import {getStorage,ref,uploadBytes,getDownloadURL} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";
export async function uploadPortrait(file,playerId){
 if(!auth.currentUser||!/^P\d{3,}$/.test(playerId))throw Error("ログイン・選手番号を確認してください");
 if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("JPEG・PNG・WebP（12MB以下）を選択してください");
 const bitmap=await createImageBitmap(file);
 let canvas=document.createElement("canvas");
 try{
  const scale=Math.min(1,760/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",.84));
  if(!blob||blob.type!=="image/webp"||blob.size>400000)throw Error("画像を圧縮できませんでした。小さい画像を使用してください");
  const uid=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const target=ref(getStorage(),"player-portraits/"+playerId+"/"+uid+".webp");
  try{await uploadBytes(target,blob,{contentType:"image/webp",cacheControl:"public,max-age=86400"});return await getDownloadURL(target);}
  catch(e){throw Error("画像アップロードに失敗しました。Storageの書き込み権限・利用状況を確認するか、公開画像URLを指定してください（"+(e.code||"接続エラー")+"）");}
 }finally{bitmap.close();canvas.width=canvas.height=1;}
}
