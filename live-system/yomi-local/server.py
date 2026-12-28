"""Local-only HOM.LEAGUE spectator recognition service. No images are stored."""
import os
# Small repeated CNN batches are usually faster with one BLAS worker;
# do not let an inherited thread setting oversubscribe OBS's CPU.
for variable in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","BLIS_NUM_THREADS"):
    os.environ[variable]="1"
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from collections import OrderedDict
from PIL import Image
import json, threading, time, webbrowser, argparse, hashlib, copy, re, uuid
from urllib.parse import urlsplit, parse_qs
import recognition
import samples
import yomi

HERE=Path(__file__).resolve().parent
MAX_UPLOAD=12*1024*1024
MAX_RAW_SIDE=2048
MAX_RAW_UPLOAD=MAX_RAW_SIDE*MAX_RAW_SIDE*4
LOCK=threading.Lock()
LAST_DIGEST=None
LAST_CONTENT=None
LAST_GEOMETRY=None
LAST_PARTIAL=False
LAST_RESULT=None
LAST_CROPS=[]
REPLAY_CACHE=OrderedDict()
REPLAY_CACHE_LIMIT=12
SAMPLE_PATH=HERE/"tile-samples.json"
SAMPLE_BANK=None
MOCK_LOCK=threading.Lock()
REHEARSAL_LOCK=threading.Lock()
REHEARSAL_CHANGED=threading.Condition(REHEARSAL_LOCK)
REHEARSAL_STATES={}
REHEARSAL_OWNERS={}
REHEARSAL_REVISION={"A":0,"B":0}
SERVER_INSTANCE=uuid.uuid4().hex
MOCK_STATES={}
MOCK_SESSIONS={}
ASSETS={"/":("index.html","text/html; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8"),"/analysis.js":("analysis.js","text/javascript; charset=utf-8"),"/observed-tiles.js":("observed-tiles.js","text/javascript; charset=utf-8"),"/observer-data.js":("observer-data.js","text/javascript; charset=utf-8"),"/kansen-data.js":("kansen-data.js","text/javascript; charset=utf-8")}
ASSETS.update({"/obs-mock":("obs-mock.html","text/html; charset=utf-8"),"/obs-mock.js":("obs-mock.js","text/javascript; charset=utf-8")})
ASSETS.update({"/obs-rehearsal":("obs-rehearsal.html","text/html; charset=utf-8"),"/obs-rehearsal.js":("obs-rehearsal.js","text/javascript; charset=utf-8"),"/rehearsal.js":("rehearsal.js","text/javascript; charset=utf-8"),"/tile-art.js":("tile-art.js","text/javascript; charset=utf-8"),"/wait-pages.js":("wait-pages.js","text/javascript; charset=utf-8")})
ASSETS["/yaku-display.js"]=("yaku-display.js","text/javascript; charset=utf-8")
ASSETS["/yaku-data.js"]=("yaku-data.js","text/javascript; charset=utf-8")
ASSETS["/replay-furiten.js"]=("replay-furiten.js","text/javascript; charset=utf-8")
ASSETS["/replay-yaku.js"]=("replay-yaku.js","text/javascript; charset=utf-8")
ASSETS["/presentation-timing.js"]=("presentation-timing.js","text/javascript; charset=utf-8")
ASSETS["/league-logo.png"]=("league-logo.png","image/png")
ASSETS.update({"/match-conditions.js":("match-conditions.js","text/javascript; charset=utf-8"),"/mahjong-engine.js":("mahjong-engine.js","text/javascript; charset=utf-8"),"/conditions-panel.js":("conditions-panel.js","text/javascript; charset=utf-8")})
ASSETS["/rehearsal-metadata.js"]=("rehearsal-metadata.js","text/javascript; charset=utf-8")
TILE_RE=re.compile(r"(?:[0-9][mps]|[1-7]z)")
SESSION_RE=re.compile(r"[0-9a-f-]{36}")
def rehearsal_key(params):
    table=params.get("table",[""])[0]
    session=params.get("session",[""])[0]
    return (table,session) if table in ("A","B") and SESSION_RE.fullmatch(session) else None
