# Flattens CNXML modules to sections with their author-marked key terms.
import sys, json, re, glob
from xml.etree import ElementTree as E
B='data-src/osbooks-'
ns='{http://cnx.rice.edu/cnxml}'
skip={'figure','table','note','exercise','equation','metadata','footnote','glossary','media','problem','solution','example'}
def text(e,terms):
    s=e.text or ''
    for c in e:
        t=c.tag.replace(ns,'')
        if 'MathML' in c.tag: s+=' [m] '
        elif t in skip: pass
        elif t=='newline': s+='\n'
        else:
            u=text(c,terms)
            if t=='term': terms.append(re.sub(r'\s+',' ',u).strip())
            s+=u
        s+=c.tail or ''
    return s
def cl(s): return re.sub(r'\s+',' ',s).strip()
BAD=re.compile(r'summary|review|choice|response|exercis|question|key terms|critical|art connection|visual connection|further|suggested|problems|check your|objective|introduction to|credits|references',re.I)
def walk(e,title,out,mod):
    sec={'title':title,'blocks':[],'terms':[]}
    for c in e:
        t=c.tag.replace(ns,'')
        if t=='para':
            s=cl(text(c,sec['terms']))
            if s: sec['blocks'].append({'k':'p','t':s})
        elif t=='list':
            o=c.get('list-type')=='enumerated'
            for i in c:
                if i.tag==ns+'item':
                    s=cl(text(i,sec['terms']))
                    if s: sec['blocks'].append({'k':'li','o':o,'t':s})
        elif t=='section':
            tt=c.find(ns+'title'); h=cl(text(tt,[])) if tt is not None else ''
            if not BAD.search(h or ''): walk(c,h or title,out,mod)
    if sum(len(b['t']) for b in sec['blocks'])>350: out.append({**sec,'mod':mod})
for b in sys.argv[1:]:
    out=[]
    for f in sorted(glob.glob(B+b+'/modules/*/index.cnxml')):
        try: r=E.parse(f).getroot()
        except Exception as x: continue
        ti=r.find(ns+'title'); c=r.find(ns+'content')
        if c is None: continue
        walk(c,cl(text(ti,[])) if ti is not None else '',out,f.split('/')[-2])
    json.dump(out,open(f'work/{b}.json','w'))
    print(b,len(out),sum(len(set(s['terms'])) for s in out))
