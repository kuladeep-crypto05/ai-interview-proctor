package com.proctor.web;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.concurrent.Executors;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Embedded HTTP server for the AI Interview Proctor web meeting application.
 * Uses Java standard library com.sun.net.httpserver (zero external dependencies).
 */
public class ProctorWebServer {

    private static final int DEFAULT_WEB_PORT = 8080;
    private final int port;
    private HttpServer server;
    private final Path webRootDir;

    public ProctorWebServer(int port) {
        this.port = port;
        // Locate frontend directory relative to current working directory or user directory
        Path candidatePath = Paths.get("frontend");
        if (!Files.exists(candidatePath)) {
            candidatePath = Paths.get("..", "frontend");
        }
        this.webRootDir = candidatePath.toAbsolutePath().normalize();
    }

    public static void main(String[] args) {
        int port = DEFAULT_WEB_PORT;
        for (int i = 0; i < args.length; i++) {
            if ("--port".equalsIgnoreCase(args[i]) && i + 1 < args.length) {
                try {
                    port = Integer.parseInt(args[++i]);
                } catch (NumberFormatException ignored) {}
            }
        }

        ProctorWebServer webServer = new ProctorWebServer(port);
        webServer.start();

        System.out.println("=================================================");
        System.out.println("  PROCTOR MEET AI - WEB FRONTEND SERVER RUNNING  ");
        System.out.println("=================================================");
        System.out.println("  Access Web Meeting App: http://localhost:" + port);
        System.out.println("  Serving frontend from:  " + webServer.webRootDir);
        System.out.println("  Press Ctrl+C to terminate.");
        System.out.println("=================================================");
    }

        public synchronized void start() {
        try {
            server = HttpServer.create(new InetSocketAddress(port), 0);
            server.createContext("/api/rooms", new RoomHandler());   // <-- ADD THIS
            server.createContext("/api/signal", new SignalHandler()); // <-- ADD THIS
            server.createContext("/api/status", new StatusHandler());
            server.createContext("/", new StaticFileHandler(webRootDir));
            server.setExecutor(Executors.newCachedThreadPool());
            server.start();
        } catch (IOException e) {
            System.err.println("Failed to start ProctorWebServer on port " + port + ": " + e.getMessage());
        }
    }

    public synchronized void stop() {
        if (server != null) {
            server.stop(1);
            server = null;
        }
    }

    private static class StatusHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
            exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
            String json = "{\"status\":\"ONLINE\",\"appName\":\"ProctorMeet AI\",\"version\":\"1.0.0\"}";
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        }
    }

    private static class StaticFileHandler implements HttpHandler {
        private final Path root;

        public StaticFileHandler(Path root) {
            this.root = root;
        }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String path = exchange.getRequestURI().getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }

            // Prevent path traversal
            Path resolved = root.resolve(path.substring(1)).normalize();
            if (!resolved.startsWith(root) || !Files.exists(resolved) || Files.isDirectory(resolved)) {
                String notFound = "404 Not Found: " + path;
                byte[] bytes = notFound.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(404, bytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(bytes);
                }
                return;
            }

            String mime = getMimeType(resolved.toString());
            exchange.getResponseHeaders().set("Content-Type", mime);
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");

            byte[] fileBytes = Files.readAllBytes(resolved);
            exchange.sendResponseHeaders(200, fileBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(fileBytes);
            }
        }

        private String getMimeType(String filename) {
            if (filename.endsWith(".html")) return "text/html; charset=UTF-8";
            if (filename.endsWith(".css")) return "text/css; charset=UTF-8";
            if (filename.endsWith(".js")) return "application/javascript; charset=UTF-8";
            if (filename.endsWith(".json")) return "application/json; charset=UTF-8";
            if (filename.endsWith(".svg")) return "image/svg+xml";
            if (filename.endsWith(".png")) return "image/png";
            if (filename.endsWith(".jpg") || filename.endsWith(".jpeg")) return "image/jpeg";
            return "text/plain; charset=UTF-8";
        }
    }
        // --- Helper to extract JSON strings ---
    private static String extractJsonString(String json, String key) {
        String search = "\"" + key + "\":\"";
        int idx = json.indexOf(search);
        if (idx != -1) {
            int end = json.indexOf("\"", idx + search.length());
            if (end != -1) return json.substring(idx + search.length(), end).trim();
        }
        return "";
    }

    // --- Endpoint to create and verify live active rooms ---
    private static class RoomHandler implements HttpHandler {
        private static final Set<String> activeRooms = ConcurrentHashMap.newKeySet();

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");

            if ("OPTIONS".equalsIgnoreCase(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                return;
            }

            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                String roomCode = extractJsonString(body, "roomCode");
                String action = extractJsonString(body, "action");

                if (!roomCode.isEmpty()) {
                    if ("close".equalsIgnoreCase(action)) {
                        activeRooms.remove(roomCode);
                    } else {
                        activeRooms.add(roomCode);
                    }
                }
                byte[] resp = "{\"status\":\"OK\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(resp); }
                return;
            }

            if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                String query = exchange.getRequestURI().getQuery();
                String code = "";
                if (query != null) {
                    for (String param : query.split("&")) {
                        String[] pair = param.split("=");
                        if (pair.length == 2 && "code".equalsIgnoreCase(pair[0])) {
                            code = pair[1].trim();
                        }
                    }
                }

                boolean isActive = !code.isEmpty() && activeRooms.contains(code);
                String respJson = "{\"active\":" + isActive + ",\"roomCode\":\"" + code + "\"}";
                byte[] resp = respJson.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(resp); }
            }
        }
    }

    // --- Endpoint to exchange WebRTC and Admit signals between laptops ---
    private static class SignalHandler implements HttpHandler {
        private static final Map<String, List<RoomMessage>> roomSignals = new ConcurrentHashMap<>();
        private record RoomMessage(long timestamp, String payload) {}

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
            exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");

            if ("OPTIONS".equalsIgnoreCase(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(204, -1);
                return;
            }

            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                String roomCode = extractJsonString(body, "roomCode");
                if (!roomCode.isEmpty()) {
                    roomSignals.computeIfAbsent(roomCode, k -> new CopyOnWriteArrayList<>())
                               .add(new RoomMessage(System.currentTimeMillis(), body));
                    List<RoomMessage> list = roomSignals.get(roomCode);
                    if (list.size() > 100) list.remove(0);
                }
                byte[] resp = "{\"status\":\"OK\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(resp); }
                return;
            }

            if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                String query = exchange.getRequestURI().getQuery();
                String room = "";
                long since = 0;
                if (query != null) {
                    for (String param : query.split("&")) {
                        String[] pair = param.split("=");
                        if (pair.length == 2) {
                            if ("room".equalsIgnoreCase(pair[0])) room = pair[1].trim();
                            if ("since".equalsIgnoreCase(pair[0])) {
                                try { since = Long.parseLong(pair[1]); } catch (NumberFormatException ignored) {}
                            }
                        }
                    }
                }

                List<RoomMessage> list = roomSignals.get(room);
                StringBuilder json = new StringBuilder("[");
                if (list != null) {
                    boolean first = true;
                    for (RoomMessage m : list) {
                        if (m.timestamp > since) {
                            if (!first) json.append(",");
                            json.append(m.payload);
                            first = false;
                        }
                    }
                }
                json.append("]");

                byte[] resp = json.toString().getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, resp.length);
                try (OutputStream os = exchange.getResponseBody()) { os.write(resp); }
            }
        }
    }
}