def valid_event(e, match):
    if e is None:return True
    if not isinstance(e,dict) or e.get("match")!=match or e.get("kind") not in ("win","draw") or not isinstance(e.get("key"),str) or len(e["key"])>80:return False
    if type(e.get("at")) not in (int,float) or not 0<e["at"]<1e15:return False
    rows=e.get("rows")
    if not isinstance(rows,list) or len(rows)!=4:return False
    if any(not isinstance(r,dict) or not isinstance(r.get("id"),str) or len(r["id"])>120 or any(type(r.get(k)) is not int or abs(r[k])>200000 for k in ("from","to")) for r in rows):return False
    if len(set(r["id"] for r in rows))!=4:return False
    if any(r.get("seat") is not None and r.get("seat") not in ("東","南","西","北") for r in rows):return False
    if e["kind"]=="draw":return True
    if e.get("winner") not in [r["id"] for r in rows]:return False
    if any(not isinstance(e.get(k),str) or len(e[k])>160 for k in ("round","name","team","payment","value")):return False
    if not isinstance(e.get("color"),str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",e["color"]):return False
    if any(type(e.get(k)) is not int or not 0<=e[k]<=200000 for k in ("base","total")):return False
    y=e.get("yaku")
    return isinstance(y,list) and len(y)<=24 and all(isinstance(t,str) and len(t)<=80 for t in y)
def valid_snapshot(data):
    if data is None:return True
    if not isinstance(data,dict) or type(data.get("countsReady")) is not bool or type(data.get("countsHeld")) is not bool or type(data.get("epoch")) is not int or type(data.get("doraHeld")) is not bool:return False
    metadata=data.get("metadata")
    if metadata is not None:
        if not isinstance(metadata,dict) or not isinstance(metadata.get("round"),str) or not re.fullmatch(r"(?:[東南][1-4]局|試合終了)",metadata["round"]):return False
        if any(type(metadata.get(k)) is not int or not 0<=metadata[k]<=999 for k in ("honba","sticks")):return False
        if "key" in metadata and (not isinstance(metadata["key"],str) or len(metadata["key"])>500):return False
        if not valid_event(metadata.get("event"),metadata.get("key")):return False
    if type(data.get("metadataPending",False)) is not bool:return False
    def tile(t):return isinstance(t,str) and TILE_RE.fullmatch(t) is not None
    dora=data.get("dora");players=data.get("players")
    if not isinstance(dora,list) or len(dora)>5 or not all(map(tile,dora)):return False
    if not isinstance(players,list) or len(players)!=4:return False
    for p in players:
        if not isinstance(p,dict) or p.get("state") not in ("ready","drawn","hold") or type(p.get("held")) is not bool:return False
        if not isinstance(p.get("name"),str) or len(p["name"])>80 or not isinstance(p.get("team",""),str) or len(p.get("team",""))>80:return False
        if p.get("id") is not None and (not isinstance(p["id"],str) or len(p["id"])>120):return False
        if p.get("teamColor") is not None and (not isinstance(p["teamColor"],str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",p["teamColor"])):return False
        if any(type(p.get(k,False)) is not bool for k in ("riichi","open","missedRiichi")):return False
        if any(p.get(k,"unknown") not in ("yes","no","unknown") for k in ("furiten","yakuStatus")):return False
        if p.get("seat") is not None and p["seat"] not in ("東","南","西","北"):return False
        score=p.get("score")
        if score is not None and (type(score) is not int or not -200000<=score<=200000):return False
        waits=p.get("waits");melds=p.get("melds")
        if not isinstance(waits,list) or len(waits)>13 or not isinstance(melds,list) or len(melds)>4:return False
        for w in waits:
            if not isinstance(w,dict) or not tile(w.get("id")) or w["id"].startswith("0"):return False
            if w.get("role","unknown") not in ("yes","no","unknown"):return False
            n=w.get("count")
            if n is not None and (not (data["countsReady"] or data["countsHeld"]) or type(n) is not int or not 0<=n<=4):return False
        for g in melds:
            if not isinstance(g,dict) or g.get("type") not in ("chi","pon","ankan","kakan","daiminkan") or type(g.get("uncertain")) is not bool:return False
            ts=g.get("tiles")
            if not isinstance(ts,list) or len(ts) not in (3,4):return False
            if any(not isinstance(t,dict) or not tile(t.get("id")) or type(t.get("back")) is not bool or type(t.get("turned")) is not bool or type(t.get("stacked")) is not bool for t in ts):return False
    return True
def expire_rehearsals():
    now=time.monotonic()
    for table,key in list(REHEARSAL_OWNERS.items()):
        if now-REHEARSAL_STATES[key]["at"]>20:
            REHEARSAL_OWNERS.pop(table,None)
            REHEARSAL_REVISION[table]+=1
    for k,v in list(REHEARSAL_STATES.items()):
        if now-v["at"]>100:REHEARSAL_STATES.pop(k,None)
CONTROL_ORIGIN="https://aiue9696minn-code.github.io"
def confirmed_open_flags(data,now_ms):
    if not data or data.get("stale") or data.get("roundPending") or data.get("metadataPending"):return None
    at=data.get("recognizedAt")
    if type(at) not in (int,float) or not 0<=now_ms-at<=15000:return None
    meta=data.get("metadata")
    if not meta or meta.get("round")=="試合終了":return None
    flags=[p["id"] for p in data.get("players",[]) if p.get("id") and not p.get("riichi") and any(g.get("type") in ("chi","pon","kakan","daiminkan") and not g.get("uncertain") for g in p.get("melds",[]))]
    return {"key":meta.get("key"),"round":meta.get("round"),"honba":meta.get("honba"),"recognizedAt":at,"openIds":flags}
class Handler(BaseHTTPRequestHandler):
    def allowed_host(self):
        return self.headers.get("Host","") in {f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}"}
    def reply(self,status,body,ctype="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type",ctype)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        if urlsplit(self.path).path=="/api/control-open" and self.headers.get("Origin")==CONTROL_ORIGIN:
            self.send_header("Access-Control-Allow-Origin",CONTROL_ORIGIN)
            self.send_header("Access-Control-Allow-Private-Network","true")
            self.send_header("Vary","Origin")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; connect-src 'self' http://127.0.0.1:8766 https://aiue9696minn-code.github.io https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)
    def json(self,status,data):
        self.reply(status,json.dumps(data,ensure_ascii=False,allow_nan=False).encode("utf-8"))
    def do_OPTIONS(self):
        if self.allowed_host() and urlsplit(self.path).path=="/api/control-open" and self.headers.get("Origin")==CONTROL_ORIGIN:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin",CONTROL_ORIGIN)
            self.send_header("Access-Control-Allow-Methods","GET, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network","true")
            self.send_header("Vary","Origin")
            self.send_header("Content-Length","0")
            self.end_headers()
        else:self.json(403,{"error":"Not allowed"})
    def do_GET(self):
        if not self.allowed_host(): return self.json(403,{"error":"Local host only"})
        url=urlsplit(self.path)
        params=parse_qs(url.query)
        if url.path=="/api/control-open":
            if self.headers.get("Origin")!=CONTROL_ORIGIN:return self.json(403,{"error":"Not allowed"})
            table=params.get("table",[""])[0]
            if table not in ("A","B"):return self.json(400,{"error":"Invalid table"})
            with REHEARSAL_CHANGED:
                expire_rehearsals()
                state=REHEARSAL_STATES.get(REHEARSAL_OWNERS.get(table))
                result=confirmed_open_flags(state["data"],time.time()*1000) if state else None
            return self.json(200,{"data":result})
        if url.path=="/api/rehearsal":
            table=params.get("table",[""])[0]
            fixed="session" not in params
            key=rehearsal_key(params)
            if table not in ("A","B") or (not fixed and not key):return self.json(400,{"error":"Invalid rehearsal session"})
            # A local receiver can wait until a new sequence is posted.
            # The condition releases the state lock, so recognition and
            # other sessions never wait for a receiver's network I/O.
            should_wait=params.get("wait",["0"])[0]=="1"
            try:since=int(params.get("since",["-2"])[0])
            except ValueError:return self.json(400,{"error":"Invalid sequence"})
            if not -2<=since<2**53:return self.json(400,{"error":"Invalid sequence"})
            deadline=time.monotonic()+2.5
            with REHEARSAL_CHANGED:
                while True:
                    expire_rehearsals()
                    owner=REHEARSAL_OWNERS.get(table)
                    active=owner if fixed or owner==key else None
                    state=REHEARSAL_STATES.get(active)
                    seq=REHEARSAL_REVISION[table] if fixed else state["seq"] if state else -1
                    remaining=deadline-time.monotonic()
                    if not should_wait or seq!=since or remaining<=0:break
                    REHEARSAL_CHANGED.wait(remaining)
                data=state["data"] if state else None
                age_ms=round((time.monotonic()-state["at"])*1000) if state else None
            return self.json(200,{"data":data,"rehearsal":True,"ageMs":age_ms,"seq":seq,"session":active[1] if active else None,"instance":SERVER_INSTANCE})
        if url.path in {"/api/mock-kansen","/api/mock-obs"}:
            table=params.get("table",["A"])[0]
            if table not in ("A","B"):return self.json(400,{"error":"Invalid table"})
            if url.path=="/api/mock-obs":
                with MOCK_LOCK:
                    state=MOCK_STATES.get(table)
                    if state and time.monotonic()-state["updated"]>6:state=None
                    data=state["data"] if state else None
                return self.json(200,{"mock":True,"data":data})
            return self.mock_feed(table)
        entry=ASSETS.get(urlsplit(self.path).path)
        if not entry: return self.json(404,{"error":"Not found"})
        self.reply(200,(HERE/entry[0]).read_bytes(),entry[1])
    def mock_feed(self,table):
        # Synthetic four-seat data only; never fetch external services.
        sample=json.loads((HERE/"kansen-example.json").read_text(encoding="utf-8"))["state"]
        session=object()
        with MOCK_LOCK:
            MOCK_SESSIONS[table]=session
            MOCK_STATES.pop(table,None)
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        if urlsplit(self.path).path=="/api/control-open" and self.headers.get("Origin")==CONTROL_ORIGIN:
            self.send_header("Access-Control-Allow-Origin",CONTROL_ORIGIN)
            self.send_header("Access-Control-Allow-Private-Network","true")
            self.send_header("Vary","Origin")
        self.send_header("Connection","close")
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        self.close_connection=True
        def emit(kind,state):
            msg={"event":kind,"state":copy.deepcopy(state),"mock":True}
            with MOCK_LOCK:
                if MOCK_SESSIONS.get(table) is not session:raise ConnectionAbortedError()
                MOCK_STATES[table]={"updated":time.monotonic(),"data":msg}
            self.wfile.write(("data: "+json.dumps(msg,ensure_ascii=False)+"\n\n").encode("utf-8"))
            self.wfile.flush()
        try:
            emit("start",sample)
            for i in range(3):
                if i==2:
                    sample["round"]="E2"
                    sample["oya"]=1
                    sample["scores"]=[27000,23000,25000,25000]
                    sample["dora"]=["6p"]
                    sample["left"]=58
                    emit("start",sample)
                    time.sleep(2)
                time.sleep(1.5)
                s=copy.deepcopy(sample)
                s["seats"][0]["hand"].append("9m")
                s["seats"][0]["drawn"]="9m"
                emit("deal",s)
                time.sleep(1.5)
                sample["seats"][0]["river"].append({"tile":"9m","called":False,"riichi":False,"tsumogiri":True})
                sample["left"]-=1
                emit("discard",sample)
            time.sleep(1.5)
            emit("draw",sample)
            # Allow finite test sessions to show the terminal state briefly.
            time.sleep(2)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):
            pass
        finally:
            with MOCK_LOCK:
                if MOCK_SESSIONS.get(table) is session:
                    MOCK_SESSIONS.pop(table,None)
                    MOCK_STATES.pop(table,None)
    def do_POST(self):
        global LAST_DIGEST, LAST_RESULT, LAST_CROPS, SAMPLE_BANK, LAST_CONTENT, LAST_GEOMETRY, LAST_PARTIAL
        if not self.allowed_host() or self.headers.get("Origin") not in {f"http://127.0.0.1:{self.server.server_port}",f"http://localhost:{self.server.server_port}"}:
            return self.json(403,{"error":"Only the local recognition page may submit images"})
        if urlsplit(self.path).path=="/api/rehearsal":return self.rehearsal_post()
        if self.path=="/api/correct":return self.correct()
        if self.path!="/api/recognize":return self.json(404,{"error":"Not found"})
        content_type=self.headers.get("Content-Type","").split(";")[0]
        is_raw=content_type=="application/octet-stream"
        fast=self.headers.get("X-Recognition-Mode")=="fast"
        if not is_raw and content_type not in {"image/jpeg","image/png","image/webp"}:return self.json(415,{"error":"画像またはRGBA形式のみ対応"})
        try: length=int(self.headers.get("Content-Length","0"))
        except ValueError: return self.json(400,{"error":"Invalid length"})
        raw_size=None
        if is_raw:
            try:
                width=int(self.headers.get("X-Frame-Width","0"))
                height=int(self.headers.get("X-Frame-Height","0"))
            except ValueError:return self.json(400,{"error":"Invalid frame size"})
            if not (1<=width<=MAX_RAW_SIDE and 1<=height<=MAX_RAW_SIDE and length==width*height*4 and length<=MAX_RAW_UPLOAD):
                return self.json(400,{"error":"RGBA画像のサイズが不正です"})
            raw_size=(width,height)
        elif length<1 or length>MAX_UPLOAD:return self.json(413,{"error":"画像は12MB以下にしてください"})
        if not LOCK.acquire(blocking=False):return self.json(429,{"error":"認識処理中です"})
        try:
            self.connection.settimeout(15)
            receive_start=time.perf_counter()
            data=self.rfile.read(length)
            receive_ms=round((time.perf_counter()-receive_start)*1000)
            if len(data)!=length: raise ValueError("Incomplete image")
            start=time.perf_counter()
            hasher=hashlib.sha256()
            hasher.update(b"fast:" if fast else b"full:")
            if is_raw:hasher.update(f"RGBA:{width}x{height}:".encode("ascii"))
            hasher.update(data)
            digest=hasher.digest()
            if SAMPLE_BANK is None:SAMPLE_BANK=samples.load(SAMPLE_PATH)
            cache_kind=None
            read_ms=0
            profile={}
            if digest==LAST_DIGEST and not LAST_PARTIAL:
                result=LAST_RESULT
                cache_kind="image"
            elif digest in REPLAY_CACHE:
                # Exact encoded image match only; no pixels are retained.
                LAST_CONTENT,LAST_GEOMETRY,result,LAST_CROPS=REPLAY_CACHE[digest]
                LAST_PARTIAL=False
                LAST_DIGEST,LAST_RESULT=digest,result
                REPLAY_CACHE.move_to_end(digest)
                cache_kind="replay"
            else:
                im,full=yomi.prepare(Image.frombytes("RGBA",raw_size,data) if is_raw else data)
                content,offset=yomi.window_content(im)
                geometry=(full,im.width,im.height,offset,content.width,content.height,fast)
                signature=hashlib.sha256(content.tobytes()).digest()
                if signature==LAST_CONTENT and geometry==LAST_GEOMETRY and not LAST_PARTIAL:
                    result=LAST_RESULT
                    cache_kind="playfield"
                else:
                    read_start=time.perf_counter()
                    result=recognition.read_prepared(im,full,content,offset,profile,fast)
                    LAST_PARTIAL=bool(profile.get("partialCounts"))
                    read_ms=round((time.perf_counter()-read_start)*1000)
                crops=samples.fingerprints_prepared(im,full,result)
                LAST_DIGEST,LAST_RESULT,LAST_CROPS=digest,result,crops
                LAST_CONTENT,LAST_GEOMETRY=signature,geometry
                if not LAST_PARTIAL:REPLAY_CACHE[digest]=(signature,geometry,result,crops)
                while len(REPLAY_CACHE)>REPLAY_CACHE_LIMIT:REPLAY_CACHE.popitem(last=False)
            tiles=samples.apply(result,LAST_CROPS,SAMPLE_BANK)
            elapsed=round((time.perf_counter()-start)*1000)
            self.json(200,{"tiles":tiles,"elapsedMs":elapsed,"timing":{"readMs":read_ms,"otherMs":max(0,elapsed-read_ms),"receiveMs":receive_ms,**profile},"cached":bool(cache_kind),"cacheKind":cache_kind,"partialCounts":LAST_PARTIAL,"frameId":digest.hex(),"sampleCount":len(SAMPLE_BANK)})

        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            print("Recognition error:",type(exc).__name__,flush=True)
            self.json(422,{"error":"画像を認識できませんでした。画像形式・サイズを確認してください。"})
        finally: LOCK.release()
    def rehearsal_post(self):
        key=rehearsal_key(parse_qs(urlsplit(self.path).query))
        if not key:return self.json(400,{"error":"Invalid rehearsal session"})
        if self.headers.get("Content-Type","").split(";")[0]!="application/json":return self.json(415,{"error":"JSON required"})
        try:
            self.connection.settimeout(5)
            length=int(self.headers.get("Content-Length","0"))
            if not 0<length<=20000:return self.json(413,{"error":"Invalid length"})
            obj=json.loads(self.rfile.read(length))
            if not isinstance(obj,dict) or type(obj.get("seq")) is not int or not 0<=obj["seq"]<2**53 or not valid_snapshot(obj.get("data")):raise ValueError()
            action=obj.get("action","update")
            if action not in ("claim","update","release"):raise ValueError()
            with REHEARSAL_CHANGED:
                expire_rehearsals()
                old=REHEARSAL_STATES.get(key)
                owner=REHEARSAL_OWNERS.get(key[0])
                if old and old["seq"]>=obj["seq"]:return self.json(409,{"error":"Old snapshot","code":"old"})
                if action=="claim":
                    if old and old.get("released"):return self.json(409,{"error":"Session closed","code":"closed"})
                    if owner and owner!=key:return self.json(409,{"error":"Table already in use","code":"busy"})
                    if not old and len(REHEARSAL_STATES)>=128:return self.json(429,{"error":"Too many rehearsal sessions"})
                    REHEARSAL_OWNERS[key[0]]=key
                elif action=="update":
                    if owner!=key:return self.json(409,{"error":"Session not active","code":"not_active"})
                else:
                    # Leave a short-lived tombstone so a delayed claim cannot reopen the source.
                    if owner==key:REHEARSAL_OWNERS.pop(key[0],None)
                REHEARSAL_STATES[key]={"seq":obj["seq"],"data":None if action=="release" else obj.get("data"),"at":time.monotonic(),"released":action=="release"}
                if action!="release" or owner==key:
                    REHEARSAL_REVISION[key[0]]+=1
                    REHEARSAL_CHANGED.notify_all()
            return self.json(200,{"ok":True})
        except (ValueError,TypeError,OSError):return self.json(400,{"error":"Invalid rehearsal snapshot"})
    def correct(self):
        global SAMPLE_BANK
        if self.headers.get("Content-Type","").split(";")[0]!="application/json":
            return self.json(415,{"error":"JSON required"})
        try:length=int(self.headers.get("Content-Length","0"))
        except ValueError:return self.json(400,{"error":"Invalid length"})
        if not 0<length<=4096:return self.json(413,{"error":"Invalid length"})
        if not LOCK.acquire(blocking=False):return self.json(409,{"error":"認識処理が終わってから修正してください"})
        try:
            self.connection.settimeout(5)
            obj=json.loads(self.rfile.read(length))
            if not isinstance(obj,dict):raise ValueError()
            idx=obj.get("index");tile=obj.get("tile")
            if LAST_DIGEST is None or obj.get("frameId")!=LAST_DIGEST.hex():
                return self.json(409,{"error":"別の画像が認識されました。最新画像で選び直してください"})
            if type(idx) is not int or not 0<=idx<len(LAST_CROPS) or not LAST_CROPS[idx]:
                return self.json(400,{"error":"牌の範囲が取得できません"})
            if tile is not None and (not isinstance(tile,str) or tile not in samples.TILES):
                return self.json(400,{"error":"牌の種類が不正です"})
            key=LAST_CROPS[idx]
            bank=dict(SAMPLE_BANK or {})
            if tile is None:bank.pop(key,None)
            else:
                if key not in bank and len(bank)>=samples.LIMIT:
                    return self.json(409,{"error":"見本の登録上限に達しました"})
                if key in bank and bank[key]!=tile:
                    return self.json(409,{"error":"同じ見本に別の牌が登録済みです。先に見本解除してください"})
                bank[key]=tile
            samples.write(SAMPLE_PATH,bank)
            SAMPLE_BANK=bank
            return self.json(200,{"tiles":samples.apply(LAST_RESULT,LAST_CROPS,bank),"elapsedMs":0,"cached":True,"frameId":LAST_DIGEST.hex(),"sampleCount":len(bank)})
        except (ValueError,OSError,TypeError):
            return self.json(422,{"error":"見本を保存できませんでした"})
        finally:LOCK.release()
    def log_message(self,fmt,*args):
        if urlsplit(self.path).path not in {"/api/recognize","/api/mock-obs","/api/rehearsal"}: super().log_message(fmt,*args)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=8796)
    parser.add_argument("--no-browser",action="store_true")
    args=parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1",args.port),Handler) as server:
        print(f"HOM.LEAGUE v1.37 観戦用牌認識: http://127.0.0.1:{args.port}/",flush=True)
        print("停止するには Ctrl+C。画像はPC内のみで処理します。",flush=True)
        if not args.no_browser: threading.Timer(.4,lambda:webbrowser.open(f"http://127.0.0.1:{args.port}/")).start()
        try:server.serve_forever()
        except KeyboardInterrupt:pass
if __name__=="__main__":main()
