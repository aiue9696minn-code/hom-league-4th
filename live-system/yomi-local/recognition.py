"""Conservative recheck of borderline detections using the fitted quadrilateral."""
from collections import Counter
import yomi

def base(tile):
    return "5"+tile[1] if tile and tile[0]=="0" else tile

def read(data):
    im,full=yomi.prepare(data)
    return read_prepared(im,full)

def read_prepared(im,full,content=None,offset=None):
    rows=yomi.tiles_prepared(im,full,content,offset)
    pending=[r for r in rows if r["tile"] is None and .65<=r["p"]<yomi.SURE]
    if not pending:return rows
    scale=im.width/full
    # Do not reclassify rows suppressed by the original count check (p >= SURE).
    physical=[r for r in rows if not r["place"].endswith("待ち") and r["tile"]]
    counts=Counter(base(r["tile"]) for r in physical)
    reds=Counter(r["tile"] for r in physical if r["tile"].startswith("0"))
    for r in pending:
        quad=[[x*scale,y*scale] for x,y in r["quad"]]
        t,p,_=yomi.fit(im,[quad])[0]
        if t=="none" or p<.9:continue
        physical_tile=not r["place"].endswith("待ち")
        if physical_tile and (counts[base(t)]>=4 or (t.startswith("0") and reds[t]>=1)):continue
        r.update(tile=t,name=yomi.name(t),p=round(p,3),rechecked=True)
        if physical_tile:
            counts[base(t)]+=1
            if t.startswith("0"):reds[t]+=1
    return rows
