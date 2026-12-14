"""Loopback-only, single active run. No private files or arbitrary route uploads."""
import json
import mimetypes
import os
import re
import signal
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from bridge import Bridge, capabilities

ROOT = Path(__file__).resolve().parent.parent
worker = (ROOT / 'offline-worker.js').read_text(encoding='utf8')
FILES = set(json.loads(re.search(r'const files=(\[.*?\]);', worker)[1]))
FILES.update(['offline-worker.js', 'braking.html', 'junction.html', 'journey.html'])
PREFIX = '/drive-demo/'
bridge = Bridge()
lock = threading.Lock()
expiry = None


def expire(run):
    with lock:
        if bridge.engine and bridge.run_id == run and expiry is threading.current_thread():
            bridge.dispose()


def call(data):
    global expiry
    action = data['action']
    if action == 'capabilities':
        return capabilities()
    run = data['runId']
    if not re.fullmatch('[a-f0-9-]{36}', run):
        raise ValueError('Invalid run')
    if action == 'dispose' and not bridge.engine:
        # Expiry and failed batches can release the old run before a retry.
        return {'disposed': True, 'alreadyReleased': True}
    if action == 'reset':
        if bridge.engine:
            raise ValueError('已有实验在运行，请先结束，或等待两分钟自动释放')
    elif not bridge.engine or bridge.run_id != run:
        raise ValueError('Unknown run')
    if expiry:
        expiry.cancel()
    if action == 'dispose':
        bridge.dispose()
        return {'disposed': True}
    expiry = threading.Timer(120, expire, (run,))
    expiry.daemon = True
    expiry.start()
    if action == 'reset':
        return bridge.reset(data)
    if action == 'snapshot':
        return bridge.snapshot()
    if action != 'step':
        raise ValueError('Invalid batch')
    return bridge.batch(data['tick'], data['commands'])


class LabServer(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body, mime='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        name = path[len(PREFIX):] or 'index.html'
        if not path.startswith(PREFIX) or name not in FILES:
            return self.send_error(404)
        self.reply(200, (ROOT / name).read_bytes(), mimetypes.guess_type(name)[0] or 'application/octet-stream')

    def do_POST(self):
        if (self.path != PREFIX + 'engine' or self.headers.get('Host') != self.server.host
                or self.headers.get('Origin') != 'http://' + self.server.host
                or self.headers.get_content_type() != 'application/json'):
            return self.send_error(403)
        try:
            length = int(self.headers['Content-Length'])
            if not 0 < length <= 8192:
                raise ValueError('Invalid request length')
            data = json.loads(self.rfile.read(length))
            with lock:
                result = json.dumps(call(data), allow_nan=False).encode()
        except Exception as exc:
            self.reply(400, json.dumps({'error': str(exc)}).encode())
            return
        self.reply(200, result)


def stop(*_):
    raise SystemExit


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    port = int(os.getenv('DRIVE_PORT', '0'))
    if port != 0 and not 1024 <= port <= 65535:
        raise ValueError('DRIVE_PORT must be 0 or 1024..65535')
    with LabServer(('127.0.0.1', port), Handler) as server:
        server.host = '127.0.0.1:' + str(server.server_port)
        print('http://' + server.host + PREFIX + '?engines=local', flush=True)
        try:
            server.serve_forever()
        finally:
            with lock:
                if expiry:
                    expiry.cancel()
                bridge.dispose()
