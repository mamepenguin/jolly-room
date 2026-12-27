"""Serves app/ with what is not a picture gzipped, as a web host should: the room is about half the download it is plain.

    python3 scripts/serve.py [PORT] [FOLDER]     8795, app"""
import functools
import gzip
import io
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

SMALLER = ('.html', '.js', '.json', '.css', '.glb', '.bin', '.wasm')


@functools.lru_cache(maxsize=256)
def zipped(path, stamp, size):
    with open(path, 'rb') as f:
        return gzip.compress(f.read(), 6)


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path) and self.path.split('?')[0].endswith('/'):
            path = os.path.join(path, 'index.html')
        if not (path.endswith(SMALLER) and os.path.isfile(path) and 'gzip' in self.headers.get('Accept-Encoding', '')):
            return super().send_head()
        st = os.stat(path)
        body = zipped(path, st.st_mtime_ns, st.st_size)
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Encoding', 'gzip')
        self.send_header('Vary', 'Accept-Encoding')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Last-Modified', self.date_time_string(st.st_mtime))
        self.end_headers()
        return io.BytesIO(body)

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    # pages opened side by side ask for more at once than the 5 that may wait by default; the rest time out
    request_queue_size = 128


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8795
    folder = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
    print(f'http://127.0.0.1:{port}/')
    Server(('127.0.0.1', port), functools.partial(Handler, directory=folder)).serve_forever()
