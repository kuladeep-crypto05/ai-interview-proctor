package com.proctor;

public final class Protocol {
    public static final String DELIMITER = "\\|";
    public static final String SEP = "|";

    public static final String HELLO = "HELLO";
    public static final String ALERT = "ALERT";
    public static final String TERMINATED = "TERMINATED";

    public static final String END_SESSION = "END_SESSION";
    public static final String ACK = "ACK";

    public static final String CMD_TERMINATE = "CMD_TERMINATE";
    public static final String CMD_WARN = "CMD_WARN";
    public static final String CMD_FRAME_REQ = "CMD_FRAME_REQ";

    public static final String ALERT_FOCUS_LOST = "FOCUS_LOST";
    public static final String ALERT_WINDOW_MINIMIZED = "WINDOW_MINIMIZED";
    public static final String ALERT_WINDOW_RESIZED = "WINDOW_RESIZED_SPLIT_SUSPECTED";
    public static final String ALERT_MULTI_MONITOR = "MULTIPLE_MONITORS_DETECTED";
    public static final String ALERT_NO_FACE = "NO_FACE_IN_FRAME";
    public static final String ALERT_MULTI_FACE = "MULTI_FACE_DETECTED";
    public static final String ALERT_NO_MOTION = "PROLONGED_NO_MOTION";
    public static final String ALERT_CAMERA_LOST = "CAMERA_DISCONNECTED";
    public static final String ALERT_TERMINATED = "TERMINATED";

    public static final int DEFAULT_PORT = 5050;

    private Protocol() {}
}