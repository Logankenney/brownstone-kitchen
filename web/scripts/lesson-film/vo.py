import json, re, subprocess, wave, numpy as np
SR = 22050
NUM = {'fifty': '50', 'one': '1', 'two': '2', 'three': '3', 'four': '4', 'five': '5', 'six': '6', 'eight': '8'}
def digits(c):
    out = []
    for w in c.split():
        core = w.rstrip('.,'); tail = w[len(core):]
        out.append(NUM.get(core.lower(), core) + tail if core.lower() in NUM and not core.istitle() else w)
    return ' '.join(out).replace('Lesson three', 'Lesson 3').replace('Day one', 'Day 1')
lines = dict(json.load(open('/tmp/film/lines.json')))
starts = {'title': .6, 'a': 4.6, 'b': 18.6, 'c': 35.5, 'd': 43.5}
TOTAL = 57.0
track = np.zeros(int(TOTAL * SR), np.float32); cues = []
for k, text in lines.items():
    t = starts[k]
    for sent in re.split(r'(?<=[.!?])\s+', text):
        subprocess.run(['/tmp/tts/venv/bin/piper', '-m', '/tmp/tts/lt/en-us-libritts-high.onnx', '--speaker', '14', '--length-scale', '1.08', '-f', '/tmp/film/vo/s.wav'], input=sent.encode(), capture_output=True)
        w = wave.open('/tmp/film/vo/s.wav'); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
        nz = np.where(np.abs(x) > .01)[0]; x = x[max(0, nz[0] - 200): nz[-1] + 400]   # trim silence
        i = int(t * SR); track[i:i + len(x)] += x * .85
        d = len(x) / SR
        # split a long sentence into caption chunks of at most ~42 characters, timed by length
        words = sent.split(); chunks = []; cur = ''
        for wd in words:
            if len(cur) + len(wd) + 1 > 42 and cur: chunks.append(cur); cur = wd
            else: cur = (cur + ' ' + wd).strip()
        chunks.append(cur); tot = sum(len(c) for c in chunks); c0 = t
        for j, c in enumerate(chunks):
            c1 = c0 + d * len(c) / tot; cues.append((c0, c1 + (.15 if j == len(chunks) - 1 else 0), digits(c))); c0 = c1
        t += d + .35
    assert t < starts.get({'title': 'a', 'a': 'b', 'b': 'c', 'c': 'd', 'd': 'x'}[k], TOTAL), (k, t)
# gentle room tone so silences are not dead
rng = np.random.default_rng(1); tone = rng.normal(0, 1, len(track)).astype(np.float32)
tone = np.convolve(tone, np.ones(60) / 60, 'same') * .004; track += tone
track = np.clip(track, -1, 1)
w = wave.open('/tmp/film/voiceover.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((track * 32767).astype(np.int16).tobytes()); w.close()
fmt = lambda s: f'{int(s // 3600):02d}:{int(s % 3600 // 60):02d}:{s % 60:06.3f}'
with open('/tmp/film/first-grow.vtt', 'w') as f:
    f.write('WEBVTT\n\n')
    for i, (a, b, c) in enumerate(cues): f.write(f'{i + 1}\n{fmt(a)} --> {fmt(b)}\n{c}\n\n')
print(len(cues), 'cues'); print(open('/tmp/film/first-grow.vtt').read()[:600])
