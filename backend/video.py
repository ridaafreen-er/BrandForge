"""Render a lightweight, no-API-cost vertical Reel from an approved storyboard."""
import subprocess
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT, FPS = 540, 960, 24  # Instagram Reels require 23-60 FPS

def _font(size):
    candidates = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", r"C:\Windows\Fonts\arial.ttf", "arial.ttf"]
    for path in candidates:
        try: return ImageFont.truetype(path, size)
        except OSError: pass
    return ImageFont.load_default()

def _color(value, fallback):
    if isinstance(value, str) and len(value) == 7 and value.startswith("#"):
        try: return tuple(int(value[i:i+2],16) for i in (1,3,5))
        except ValueError: pass
    return fallback

def _lines(draw, text, font, max_width):
    words = str(text or "").split(); lines=[]; line=""
    for word in words:
        trial=(line+" "+word).strip()
        if line and draw.textbbox((0,0), trial, font=font)[2] > max_width:
            lines.append(line); line=word
        else: line=trial
    if line: lines.append(line)
    return lines

def _safe(text,font):
    try: font.getbbox(text); return text
    except UnicodeEncodeError: return text.encode("ascii","replace").decode("ascii")

def _scene_base(brand, scene, index, count, palette):
    base=_color(palette[index % len(palette)] if palette else None,(20,25,34))
    top=tuple(min(255,int(c*0.62)) for c in base)
    im=Image.new("RGB",(WIDTH,HEIGHT)); d=ImageDraw.Draw(im,"RGBA")
    for y in range(HEIGHT):
        t=y/HEIGHT; col=tuple(int(top[k]*(1-t)+base[k]*t) for k in range(3))
        d.line((0,y,WIDTH,y),fill=col)
    d.ellipse((WIDTH-200,-130,WIDTH+130,200),fill=(255,176,32,22))
    d.rounded_rectangle((34,44,WIDTH-34,HEIGHT-44),radius=26,outline=(255,255,255,48),width=2)
    brand_font=_font(23); d.text((64,78),_safe(str(brand)[:32],brand_font),font=brand_font,fill=(255,255,255,230))
    d.text((64,130),f"SCENE {index+1:02d} / {count:02d}",font=_font(16),fill=(255,190,70,255))
    title=str(scene.get("title") or scene.get("visual") or f"A moment for {brand}").strip()
    caption=str(scene.get("voiceover") or scene.get("visual") or "").strip()
    title_font=_font(42); body_font=_font(23)
    title_lines=_lines(d,_safe(title,title_font),title_font,WIDTH-140)[:4]
    y=285
    for line in title_lines:
        d.text((64,y),line,font=title_font,fill=(255,255,255,255),stroke_width=1,stroke_fill=(0,0,0,60)); y+=56
    d.rounded_rectangle((64,540,WIDTH-64,742),radius=18,fill=(7,10,15,112))
    for n,line in enumerate(_lines(d,_safe(caption,body_font),body_font,WIDTH-150)[:5]):
        d.text((84,570+n*32),line,font=body_font,fill=(238,242,248,255))
    d.rounded_rectangle((64,HEIGHT-105,WIDTH-64,HEIGHT-96),radius=5,fill=(255,255,255,65))
    footer_font=_font(12); d.text((64,HEIGHT-80),"BRANDFORGE  -  MADE FOR YOUR BRAND",font=footer_font,fill=(255,255,255,180))
    return im

def _frame(base, index, count, frame_no, total_frames):
    # The animated progress bar is the only per-frame change, so each scene's background is drawn once.
    im=base.copy(); d=ImageDraw.Draw(im,"RGBA")
    progress=(index+min(1,frame_no/max(1,total_frames-1)))/count
    d.rounded_rectangle((64,HEIGHT-105,64+int((WIDTH-128)*progress),HEIGHT-96),radius=5,fill=(255,176,32,255))
    return im

def render_reel(brand, scenes, palette, path, audio_path=None):
    if not scenes: raise ValueError("The Reel storyboard has no scenes.")
    scenes=scenes[:6]; frames_per_scene=FPS*4  # 4 seconds per scene
    exe=imageio_ffmpeg.get_ffmpeg_exe()
    command=[exe,"-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{WIDTH}x{HEIGHT}","-r",str(FPS),"-i","-"]
    if audio_path:
        command += ["-i",audio_path,"-map","0:v:0","-map","1:a:0","-af","apad","-c:a","aac","-b:a","128k","-shortest"]
    else: command += ["-an"]
    command += ["-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-movflags","+faststart",path]
    proc=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    try:
        for i,scene in enumerate(scenes):
            base=_scene_base(brand,scene,i,len(scenes),palette)
            for frame_no in range(frames_per_scene):
                frame=_frame(base,i,len(scenes),frame_no,frames_per_scene)
                proc.stdin.write(frame.tobytes())
        proc.stdin.close(); error=proc.stderr.read().decode("utf-8","replace"); code=proc.wait()
        if code: raise RuntimeError(error[-1200:] or "Video encoder failed.")
    except Exception:
        if proc.poll() is None: proc.kill()
        raise
    return path

def replace_audio(video_path, audio_path, out_path):
    """Swap a video's soundtrack for a voiceover (used to put the Audio Ad voice on an AI video)."""
    exe=imageio_ffmpeg.get_ffmpeg_exe()
    proc=subprocess.run([exe,"-y","-i",video_path,"-i",audio_path,"-map","0:v:0","-map","1:a:0","-c:v","copy",
                         "-c:a","aac","-b:a","128k","-ar","48000","-shortest","-movflags","+faststart",out_path],
                        stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    if proc.returncode: raise RuntimeError(proc.stderr.decode("utf-8","replace")[-1200:] or "Audio mixing failed.")
    return out_path
