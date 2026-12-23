"""Nhận diện khung hình bằng CLIP chạy hoàn toàn trên máy (không mạng, không ghi khung hình ra đĩa).
Gốc: Renew Codex local-clip/scan.py. Khác bản gốc: chạy được cả Windows và Linux, đường dẫn model/thư viện truyền vào,
đọc clip dài theo luồng (bản gốc âm thầm bỏ phần sau giây 125), báo tiến độ từng clip, có chế độ --check.

  python -I -B scan.py --check MODEL_DIR LIB_DIR           -> một dòng JSON trạng thái
  python -I -B scan.py FFMPEG MODEL_DIR LIB_DIR  < job.json -> mỗi clip một dòng JSON {"i":0,"rows":[...]}
job.json: {"labels":[...],"prompts":[...],"product":5,"fps":2,"items":[{"file","inSec","outSec"}]}
"""
import json, os, subprocess, sys
from pathlib import Path

check = sys.argv[1] == '--check'
root, lib = Path(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else ''
if lib and os.path.isdir(lib):
    sys.path.insert(0, lib)
try:
    import numpy as np
    import onnxruntime as ort
    import tokenizers
    from tokenizers import Tokenizer
    if not hasattr(Tokenizer, 'enable_padding'):  # bản tokenizers đổi API: báo ngay khi kiểm, không chờ tới lúc nhận diện
        raise ImportError(f'tokenizers {tokenizers.__version__} không tương thích, cần 0.22.2')
except Exception as e:  # thư viện thiếu hoặc dựng cho phiên bản Python khác
    print(json.dumps({'ok': False, 'code': 'LIB_MISSING', 'error': str(e)[:400], 'python': sys.version.split()[0]}))
    sys.exit(0 if check else 3)
if check:
    print(json.dumps({'ok': True, 'python': sys.version.split()[0], 'onnxruntime': ort.__version__, 'tokenizers': tokenizers.__version__, 'numpy': np.__version__, 'providers': ort.get_available_providers()}))
    sys.exit(0)

options = ort.SessionOptions()
options.intra_op_num_threads = max(1, min(4, os.cpu_count() or 4))


def model(kind):
    return ort.InferenceSession(str(root / (kind + '_model_quantized.onnx')), options, providers=['CPUExecutionProvider'])


def normalize(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9)


job = json.loads(sys.stdin.buffer.read())
labels, product, fps = job['labels'], int(job['product']), float(job.get('fps', 2))
tok = Tokenizer.from_file(str(root / 'tokenizer.json'))
tok.enable_padding(pad_id=49407)
batch = tok.encode_batch(job['prompts'])
inputs = {'input_ids': np.array([x.ids for x in batch], dtype=np.int64), 'attention_mask': np.array([x.attention_mask for x in batch], dtype=np.int64)}
text = model('text')
vectors = normalize(text.run(None, {i.name: inputs[i.name] for i in text.get_inputs()})[0])
del text
vision = model('vision')
SIZE = 224 * 224 * 3
VF = f'fps={fps},scale=224:224:force_original_aspect_ratio=decrease,pad=224:224:(ow-iw)/2:(oh-ih)/2:color=0x7c7568'


def scan(m):
    args = [sys.argv[1], '-v', 'error', '-protocol_whitelist', 'file,pipe', '-ss', str(m['inSec']), '-t', str(m['outSec'] - m['inSec']), '-i', m['file'], '-an', '-vf', VF, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']
    p = subprocess.Popen(args, stdout=subprocess.PIPE, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    rows = []
    while True:
        buf = p.stdout.read(SIZE * 4)
        n = len(buf) // SIZE
        if not n:
            break
        frames = np.frombuffer(buf[:n * SIZE], np.uint8).reshape(-1, 224, 224, 3)
        x = frames.astype(np.float32) / 255
        x -= [0.48145466, 0.4578275, 0.40821073]
        x /= [0.26862954, 0.26130258, 0.27577711]
        emb = normalize(vision.run(None, {'pixel_values': x.transpose(0, 3, 1, 2)})[0])
        for frame, row in zip(frames, emb @ vectors.T):
            center = frame[:, 54:170].astype(np.float32)
            light = center.mean(2)
            rgb = float(((np.ptp(center, axis=2) > 65) & (light > 60)).mean())
            glare = float((light[:44] > 150).mean()) + float((light[-32:] > 160).mean()) / 2
            rows.append(dict(label=labels[int(row.argmax())], margin=round(float(row[:product].max()) - float(row[product:].max()), 4), hero=round(float(row[0]) - float(row[1:].max()), 4), rgb=round(rgb, 4), glare=round(glare, 4)))
    if p.wait() != 0 and not rows:
        raise RuntimeError('ffmpeg không đọc được ' + os.path.basename(m['file']))
    return rows


for i, m in enumerate(job['items']):
    print(json.dumps({'i': i, 'rows': scan(m)}), flush=True)
