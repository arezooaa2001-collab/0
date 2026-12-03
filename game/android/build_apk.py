#!/usr/bin/env python3
"""Build release/shahr-bi-payan.apk from release/shahr-bi-payan.html.

No Android SDK or Gradle needed: this script writes every part of the APK itself
  - AndroidManifest.xml in Android's binary XML format
  - resources.arsc with one resource (the launcher icon)
  - classes.dex: a full-screen WebView activity that loads the game from assets/
  - an APK Signature Scheme v2 signature (minSdk 24, so v2 alone is enough)

Usage:  python3 android/build_apk.py        (run from the game/ folder, after `node tools/single.mjs`)
The signing key is created on first run in android/keys/ (keep it: updates must be signed with the same key).
"""
import hashlib, os, struct, sys, zlib, datetime

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.x509.oid import NameOID

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PKG = 'com.shahrbipayan.game'
ACTIVITY = PKG + '.MainActivity'
APP_LABEL = 'شهر بی‌پایان'
VERSION_CODE, VERSION_NAME = 1, '1.0'
MIN_SDK, TARGET_SDK = 24, 34
ICON_PATH = 'res/drawable-xxxhdpi-v4/icon.png'
ICON_ID = 0x7f010000          # package 0x7f, type 1 (drawable), entry 0
THEME_FULLSCREEN = 0x01030007  # @android:style/Theme.NoTitleBar.Fullscreen

# ----------------------------------------------------------------------------------------------
# string pool (shared by binary XML and resources.arsc), UTF-16
def string_pool(strings):
    offs, data = [], bytearray()
    for s in strings:
        offs.append(len(data))
        u = s.encode('utf-16-le'); n = len(u) // 2
        data += struct.pack('<H', n) if n < 0x8000 else struct.pack('<HH', 0x8000 | (n >> 16), n & 0xffff)
        data += u + b'\0\0'
    while len(data) % 4: data += b'\0'
    start = 28 + 4 * len(strings)
    head = struct.pack('<HHIIIIII', 0x0001, 28, start + len(data), len(strings), 0, 0, start, 0)
    return head + b''.join(struct.pack('<I', o) for o in offs) + bytes(data)

# ----------------------------------------------------------------------------------------------
# binary AndroidManifest.xml
ANDROID_NS = 'http://schemas.android.com/apk/res/android'
ATTR_ID = {  # values read from android.jar (android.R.attr)
    'theme': 0x01010000, 'label': 0x01010001, 'icon': 0x01010002, 'name': 0x01010003, 'exported': 0x01010010,
    'screenOrientation': 0x0101001e, 'configChanges': 0x0101001f, 'minSdkVersion': 0x0101020c,
    'versionCode': 0x0101021b, 'versionName': 0x0101021c, 'targetSdkVersion': 0x01010270,
    'hardwareAccelerated': 0x010102d3, 'largeHeap': 0x0101035a,
}
T_REF, T_STR, T_DEC, T_HEX, T_BOOL = 0x01, 0x03, 0x10, 0x11, 0x12

def E(tag, attrs, *kids): return (tag, attrs, list(kids))
def A(name, kind, value, android=True): return (name, android, kind, value)

def manifest_tree():
    cfg = 0x0010 | 0x0020 | 0x0080 | 0x0100 | 0x0200 | 0x0400 | 0x0800 | 0x1000  # keyboard..density: never restart (keeps the game running)
    return E('manifest', [A('package', T_STR, PKG, False), A('versionCode', T_DEC, VERSION_CODE), A('versionName', T_STR, VERSION_NAME)],
             E('uses-sdk', [A('minSdkVersion', T_DEC, MIN_SDK), A('targetSdkVersion', T_DEC, TARGET_SDK)]),
             E('uses-feature', [A('glEsVersion', T_HEX, 0x00020000)]),
             E('application', [A('label', T_STR, APP_LABEL), A('icon', T_REF, ICON_ID), A('theme', T_REF, THEME_FULLSCREEN),
                               A('hardwareAccelerated', T_BOOL, True), A('largeHeap', T_BOOL, True)],
               E('activity', [A('name', T_STR, ACTIVITY), A('exported', T_BOOL, True), A('screenOrientation', T_DEC, 6),  # sensorLandscape
                              A('configChanges', T_HEX, cfg), A('hardwareAccelerated', T_BOOL, True)],
                 E('intent-filter', [],
                   E('action', [A('name', T_STR, 'android.intent.action.MAIN')]),
                   E('category', [A('name', T_STR, 'android.intent.category.LAUNCHER')])))))

