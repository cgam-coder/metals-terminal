"""Decrypt logs from the read-only Metals Terminal workflow locally."""
import json,re,sys,base64
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding
key=serialization.load_pem_private_key(open(sys.argv[1],"rb").read(),password=None)
rid=sys.argv[2]
logs=open(sys.argv[3],encoding="utf-8").read()
parts={}
count=None
for line in logs.splitlines():
    m=re.search(r"METALS_CHAT_BLOCK "+re.escape(rid)+r" (\d+) ([A-Za-z0-9+/=]{344})$",line.strip())
    if not m: continue
    idx=int(m.group(1))
    v=key.decrypt(base64.b64decode(m.group(2),validate=True),padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=rid.encode()))
    pos,total=int.from_bytes(v[:4],"big"),int.from_bytes(v[4:8],"big")
    if idx!=pos or idx in parts or not 1<=total<=1100 or (count is not None and count!=total): raise ValueError("Invalid block")
    count=total
    parts[idx]=v[8:]
if not count or sorted(parts)!=list(range(count)): raise ValueError("Incomplete encrypted report")
r=json.loads(b"".join(parts[i] for i in range(count)))
if r.get("id")!=rid or r.get("schema")!=1: raise ValueError("Wrong request")
print(json.dumps(r,ensure_ascii=False,indent=2))
