package com.proctor.interviewer;

import com.proctor.Protocol;
import com.proctor.web.ProctorWebServer;

import javax.swing.*;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.net.ServerSocket;
import java.net.Socket;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class InterviewerDashboard {

    private JFrame frame;
    private JTable alertTable;
    private DefaultTableModel tableModel;
    private JLabel statusLabel;
    private ServerSocket serverSocket;
    private volatile boolean running = true;

    private final Map<String, ClientHandler> activeClients = new ConcurrentHashMap<>();

    public static void main(String[] args) {
        SwingUtilities.invokeLater(() -> new InterviewerDashboard().buildAndShowUI());
    }

    public void buildAndShowUI() {
        frame = new JFrame("Interviewer Monitoring Dashboard");
        frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        frame.setSize(900, 500);
        frame.setLocationRelativeTo(null);

        JPanel mainPanel = new JPanel(new BorderLayout(10, 10));
        mainPanel.setBorder(BorderFactory.createEmptyBorder(15, 15, 15, 15));

        // Header Panel
        JPanel headerPanel = new JPanel(new BorderLayout());
        JLabel titleLabel = new JLabel("Live Candidate Proctoring Feed");
        titleLabel.setFont(new Font("SansSerif", Font.BOLD, 18));
        statusLabel = new JLabel("TCP: " + Protocol.DEFAULT_PORT + " | Web: http://localhost:8080");
        statusLabel.setFont(new Font("SansSerif", Font.PLAIN, 13));

        headerPanel.add(titleLabel, BorderLayout.WEST);
        headerPanel.add(statusLabel, BorderLayout.EAST);
        mainPanel.add(headerPanel, BorderLayout.NORTH);

        String[] columns = {"Timestamp", "Session ID", "Candidate Name", "Event / Alert", "Details"};
        tableModel = new DefaultTableModel(columns, 0);
        alertTable = new JTable(tableModel);
        alertTable.setRowHeight(24);
        JScrollPane scrollPane = new JScrollPane(alertTable);
        mainPanel.add(scrollPane, BorderLayout.CENTER);

        // Action Buttons Panel (Phase 2 Remote Controls)
        JPanel controlPanel = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 0));
        
        JButton warnButton = new JButton("Send Warning");
        warnButton.setBackground(new Color(255, 193, 7)); // Yellow
        warnButton.setFocusPainted(false);

        JButton terminateButton = new JButton("Force Terminate");
        terminateButton.setBackground(new Color(220, 53, 69)); // Red
        terminateButton.setForeground(Color.WHITE);
        terminateButton.setFocusPainted(false);

        controlPanel.add(warnButton);
        controlPanel.add(terminateButton);
        mainPanel.add(controlPanel, BorderLayout.SOUTH);

        warnButton.addActionListener(e -> sendRemoteCommand(Protocol.CMD_WARN));
        terminateButton.addActionListener(e -> sendRemoteCommand(Protocol.CMD_TERMINATE));

        frame.setContentPane(mainPanel);
        frame.setVisible(true);

        new Thread(this::startServer, "ProctorServerThread").start();
        new Thread(() -> new ProctorWebServer(8080).start(), "ProctorWebServerThread").start();
    }

    private void sendRemoteCommand(String commandType) {
        int selectedRow = alertTable.getSelectedRow();
        if (selectedRow == -1) {
            JOptionPane.showMessageDialog(frame, "Please select a candidate row from the table first.", "No Candidate Selected", JOptionPane.WARNING_MESSAGE);
            return;
        }

        String sessionId = (String) tableModel.getValueAt(selectedRow, 1);
        ClientHandler handler = activeClients.get(sessionId);

        if (handler == null) {
            JOptionPane.showMessageDialog(frame, "Selected candidate connection is no longer active.", "Connection Error", JOptionPane.ERROR_MESSAGE);
            return;
        }

        if (Protocol.CMD_WARN.equals(commandType)) {
            String warningMsg = JOptionPane.showInputDialog(frame, "Enter custom warning message for candidate:", "Send Remote Warning", JOptionPane.QUESTION_MESSAGE);
            if (warningMsg != null && !warningMsg.trim().isEmpty()) {
                handler.sendCommand(Protocol.CMD_WARN + " " + warningMsg.trim());
                logAlert(sessionId, handler.getCandidateName(), "CMD_SENT", "Warning issued: " + warningMsg);
            }
        } else if (Protocol.CMD_TERMINATE.equals(commandType)) {
            int confirm = JOptionPane.showConfirmDialog(frame, "Are you sure you want to forcibly terminate this candidate's session?", "Confirm Termination", JOptionPane.YES_NO_OPTION, JOptionPane.WARNING_MESSAGE);
            if (confirm == JOptionPane.YES_OPTION) {
                handler.sendCommand(Protocol.CMD_TERMINATE);
                logAlert(sessionId, handler.getCandidateName(), "CMD_SENT", "Session forcibly terminated by interviewer.");
            }
        }
    }

    private void startServer() {
        try {
            serverSocket = new ServerSocket(Protocol.DEFAULT_PORT);
            while (running) {
                Socket clientSocket = serverSocket.accept();
                new Thread(new ClientHandler(clientSocket), "ClientHandlerThread").start();
            }
        } catch (IOException e) {
            if (running) e.printStackTrace();
        }
    }

    private void logAlert(String sessionId, String name, String type, String details) {
        String timestamp = new SimpleDateFormat("HH:mm:ss").format(new Date());
        SwingUtilities.invokeLater(() -> 
            tableModel.addRow(new Object[]{timestamp, sessionId, name, type, details})
        );
    }

   
    private class ClientHandler implements Runnable {
        private final Socket socket;
        private PrintWriter out;
        private String sessionId = "UNKNOWN";
        private String candidateName = "UNKNOWN";

        public ClientHandler(Socket socket) {
            this.socket = socket;
        }

        public String getCandidateName() {
            return candidateName;
        }

        public void sendCommand(String command) {
            if (out != null) {
                out.println(command);
            }
        }

        @Override
        public void run() {
            try (
                BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream()));
                PrintWriter socketOut = new PrintWriter(socket.getOutputStream(), true)
            ) {
                this.out = socketOut;
                String inputLine;

                while ((inputLine = in.readLine()) != null) {
                    String[] parts = inputLine.split(Protocol.DELIMITER);
                    if (parts.length < 2) continue;

                    String messageType = parts[0];

                    if (Protocol.HELLO.equals(messageType) && parts.length >= 3) {
                        this.sessionId = parts[1];
                        this.candidateName = parts[2];
                        activeClients.put(this.sessionId, this);
                        logAlert(this.sessionId, this.candidateName, "CONNECTED", "Candidate joined session.");
                    } else if (Protocol.ALERT.equals(messageType) && parts.length >= 3) {
                        logAlert(this.sessionId, this.candidateName, parts[1], parts[2]);
                    }
                }
            } catch (IOException e) {
                // Connection closed
            } finally {
                if (!"UNKNOWN".equals(this.sessionId)) {
                    activeClients.remove(this.sessionId);
                    logAlert(this.sessionId, this.candidateName, "DISCONNECTED", "Candidate connection lost.");
                }
            }
        }
    }
}