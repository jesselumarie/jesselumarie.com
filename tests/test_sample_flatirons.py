import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from scripts.sample_flatirons import HEIGHT, RIDGE, WIDTH, classify, observation


def scene(snow=0, sky=184, slope=82):
    frame = bytearray([sky]) * (WIDTH * HEIGHT * 3)
    for x0, y0, x1, y1 in RIDGE:
        for y in range(y0, y1):
            for x in range(x0, x1):
                shade = (x + y) % 100
                base = slope + shade % 19
                color = (145, 170, 195) if shade < snow else (base, base + 7, base + 12)
                i = (y * WIDTH + x) * 3
                frame[i:i+3] = bytes(color)
    return frame


class FlatironsTests(unittest.TestCase):
    def test_visible_categories(self):
        self.assertEqual(classify(scene()), 'bare')
        self.assertEqual(classify(scene(12)), 'patchy')
        self.assertEqual(classify(scene(27)), 'covered')

    def test_dark_and_obscured_fail_closed(self):
        self.assertIsNone(classify(scene(sky=38, slope=16)))
        self.assertIsNone(classify(scene(sky=120, slope=110)))

    def test_stale_frame_is_not_decoded(self):
        now = datetime(2026, 12, 9, 22, tzinfo=timezone.utc)
        with patch('scripts.sample_flatirons.subprocess.run') as run:
            self.assertIsNone(observation(b'', now - timedelta(minutes=21), now))
            self.assertIsNone(observation(b'', now + timedelta(minutes=3), now))
            run.assert_not_called()
