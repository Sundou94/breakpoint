package breakpoint;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/** 화면 파일과 WebSocket을 한 포트에서 내보내는 작은 서버. JDK 말고는 아무것도 쓰지 않는다. */
final class WebServer {

    private static final int MAX_CONNECTIONS = 160;
    private static final int MAX_MESSAGE = 2048;
    private static final long PING_NANOS = 12_000_000_000L;
    private static final String WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final String JAVA = "src/main/java/breakpoint/";
    private static final String WEB = "src/main/resources/web/";

    /** 편집기에서 열어 볼 수 있는 파일. 이 목록에 없는 것은 내보내지 않는다. */
    static final List<String> PROJECT = Arrays.asList(
            JAVA + "Coin.java", JAVA + "Document.java", JAVA + "Gear.java", JAVA + "Json.java",
            JAVA + "Main.java", JAVA + "Member.java", JAVA + "PathResolver.java",
            JAVA + "Profile.java", JAVA + "Rollout.java", JAVA + "Runner.java", JAVA + "SessionRegistry.java", JAVA + "SessionService.java", JAVA + "SourceIndex.java", JAVA + "Task.java",
            JAVA + "Template.java", JAVA + "WebServer.java", JAVA + "Worker.java",
            WEB + "canvas/surface.js", WEB + "canvas/marks.js", WEB + "canvas/portraits.js", WEB + "canvas/document.js",
            WEB + "ide/code.js", WEB + "ide/dialogs.js", WEB + "ide/shell.js", WEB + "ide/ui.js", WEB + "ide/welcome.js",
            WEB + "client.js", WEB + "index.html", WEB + "main.js",
            "src/main/resources/application.yml", "src/main/resources/inventory.py", "src/main/resources/orders.js", "src/main/resources/query.sql",
            "README.md", "build.gradle", "server.log", "settings.gradle");

    private static final List<String> ASSETS = Arrays.asList(
            "index.html", "main.js", "client.js", "canvas/surface.js",
            "canvas/marks.js", "canvas/portraits.js", "canvas/document.js", "ide/code.js", "ide/dialogs.js", "ide/shell.js", "ide/ui.js", "ide/welcome.js",
            "fonts/jetbrains-mono.woff2", "fonts/inter.woff2");

    private final int port;
    private final SessionRegistry registry;
    private final ExecutorService workers = Executors.newCachedThreadPool();
    private final Semaphore slots = new Semaphore(MAX_CONNECTIONS);
    private ServerSocket socket;

    WebServer(int port, SessionRegistry registry) {
        this.port = port;
        this.registry = registry;
    }

    void bind() throws IOException {
        socket = new ServerSocket();
        socket.bind(new InetSocketAddress(port));
    }

    void serve() throws IOException {
        while (true) {
            Socket client = socket.accept();
            if (!slots.tryAcquire()) {
                client.close();
                continue;
            }
            workers.execute(() -> {
                try (Socket open = client) {
                    handle(open);
                } catch (IOException | RuntimeException gone) {
                    // 브라우저가 먼저 끊으면 여기로 온다. 할 일은 없다.
                } finally {
                    slots.release();
                }
            });
        }
    }

    // ---------------------------------------------------------------- HTTP

    private void handle(Socket client) throws IOException {
        client.setTcpNoDelay(true);
        client.setSoTimeout(8_000);
        InputStream in = new BufferedInputStream(client.getInputStream());
        OutputStream out = client.getOutputStream();
        String[] request = readLine(in).split(" ");
        Map<String, String> headers = new HashMap<>();
        for (String line = readLine(in); !line.isEmpty() && headers.size() < 100; line = readLine(in)) {
            int colon = line.indexOf(':');
            if (colon > 0) headers.put(line.substring(0, colon).trim().toLowerCase(), line.substring(colon + 1).trim());
        }
        if (request.length < 2 || !request[0].equals("GET")) {
            respond(out, "405 Method Not Allowed", "text/plain", new byte[0]);
            return;
        }
        String path = request[1].split("\\?")[0];
        if (path.equals("/ws")) {
            upgrade(client, in, out, headers);
            return;
        }
        byte[] body = path.startsWith("/source/") ? source(path.substring(8)) : asset(path.substring(1));
        if (body == null) respond(out, "404 Not Found", "text/plain", new byte[0]);
        else respond(out, "200 OK", contentType(path), body);
    }

    private static byte[] asset(String name) throws IOException {
        String file = name.isEmpty() ? "index.html" : name;
        return ASSETS.contains(file) ? load("web/" + file, WEB + file) : null;
    }

    static byte[] source(String name) throws IOException {
        if (name.equals("index")) return String.join("\n", PROJECT).getBytes(StandardCharsets.UTF_8);
        return PROJECT.contains(name) ? load("source/" + name, name) : null;
    }

    /** jar 안에서 먼저 찾고, IDE에서 바로 실행했다면 프로젝트 폴더에서 읽는다. */
    private static byte[] load(String resource, String file) throws IOException {
        try (InputStream in = WebServer.class.getClassLoader().getResourceAsStream(resource)) {
            if (in != null) return in.readAllBytes();
        }
        Path onDisk = Paths.get(file);
        return Files.isRegularFile(onDisk) ? Files.readAllBytes(onDisk) : null;
    }

