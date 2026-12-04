"""PEFT LoRA (safetensors, Qwen2) -> llama.cpp / Ollama GGUF LoRA adapter. numpy only."""
import json, struct, sys, numpy as np
src, out, alpha = sys.argv[1], sys.argv[2], float(sys.argv[3])
Q8 = len(sys.argv) > 4 and sys.argv[4] == 'q8_0'
def q8(a):
    x = a.astype('<f4').reshape(-1, 32)
    d = np.abs(x).max(axis=1) / 127.0
    q = np.where(d[:, None] > 0, np.round(x / np.where(d == 0, 1, d)[:, None]), 0).astype('i1')
    blk = np.zeros(x.shape[0], dtype=[('d', '<f2'), ('qs', 'i1', 32)]); blk['d'] = d.astype('<f2'); blk['qs'] = q
    return blk.tobytes()
f = open(src, 'rb'); n = struct.unpack('<Q', f.read(8))[0]; hdr = json.loads(f.read(n)); base = 8 + n
hdr.pop('__metadata__', None)
MAP = {'self_attn.q_proj': 'attn_q', 'self_attn.k_proj': 'attn_k', 'self_attn.v_proj': 'attn_v', 'self_attn.o_proj': 'attn_output',
       'mlp.gate_proj': 'ffn_gate', 'mlp.up_proj': 'ffn_up', 'mlp.down_proj': 'ffn_down'}
tensors = []
for k, v in hdr.items():
    # base_model.model.model.layers.{i}.{mod}.lora_{A|B}.weight
    p = k.split('.'); i = int(p[4]); mod = f'{p[5]}.{p[6]}'; ab = p[7][-1].lower()
    name = f'blk.{i}.{MAP[mod]}.weight.lora_{ab}'
    assert v['dtype'] == 'F32'
    s, e = v['data_offsets']; f.seek(base + s)
    a = np.frombuffer(f.read(e - s), dtype='<f4').reshape(v['shape'])
    if not Q8: a = a.astype('<f2')
    tensors.append((name, a))
tensors.sort(key=lambda t: (int(t[0].split('.')[1]), t[0]))
def s_(x): b = x.encode(); return struct.pack('<Q', len(b)) + b
kv = [('general.architecture', 8, 'qwen2'), ('general.type', 8, 'adapter'), ('general.name', 8, 'Wren React import (LoRA)'),
      ('adapter.type', 8, 'lora'), ('adapter.lora.alpha', 6, alpha), ('general.alignment', 4, 32)]
o = open(out, 'wb')
o.write(b'GGUF' + struct.pack('<IQQ', 3, len(tensors), len(kv)))
for key, t, val in kv:
    o.write(s_(key) + struct.pack('<I', t))
    o.write(s_(val) if t == 8 else struct.pack('<f', val) if t == 6 else struct.pack('<I', val))
off = 0; offs = []; blobs = []
for name, a in tensors:
    ne = list(reversed(a.shape))
    data = q8(a) if Q8 else a.tobytes(); blobs.append(data)
    o.write(s_(name) + struct.pack('<I', len(ne)) + b''.join(struct.pack('<Q', d) for d in ne) + struct.pack('<IQ', 8 if Q8 else 1, off))
    offs.append(off); off += len(data); off += (-off) % 32
pos = o.tell(); o.write(b'\0' * ((-pos) % 32))
start = o.tell()
for data, want in zip(blobs, offs):
    cur = o.tell() - start; o.write(b'\0' * (want - cur)); o.write(data)
o.close(); print(f'{len(tensors)} tensors -> {out}')