ATTR_ID['glEsVersion'] = 0x01010281

def binary_xml(tree):
    # attribute names that carry a resource id come first in the pool, in the order of the resource map
    res_names, others = [], []
    def walk(n):
        tag, attrs, kids = n
        for (name, android, kind, value) in attrs:
            if android and name not in res_names: res_names.append(name)
        for k in kids: walk(k)
    walk(tree)
    pool = list(res_names)
    def idx(s):
        if s not in pool: pool.append(s)
        return pool.index(s)
    idx('android'); idx(ANDROID_NS)
    def collect(n):
        tag, attrs, kids = n; idx(tag)
        for (name, android, kind, value) in attrs:
            idx(name)
            if kind == T_STR: idx(value)
        for k in kids: collect(k)
    collect(tree)
    NONE = 0xffffffff
    nodes = bytearray(); line = [1]
    def node(n):
        tag, attrs, kids = n
        enc = []
        for (name, android, kind, value) in attrs:
            raw = idx(value) if kind == T_STR else NONE
            data = idx(value) if kind == T_STR else (0xffffffff if (kind == T_BOOL and value) else (0 if kind == T_BOOL else value))
            enc.append(((0 if android else 1), ATTR_ID.get(name, 0) if android else 0, name,
                        struct.pack('<IIIHBBI', idx(ANDROID_NS) if android else NONE, idx(name), raw, 8, 0, kind, data)))
        enc.sort(key=lambda e: (e[0], e[1], e[2]))  # resource-id attributes ascending, then plain ones
        body = struct.pack('<IIHHHHHH', NONE, idx(tag), 20, 20, len(enc), 0, 0, 0) + b''.join(e[3] for e in enc)
        nodes.extend(struct.pack('<HHIII', 0x0102, 16, 16 + len(body), line[0], NONE) + body); line[0] += 1
        for k in kids: node(k)
        nodes.extend(struct.pack('<HHIIIII', 0x0103, 16, 24, line[0], NONE, NONE, idx(tag))); line[0] += 1
    body_start = struct.pack('<HHIIIII', 0x0100, 16, 24, 1, NONE, idx('android'), idx(ANDROID_NS))
    node(tree)
    body_end = struct.pack('<HHIIIII', 0x0101, 16, 24, line[0], NONE, idx('android'), idx(ANDROID_NS))
    sp = string_pool(pool)
    rm = struct.pack('<HHI', 0x0180, 8, 8 + 4 * len(res_names)) + b''.join(struct.pack('<I', ATTR_ID[n]) for n in res_names)
    content = sp + rm + body_start + bytes(nodes) + body_end
    return struct.pack('<HHI', 0x0003, 8, 8 + len(content)) + content

# ----------------------------------------------------------------------------------------------
# resources.arsc with the launcher icon (drawable-xxxhdpi)
def resources_arsc():
    gpool = string_pool([ICON_PATH]); tpool = string_pool(['drawable']); kpool = string_pool(['icon'])
    spec = struct.pack('<HHIBBHI', 0x0202, 16, 20, 1, 0, 1, 1) + struct.pack('<I', 0x0100)  # 1 type chunk follows; varies by density
    cfg = bytearray(64); struct.pack_into('<I', cfg, 0, 64); struct.pack_into('<H', cfg, 14, 640); struct.pack_into('<H', cfg, 24, 4)
    entry = struct.pack('<HHI', 8, 0, 0) + struct.pack('<HBBI', 8, 0, T_STR, 0)
    tchunk = struct.pack('<HHIBBHII', 0x0201, 84, 84 + 4 + len(entry), 1, 0, 0, 1, 84 + 4) + bytes(cfg) + struct.pack('<I', 0) + entry
    name = PKG.encode('utf-16-le').ljust(256, b'\0')
    head_len = 288
    pkg_body = tpool + kpool + spec + tchunk
    pkg = struct.pack('<HHII', 0x0200, head_len, head_len + len(pkg_body), 0x7f) + name + \
        struct.pack('<IIIII', head_len, 1, head_len + len(tpool), 1, 0) + pkg_body
    return struct.pack('<HHII', 0x0002, 12, 12 + len(gpool) + len(pkg), 1) + gpool + pkg

