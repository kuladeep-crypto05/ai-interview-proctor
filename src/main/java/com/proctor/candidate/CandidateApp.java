package com.proctor.candidate;

import javax.swing.*;
import java.awt.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import com.proctor.Protocol;

/**
 * Entry point for the candidate side of the interview session.
 */
public class CandidateApp {

    private static final int VIOLATION_THRESHOLD = 3;

    private final AtomicInteger violationCount = new AtomicInteger(0);
    private JFrame frame;
    private JLabel statusLabel;
    private JLabel violationLabel;
    private JLabel cameraPreview;
    private AlertClient alertClient;
    private FocusMonitor focusMonitor;
    private MotionDetector motionDetector;
    private Thread motionThread;
   

    private String host = "127.0.0.1";
    private int port = Protocol.DEFAULT_PORT;
    private String candidateName = "Candidate";
    private String sessionId = UUID.randomUUID().toString().substring(0, 8);

    public static void main(String[] args) {
        CandidateApp app = new CandidateApp();
        app.parseArgs(args);
        SwingUtilities.invokeLater(app::buildAndShowUI);
    }

    private void parseArgs(String[] args) {
        for (int i = 0; i < args.length; i++) {
            if ("--host".equalsIgnoreCase(args[i]) && i + 1 < args.length) {
                this.host = args[++i];
            } else if ("--port".equalsIgnoreCase(args[i]) && i + 1 < args.length) {
                try {
                    this.port = Integer.parseInt(args[++i]);
                } catch (NumberFormatException ignored) {}
            } else if ("--name".equalsIgnoreCase(args[i]) && i + 1 < args.length) {
                this.candidateName = args[++i];
            } else if ("--session".equalsIgnoreCase(args[i]) && i + 1 < args.length) {
                this.sessionId = args[++i];
            }
        }
    }

    private void buildAndShowUI() {
        frame = new JFrame("Proctored Assessment - " + candidateName);
        frame.setDefaultCloseOperation(JFrame.DO_NOTHING_ON_CLOSE);
        frame.setUndecorated(true);
        frame.setAlwaysOnTop(true);

        GraphicsEnvironment ge = GraphicsEnvironment.getLocalGraphicsEnvironment();
        GraphicsDevice gd = ge.getDefaultScreenDevice();
        if (gd.isFullScreenSupported()) {
            gd.setFullScreenWindow(frame);
        } else {
            frame.setExtendedState(JFrame.MAXIMIZED_BOTH);
            frame.setVisible(true);
        }

        JPanel rootPanel = new JPanel(new BorderLayout(10, 10));
        rootPanel.setBorder(BorderFactory.createEmptyBorder(20, 20, 20, 20));

        // Header Section
        JPanel headerPanel = new JPanel(new BorderLayout());
        JLabel titleLabel = new JLabel("Proctored Assessment Session", SwingConstants.LEFT);
        titleLabel.setFont(new Font("SansSerif", Font.BOLD, 20));
        statusLabel = new JLabel("Status: Initializing...", SwingConstants.RIGHT);
        statusLabel.setFont(new Font("SansSerif", Font.PLAIN, 14));

        headerPanel.add(titleLabel, BorderLayout.WEST);
        headerPanel.add(statusLabel, BorderLayout.EAST);
        rootPanel.add(headerPanel, BorderLayout.NORTH);

        // Center Section: Camera & Info
        JPanel centerPanel = new JPanel(new BorderLayout(10, 10));
        cameraPreview = new JLabel("Initializing Camera...", SwingConstants.CENTER);
        cameraPreview.setPreferredSize(new Dimension(640, 480));
        cameraPreview.setBorder(BorderFactory.createLineBorder(Color.GRAY));
        centerPanel.add(cameraPreview, BorderLayout.CENTER);

        violationLabel = new JLabel("Violations: 0 / " + VIOLATION_THRESHOLD, SwingConstants.CENTER);
        violationLabel.setFont(new Font("SansSerif", Font.BOLD, 16));
        violationLabel.setForeground(Color.DARK_GRAY);
        centerPanel.add(violationLabel, BorderLayout.SOUTH);

        rootPanel.add(centerPanel, BorderLayout.CENTER);
        frame.setContentPane(rootPanel);

        // Connect Network Client and Start Monitors
        initNetworkAndMonitors();
    }

    private void initNetworkAndMonitors() {
        // Connect Network Client with Server Command Handler Callback
        alertClient = new AlertClient(host, port, sessionId, candidateName, this::handleServerCommand);
        try {
            alertClient.connect();
            statusLabel.setText("Status: Connected to Proctor Server");
        } catch (Exception e) {
            statusLabel.setText("Status: Offline (Local Monitoring Only)");
        }

        // Window Focus Monitor
        focusMonitor = new FocusMonitor(frame, this::registerViolation);
        focusMonitor.start();

        // Motion & Face Detector
        motionDetector = new MotionDetector(cameraPreview, this::registerViolation);
        motionThread = new Thread(motionDetector, "MotionDetectorThread");
        motionThread.start();

        // Audio Monitor (Fixed: Initialized via Thread)

    }

    public synchronized void registerViolation(String violationType, String detail) {
        int currentViolations = violationCount.incrementAndGet();

        // Update UI
        if (violationLabel != null) {
            SwingUtilities.invokeLater(() ->
                violationLabel.setText("Flagged: " + violationType + " | Violations: " + currentViolations + " / " + VIOLATION_THRESHOLD)
            );
        }

        // Stream alert to Interviewer Dashboard
        if (alertClient != null) {
            alertClient.sendAlert(violationType, detail);
        }

        // Check if Threshold Exceeded
        if (currentViolations >= VIOLATION_THRESHOLD) {
            SwingUtilities.invokeLater(() -> {
                JOptionPane.showMessageDialog(
                    frame,
                    "Maximum violation threshold reached (" + VIOLATION_THRESHOLD + "). The session will now terminate.",
                    "Session Terminated",
                    JOptionPane.ERROR_MESSAGE
                );
                stopSession();
            });
        }
    }

    // Step 3 Command Handler Execution
    public void handleServerCommand(String command) {
        if (command == null || command.trim().isEmpty()) return;

        if (command.startsWith(Protocol.CMD_TERMINATE)) {
            SwingUtilities.invokeLater(() -> {
                JOptionPane.showMessageDialog(
                    frame,
                    "Your session has been terminated by the interviewer.",
                    "Session Terminated",
                    JOptionPane.ERROR_MESSAGE
                );
                stopSession();
            });
        } else if (command.startsWith(Protocol.CMD_WARN)) {
            String warningMsg = command.substring(Protocol.CMD_WARN.length()).trim();
            if (warningMsg.isEmpty()) {
                warningMsg = "Please pay attention to the assessment guidelines.";
            }

            final String displayMsg = warningMsg;
            SwingUtilities.invokeLater(() ->
                JOptionPane.showMessageDialog(
                    frame,
                    "Interviewer Warning: " + displayMsg,
                    "Warning",
                    JOptionPane.WARNING_MESSAGE
                )
            );
        }
    }

    private void stopSession() {
        if (focusMonitor != null) focusMonitor.stop();
        if (motionDetector != null) motionDetector.stop();
       
        if (alertClient != null) alertClient.close();

        if (frame != null) {
            frame.dispose();
        }
        System.exit(0);
    }
}