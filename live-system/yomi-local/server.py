"""Local-only HOM.LEAGUE spectator recognition service. No images are stored."""
import os
# Small repeated CNN batches are usually faster with one BLAS worker;
# do not let an inherited thread setting oversubscribe OBS's CPU.
for variable in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","BLIS_NUM_THREADS"):
    os.environ[variable]="1"
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json, threading, time, webbrowser, argparse, hashlib, copy
from urllib.parse import urlsplit, parse_qs
import recognition
import samples
import yomi

HERE=Path(__file__).resolve().parent
MAX_UPLOAD=12*1024*1024
LOCK=threading.Lock()
LAST_DIGEST=None
LAST_CONTENT=None
LAST_GEOMETRY=None
LAST_RESULT=None
LAST_CROPS=[]
SAMPLE_PATH=HERE/"tile-samples.json"
SAMPLE_BANK=None
MOCK_LOCK=threading.Lock()
MOCK_STATES={}
MOCK_SESSIONS={}
ASSETS={"/":("index.html","text/html; charset=utf-8"),"/app.js":("app.js","text/javascript; charset=utf-8"),"/analysis.js":("analysis.js","text/javascript; charset=utf-8"),"/observed-tiles.js":("observed-tiles.js","text/javascript; charset=utf-8"),"/observer-data.js":("observer-data.js","text/javascript; charset=utf-8"),"/kansen-data.js":("kansen-data.js","text/javascript; charset=utf-8")}
ASSETS.update({"/obs-mock":("obs-mock.html","text/html; charset=utf-8"),"/obs-mock.js":("obs-mock.js","text/javascript; charset=utf-8")})
class Handler(BaseHTTPRequestHandler):
    def allowed_host(self):
        return self.headers.get("Host","") in {f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}"}
    def reply(self,status,body,ctype="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type",ctype)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; connect-src 'self' http://127.0.0.1:8766; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)
    def json(self,status,data):
        self.reply(status,json.dumps(data,ensure_ascii=False,allow_nan=False).encode("utf-8"))
    def do_GET(self):
        if not self.allowed_host(): return self.json(403,{"error":"Local host only"})
        url=urlsplit(self.path)
        params=parse_qs(url.query)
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
        global LAST_DIGEST, LAST_RESULT, LAST_CROPS, SAMPLE_BANK, LAST_CONTENT, LAST_GEOMETRY
        if not self.allowed_host() or self.headers.get("Origin") not in {f"http://127.0.0.1:{self.server.server_port}",f"http://localhost:{self.server.server_port}"}:
            return self.json(403,{"error":"Only the local recognition page may submit images"})
        if self.path=="/api/correct":return self.correct()
        if self.path!="/api/recognize":return self.json(404,{"error":"Not found"})
        if self.headers.get("Content-Type","").split(";")[0] not in {"image/jpeg","image/png","image/webp"}:return self.json(415,{"error":"JPEG・PNG・WEBPのみ対応"})
        try: length=int(self.headers.get("Content-Length","0"))
        except ValueError: return self.json(400,{"error":"Invalid length"})
        if length<1 or length>MAX_UPLOAD:return self.json(413,{"error":"画像は12MB以下にしてください"})
        if not LOCK.acquire(blocking=False):return self.json(429,{"error":"認識処理中です"})
        try:
            self.connection.settimeout(15)
            data=self.rfile.read(length)
            if len(data)!=length: raise ValueError("Incomplete image")
            start=time.perf_counter()
            digest=hashlib.sha256(data).digest()
            if SAMPLE_BANK is None:SAMPLE_BANK=samples.load(SAMPLE_PATH)
            cache_kind=None
            if digest==LAST_DIGEST:
                result=LAST_RESULT
                cache_kind="image"
            else:
                # Decode once; retain only hashes, geometry and recognition results,
                # not full frames. Different outer bars do not invalidate exact
                # identical gameplay pixels with identical coordinate mapping.
                im,full=yomi.prepare(data)
                content,offset=yomi.window_content(im)
                geometry=(full,im.width,im.height,offset,content.width,content.height)
                signature=hashlib.sha256(content.tobytes()).digest()
                if signature==LAST_CONTENT and geometry==LAST_GEOMETRY:
                    result=LAST_RESULT
                    cache_kind="playfield"
                else:
                    result=recognition.read_prepared(im,full,content,offset)
                crops=samples.fingerprints_prepared(im,full,result)
                LAST_DIGEST,LAST_RESULT,LAST_CROPS=digest,result,crops
                LAST_CONTENT,LAST_GEOMETRY=signature,geometry
            self.json(200,{"tiles":samples.apply(result,LAST_CROPS,SAMPLE_BANK),"elapsedMs":round((time.perf_counter()-start)*1000),"cached":bool(cache_kind),"cacheKind":cache_kind,"frameId":digest.hex(),"sampleCount":len(SAMPLE_BANK)})

        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            print("Recognition error:",type(exc).__name__,flush=True)
            self.json(422,{"error":"画像を認識できませんでした。画像形式・サイズを確認してください。"})
        finally: LOCK.release()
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
        if urlsplit(self.path).path not in {"/api/recognize","/api/mock-obs"}: super().log_message(fmt,*args)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=8773)
    parser.add_argument("--no-browser",action="store_true")
    args=parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1",args.port),Handler) as server:
        print(f"HOM.LEAGUE v1.11 観戦用牌認識: http://127.0.0.1:{args.port}/",flush=True)
        print("停止するには Ctrl+C。画像はPC内のみで処理します。",flush=True)
        if not args.no_browser: threading.Timer(.4,lambda:webbrowser.open(f"http://127.0.0.1:{args.port}/")).start()
        try:server.serve_forever()
        except KeyboardInterrupt:pass
if __name__=="__main__":main()