# ----------------------------------------------------------------------------------------------
# classes.dex (format 035), written directly
def uleb(v):
    out = bytearray()
    while True:
        b = v & 0x7f; v >>= 7
        if v: out.append(b | 0x80)
        else: out.append(b); return bytes(out)

def shorty_char(t): return 'L' if t[0] in 'L[' else t
class Dex:
    def __init__(self): self.strings, self.types, self.protos, self.fields, self.methods = set(), set(), set(), set(), set()
    def T(self, t): self.types.add(t); self.strings.add(t); return t
    def P(self, ret, params):
        self.T(ret); [self.T(p) for p in params]
        self.strings.add(shorty_char(ret) + ''.join(shorty_char(p) for p in params)); k = (ret, tuple(params)); self.protos.add(k); return k
    def M(self, cls, name, ret, *params): self.T(cls); self.strings.add(name); k = (cls, name, self.P(ret, params)); self.methods.add(k); return k
    def F(self, cls, name, typ): self.T(cls); self.T(typ); self.strings.add(name); k = (cls, name, typ); self.fields.add(k); return k
    def S(self, s): self.strings.add(s); return s

def build_dex():
    d = Dex()
    ME, ACT, WV, WS, WIN, VIEW = 'L' + ACTIVITY.replace('.', '/') + ';', 'Landroid/app/Activity;', 'Landroid/webkit/WebView;', 'Landroid/webkit/WebSettings;', 'Landroid/view/Window;', 'Landroid/view/View;'
    V, Z, I, STR = 'V', 'Z', 'I', 'Ljava/lang/String;'
    m = dict(
        act_init=d.M(ACT, '<init>', V), act_onCreate=d.M(ACT, 'onCreate', V, 'Landroid/os/Bundle;'), getWindow=d.M(ACT, 'getWindow', WIN),
        addFlags=d.M(WIN, 'addFlags', V, I), getDecorView=d.M(WIN, 'getDecorView', VIEW), setSUV=d.M(VIEW, 'setSystemUiVisibility', V, I),
        wv_init=d.M(WV, '<init>', V, 'Landroid/content/Context;'), getSettings=d.M(WV, 'getSettings', WS),
        setJS=d.M(WS, 'setJavaScriptEnabled', V, Z), setDom=d.M(WS, 'setDomStorageEnabled', V, Z), setGesture=d.M(WS, 'setMediaPlaybackRequiresUserGesture', V, Z),
        setBg=d.M(WV, 'setBackgroundColor', V, I), setContent=d.M(ACT, 'setContentView', V, VIEW), loadUrl=d.M(WV, 'loadUrl', V, STR),
        act_focus=d.M(ACT, 'onWindowFocusChanged', V, Z), act_pause=d.M(ACT, 'onPause', V), act_resume=d.M(ACT, 'onResume', V),
        wv_pause=d.M(WV, 'onPause', V), wv_resume=d.M(WV, 'onResume', V), act_back=d.M(ACT, 'onBackPressed', V),
        evalJs=d.M(WV, 'evaluateJavascript', V, STR, 'Landroid/webkit/ValueCallback;'),
        my_init=d.M(ME, '<init>', V), my_hide=d.M(ME, 'hideBars', V), my_onCreate=d.M(ME, 'onCreate', V, 'Landroid/os/Bundle;'),
        my_focus=d.M(ME, 'onWindowFocusChanged', V, Z), my_pause=d.M(ME, 'onPause', V), my_resume=d.M(ME, 'onResume', V), my_back=d.M(ME, 'onBackPressed', V),
    )
    fw = d.F(ME, 'w', WV)
    url = d.S('file:///android_asset/index.html')
    js = d.S("dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));dispatchEvent(new KeyboardEvent('keyup',{code:'Escape'}))")
    # ---- method bodies: (name key, access, registers, ins, outs, instructions)
    IMM = 0x1706  # LAYOUT_STABLE | HIDE_NAVIGATION | FULLSCREEN | LAYOUT_HIDE_NAV | LAYOUT_FULLSCREEN | IMMERSIVE_STICKY
    bodies = [
        (m['my_init'], 0x10001, 1, 1, 1, [('invoke', 0x70, m['act_init'], [0]), ('ret',)]),
        (m['my_hide'], 0x0002, 3, 1, 2, [
            ('invoke', 0x6e, m['getWindow'], [2]), ('mro', 0), ('invoke', 0x6e, m['getDecorView'], [0]), ('mro', 0),
            ('const16', 1, IMM), ('invoke', 0x6e, m['setSUV'], [0, 1]), ('ret',)]),
        (m['my_onCreate'], 0x0004, 5, 2, 2, [
            ('invoke', 0x6f, m['act_onCreate'], [3, 4]),
            ('invoke', 0x6e, m['getWindow'], [3]), ('mro', 0), ('const16', 1, 0x0480), ('invoke', 0x6e, m['addFlags'], [0, 1]),  # keep screen on + fullscreen
            ('new', 0, WV), ('invoke', 0x70, m['wv_init'], [0, 3]), ('iput', 0, 3, fw),
            ('const32', 1, 0xff070b14), ('invoke', 0x6e, m['setBg'], [0, 1]),
            ('invoke', 0x6e, m['getSettings'], [0]), ('mro', 1), ('const4', 2, 1),
            ('invoke', 0x6e, m['setJS'], [1, 2]), ('invoke', 0x6e, m['setDom'], [1, 2]),
            ('const4', 2, 0), ('invoke', 0x6e, m['setGesture'], [1, 2]),
            ('invoke', 0x6e, m['setContent'], [3, 0]), ('invoke', 0x70, m['my_hide'], [3]),
            ('cstr', 1, url), ('invoke', 0x6e, m['loadUrl'], [0, 1]), ('ret',)]),
        (m['my_focus'], 0x0001, 2, 2, 2, [
            ('invoke', 0x6f, m['act_focus'], [0, 1]), ('ifeqz', 1, 'end'), ('invoke', 0x70, m['my_hide'], [0]), ('label', 'end'), ('ret',)]),
        (m['my_pause'], 0x0004, 2, 1, 1, [
            ('invoke', 0x6f, m['act_pause'], [1]), ('iget', 0, 1, fw), ('ifeqz', 0, 'end'), ('invoke', 0x6e, m['wv_pause'], [0]), ('label', 'end'), ('ret',)]),
        (m['my_resume'], 0x0004, 2, 1, 1, [
            ('invoke', 0x6f, m['act_resume'], [1]), ('iget', 0, 1, fw), ('ifeqz', 0, 'skip'), ('invoke', 0x6e, m['wv_resume'], [0]), ('label', 'skip'),
            ('invoke', 0x70, m['my_hide'], [1]), ('ret',)]),
        (m['my_back'], 0x0001, 4, 1, 3, [  # back button opens / closes the in-game menu
            ('iget', 0, 3, fw), ('ifeqz', 0, 'sup'), ('cstr', 1, js), ('const4', 2, 0), ('invoke', 0x6e, m['evalJs'], [0, 1, 2]), ('ret',),
            ('label', 'sup'), ('invoke', 0x6f, m['act_back'], [3]), ('ret',)]),
    ]
    for s in d.strings: assert all(ord(c) < 128 for c in s), s
    # ---- sorted id tables
    strings = sorted(d.strings); si = {s: i for i, s in enumerate(strings)}
    types = sorted(d.types, key=lambda t: si[t]); ti = {t: i for i, t in enumerate(types)}
    protos = sorted(d.protos, key=lambda p: (ti[p[0]], [ti[x] for x in p[1]])); pi = {p: i for i, p in enumerate(protos)}
    fields = sorted(d.fields, key=lambda f: (ti[f[0]], si[f[1]], ti[f[2]])); fi = {f: i for i, f in enumerate(fields)}
    methods = sorted(d.methods, key=lambda k: (ti[k[0]], si[k[1]], pi[k[2]])); mi = {k: i for i, k in enumerate(methods)}

    SIZES = {'invoke': 3, 'mro': 1, 'const4': 1, 'const16': 2, 'const32': 3, 'new': 2, 'cstr': 2, 'iput': 2, 'iget': 2, 'ifeqz': 2, 'ret': 1, 'label': 0}
    def assemble(ins):
        pos, labels = 0, {}
        for x in ins:
            if x[0] == 'label': labels[x[1]] = pos
            pos += SIZES[x[0]]
        out, pos = [], 0
        for x in ins:
            op = x[0]
            if op == 'invoke':
                regs = x[3]; n = len(regs); r = regs + [0] * (5 - n)
                out += [(n << 12) | ((r[4] if n == 5 else 0) << 8) | x[1], mi[x[2]], r[0] | (r[1] << 4) | (r[2] << 8) | (r[3] << 12)]
            elif op == 'mro': out += [(x[1] << 8) | 0x0c]
            elif op == 'const4': out += [((x[2] & 0xf) << 12) | (x[1] << 8) | 0x12]
            elif op == 'const16': out += [(x[1] << 8) | 0x13, x[2] & 0xffff]
            elif op == 'const32': out += [(x[1] << 8) | 0x14, x[2] & 0xffff, (x[2] >> 16) & 0xffff]
            elif op == 'new': out += [(x[1] << 8) | 0x22, ti[x[2]]]
            elif op == 'cstr': out += [(x[1] << 8) | 0x1a, si[x[2]]]
            elif op == 'iput': out += [(x[2] << 12) | (x[1] << 8) | 0x5b, fi[x[3]]]
            elif op == 'iget': out += [(x[2] << 12) | (x[1] << 8) | 0x54, fi[x[3]]]
            elif op == 'ifeqz': out += [(x[1] << 8) | 0x38, (labels[x[2]] - pos) & 0xffff]
            elif op == 'ret': out += [0x000e]
            pos += SIZES[op]
        assert len(out) == pos
        return out

    # ---- layout
    n_s, n_t, n_p, n_f, n_m = len(strings), len(types), len(protos), len(fields), len(methods)
    off = 0x70
    o_str = off; off += 4 * n_s
    o_typ = off; off += 4 * n_t
    o_pro = off; off += 12 * n_p
    o_fld = off; off += 8 * n_f
    o_met = off; off += 8 * n_m
    o_cls = off; off += 32
    data_off = off
    data = bytearray()
    def align(n):
        while (data_off + len(data)) % n: data.append(0)
    # code items
    code_off = {}; o_code = None
    for (mk, acc, regs, ins, outs, insns) in bodies:
        align(4)
        if o_code is None: o_code = data_off + len(data)
        u = assemble(insns); code_off[mk] = data_off + len(data)
        data.extend(struct.pack('<HHHHII', regs, ins, outs, 0, 0, len(u)) + struct.pack('<%dH' % len(u), *u))
    # type lists (proto parameters)
    align(4); o_tl = data_off + len(data); tl_off = {}
    for p in protos:
        if not p[1] or p[1] in tl_off: continue
        align(4); tl_off[p[1]] = data_off + len(data)
        data.extend(struct.pack('<I', len(p[1])) + b''.join(struct.pack('<H', ti[t]) for t in p[1]))
    # string data
    o_sd = data_off + len(data); sd_off = []
    for s in strings:
        sd_off.append(data_off + len(data)); data.extend(uleb(len(s)) + s.encode('ascii') + b'\0')
    # class data
    o_cd = data_off + len(data)
    direct = sorted([b for b in bodies if b[1] & 0x10002 or b[0][1] == '<init>'], key=lambda b: mi[b[0]])
    virtual = sorted([b for b in bodies if b not in direct], key=lambda b: mi[b[0]])
    cd = uleb(0) + uleb(1) + uleb(len(direct)) + uleb(len(virtual)) + uleb(fi[fw]) + uleb(0x0002)
    for lst in (direct, virtual):
        prev = 0
        for b in lst: cd += uleb(mi[b[0]] - prev) + uleb(b[1]) + uleb(code_off[b[0]]); prev = mi[b[0]]
    data.extend(cd)
    # map list
    align(4); o_map = data_off + len(data)
    items = [(0x0000, 1, 0), (0x0001, n_s, o_str), (0x0002, n_t, o_typ), (0x0003, n_p, o_pro), (0x0004, n_f, o_fld), (0x0005, n_m, o_met),
             (0x0006, 1, o_cls), (0x2001, len(bodies), o_code), (0x1001, len(tl_off), o_tl), (0x2002, n_s, o_sd), (0x2000, 1, o_cd), (0x1000, 1, o_map)]
    items = sorted([i for i in items if i[1]], key=lambda i: i[2])
    data.extend(struct.pack('<I', len(items)) + b''.join(struct.pack('<HHII', t, 0, n, o) for (t, n, o) in items))
    # id tables
    ids = bytearray()
    ids += b''.join(struct.pack('<I', o) for o in sd_off)
    ids += b''.join(struct.pack('<I', si[t]) for t in types)
    ids += b''.join(struct.pack('<III', si[shorty_char(p[0]) + ''.join(shorty_char(x) for x in p[1])], ti[p[0]], tl_off.get(p[1], 0)) for p in protos)
    ids += b''.join(struct.pack('<HHI', ti[f[0]], ti[f[2]], si[f[1]]) for f in fields)
    ids += b''.join(struct.pack('<HHI', ti[k[0]], pi[k[2]], si[k[1]]) for k in methods)
    ids += struct.pack('<IIIIIIII', ti[ME], 0x0001, ti[ACT], 0, 0xffffffff, 0, o_cd, 0)
    assert 0x70 + len(ids) == data_off
    size = data_off + len(data)
    header = bytearray(b'dex\n035\0' + b'\0' * 24 + struct.pack('<IIIIII', size, 0x70, 0x12345678, 0, 0, o_map) +
                       struct.pack('<IIIIIIIIIIIIII', n_s, o_str, n_t, o_typ, n_p, o_pro, n_f, o_fld, n_m, o_met, 1, o_cls, len(data), data_off))
    assert len(header) == 0x70
    dex = header + ids + data
    dex[12:32] = hashlib.sha1(dex[32:]).digest()
    dex[8:12] = struct.pack('<I', zlib.adler32(bytes(dex[12:])) & 0xffffffff)
    return bytes(dex)

