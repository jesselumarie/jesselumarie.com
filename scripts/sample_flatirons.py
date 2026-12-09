#!/usr/bin/env python3
"""Estimate visible terrain snow from the fixed Davidson Mesa webcam preset.

Only publish a timestamp and category. Do not store or serve camera images.
"""
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import subprocess
import sys
from urllib.request import Request, urlopen

URL = 'https://boulderflatironcam.com/live/louisville.jpg'
SOURCE = 'boulder-flatiron-cam'
WIDTH, HEIGHT = 700, 394
MAX_BYTES = 2_000_000
# Two different slopes below the fixed skyline, and sky immediately above each.
RIDGE = ((86, 151, 168, 178), (295, 155, 370, 177))
SKY = ((103, 125, 165, 136), (297, 126, 371, 137))


def pixels(frame, bounds):
    left, top, right, bottom = bounds
    return [frame[(y * WIDTH + x) * 3:(y * WIDTH + x) * 3 + 3]
            for y in range(top, bottom) for x in range(left, right)]


def light(rgb):
    r, g, b = rgb
    return (r + 2 * g + b) / 4


def percentile(values, fraction):
    return sorted(values)[int((len(values) - 1) * fraction)]


def classify(frame):
    if len(frame) != WIDTH * HEIGHT * 3:
        raise ValueError('Unexpected webcam frame dimensions')
    scores = []
    for terrain, sky in zip(RIDGE, SKY):
        rgb = pixels(frame, terrain)
        levels = list(map(light, rgb))
        center = percentile(levels, .5)
        sky_light = percentile(list(map(light, pixels(frame, sky))), .5)
        # Don't call dark, washed-out, obscured or misframed terrain bare.
        if (sky_light < 90 or center < 45 or sky_light - center < 20
                or percentile(levels, .9) - percentile(levels, .1) < 10):
            return None
        bright = max(104, center + 20)
        # Count highlight patches without requiring daylight-white snow.
        # Shade near sunset can give genuine snow a noticeable blue cast.
        scores.append(sum(v >= bright and max(p) - min(p) <= 90
                          and p[0] >= p[1] * .64 and p[2] >= p[0] * .75
                          for p, v in zip(rgb, levels)) / len(rgb))
    if min(scores) >= .23:
        return 'covered'
    if min(scores) >= .045 and max(scores) >= .085:
        return 'patchy'
    if max(scores) < .028 and all(percentile(list(map(light, pixels(frame, r))), .5) < 150
                                  for r in RIDGE):
        return 'bare'
    return None


def observation(jpeg, captured, now):
    if not (timedelta(minutes=-2) <= now - captured <= timedelta(minutes=20)):
        return None
    result = subprocess.run(
        ['ffmpeg', '-v', 'error', '-f', 'mjpeg', '-i', 'pipe:0', '-threads', '1',
         '-frames:v', '1', '-vf', f'scale={WIDTH}:{HEIGHT}',
         '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
        input=jpeg, capture_output=True, timeout=15, check=True,
    )
    cover = classify(result.stdout)
    return {'source': SOURCE, 'observedAt': captured.isoformat(), 'cover': cover} if cover else None


def main(path):
    request = Request(URL, headers={'User-Agent': 'GlassWeather/1.0 (+https://jesselumarie.com/glass/)'})
    with urlopen(request, timeout=12) as response:
        if response.geturl() != URL or response.headers.get_content_type() != 'image/jpeg':
            raise ValueError('Unexpected webcam response')
        stamp = response.headers.get('Last-Modified')
        if not stamp:
            raise ValueError('Missing webcam timestamp')
        captured = parsedate_to_datetime(stamp)
        jpeg = response.read(MAX_BYTES + 1)
    if not jpeg.startswith(b'\xff\xd8\xff') or len(jpeg) > MAX_BYTES:
        raise ValueError('Unexpected webcam image')
    reading = observation(jpeg, captured, datetime.now(timezone.utc))
    if reading:
        path.write_text(json.dumps(reading, separators=(',', ':')) + '\n')
        print(json.dumps(reading))
    else:
        print('No reliable reading; keep the latest good observation until it expires.')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
