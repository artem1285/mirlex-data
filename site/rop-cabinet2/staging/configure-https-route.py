"""Render cabinet 2's routes inside the named HTTPS NGINX server."""
import re
import sys
from pathlib import Path

MARKER = '# MIRLEX CABINET2 HTTPS - managed, isolated'
ROUTES = '''    # MIRLEX CABINET2 HTTPS - managed, isolated
    location = /rop-cabinet2 { return 308 /rop-cabinet2/; }
    location ^~ /rop-cabinet2/ {
        proxy_pass http://127.0.0.1:3000/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_hide_header X-Frame-Options;
    }
'''
TOKEN = re.compile(r'''#[^\n]*|"(?:(?:\\.)|[^"\\])*"|'(?:(?:\\.)|[^'\\])*'|[{};]|(?:\$\{[A-Za-z_][A-Za-z_0-9]*\}|\\.|[^\s{};#"'\\])+''')


def blocks(text):
    """Yield root directives and the immediate directives of each block."""
    nodes, stack, words = [], [], []
    for token in TOKEN.finditer(text):
        value = token.group()
        if value.startswith('#'):
            continue
        if value in ('{', ';'):
            entry = (words, token.end(), [] if value == '{' else None)
            (stack[-1][2] if stack else nodes).append(entry)
            words = []
            if value == '{':
                stack.append(entry)
        elif value == '}':
            if not stack or words:
                raise ValueError('Unexpected NGINX block closure')
            stack.pop()
        else:
            words.append(value.strip("\"'"))
    if stack or words:
        raise ValueError('Incomplete NGINX site configuration')
    return nodes


def render(text):
    candidates = []
    for directive, opening, children in blocks(text):
        if directive != ['server']:
            continue
        host = any(d[:1] == ['server_name'] and 'core.mirlex.pro' in d[1:] for d, _, _ in children)
        tls = any(d[:1] == ['listen'] and len(d) > 2 and
                  d[1].rsplit(':', 1)[-1] == '443' and 'ssl' in d[2:] for d, _, _ in children)
        if host and tls:
            candidates.append((opening, children))
    if len(candidates) != 1:
        raise ValueError('Expected one HTTPS server for core.mirlex.pro')
    opening, children = candidates[0]
    locations = [(d, body) for d, _, body in children if d[:1] == ['location']]
    routes = [(d, body) for d, body in locations
              if any(part.rstrip('/') == '/rop-cabinet2' for part in d[1:])]
    if not routes and MARKER not in text:
        return text[:opening] + '\n' + ROUTES + text[opening:]
    if text.count(MARKER) == 1 and len(routes) == 2:
        expected = [(d, [child[0] for child in body]) for d, _, body in blocks(ROUTES)]
        actual = [(d, [child[0] for child in body]) for d, body in routes]
        if actual == expected:
            return text
    raise ValueError('Existing cabinet route conflicts with the managed HTTPS configuration')


if __name__ == '__main__':
    try:
        sys.stdout.write(render(Path(sys.argv[1]).read_text(encoding='utf-8')))
    except ValueError as error:
        sys.exit(str(error))