# ----------------------------------------------------------------------------------------------
# zip writer (stored entries 4-byte aligned, as Android requires for resources.arsc)
def build_zip(entries):
    out = bytearray(); central = bytearray(); DOS_TIME, DOS_DATE = 0, (1 << 5) | 1  # 1980-01-01
    for name, payload, store in entries:
        nb = name.encode('ascii'); crc = zlib.crc32(payload) & 0xffffffff
        if store: method, comp = 0, payload
        else: c = zlib.compressobj(9, zlib.DEFLATED, -15); comp = c.compress(payload) + c.flush(); method = 8
        extra = b''
        if store:
            pad = (4 - (len(out) + 30 + len(nb)) % 4) % 4; extra = b'\0' * pad
        local = len(out)
        out += struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, 0, method, DOS_TIME, DOS_DATE, crc, len(comp), len(payload), len(nb), len(extra)) + nb + extra + comp
        central += struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, 20, 20, 0, method, DOS_TIME, DOS_DATE, crc, len(comp), len(payload), len(nb), 0, 0, 0, 0, 0, local) + nb
    cd_off = len(out); out += central
    out += struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, len(entries), len(entries), len(central), cd_off, 0)
    return bytes(out)

# ----------------------------------------------------------------------------------------------
# APK Signature Scheme v2
def lp(b): return struct.pack('<I', len(b)) + b
def v2_digest(contents, cd, eocd):
    chunks = []
    for sec in (contents, cd, eocd):
        for i in range(0, len(sec), 1 << 20):
            ch = sec[i:i + (1 << 20)]; chunks.append(hashlib.sha256(b'\xa5' + struct.pack('<I', len(ch)) + ch).digest())
    return hashlib.sha256(b'\x5a' + struct.pack('<I', len(chunks)) + b''.join(chunks)).digest()

