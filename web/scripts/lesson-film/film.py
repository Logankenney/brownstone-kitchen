# Runner for the Baker's Education lesson films.
#   python film.py vo <id>                 narration (voice 92), shot lengths, captions
#   python film.py render <id> <shot> [fps] [every]   frames for one shot (ONLY=1,5,9 renders just those)
#   python film.py cards <id>              title, end card and chips
#   python film.py assemble <id>           mp4, captioned review copy and poster
import sys, os, json, re, subprocess, wave, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.environ.get('FILM', '/tmp/film/out'); FPS = 6
PIPER = '/tmp/tts/venv/bin/piper'; VOICE = '/tmp/tts/lt/en-us-libritts-high.onnx'
TITLE_LEN, END_LEN, LEAD, TAIL = 4.0, 3.5, .5, .9

def d(lid): p = f'{ROOT}/{lid}'; os.makedirs(p, exist_ok=True); return p
def spec(lid):
    import importlib.util
    import lessons; return lessons.L[lid], lessons

WORDS = {'one': '1', 'two': '2', 'three': '3', 'four': '4', 'five': '5', 'six': '6', 'seven': '7', 'eight': '8', 'ten': '10', 'twelve': '12',
         'fifteen': '15', 'twenty': '20', 'fifty': '50', 'hundred': '100'}
def caption_text(s, extra):
    for k, v in extra.items(): s = s.replace(k, v)
    out = []; ws = s.split()
    UNITS = {'grams', 'gram', 'hours', 'hour', 'days', 'minutes', 'degrees', 'months', 'millimeter', 'to', 'of', 'weeks', 'times', 'twice'}
    for i, w in enumerate(ws):
        core = w.rstrip('.,:;'); tail = w[len(core):]
        nxt = ws[i + 1].rstrip('.,:;') if i + 1 < len(ws) else ''; prv = ws[i - 1] if i else ''
        if core == 'One' and nxt == 'to': core = 'one'
        num = core in WORDS and (nxt in UNITS or nxt in WORDS or prv in ('to', 'Day', 'day', 'at') or tail == '' and nxt == 'and' or nxt == 'or' and i + 2 < len(ws) and ws[i + 2] in WORDS)
        out.append(WORDS[core] + tail if num else w)   # "a week or two" stays words; "50 grams" and "4 to 6 hours" become digits
    s = ' '.join(out)
    return s.replace('1 to 1 to 1', '1:1:1').replace('1 to 2 to 2', '1:2:2').replace('1 to 5 to 5', '1:5:5').replace('one to', '1 to')

def say(text, path):
    subprocess.run([PIPER, '-m', VOICE, '--speaker', '92', '--length-scale', '1.08', '-f', path], input=text.encode(), capture_output=True, check=True)
    import numpy as np
    w = wave.open(path); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    nz = np.where(np.abs(x) > .01)[0]; return x[max(0, nz[0] - 200): nz[-1] + 400], w.getframerate()

