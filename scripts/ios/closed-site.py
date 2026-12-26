"""A stand-in for the closed site (infra/deploy/Caddyfile, site_closed), to try the private link in the simulator."""
from http.server import BaseHTTPRequestHandler, HTTPServer
PASS = "prueba-0123456789"
class Site(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/entrar/" + PASS:
            self.send_response(302); self.send_header("Set-Cookie", f"st_pass={PASS}; Path=/; Max-Age=5184000; HttpOnly; SameSite=Lax"); self.send_header("Location", "/"); self.end_headers(); return
        inside = f"st_pass={PASS}" in (self.headers.get("Cookie") or "")
        if self.path != "/":
            self.send_response(302); self.send_header("Location", "/"); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Cache-Control", "no-store")
        if not inside: self.send_header("X-Site", "closed")
        self.end_headers()
        self.wfile.write(("<meta name=viewport content='width=device-width'><h1>" + ("Mercado abierto" if inside else "Cuenta atras") + "</h1><p id=n></p><script>webkit.messageHandlers.notices.postMessage('state').then(s=>n.textContent='Avisos '+s,()=>n.textContent='Avisos sin permiso')</script>").encode())
HTTPServer(("127.0.0.1", 3998), Site).serve_forever()
