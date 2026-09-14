package com.proctor.candidate;

import com.proctor.Protocol;

import java.io.*;
import java.net.Socket;
import java.util.function.Consumer;

/**
 * Connects to the InterviewerDashboard over TCP, streams alert events,
 * and listens for commands sent back by the interviewer (e.g. force end session).
 */
public class AlertClient {

    private final String host;
    private final int port;
    private final String sessionId;
    private final String candidateName;
    private final Consumer<String> onServerCommand;

    private Socket socket;
    private PrintWriter out;
    private BufferedReader in;
    private volatile boolean connected = false;

    public AlertClient(String host, int port, String sessionId, String candidateName,
                        Consumer<String> onServerCommand) {
        this.host = host;
        this.port = port;
        this.sessionId = sessionId;
        this.candidateName = candidateName;
        this.onServerCommand = onServerCommand;
    }

    public synchronized void connect() throws IOException {
        socket = new Socket(host, port);
        out = new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), "UTF-8"), true);
        in = new BufferedReader(new InputStreamReader(socket.getInputStream(), "UTF-8"));
        connected = true;
        send(Protocol.HELLO + Protocol.SEP + sessionId + Protocol.SEP + candidateName);

        Thread listener = new Thread(this::listenForCommands, "alert-client-listener");
        listener.setDaemon(true);
        listener.start();
    }

    private void listenForCommands() {
        try {
            String line;
            while (connected && (line = in.readLine()) != null) {
                if (onServerCommand != null) {
                    onServerCommand.accept(line);
                }
            }
        } catch (IOException e) {
            // Connection dropped; candidate app decides how to handle loss of monitoring link
            if (onServerCommand != null) {
                onServerCommand.accept("CONNECTION_LOST");
            }
        }
    }

    public synchronized void sendAlert(String type, String detail) {
        String msg = Protocol.ALERT + Protocol.SEP + sessionId + Protocol.SEP
                + type + Protocol.SEP + detail + Protocol.SEP + System.currentTimeMillis();
        send(msg);
    }

    public synchronized void sendTerminated(String reason) {
        String msg = Protocol.TERMINATED + Protocol.SEP + sessionId + Protocol.SEP
                + reason + Protocol.SEP + System.currentTimeMillis();
        send(msg);
    }

    private void send(String line) {
        if (!connected || out == null) return;
        out.println(line);
    }

    public synchronized void close() {
        connected = false;
        try { if (socket != null) socket.close(); } catch (IOException ignored) {}
    }

    public boolean isConnected() {
        return connected;
    }
}
