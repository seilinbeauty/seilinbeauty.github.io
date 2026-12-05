#!/usr/bin/env python3
"""모바일 히어로 배너(images/hero-real-banner.jpg, 960x1080) 문구 교체.

사진 콜라주·배지·버튼은 그대로 두고, 제목/서브 문구 영역만
배경 그라데이션으로 다시 칠한 뒤 새 문구를 그린다.
  - 제목: 실제 수강생 후기 (한 줄)
  - 서브: 대표 원장 1:1 밀착 코칭
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = "/workspace/tmp/fonts"
SRC = os.path.join(ROOT, "images/hero-real-banner.jpg")
PINK = (213, 85, 118)
INK = (59, 42, 49)
MUTED = (138, 117, 125)

# 문구 영역(배지 아래 ~ 콜라주 위)
BAND_TOP, BAND_BOTTOM = 92, 292


def f(name, size):
    return ImageFont.truetype(os.path.join(FONT, name), size)


def main():
    img = Image.open(SRC).convert("RGB")
    W, H = img.size
    px = img.load()

    # 배경색 샘플(왼쪽 여백 열) — 행마다 그라데이션 색이 다르다
    bg_cols = {y: px[8, y] for y in range(BAND_TOP, BAND_BOTTOM + 1)}

    d = ImageDraw.Draw(img)
    for y in range(BAND_TOP, BAND_BOTTOM + 1):
        d.line([(0, y), (W - 1, y)], fill=bg_cols[y])

    # 제목 한 줄 (앞부분 잉크 / '후기' 로즈)
    title_font = f("Pretendard-Bold.otf", 84)
    head, tail = "실제 수강생 ", "후기"
    w_head = d.textlength(head, font=title_font)
    w_tail = d.textlength(tail, font=title_font)
    total = w_head + w_tail
    x0 = (W - total) / 2

    bbox = d.textbbox((x0, 0), head + tail, font=title_font)
    th = bbox[3] - bbox[1]
    title_center_y = 165
    ty = title_center_y - th / 2 - bbox[1]

    d.text((x0, ty), head, font=title_font, fill=INK)
    d.text((x0 + w_head, ty), tail, font=title_font, fill=PINK)

    # 서브 문구
    sub_font = f("Pretendard-Regular.otf", 30)
    sub = "대표 원장 1:1 밀착 코칭"
    d.text((W / 2, 258), sub, font=sub_font, fill=MUTED, anchor="mm")

    print("title width", round(total), "left", round(x0), "title top", round(ty), "title h", th)
    out = os.path.join(ROOT, "images/hero-real-banner.jpg")
    img.save(out, "JPEG", quality=90, optimize=True, progressive=True)
    print("saved", out, img.size, os.path.getsize(out) // 1024, "KB")


if __name__ == "__main__":
    main()
