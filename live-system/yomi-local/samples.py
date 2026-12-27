"""Local exact-crop correction bank. Never stores or transmits tile images."""
import copy, hashlib, json, os
from collections import defaultdict
from pathlib import Path
import numpy as np
import yomi
LIMIT=20000
VALID={str(x) for x in range(1,10)}
TILES={n+s for n in VALID for s in 'mps'}|{'0'+s for s in 'mps'}|{str(x)+'z' for x in range(1,8)}
def fingerprints(data,rows):
    im,full=yomi.prepare(data)
    return fingerprints_prepared(im,full,rows)
def fingerprints_prepared(im,full,rows):
    scale=im.width/full
    out=[]
    for r in rows:
        if r.get("concealedBack"):out.append(None);continue
        try:
            q=np.asarray(r["quad"],float)*scale
            c=yomi.cut(im,q)
            out.append(hashlib.sha256(np.asarray(c,dtype='<f4').tobytes()).hexdigest())
        except (ValueError,np.linalg.LinAlgError):
            out.append(None)
    return out
def load(path):
    if not path.exists():return {}
    d=json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(d,dict) or len(d)>LIMIT or any(not isinstance(k,str) or len(k)!=64 or v not in TILES for k,v in d.items()):
        raise ValueError('見本ファイルが不正です')
    return d
def write(path,bank):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(bank,ensure_ascii=False),encoding='utf-8')
    os.replace(tmp,path)
def apply(rows,keys,bank):
    out=copy.deepcopy(rows)
    for r,key in zip(out,keys):
        if key in bank:
            tile=bank[key]
            r.update(tile=tile,name=yomi.name(tile),manual=True,p=1.0)
    def suppress(ids,cap):
        if len(ids)<=cap:return
        # Never present physically conflicting manual labels as certain.
        manual=[i for i in ids if out[i].get('manual')]
        keep=[] if len(manual)>cap else sorted(ids,key=lambda i:(bool(out[i].get('manual')),out[i]['p']),reverse=True)[:cap]
        for i in ids:
            if i not in keep:out[i].update(tile=None,name=None,p=0,conflict=True)
    for red in ('0m','0p','0s'):
        suppress([i for i,r in enumerate(out) if r['tile']==red],1)
    groups=defaultdict(list)
    for i,r in enumerate(out):
        t=r['tile']
        if t:groups['5'+t[1] if t.startswith('0') else t].append(i)
    for ids in groups.values():suppress(ids,4)
    return out
