# Averaged perceptron part-of-speech tagger, trained on UD English EWT (CC BY-SA 4.0).
import sys, random, json, re, time, zlib, math
from collections import defaultdict
D='data-src/UD_English-EWT/'
import glob
def read(f):
    out=[];w=[];t=[]
    for l in open(f,encoding='utf8'):
        l=l.rstrip('\n')
        if not l:
            if w: out.append((w,t)); w=[];t=[]
        elif l[0]!='#':
            c=l.split('\t')
            if '-' in c[0] or '.' in c[0]: continue
            w.append(c[1]); t.append(c[3])
    return out
tr=read(glob.glob(D+'*train.conllu')[0]); de=read(glob.glob(D+'*dev.conllu')[0]); te=read(glob.glob(D+'*test.conllu')[0])
TAGS=sorted({t for _,ts in tr for t in ts})
def shape(w):
    if w.isdigit(): return '0'
    if re.fullmatch(r'[\d.,:%-]+',w): return '0.'
    if w.isupper() and len(w)>1: return 'XX'
    if w[0].isupper(): return 'Xx'
    if '-' in w: return 'x-'
    return 'x'
def feats(ws,i,p,pp):
    w=ws[i]; l=w.lower(); P=ws[i-1].lower() if i else '<'; N=ws[i+1].lower() if i+1<len(ws) else '>'; NN=ws[i+2].lower() if i+2<len(ws) else '>'; PP=ws[i-2].lower() if i>1 else '<'
    s=shape(w)+('^' if i==0 else '')
    return ['w'+l,'3'+l[-3:],'2'+l[-2:],'4'+l[-4:],'f'+l[:2],'s'+s,'p'+p,'q'+p+pp,'P'+P,'N'+N,'pw'+p+l,'n3'+N[-3:],'p3'+P[-3:],'M'+NN,'O'+PP,'b']
# unambiguous frequent words get a direct entry
cnt=defaultdict(lambda: defaultdict(int))
for ws,ts in tr:
    for w,t in zip(ws,ts): cnt[w.lower()][t]+=1
direct={w:max(c,key=c.get) for w,c in cnt.items() if sum(c.values())>=15 and max(c.values())/sum(c.values())>=0.985}
W=defaultdict(dict);A=defaultdict(dict);T=defaultdict(dict);n=0
def upd(f,t,v):
    d=W[f];a=A[f];s=T[f]; a[t]=a.get(t,0)+(n-s.get(t,0))*d.get(t,0); s[t]=n; d[t]=d.get(t,0)+v
def pred(M,fs):
    s=defaultdict(float)
    for f in fs:
        d=M.get(f)
        if d:
            for t,v in d.items(): s[t]+=v
    return max(TAGS,key=lambda t:(s[t],t))
random.seed(1); t0=time.time()
for ep in range(6):
    random.shuffle(tr); ok=tot=0
    for ws,ts in tr:
        p=pp='<'
        for i,w in enumerate(ws):
            g=direct.get(w.lower())
            if g is None:
                fs=feats(ws,i,p,pp); g=pred(W,fs); n+=1; tot+=1; ok+=g==ts[i]
                if g!=ts[i]:
                    for f in fs: upd(f,ts[i],1); upd(f,g,-1)
            pp=p;p=g
    print(ep,ok/tot,round(time.time()-t0),flush=True)
F={}
for f,d in W.items():
    o={}
    for t,v in d.items():
        a=(A[f].get(t,0)+(n-T[f].get(t,0))*v)/n
        if abs(a)>=0.35: o[t]=a
    if o: F[f]=o
def ev(M,data,q=False):
    ok=tot=0
    for ws,ts in data:
        p=pp='<'
        for i,w in enumerate(ws):
            g=direct.get(w.lower()) or pred(M,feats(ws,i,p,pp)); ok+=g==ts[i]; tot+=1; pp=p;p=g
    return ok/tot
Q={f:{t:max(-45,min(45,round(v*4))) for t,v in d.items() if round(v*4)} for f,d in F.items()}
Q={f:d for f,d in Q.items() if d}
print('dev',ev(Q,de),'test',ev(Q,te),len(Q))
gum=read(glob.glob('data-src/UD_English-GUM/*test.conllu')[0]); print('gum test (scoring only)',ev(Q,gum))
# feature<tab>TagChar+valueChar pairs
al='ABCDEFGHIJKLMNOPQRSTUVWXYZ'
txt=' '.join(TAGS)+'\n'+' '.join(f'{w}/{al[TAGS.index(t)]}' for w,t in sorted(direct.items()))+'\n'+'\n'.join(f+'\t'+''.join(al[TAGS.index(t)]+chr(80+v) for t,v in sorted(d.items())) for f,d in sorted(Q.items()))
co=zlib.compressobj(9,zlib.DEFLATED,-15); z=co.compress(txt.encode())+co.flush(); open('work/tagger.bin','wb').write(z); print(len(txt),len(z))
