package com.proctor.candidate;

import javax.swing.*;
import java.awt.event.WindowEvent;
import java.awt.event.WindowFocusListener;

public class FocusMonitor {

    public interface FocusViolationListener {
        void onFocusLost(String type, String detail);
    }

    private final JFrame frame;
    private final FocusViolationListener listener;
    private WindowFocusListener focusListener;

    private long lastViolationTime = 0;
    private static final long VIOLATION_COOLDOWN_MS = 3000;

    public FocusMonitor(JFrame frame, FocusViolationListener listener) {
        this.frame = frame;
        this.listener = listener;
    }

    public void start() {
        if (frame == null) return;

        focusListener = new WindowFocusListener() {
            @Override
            public void windowGainedFocus(WindowEvent e) {
                // Focus regained - no action required
            }

            @Override
            public void windowLostFocus(WindowEvent e) {
                long currentTime = System.currentTimeMillis();
                // Prevent rapid-fire triggers when popup dialog steals focus
                if (currentTime - lastViolationTime > VIOLATION_COOLDOWN_MS) {
                    lastViolationTime = currentTime;
                    if (listener != null) {
                        listener.onFocusLost(
                            "TAB_SWITCH", 
                            "Focus lost: You switched windows or navigated away from the assessment screen."
                        );
                    }
                }
            }
        };

        frame.addWindowFocusListener(focusListener);
    }

    public void stop() {
        if (frame != null && focusListener != null) {
            frame.removeWindowFocusListener(focusListener);
        }
    }
}