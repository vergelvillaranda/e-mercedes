"""Read supplied OOXML privately into the import process; never print student data to a terminal."""
import hashlib, io, json, os, re, stat, sys, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

NS = {'x':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'

def read(path):
    path=Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size>16*1024*1024:
        raise ValueError()
    original=path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(original)) as z:
        if len(z.infolist())>256 or sum(f.file_size for f in z.infolist())>64*1024*1024:
            raise ValueError()
        def xml(name):
            raw=z.read(name)
            if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper(): raise ValueError()
            return ET.fromstring(raw)
        shared=[''.join(t.text or '' for t in s.findall('.//x:t',NS)) for s in xml('xl/sharedStrings.xml').findall('x:si',NS)] if 'xl/sharedStrings.xml' in z.namelist() else []
        relations={r.get('Id'):r for r in xml('xl/_rels/workbook.xml.rels')}
        sheets=[]
        for sheet in xml('xl/workbook.xml').findall('x:sheets/x:sheet',NS):
            rel=relations[sheet.get(REL)]
            if rel.get('TargetMode')=='External': raise ValueError()
            target=rel.get('Target'); target=target.lstrip('/') if target.startswith('/') else 'xl/'+target
            if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml',target): raise ValueError()
            rows=[]
            for row in xml(target).findall('x:sheetData/x:row',NS):
                cells={}
                for cell in row.findall('x:c',NS):
                    ref=cell.get('r',''); column=re.match(r'[A-Z]+',ref)
                    if not column: raise ValueError()
                    value=cell.findtext('x:v','',NS)
                    value=shared[int(value)] if cell.get('t')=='s' else ''.join(t.text or '' for t in cell.findall('.//x:t',NS)) if cell.get('t')=='inlineStr' else value
                    if len(value)>8192: raise ValueError()
                    cells[column[0]]={'value':value,'type':cell.get('t','n'),'formula':cell.findtext('x:f',None,NS),'style':cell.get('s')}
                rows.append({'row':int(row.get('r')),'cells':cells})
            sheets.append({'name':sheet.get('name'),'rows':rows})
        return {'file':path.name,'sha256':hashlib.sha256(original).hexdigest(),'sheets':sheets}

if __name__=='__main__':
    try:
        if not (stat.S_ISFIFO(os.fstat(1).st_mode) or stat.S_ISSOCK(os.fstat(1).st_mode)) or len(sys.argv)!=3: raise ValueError()
        sys.stdout.write(json.dumps([read(p) for p in sys.argv[1:]]))
    except Exception:
        print('SPES_WORKBOOK_READ_FAILED: private details suppressed.',file=sys.stderr)
        sys.exit(1)
