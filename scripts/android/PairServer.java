package __PKG__;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ConcurrentLinkedQueue;

/** Koppelen via de telefoon: tijdelijke server in het lokale netwerk die een invulpagina toont en
 *  ingestuurde abonnementsgegevens (met de juiste code) in een wachtrij zet. Stopt zodra het scherm sluit. */
final class PairServer {
    private static ServerSocket server;
    private static volatile String page = "", pin = "";
    private static volatile int bad = 0;
    private static final ConcurrentLinkedQueue<String> inbox = new ConcurrentLinkedQueue<>();

    private PairServer() {}

    /** Start en geeft het adres terug (met code erin), of "" als er geen netwerk is. */
    static synchronized String start(String html, String code) {
        stop();
        String ip = lanIp();
        if (ip.isEmpty()) return "";
        try {
            page = html == null ? "" : html; pin = code == null ? "" : code; bad = 0; inbox.clear();
            server = new ServerSocket(0, 8);
            final ServerSocket s = server;
            Thread t = new Thread(() -> loop(s), "kx-pair");
            t.setDaemon(true);
            t.start();
            return "http://" + ip + ":" + s.getLocalPort() + "/?k=" + pin;
        } catch (Exception e) {
            return "";
        }
    }

    static synchronized void stop() {
        try { if (server != null) server.close(); } catch (Exception ignored) {}
        server = null; page = ""; pin = "";
    }

    static JSONArray drain() {
        JSONArray a = new JSONArray();
        String s;
        while ((s = inbox.poll()) != null) a.put(s);
        return a;
    }

    private static String lanIp() {
        String fallback = "";
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    String n = ni.getName() == null ? "" : ni.getName();
                    if (n.startsWith("wlan") || n.startsWith("eth")) return a.getHostAddress();
                    if (fallback.isEmpty()) fallback = a.getHostAddress();
                }
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static void loop(ServerSocket s) {
        while (!s.isClosed()) {
            try {
                final Socket c = s.accept();
                Thread t = new Thread(() -> handle(c), "kx-pairconn");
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
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int b, last4 = 0;
            while ((b = in.read()) >= 0 && head.size() < 8192) {
                head.write(b);
                last4 = (last4 << 8 | b) & 0xFFFFFFFF;
                if (last4 == 0x0D0A0D0A) break;
            }
            String h = head.toString("UTF-8");
            String first = h.contains("\r\n") ? h.substring(0, h.indexOf("\r\n")) : h;
            boolean post = first.startsWith("POST ");
            int len = 0;
            for (String line : h.split("\r\n")) {
                if (line.toLowerCase().startsWith("content-length:")) {
                    try { len = Integer.parseInt(line.substring(15).trim()); } catch (Exception ignored) {}
                }
            }
            OutputStream out = c.getOutputStream();
            if (post && first.contains(" /add")) {
                if (len <= 0 || len > 16384) { reply(out, 413, "application/json", "{\"ok\":false}"); return; }
                byte[] body = new byte[len];
                int got = 0;
                while (got < len) { int r = in.read(body, got, len - got); if (r < 0) break; got += r; }
                if (bad >= 5) { reply(out, 429, "application/json", "{\"ok\":false}"); return; }
                try {
                    JSONObject o = new JSONObject(new String(body, 0, got, StandardCharsets.UTF_8));
                    if (pin.isEmpty() || !pin.equals(o.optString("pin"))) { bad++; reply(out, 403, "application/json", "{\"ok\":false}"); return; }
                    o.remove("pin");
                    inbox.add(o.toString());
                    reply(out, 200, "application/json", "{\"ok\":true}");
                } catch (Exception e) {
                    reply(out, 400, "application/json", "{\"ok\":false}");
                }
            } else if (first.startsWith("GET / ") || first.startsWith("GET /?")) {
                reply(out, 200, "text/html; charset=utf-8", page);
            } else {
                reply(out, 404, "text/plain", "");
            }
        } catch (Exception ignored) {
        } finally {
            try { c.close(); } catch (Exception ignored) {}
        }
    }

    private static void reply(OutputStream out, int code, String type, String body) throws Exception {
        byte[] d = body.getBytes(StandardCharsets.UTF_8);
        String hdr = "HTTP/1.1 " + code + " X\r\nContent-Type: " + type + "\r\nContent-Length: " + d.length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        out.write(hdr.getBytes(StandardCharsets.US_ASCII));
        out.write(d);
        out.flush();
    }
}