    private static String contentType(String path) {
        if (path.startsWith("/source/")) return "text/plain; charset=utf-8";
        if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "text/html; charset=utf-8";
    }

    private static void respond(OutputStream out, String status, String type, byte[] body) throws IOException {
        String head = "HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        for (int c = in.read(); c != '\n'; c = in.read()) {
            if (c < 0 || line.size() > 8192) throw new IOException("bad request");
            if (c != '\r') line.write(c);
        }
        return line.toString("UTF-8");
    }

    // ---------------------------------------------------------------- WebSocket

    private void upgrade(Socket client, InputStream in, OutputStream out, Map<String, String> headers)
            throws IOException {
        String key = headers.get("sec-websocket-key"), origin = headers.get("origin");
        boolean sameSite = origin == null || origin.endsWith("://" + headers.get("host"));
        if (key == null || !sameSite) {
            respond(out, "403 Forbidden", "text/plain", new byte[0]);
            return;
        }
        String head = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + accept(key) + "\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.flush();
        client.setSoTimeout(40_000);
        Connection connection = new Connection(client, out);
        workers.execute(connection::pump);
        try {
            connection.listen(new DataInputStream(in));
        } finally {
            connection.close();
            registry.submit(() -> registry.close(connection));
        }
    }

    private static String accept(String key) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-1")
                    .digest((key + WEBSOCKET_GUID).getBytes(StandardCharsets.US_ASCII));
            return Base64.getEncoder().encodeToString(hash);
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    final class Connection {

        private final Socket client;
        private final OutputStream out;
        private final BlockingQueue<byte[]> outbox = new ArrayBlockingQueue<>(512);
        /** 들어가 있는 방과 그 안의 나. 고르는 동안에는 없다. */
        SessionService session;
        Member member;
        String token, setup, name;

        Connection(Socket client, OutputStream out) {
            this.client = client;
            this.out = out;
        }

        void send(Object message) {
            enqueue(1, message.toString().getBytes(StandardCharsets.UTF_8));
        }

        /** 너무 느려서 쌓이기만 하는 접속은 끊는다. 다른 사람이 기다리지 않게 한다. */
        private void enqueue(int opcode, byte[] body) {
            if (!outbox.offer(frame(opcode, body))) close();
        }

        void close() {
            try {
                client.close();
            } catch (IOException alreadyClosed) {
                // 이미 닫혔다.
            }
            outbox.clear();
            outbox.offer(new byte[0]);
        }

        private void pump() {
            try {
                long pingAt = System.nanoTime() + PING_NANOS;
                while (!client.isClosed()) {
                    byte[] next = outbox.poll(1, TimeUnit.SECONDS);
                    if (next != null) out.write(next);
                    // 소식이 계속 나가는 중에도 핑은 따로 보낸다. 가만히 구경만 하는 사람이 끊기지 않는다.
                    if (System.nanoTime() > pingAt) {
                        out.write(frame(9, new byte[0]));
                        pingAt = System.nanoTime() + PING_NANOS;
                    }
                    out.flush();
                }
            } catch (IOException | InterruptedException gone) {
                close();
            }
        }

        private void listen(DataInputStream in) throws IOException {
            ByteArrayOutputStream whole = new ByteArrayOutputStream();
            while (true) {
                int first = in.readUnsignedByte(), second = in.readUnsignedByte();
                int opcode = first & 15, length = second & 127;
                if (length == 126) length = in.readUnsignedShort();
                if (length == 127 || length > MAX_MESSAGE || (second & 128) == 0) return;
                byte[] mask = new byte[4], body = new byte[length];
                in.readFully(mask);
                in.readFully(body);
                for (int i = 0; i < length; i++) body[i] ^= mask[i & 3];
                if (opcode == 8) return;
                if (opcode == 9) enqueue(10, body);
                if (opcode > 2) continue;
                whole.write(body);
                if (whole.size() > MAX_MESSAGE) return;
                if ((first & 128) != 0) {
                    receive(whole.toString("UTF-8"));
                    whole.reset();
                }
            }
        }

        private void receive(String text) {
            String[] part = text.split(" ", 2);
            String rest = part.length > 1 ? part[1] : "";
            registry.submit(() -> {
                if (token != null) {
                    registry.command(this, part[0], rest);
                    return;
                }
                String[] hello = rest.split(" ", 3);
                if (!part[0].equals("hello") || hello.length < 3 || hello[0].length() < 8) return;
                token = hello[0];
                setup = hello[1];
                name = hello[2];
                registry.hello(this);
            });
        }

        private byte[] frame(int opcode, byte[] body) {
            ByteArrayOutputStream frame = new ByteArrayOutputStream(body.length + 10);
            frame.write(128 | opcode);
            if (body.length < 126) {
                frame.write(body.length);
            } else if (body.length < 65536) {
                frame.write(126);
                frame.write(body.length >> 8);
                frame.write(body.length);
            } else {
                frame.write(127);
                for (int shift = 56; shift >= 0; shift -= 8) frame.write((int) ((long) body.length >> shift));
            }
            frame.write(body, 0, body.length);
            return frame.toByteArray();
        }
    }
}
