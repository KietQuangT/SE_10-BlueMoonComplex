"""Kiểm file draw.io (activity, sequence) khớp khối mermaid trong .md cùng thư mục.

Dùng: python3 -I tests/diagrams/check_drawio.py docs/diagrams/activity-diagram/*.drawio docs/diagrams/sequence-diagram/*.drawio
Thoát 1 nếu lệch. So: participant, thứ tự message (từ, tới, nét đứt, nhãn), fragment, note; lane, node, cạnh.
Không kiểm bố cục, hình dạng node, hay chỗ fragment đóng (end). Sơ đồ đoán mã từ tên file (ad-02 -> mục "## AD-02:").
"""
import html, re, sys, xml.etree.ElementTree as ET
from pathlib import Path

def strip(s): return re.sub(r'<[^>]+>', '', html.unescape(s or '')).replace('\n', ' ').strip()

def mermaid_block(drawio):
    code = drawio.name[:5].upper()                      # "sd-04" -> "SD-04"
    md = next(drawio.parent.glob('*.md')).read_text()
    sec = md.split(f'## {code}:', 1)[1]
    return sec.split('```mermaid', 1)[1].split('```', 1)[0]

def seq_from_md(src):
    parts, msgs, frags, notes = {}, [], [], []
    for ln in src.splitlines():
        ln = ln.strip()
        if m := re.match(r'(actor|participant)\s+(\w+)\s+as\s+(.+)$', ln): parts[m[2]] = m[3]
        elif m := re.match(r'(\w+)\s*(-->>|->>)\s*(\w+)\s*:\s*(.+)$', ln): msgs.append((m[1], m[3], m[2] == '-->>', m[4].strip()))
        elif m := re.match(r'(alt|opt|loop|else|par|critical)\s*(.*)$', ln): frags.append(f'[{m[1]}] {m[2]}'.strip())
        elif m := re.match(r'Note\s+\w+\s+[\w,]+\s*:\s*(.+)$', ln): notes.append(m[1].strip())
    return parts, msgs, frags, notes

def seq_from_drawio(root):
    cells = {c.get('id'): c for c in root.iter('mxCell')}
    def g(c):
        e = c.find('mxGeometry'); return [float(e.get(k) or 0) for k in ('x', 'y', 'width', 'height')]
    heads = {i[5:]: g(c)[0] + g(c)[2] / 2 for i, c in cells.items() if i.startswith('head_')}
    who = lambda x: min(heads, key=lambda k: abs(heads[k] - x))
    parts = {i[5:]: strip(c.get('value')) for i, c in cells.items() if i.startswith('head_')}
    msgs = []
    for c in cells.values():
        s, t = cells.get(c.get('source') or ''), cells.get(c.get('target') or '')
        if c.get('edge') and s is not None and 'ellipse' in s.get('style', ''):
            sx, sy, sw, _ = g(s); tx, _, tw, _ = g(t)
            msgs.append((sy, who(sx + sw / 2), who(tx + tw / 2), 'dashed=1' in c.get('style', ''), strip(c.get('value'))))
    msgs = [m[1:] for m in sorted(msgs)]
    fr = sorted((g(c)[1], strip(c.get('value'))) for i, c in cells.items() if i.startswith('frag'))
    frags = [v for _, v in fr]
    notes = [strip(c.get('value')) for i, c in cells.items() if i.startswith('note')]
    return parts, msgs, frags, notes

def order_from_md(src):
    """Thứ tự xen kẽ giữa message ('->') và vạch fragment/else: message nằm sai nhánh thì thứ tự này lệch."""
    out = []
    for ln in src.splitlines():
        ln = ln.strip()
        if re.match(r'\w+\s*(-->>|->>)\s*\w+\s*:', ln): out.append('->')
        elif m := re.match(r'(alt|opt|loop|else|par|critical)\b\s*(.*)$', ln): out.append(f'[{m[1]}] {m[2]}'.strip())
    return out

def order_from_drawio(root):
    cells = {c.get('id'): c for c in root.iter('mxCell')}
    y = lambda c: float(c.find('mxGeometry').get('y') or 0)
    items = [(y(c), strip(c.get('value'))) for i, c in cells.items() if i.startswith('frag')]
    items += [(y(cells[c.get('source')]), '->') for c in cells.values()
              if c.get('edge') and c.get('source') in cells and 'ellipse' in cells[c.get('source')].get('style', '')]
    return [label for _, label in sorted(items, key=lambda p: p[0])]

def ad_from_md(src):
    lanes, nodes, edges, lane = {}, {}, set(), None
    node_re = r'(\w+)\s*(?:\(\["(.+?)"\]\)|\{"(.+?)"\}|\["(.+?)"\])'
    for ln in src.splitlines():
        ln = ln.strip()
        if m := re.match(r'subgraph\s+(\w+)\["(.+)"\]', ln): lane = m[1]; lanes[m[1]] = m[2]; continue
        if ln == 'end': lane = None; continue
        if '-->' not in ln:
            if m := re.fullmatch(node_re, ln): nodes[m[1]] = (next(x for x in m.groups()[1:] if x), lanes[lane])
            continue
        toks = re.split(r'\s*(-->|--\s*"[^"]*"\s*-->)\s*', ln)
        for i in range(0, len(toks) - 2, 2):
            lab = re.search(r'"([^"]*)"', toks[i + 1]); edges.add((toks[i], toks[i + 2], lab[1] if lab else ''))
    return set(lanes.values()), nodes, edges

def ad_from_drawio(root):
    cells = {c.get('id'): c for c in root.iter('mxCell')}
    lanes = {i: strip(c.get('value')) for i, c in cells.items() if c.get('style', '').startswith('swimlane')}
    nodes = {i: (strip(c.get('value')), lanes.get(c.get('parent'), '?')) for i, c in cells.items()
             if c.get('vertex') and i not in lanes and c.get('parent') in lanes}
    edges = {(c.get('source'), c.get('target'), strip(c.get('value'))) for c in cells.values() if c.get('edge')}
    return set(lanes.values()), nodes, edges

def diff(name, want, got):
    if want == got: return 0
    print(f'  {name}:')
    if isinstance(want, list):
        for i in range(max(len(want), len(got))):
            w, h = (want[i] if i < len(want) else None), (got[i] if i < len(got) else None)
            if w != h: print(f'    #{i}: md={w}\n        drawio={h}')
    elif isinstance(want, dict):
        for k in sorted(set(want) | set(got)):
            if want.get(k) != got.get(k): print(f'    {k}: md={want.get(k)} drawio={got.get(k)}')
    else:
        for x in sorted(want - got): print(f'    only md:     {x}')
        for x in sorted(got - want): print(f'    only drawio: {x}')
    return 1

def main():
    bad = 0
    for f in map(Path, sys.argv[1:]):
        text, root = f.read_text(), ET.parse(f).getroot()
        src, errs = mermaid_block(f), 0
        print(f'== {f.name}')
        if 'LỖI THỜI' in text: print('  stale banner still present'); errs += 1
        if f.name.startswith('sd'):
            for n, w, g in zip(('participants', 'messages', 'fragments', 'notes'), seq_from_md(src), seq_from_drawio(root)):
                errs += diff(n, w, g)
            errs += diff('message trong nhánh', order_from_md(src), order_from_drawio(root))
        else:
            for n, w, g in zip(('lanes', 'nodes', 'edges'), ad_from_md(src), ad_from_drawio(root)):
                errs += diff(n, w, g)
        print('  OK' if not errs else f'  {errs} section(s) differ'); bad |= bool(errs)
    sys.exit(bad)

if __name__ == '__main__': main()
