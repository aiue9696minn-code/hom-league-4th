# OBS配信設定
運営画面の「OBS配信設定」は、配信表示だけを更新します。試合・成績・対戦カードの記録には書き込みません。
- 本番: `statistics/obsDisplaySettings`
- 模擬: `statistics/rehearsal/obsDisplaySettings`
- 形式: `{ "season": 4, "stage": "regular", "updatedAt": 1234567890123 }`
- 両卓で共通のシーズン・ステージ。模擬は4期固定。本番は1〜99の整数、ステージは regular / semifinal / final。
- OBSブラウザソースは自動追従します。通常のブラウザでは `follow=1` で確認でき、`fixed=1` は固定表示、`demo=1` は追従しません。
- Firebaseのルールはリポジトリに存在しないため、この変更では本番ルールを変更していません。もし権限エラーの場合は、現在のルールの同じ位置に新規ノード2つを追加してください。既存の権限を広げず、読み取りは表示設定ノードのみ公開、書き込みは既存の運営用OBS演出（obsCues）と同じ権限判定を使ってください。
- ノードの検証例（本番）: `newData.hasChildren(['season','stage','updatedAt']) && newData.child('season').isNumber() && newData.child('season').val() >= 1 && newData.child('season').val() <= 99 && newData.child('stage').isString() && (newData.child('stage').val() == 'regular' || newData.child('stage').val() == 'semifinal' || newData.child('stage').val() == 'final') && newData.child('updatedAt').isNumber()`。模擬は season == 4 を追加。既存のスタッフ認可とルール全体の構造を確認してから適用すること。