def sign_v2(apk, key, cert_der):
    eocd_off = apk.rfind(b'PK\x05\x06'); cd_size, cd_off = struct.unpack('<II', apk[eocd_off + 12:eocd_off + 20])
    contents, cd, eocd = apk[:cd_off], apk[cd_off:eocd_off], apk[eocd_off:]
    digest = v2_digest(contents, cd, eocd)
    signed_data = lp(lp(struct.pack('<I', 0x0103) + lp(digest))) + lp(lp(cert_der)) + lp(b'')
    sig = key.sign(signed_data, padding.PKCS1v15(), hashes.SHA256())
    pub = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    signer = lp(signed_data) + lp(lp(struct.pack('<I', 0x0103) + lp(sig))) + lp(pub)
    value = lp(lp(signer))
    pairs = struct.pack('<Q', 4 + len(value)) + struct.pack('<I', 0x7109871a) + value
    bsize = len(pairs) + 8 + 16
    block = struct.pack('<Q', bsize) + pairs + struct.pack('<Q', bsize) + b'APK Sig Block 42'
    return contents + block + cd + eocd[:16] + struct.pack('<I', cd_off + len(block)) + eocd[20:]

def signing_key():
    kd = os.path.join(HERE, 'keys'); os.makedirs(kd, exist_ok=True)
    kp, cp = os.path.join(kd, 'release-key.pem'), os.path.join(kd, 'release-cert.pem')
    if os.path.exists(kp) and os.path.exists(cp):
        key = serialization.load_pem_private_key(open(kp, 'rb').read(), None); cert = x509.load_pem_x509_certificate(open(cp, 'rb').read())
    else:
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Shahr-e Bi-Payan'), x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'Shahr-e Bi-Payan Game')])
        now = datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now).not_valid_after(now + datetime.timedelta(days=365 * 30)).sign(key, hashes.SHA256()))
        open(kp, 'wb').write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        open(cp, 'wb').write(cert.public_bytes(serialization.Encoding.PEM))
    return key, cert.public_bytes(serialization.Encoding.DER)

# ----------------------------------------------------------------------------------------------
def main():
    html_path = os.path.join(ROOT, 'release', 'shahr-bi-payan.html')
    icon_path = os.path.join(HERE, 'icon.png')
    html, icon = open(html_path, 'rb').read(), open(icon_path, 'rb').read()
    entries = [
        ('AndroidManifest.xml', binary_xml(manifest_tree()), False),
        ('classes.dex', build_dex(), False),
        ('resources.arsc', resources_arsc(), True),
        (ICON_PATH, icon, True),
        ('assets/index.html', html, False),
    ]
    key, cert = signing_key()
    apk = sign_v2(build_zip(entries), key, cert)
    out = os.path.join(ROOT, 'release', 'shahr-bi-payan.apk')
    open(out, 'wb').write(apk)
    print(out, '%.2f MB' % (len(apk) / 1048576), 'cert sha256', hashlib.sha256(cert).hexdigest()[:16])

if __name__ == '__main__':
    main()
