"""Serve the local game without caching, including during phone testing."""

import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parent
PORT = 8000


class GameHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        """Open a contained file for either GET or HEAD, ignoring cache validators."""
        try:
            path = unquote(self.path.split("?", 1)[0].split("#", 1)[0], errors="strict")
            parts = [part for part in path.split("/") if part]
            if any(part.startswith(".") or part.endswith((".", " ")) or
                   any(char in part for char in "\\:\0") for part in parts):
                raise ValueError("Invalid path segment")
            file = ROOT.joinpath(*parts).resolve()
            if file.is_dir():
                file = (file / "index.html").resolve()
            if any(part.startswith(".") for part in file.relative_to(ROOT).parts):
                raise ValueError("Private project path")
        except (OSError, RuntimeError, ValueError):
            self.send_error(403)
            return None

        try:
            if not file.is_file():
                raise FileNotFoundError
            size = file.stat().st_size
            stream = file.open("rb")
        except OSError:
            self.send_error(404)
            return None

        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(str(file)))
        self.send_header("Content-Length", str(size))
        self.end_headers()
        return stream


def lan_addresses():
    addresses = set()
    try:
        for entry in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addresses.add(entry[4][0])
    except OSError:
        pass
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            # A UDP connect selects the outbound interface without sending traffic.
            probe.connect(("192.0.2.1", 9))
            addresses.add(probe.getsockname()[0])
        except OSError:
            pass
    return sorted(ip for ip in addresses if ip != "0.0.0.0" and not ip.startswith("127."))


if __name__ == "__main__":
    with ThreadingHTTPServer(("0.0.0.0", PORT), GameHandler) as server:
        print(f"Local  http://localhost:{PORT}/", flush=True)
        addresses = lan_addresses()
        for ip in addresses:
            print(f"LAN    http://{ip}:{PORT}/", flush=True)
        if not addresses:
            print("LAN    No IPv4 address found.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
