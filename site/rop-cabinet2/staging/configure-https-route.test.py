import runpy
import unittest
from pathlib import Path

render = runpy.run_path(Path(__file__).with_name('configure-https-route.py'))['render']
REDIRECT = 'server { listen 80; server_name core.mirlex.pro; return 301 https://$host$request_uri; }'
TLS = '''server {
 listen [::]:443 ssl;
 listen 443 ssl;
 server_name core.mirlex.pro;
 location /auth/ { deny all; }
 location ^~ /api/test/ { deny all; }
 location / { return 404; }
}'''


class RenderTest(unittest.TestCase):
    def test_selects_https_among_several_vhosts_and_is_idempotent(self):
        before = REDIRECT + '\n' + TLS + '\nserver { listen 443 ssl; server_name other.example; }\n'
        after = render(before)
        self.assertTrue(after.startswith(REDIRECT+'\nserver {\n    # MIRLEX'))
        self.assertIn('proxy_pass http://127.0.0.1:3000/;', after)
        self.assertIn('location /auth/ { deny all; }', after)
        self.assertIn('location ^~ /api/test/ { deny all; }', after)
        self.assertEqual(render(after), after)

    def test_conflict_and_ambiguity_fail_closed(self):
        conflict = TLS.replace('location / {', 'location /rop-cabinet2/ {')
        for candidate in (TLS+TLS, REDIRECT, conflict,
                          render(TLS).replace('127.0.0.1:3000/', '127.0.0.1:3001/')):
            with self.subTest(candidate=candidate), self.assertRaises(ValueError):
                render(candidate)


if __name__ == '__main__':
    unittest.main()
