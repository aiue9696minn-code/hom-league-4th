"""Conservative recheck of borderline detections using the fitted quadrilateral."""
from collections import Counter
import yomi
import numpy as np

def base(tile):
    return "5"+tile[1] if tile and tile[0]=="0" else tile

def read(data):
    im,full=yomi.prepare(data)
    return read_prepared(im,full)

def read_prepared(im,full,content=None,offset=None):
    rows=yomi.tiles_prepared(im,full,content,offset)
    pending=[r for r in rows if r["tile"] is None and not r.get("concealedBack") and (.65<=r["p"]<yomi.SURE or (r["place"].endswith("河") and .45<=r["p"]<yomi.SURE))]
    if not pending:return rows
    scale=im.width/full
    # Do not reclassify rows suppressed by the original count check (p >= SURE).
    physical=[r for r in rows if not r["place"].endswith("待ち") and r["tile"]]
    counts=Counter(base(r["tile"]) for r in physical)
    reds=Counter(r["tile"] for r in physical if r["tile"].startswith("0"))
    for r in pending:
        quad=[[x*scale,y*scale] for x,y in r["quad"]]
        t,p,_=yomi.fit(im,[quad])[0]
        blank=False
        if t=="5z" and p>=.5 and (r["place"].endswith("河") or r["place"].endswith("手牌")):
            a=yomi.cut(im,quad)[4:28,3:21]
            med=np.median(a,axis=(0,1))
            uniform=(np.max(np.abs(a-med),axis=2)<25).mean()
            dark=(a.min(2)<110).mean()
            pink=med[0]>175 and min(med[1:])>125 and 18<med[0]-med[1]<95 and abs(med[1]-med[2])<25
            white=med.min()>175 and med.max()-med.min()<30
            # Drawn/hand slots are corrected only if they were already
            # detected, and the face is almost completely blank. No new
            # tile positions are invented. Keep the stricter threshold
            # than the discard rule (which tolerates a cursor).
            if r["place"].endswith("手牌"):
                blank=(pink or white) and uniform>=.93 and dark<.04
            else:
                blank=(pink and uniform>=.90 and dark<.04) or (white and uniform>=.78 and dark<.08)
        if t=="none" or (p<.9 and not blank):continue
        if r["p"]<.65 and not blank:continue
        if blank:p=max(.90,p)
        physical_tile=not r["place"].endswith("待ち")
        if physical_tile and (counts[base(t)]>=4 or (t.startswith("0") and reds[t]>=1)):continue
        r.update(tile=t,name=yomi.name(t),p=round(p,3),rechecked=True)
        if blank:r["blankFace"]=True
        if physical_tile:
            counts[base(t)]+=1
            if t.startswith("0"):reds[t]+=1
    return rows
