# word -> (object it means, how surely, object it sounds like, how closely, how common). Sources: GloVe 6B 100d (PDDL), WordNet 3.1, CMUdict, wordfreq list.
import sys, json, re, zipfile, io, glob, numpy as np, zlib, struct
D='data-src/'
obj=json.load(open('work/objects.json'))   # name -> [keywords]
names=list(obj)
KEY={v for k in obj.values() for q in k for v in (q,q+'s')}
z=zipfile.ZipFile(D+'wn/wordnet31.zip'); wn=set()
for n in z.namelist():
    if n.endswith('index.noun') or n.endswith('index.verb') or n.endswith('index.adj'):
        for l in io.TextIOWrapper(z.open(n),encoding='latin1'):
            if l[0]!=' ':
                w=l.split(' ')[0]
                if re.fullmatch(r"[a-z]{2,20}(-[a-z]+)*",w): wn.add(w)
print('wordnet',len(wn))
cmu={}
for l in open(glob.glob(D+'cmudict/cmudict*.dict')[0],encoding='latin1'):
    p=l.split('#')[0].split()
    if p and '(' not in p[0]: cmu[p[0]]=[re.sub(r'\d','',x) for x in p[1:]]
vec={};order={}
with zipfile.ZipFile(D+'glove/glove.6B.zip') as g, g.open('glove.6B.100d.txt') as f:
    for i,l in enumerate(f):
        w,r=l.split(b' ',1); w=w.decode('utf8','ignore')
        order[w]=i
        if (i<70000 and w.isalpha()) or w in KEY or w in wn or '-' in w and i<120000: vec[w]=np.array(r.split(),dtype=np.float32)
print('vec',len(vec))
def pl(w): return [w+'s',w+'es',w[:-1]+'ies' if w.endswith('y') else w]
words=[w for w in vec if re.fullmatch(r"[a-z]{2,22}(-[a-z]+)*",w) and (w in wn or w in KEY or order[w]<55000)]
words=sorted(words); print('words',len(words))
V=np.stack([vec[w] for w in words]); V-=V.mean(0); V/=np.linalg.norm(V,axis=1,keepdims=True)+1e-9
ix={w:i for i,w in enumerate(words)}
# each object: keyword vectors, earlier ones count for more
best=np.full((len(words),),-1.0,dtype=np.float32); who=np.zeros(len(words),dtype=np.int32)
direct={}
for k,n in enumerate(names):
    ks=[q for q in obj[n] if q in ix]
    if not ks: print('no vector',n); continue
    c=np.stack([V[ix[q]] for q in ks]); w=np.array([1.0/(1+0.03*i) for i in range(len(ks))],dtype=np.float32)
    s=V@c.T*w; s1=np.sort(s,axis=1)[:,::-1]
    m=0.72*s1[:,0]+0.28*s1[:,1:4].mean(1) if s1.shape[1]>3 else s1[:,0]*0.9
    u=m>best; best[u]=m[u]; who[u]=k
    for i,q in enumerate(obj[n]): 
        if q not in direct or i<direct[q][1]: direct[q]=(k,i)
for w,(k,i) in direct.items():
    for v in [w]+pl(w):
        if v in ix: who[ix[v]]=k; best[ix[v]]=1.0-0.004*min(i,20)
# sound: align phonemes of the start of the word with the whole object name
PH=sorted({p for v in cmu.values() for p in v}); vow=set('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW'.split())
G=[set(x.split()) for x in ['P B','T D','K G','S Z','F V','SH ZH CH JH','TH DH','M N NG','L R','AA AO AH','IH EH AH','IY IH EY','UW UH OW','AE EH','AY EY','ER R','W UW','Y IY']]
C=np.ones((len(PH),len(PH)),dtype=np.float32)
for i,a in enumerate(PH):
    for j,b in enumerate(PH):
        if a==b: C[i,j]=0
        elif any(a in g and b in g for g in G): C[i,j]=0.35
        elif a in vow and b in vow: C[i,j]=0.6
        elif (a in vow)!=(b in vow): C[i,j]=1.4
P={p:i for i,p in enumerate(PH)}
def dist(a,b):   # b whole against a prefix of a
    n,m=len(a),len(b); d=np.zeros((n+1,m+1),dtype=np.float32); d[0]=np.arange(m+1)*0.9; d[:,0]=np.arange(n+1)*0.9
    for i in range(1,n+1):
        for j in range(1,m+1): d[i,j]=min(d[i-1,j-1]+C[a[i-1],b[j-1]],d[i-1,j]+0.8,d[i,j-1]+0.9)
    e=d[1:,m]; k=int(np.argmin(e+np.maximum(0,(n-np.arange(1,n+1)))*0.0)); return float(e[k])/m,k+1
O=[(k,[P[x] for x in cmu[n]]) for k,n in enumerate(names) if n in cmu]
snd=np.zeros(len(words),dtype=np.uint8); sq=np.zeros(len(words),dtype=np.uint8)
by={}
for k,o in O:
    for g in range(len(PH)):
        if C[g,o[0]]<0.4: by.setdefault(g,[]).append((k,o))
for i,w in enumerate(words):
    p=cmu.get(w) or cmu.get(w.replace('-',''))
    if not p or len(p)<3: continue
    a=[P[x] for x in p]; b=(9,0,0)
    for k,o in by.get(a[0],[]):
        if names[k]==w or (len(o)<2): continue
        s,l=dist(a[:len(o)+2],o); cover=l/len(a); q=s+0.32*(1-min(1,cover))+(0.12 if a[0]!=o[0] else 0)
        if q<b[0]: b=(q,k,cover)
    if b[0]<0.62: snd[i]=b[1]; sq[i]=max(1,int(255*(1-b[0]/0.62)))
import csv
freq={}
fs=glob.glob(D+'wf/**/large_en*',recursive=True)+glob.glob(D+'wf/**/small_en*',recursive=True)
if fs:
    import gzip, msgpack
    d=msgpack.unpackb(gzip.open(fs[0]).read(),raw=False)
    for i,bk in enumerate(d[1:]):
        for w in bk: freq[w]=9-i/100   # centibels -> zipf
zf=np.array([int(max(0,min(8,freq.get(w,max(0,7.4-np.log10(order[w]+1)*1.25))))*30) for w in words],dtype=np.uint8)
print('freq from',fs[:1])
sc=np.clip(best*255,0,255).astype(np.uint8)
out=bytearray(); prev=''
for w in words:
    n=0
    while n<min(len(prev),len(w),31) and prev[n]==w[n]: n+=1
    s=w[n:].encode(); out+=bytes([n,len(s)])+s; prev=w
hdr=json.dumps({'names':names,'n':len(words),'bytes':len(out)}).encode()
raw=struct.pack('<I',len(hdr))+hdr+bytes(out)+who.astype(np.uint8).tobytes()+sc.tobytes()+snd.tobytes()+sq.tobytes()+zf.tobytes()
c=zlib.compressobj(9,zlib.DEFLATED,-15); zz=c.compress(raw)+c.flush(); open('work/lexicon.bin','wb').write(zz); print('size',len(raw),len(zz))
for w in 'mitochondria chloroplast enzyme inflation photosynthesis revolution osmosis democracy glucose ribosome cortisol axon supply monarchy friction velocity catalyst antibody meiosis glycolysis parliament hippocampus erosion bourgeoisie entropy stomata sodium pyruvate calvin'.split():
    if w in ix: i=ix[w]; print(w,names[who[i]],round(best[i],2),'| sounds',names[snd[i]] if sq[i] else '-',sq[i],'zipf',zf[i]/30)
    else: print(w,'missing')
