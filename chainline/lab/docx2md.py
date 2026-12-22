import zipfile,re,sys,html
def runs(p):
    out=[]
    for r in re.findall(r'<w:r[ >].*?</w:r>',p,re.S):
        t=''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>',r))
        if not t: continue
        it=bool(re.search(r'<w:i/>|<w:i w:val="(1|true)"/>',r))
        out.append(('*'+t+'*') if it and t.strip() else t)
    return html.unescape(''.join(out).replace('**',''))
def convert(path):
    x=zipfile.ZipFile(path).read("word/document.xml").decode()
    res=[]
    for p in re.findall(r'<w:p[ >].*?</w:p>',x,re.S):
        st=re.search(r'<w:pStyle w:val="([^"]+)"',p); st=st.group(1) if st else ''
        res.append((st,runs(p)))
    return res
if __name__=="__main__":
    for s,t in convert(sys.argv[1]): print(f"{s}\t{t}")
