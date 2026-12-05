#!/usr/bin/env python3
"""PC 전용 히어로 와이드 배너(images/hero-real-banner-pc.jpg) 생성.
- 모바일 1:1 배너(hero-real-banner.jpg)와 같은 톤·문구를 가로형(1400x460)으로 재배치
- 사용 사진: practice-05(수업), review-01(카톡 후기), lash-04(시술 결과)
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = "/workspace/tmp/fonts"
W, H = 1400, 460
PINK = (213, 85, 118)
PINK_DEEP = (190, 70, 94)
INK = (59, 42, 49)
MUTED = (138, 117, 125)
BG_TOP = (255, 246, 248)
BG_BOT = (251, 230, 236)


def f(name, size):
    return ImageFont.truetype(os.path.join(FONT, name), size)


def gradient():
    img = Image.new("RGB", (W, H), BG_TOP)
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        c = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)
    return img


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return m


def photo_card(base, path, crop_box, pos, size, radius=18, border=5, shadow=True):
    """crop_box: 원본에서 잘라낼 영역, pos: (x, y) 위치, size: (w, h) 카드 크기(테두리 포함)"""
    src = Image.open(os.path.join(ROOT, path)).convert("RGB")
    cw, ch = size[0] - border * 2, size[1] - border * 2
    crop = src.crop(crop_box).resize((cw, ch), Image.LANCZOS)
    card = Image.new("RGB", size, (255, 255, 255))
    inner_mask = rounded_mask((cw, ch), radius - border if radius > border else 4)
    card.paste(crop, (border, border), inner_mask)
    card_mask = rounded_mask(size, radius)

    if shadow:
        sh = Image.new("RGBA", (size[0] + 60, size[1] + 60), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle(
            [30, 34, 30 + size[0], 34 + size[1]], radius=radius, fill=(170, 90, 115, 70)
        )
        sh = sh.filter(ImageFilter.GaussianBlur(11))
        base.paste(sh, (pos[0] - 30, pos[1] - 22), sh)
    base.paste(card, pos, card_mask)


def pill(draw, x, y, text, font, fg, bg, border=None, pad_x=22, pad_y=11, radius=None):
    l, t, r, b = draw.textbbox((0, 0), text, font=font)
    tw, th = r - l, b - t
    w, h = tw + pad_x * 2, th + pad_y * 2
    radius = h // 2 if radius is None else radius
    draw.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=bg, outline=border, width=2 if border else 0)
    draw.text((x + pad_x - l, y + pad_y - t), text, font=font, fill=fg)
    return w, h


def main():
    img = gradient()
    d = ImageDraw.Draw(img)

    # 오른쪽 사진 3장 (수업 → 카톡 후기 → 시술 결과)
    cards = [
        ("images/portfolio/practice-05.jpg", (120, 40, 550, 800), (190, 336), 62),
        ("images/reviews/review-01.jpg", (250, 280, 724, 1120), (190, 352), 54),
        ("images/lash-04.jpg", (1374, 410, 2052, 1610), (190, 336), 62),
    ]
    x = 740
    for path, crop_box, size, y in cards:
        photo_card(img, path, crop_box, (x, y), size)
        x += size[0] + 16

    # 왼쪽 문구 (2026-12-05: 제목을 '실제 수강생 후기' 한 줄로)
    fx = 64
    badge_font = f("Pretendard-SemiBold.otf", 18)
    pill(d, fx, 92, "서울사이버대학교 산학협력 · 1:1 직강 아카데미", badge_font,
         PINK_DEEP, (255, 255, 255), border=(240, 191, 203), pad_x=22, pad_y=10)

    title_font = f("Pretendard-Bold.otf", 70)
    t_ink, t_pink = "실제 수강생 ", "후기"
    total_w = d.textlength(t_ink, font=title_font) + d.textlength(t_pink, font=title_font)
    tx = fx - 2
    d.text((tx, 150), t_ink, font=title_font, fill=INK)
    d.text((tx + d.textlength(t_ink, font=title_font), 150), t_pink, font=title_font, fill=PINK)

    d.text((fx, 258), "대표 원장 1:1 밀착 코칭",
           font=f("Pretendard-Regular.otf", 21), fill=MUTED)

    pill(d, fx, 312, "수강생 실제 후기 · 커리큘럼 확인하기  >",
         f("Pretendard-SemiBold.otf", 21), (255, 255, 255), PINK, pad_x=30, pad_y=16)

    out = os.path.join(ROOT, "images/hero-real-banner-pc.jpg")
    img.save(out, "JPEG", quality=88, optimize=True, progressive=True)
    print("saved", out, img.size, os.path.getsize(out) // 1024, "KB")


if __name__ == "__main__":
    main()
