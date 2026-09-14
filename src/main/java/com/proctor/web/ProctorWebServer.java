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
}
