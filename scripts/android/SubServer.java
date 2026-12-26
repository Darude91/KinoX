package __PKG__;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/** Kleine lokale server (alleen 127.0.0.1) die één ondertitel als tekst aanbiedt.
 *  Zo kunnen externe spelers (MPVNova, mpv, MX, VLC) een ondertitel ophalen die Kino-X zelf uit een zip heeft gehaald. */
final class SubServer {
    private static ServerSocket server;
    private static volatile byte[] data = new byte[0];

    private SubServer() {}

    /** Zet deze ondertitel klaar en geeft het adres terug, of "" als de server niet start. */
    static synchronized String serve(String text) {
        try {
            data = text.getBytes(StandardCharsets.UTF_8);
            if (server == null || server.isClosed()) {
                server = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
                final ServerSocket s = server;
                Thread t = new Thread(() -> loop(s), "kx-subserver");
                t.setDaemon(true);
                t.start();
            }
            return "http://127.0.0.1:" + server.getLocalPort() + "/sub-" + System.currentTimeMillis() % 100000 + ".srt";
        } catch (Exception e) {
            return "";
        }
    }

    private static void loop(ServerSocket s) {
        while (!s.isClosed()) {
            try {
                final Socket c = s.accept();
                Thread t = new Thread(() -> handle(c), "kx-subconn");
                t.setDaemon(true);
                t.start();
            } catch (Exception e) {
                return;
            }
        }
    }

    private static void handle(Socket c) {
        try {
            c.setSoTimeout(5000);
            InputStream in = c.getInputStream();
            StringBuilder req = new StringBuilder();
            int b, last4 = 0;
            while ((b = in.read()) >= 0 && req.length() < 8192) {   // tot de lege regel na de headers
                req.append((char) b);
                last4 = (last4 << 8 | b) & 0xFFFFFFFF;
                if (last4 == 0x0D0A0D0A) break;
            }
            boolean head = req.toString().startsWith("HEAD ");
            byte[] d = data;
            String hdr = "HTTP/1.1 200 OK\r\nContent-Type: application/x-subrip; charset=utf-8\r\nContent-Length: " + d.length
                    + "\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n";
            OutputStream out = c.getOutputStream();
            out.write(hdr.getBytes(StandardCharsets.US_ASCII));
            if (!head) out.write(d);
            out.flush();
        } catch (Exception ignored) {
        } finally {
            try { c.close(); } catch (Exception ignored) {}
        }
    }
}