def vo(lid):
    import numpy as np
    L, _ = spec(lid); out = d(lid); caps = L.get('captions', {})
    title_line = f"Lesson {['one','two','three','four','five','six','seven','eight'][L['n'] - 1]}. {L['title']}."
    parts = [('title', title_line, None)] + [(f's{i}', s[0], s[1]) for i, s in enumerate(L['shots'])]
    clips = []; SR = None
    for k, text, _ in parts:
        sents = []
        for sent in re.split(r'(?<=[.!?])\s+', text):
            x, SR = say(sent, f'{out}/tmp.wav'); sents.append((sent, x))
        clips.append((k, sents))
    # timeline
    t = 0.; plan = []; cues = []; segs = []
    for k, sents in clips:
        vlen = sum(len(x) / SR for _, x in sents) + .35 * (len(sents) - 1)
        seg = TITLE_LEN if k == 'title' else round(LEAD + vlen + TAIL, 2)
        if k == 'title': seg = max(seg, vlen + 1.4)
        segs.append((k, t, seg, sents)); t += seg
    total = t + END_LEN
    track = np.zeros(int(total * SR) + SR, np.float32)
    for k, t0, seg, sents in segs:
        tt = t0 + (.7 if k == 'title' else LEAD)
        for sent, x in sents:
            i = int(tt * SR); track[i:i + len(x)] += x * .85; dur = len(x) / SR
            sent = caption_text(sent, caps)   # digits and ratios first, so a ratio never splits across two captions
            words = sent.split(); chunks = []; cur = ''; target = len(sent) / math.ceil(len(sent) / 42)
            for wd in words:
                if cur and (len(cur) + len(wd) + 1 > 44 or len(cur) >= target): chunks.append(cur); cur = wd
                else: cur = (cur + ' ' + wd).strip()
            chunks.append(cur); tot = sum(len(c) for c in chunks); c0 = tt
            for j, c in enumerate(chunks):
                c1 = c0 + dur * len(c) / tot; cues.append((c0, c1 + (.15 if j == len(chunks) - 1 else 0), c)); c0 = c1
            tt += dur + .35
    rng = np.random.default_rng(1); tone = rng.normal(0, 1, len(track)).astype(np.float32)
    track += np.convolve(tone, np.ones(60) / 60, 'same') * .004; track = np.clip(track, -1, 1)
    w = wave.open(f'{out}/voiceover.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((track * 32767).astype(np.int16).tobytes()); w.close()
    fmt = lambda s: f'{int(s // 3600):02d}:{int(s % 3600 // 60):02d}:{s % 60:06.3f}'
    with open(f'{out}/{lid}.vtt', 'w') as f:
        f.write('WEBVTT\n\n')
        for i, (a, b, c) in enumerate(cues): f.write(f'{i + 1}\n{fmt(a)} --> {fmt(b)}\n{c}\n\n')
    json.dump({'segs': [(k, t0, seg) for k, t0, seg, _ in segs], 'total': total}, open(f'{out}/plan.json', 'w'), indent=1)
    os.remove(f'{out}/tmp.wav'); print(lid, f'{total:.1f}s', [round(s[2], 1) for s in segs])

def render(lid, shot, fps=FPS, every=1):
    import bpy, studio as T
    L, _ = spec(lid); plan = json.load(open(f'{d(lid)}/plan.json'))
    seg = dict((k, s) for k, _, s in plan['segs'])[f's{shot}']
    c = T.stage(); up = L['shots'][shot][2](c)
    bpy.context.scene.cycles.samples = int(os.environ.get('SAMPLES', 10))
    n = int(math.ceil(seg * fps)) + 1; fr = f'{d(lid)}/frames'; os.makedirs(fr, exist_ok=True)
    only = [int(x) for x in os.environ['ONLY'].split(',')] if os.environ.get('ONLY') else range(0, n, every)
    for f in only:
        p = f'{fr}/s{shot}_{f:04d}.png'
        if os.path.exists(p): continue
        t = f / fps; up(min(1, t / seg), t)
        bpy.context.scene.render.filepath = p; t0 = time.time(); bpy.ops.render.render(write_still=True)
        print(f'{lid} s{shot} {f}/{n} {time.time() - t0:.1f}s', flush=True)

def cards(lid):
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    L, lessons = spec(lid); out = d(lid); F = '/tmp/fonts/'; W, H = 1280, 720
    OAT, INK, INK2, CRUST, DILL, PAPER = (230, 220, 203), (51, 34, 28), (110, 95, 85), (138, 79, 39), (64, 97, 58), (249, 245, 237)
    f = lambda n, s: ImageFont.truetype(F + n + '.ttf', s)
    def card(path, kicker, title, sub):
        im = Image.new('RGB', (W, H), OAT); dr = ImageDraw.Draw(im); dr.rectangle((0, 0, W, 10), fill=DILL)
        size = 92
        while f('fraunces-600', size).getlength(title) > W - 140: size -= 4
        dr.text((W / 2, 250), kicker, font=f('archivo-600', 22), fill=CRUST, anchor='mm')
        dr.text((W / 2, 340), title, font=f('fraunces-600', size), fill=INK, anchor='mm')
        dr.text((W / 2, 440), sub, font=f('fraunces-400', 30), fill=INK2, anchor='mm')
        dr.text((W / 2, 640), 'Brownstone Kitchen', font=f('fraunces-600', 26), fill=DILL, anchor='mm'); im.save(path)
    card(f'{out}/title.png', f"BAKER’S EDUCATION  ·  {L['course'].upper()}  ·  LESSON {L['n']}", L['title'], L['sub'])
    nxt = lessons.NEXT[lid]
    while nxt and lessons.L[nxt] is None: nxt = lessons.NEXT[nxt]
    nl = lessons.L.get(nxt) if nxt else None
    end_sub = ('Next: ' + nl['title'].lower() if nl and nl['course'] == L['course'] else 'Next course: ' + nl['course']) if nl else 'Happy baking'
    if nl and nl['course'] == L['course']: end_sub = 'Next: ' + nl['title'][0] + nl['title'][1:]
    card(f'{out}/end.png', "BAKER’S EDUCATION", L['title'], end_sub)
    for i, s in enumerate(L['shots']):
        if not s[1]: continue
        ft = f('archivo-600', 30); w = int(ft.getlength(s[1])) + 48
        im = Image.new('RGBA', (w + 20, 80), (0, 0, 0, 0))
        sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((10, 14, w + 10, 70), 28, fill=(0, 0, 0, 70)); sh = sh.filter(ImageFilter.GaussianBlur(6))
        im.alpha_composite(sh); dr = ImageDraw.Draw(im)
        dr.rounded_rectangle((10, 10, w + 10, 66), 28, fill=(*PAPER, 235)); dr.text((10 + w / 2, 38), s[1], font=ft, fill=INK, anchor='mm')
        im.save(f'{out}/chip-s{i}.png')

def assemble(lid, fps=FPS):
    out = d(lid); plan = json.load(open(f'{out}/plan.json')); os.makedirs(f'{out}/seg', exist_ok=True)
    ff = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y']; enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', '24']
    fade = lambda n: f'fade=t=in:st=0:d=0.35,fade=t=out:st={n - .35:.2f}:d=0.35'
    names = []
    for k, _, seg in plan['segs'] + [('end', 0, END_LEN)]:
        o = f'{out}/seg/{k}.mp4'; names.append(o)
        if k in ('title', 'end'):
            subprocess.run(ff + ['-loop', '1', '-t', f'{seg}', '-i', f'{out}/{k}.png', '-vf', fade(seg)] + enc + [o], check=True); continue
        chip = f'{out}/chip-{k}.png'; inp = ['-framerate', str(fps), '-i', f'{out}/frames/{k}_%04d.png']
        flt = '[0]minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1,tpad=stop_mode=clone:stop_duration=3[v]'   # a shot a little short of its narration holds its last frame
        if os.path.exists(chip): inp += ['-i', chip]; flt += f';[v][1]overlay=36:28,{fade(seg)}'
        else: flt += f';[v]{fade(seg)}'
        subprocess.run(ff + inp + ['-filter_complex', flt, '-t', f'{seg}'] + enc + [o], check=True)
    open(f'{out}/list.txt', 'w').write(''.join(f"file '{n}'\n" for n in names))
    subprocess.run(ff + ['-f', 'concat', '-safe', '0', '-i', f'{out}/list.txt', '-c', 'copy', f'{out}/video.mp4'], check=True)
    subprocess.run(ff + ['-i', f'{out}/video.mp4', '-i', f'{out}/voiceover.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-shortest', '-movflags', '+faststart', f'{out}/{lid}.mp4'], check=True)
    os.makedirs(f'{out}/fonts', exist_ok=True); subprocess.run(['cp', '/tmp/fonts/archivo-600.ttf', f'{out}/fonts/'])
    style = "FontName=Archivo SemiBold,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=6,Shadow=0,MarginV=34"
    subprocess.run(ff + ['-i', f'{out}/{lid}.mp4', '-vf', f"subtitles={out}/{lid}.vtt:fontsdir={out}/fonts:force_style='{style}'", '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', f'{out}/{lid}-captioned.mp4'], check=True)
    mid = plan['segs'][2][1] + plan['segs'][2][2] / 2
    subprocess.run(ff + ['-ss', f'{mid:.2f}', '-i', f'{out}/{lid}.mp4', '-frames:v', '1', '-q:v', '3', f'{out}/{lid}.jpg'], check=True)
    print('done', lid)

if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'vo': vo(a[2])
    elif a[1] == 'cards': cards(a[2])
    elif a[1] == 'assemble': assemble(a[2])
    elif a[1] == 'render': render(a[2], int(a[3]), float(a[4]) if len(a) > 4 else FPS, int(a[5]) if len(a) > 5 else 1)
