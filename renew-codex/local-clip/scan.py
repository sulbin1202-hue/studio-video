"""Offline Gaming PC classifier. All input frames stay in memory."""
import json, subprocess, sys
from pathlib import Path
root = Path(__file__).resolve().parent
sys.path.insert(0, str(root / 'offline-lib'))
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

options = ort.SessionOptions()
options.intra_op_num_threads = 4
def model(kind):
    return ort.InferenceSession(str(root / (kind + '_model_quantized.onnx')), options, providers=['CPUExecutionProvider'])

def normalize(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9)

labels = ['PC RGB','GPU','Fans','RAM','Cooler','Assembly','Shop','Other']
prompts = [
 'product photo of a complete gaming PC tower with RGB lighting in a glass case',
 'close up of a graphics card inside a gaming computer',
 'close up of glowing RGB computer cooling fans',
 'close up of RGB memory RAM sticks',
 'close up of a liquid CPU cooler and tubes inside a gaming PC',
 'a hand assembling a computer with loose cables and tools',
 'store shelves, advertising posters and a wall above a desk',
 'an unrelated object or empty background']
tok = Tokenizer.from_file(str(root / 'tokenizer.json'))
tok.enable_padding(pad_id=49407)
batch = tok.encode_batch(prompts)
ids = np.array([x.ids for x in batch], dtype=np.int64)
mask = np.array([x.attention_mask for x in batch], dtype=np.int64)
text = model('text')
inputs = {'input_ids':ids, 'attention_mask':mask}
vectors = normalize(text.run(None,{i.name:inputs[i.name] for i in text.get_inputs()})[0])
del text
vision = model('vision')
def scan(m):
    args = [sys.argv[1],'-v','error','-protocol_whitelist','file,pipe','-ss',str(m['inSec']),'-t',str(min(125,m['outSec']-m['inSec'])),'-i',m['file'],'-an','-vf','fps=2,scale=224:224:force_original_aspect_ratio=decrease,pad=224:224:(ow-iw)/2:(oh-ih)/2:color=0x7c7568','-pix_fmt','rgb24','-f','rawvideo','pipe:1']
    buf = subprocess.check_output(args, creationflags=subprocess.CREATE_NO_WINDOW)
    frames = np.frombuffer(buf, np.uint8).reshape(-1,224,224,3)
    result = []
    for i in range(0,len(frames),4):
        x=frames[i:i+4].astype(np.float32)/255
        x-=[0.48145466,0.4578275,0.40821073]
        x/=[0.26862954,0.26130258,0.27577711]
        embeddings=normalize(vision.run(None,{'pixel_values':x.transpose(0,3,1,2)})[0])
        for frame,row in zip(frames[i:i+4],embeddings @ vectors.T):
            center=frame[:,54:170].astype(np.float32)
            light=center.mean(2)
            rgb=float(((np.ptp(center,axis=2)>65)&(light>60)).mean())
            glare=float((light[:44]>150).mean())+float((light[-32:]>160).mean())/2
            product=float(row[:5].max())
            result.append(dict(rgb=round(rgb,4),glare=round(glare,4),label=labels[int(row.argmax())],margin=round(product-float(row[5:].max()),4),hero=round(float(row[0])-float(row[1:].max()),4)))
    return result
data=json.loads(sys.stdin.buffer.read())
print(json.dumps([scan(m) for m in data]))
