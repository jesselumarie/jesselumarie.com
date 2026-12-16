"""Exercise the deployed handler with local stand-ins for DynamoDB and SES."""
import base64
import json
import os
import textwrap
import unittest
from email import message_from_bytes, policy
from pathlib import Path
from unittest.mock import MagicMock, patch


class InstantPrint(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1]
        template = (root / 'scripts/glass-instant.yaml').read_text()
        source = template.split('ZipFile: |\n')[1].split('\n  Endpoint:')[0]
        clients = MagicMock()
        with patch.dict('sys.modules', {'boto3': clients, 'botocore.config': MagicMock(),
                                       'botocore.exceptions': MagicMock()}):
            self.handler = {}
            exec(textwrap.dedent(source), self.handler)
        self.client = clients.client.return_value
        self.photo = (root / 'landing_page/glass/window-poster.jpg').read_bytes()
        self.encoded = base64.b64encode(self.photo).decode()

    def submit(self, message=None):
        event = {
            'rawPath': '/print', 'requestContext': {'http': {'method': 'POST', 'sourceIp': '127.0.0.1'}},
            'headers': {'origin': 'https://jesselumarie.com', 'content-type': 'image/jpeg'},
            'isBase64Encoded': True, 'body': self.encoded,
        }
        if message is not None:
            event['headers']['content-type'] = 'application/json'
            event.update(isBase64Encoded=False, body=json.dumps({'message': message, 'photo': self.encoded}))
        with patch.dict(os.environ, LIMITS='local', INBOX='jesse@example.org'):
            return self.handler['handle'](event, None)['statusCode']

    def test_note_only_appears_in_plain_text_with_the_original_photo(self):
        text = 'Sunset from Boulder 🌞\nBcc: nobody@example.org'
        self.assertEqual(self.submit(text), 204)
        raw = self.client.send_raw_email.call_args.kwargs['RawMessage']['Data']
        mail = message_from_bytes(raw, policy=policy.default)
        self.assertIsNone(mail['Bcc'])
        self.assertIn(text, mail.get_body().get_content())
        self.assertEqual(next(mail.iter_attachments()).get_payload(decode=True), self.photo)

    def test_long_notes_do_not_consume_quota(self):
        self.assertEqual(self.submit('x' * 281), 400)
        self.client.transact_write_items.assert_not_called()
        self.client.send_raw_email.assert_not_called()

    def test_photo_alone_still_works(self):
        self.assertEqual(self.submit(), 204)
        self.client.send_raw_email.assert_called_once()
