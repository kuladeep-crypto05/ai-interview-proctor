package com.proctor.candidate;

import org.bytedeco.javacpp.Loader;
import org.bytedeco.javacv.Frame;
import org.bytedeco.javacv.Java2DFrameConverter;
import org.bytedeco.javacv.OpenCVFrameConverter;
import org.bytedeco.javacv.OpenCVFrameGrabber;
import org.bytedeco.opencv.opencv_core.Mat;
import org.bytedeco.opencv.opencv_core.RectVector;
import org.bytedeco.opencv.opencv_core.Scalar;
import org.bytedeco.opencv.opencv_core.Size;
import org.bytedeco.opencv.opencv_objdetect.CascadeClassifier;

import javax.swing.*;
import java.awt.image.BufferedImage;
import java.io.File;

import static org.bytedeco.opencv.global.opencv_core.mean;
import static org.bytedeco.opencv.global.opencv_imgproc.*;

public class MotionDetector implements Runnable {

    public interface ViolationListener {
        void onViolation(String type, String detail);
    }

    private final JLabel previewLabel;
    private final ViolationListener listener;
    private volatile boolean running = true;

    private CascadeClassifier faceCascade;

    private long lastViolationTime = 0;
    private static final long VIOLATION_COOLDOWN_MS = 2000; // 2-second delay
    private static final double DARKNESS_THRESHOLD = 20.0;

    public MotionDetector(JLabel previewLabel, ViolationListener listener) {
        this.previewLabel = previewLabel;
        this.listener = listener;
    }

    public void stop() {
        this.running = false;
    }

    private void loadFaceCascade() {
        try {
            File cascadeFile = Loader.extractResource(
                "org/bytedeco/opencv/cpp/haarcascade_frontalface_default.xml",
                null,
                "classifier",
                ".xml"
            );
            if (cascadeFile != null && cascadeFile.exists()) {
                this.faceCascade = new CascadeClassifier(cascadeFile.getAbsolutePath());
                System.out.println("Face Cascade loaded successfully!");
            }
        } catch (Exception e) {
            System.err.println("Could not load face detection model: " + e.getMessage());
        }
    }

    @Override
    public void run() {
        loadFaceCascade();

        OpenCVFrameGrabber grabber = new OpenCVFrameGrabber(0);
        OpenCVFrameConverter.ToMat converterToMat = new OpenCVFrameConverter.ToMat();
        Java2DFrameConverter converterToImage = new Java2DFrameConverter();

        try {
            grabber.start();

            while (running) {
                Frame frame = grabber.grab();
                if (frame == null) continue;

                Mat matFrame = converterToMat.convert(frame);
                if (matFrame != null && !matFrame.empty()) {

                    Mat grayFrame = new Mat();
                    cvtColor(matFrame, grayFrame, COLOR_BGR2GRAY);

                    long currentTime = System.currentTimeMillis();

                    // 1. Darkness / Camera Covered Check
                    Scalar meanValue = mean(grayFrame);
                    double averageBrightness = meanValue.get(0);

                    if (currentTime - lastViolationTime > VIOLATION_COOLDOWN_MS) {
                        if (averageBrightness < DARKNESS_THRESHOLD) {
                            lastViolationTime = currentTime;
                            if (listener != null) {
                                listener.onViolation("CAMERA_COVERED", "Camera feed is blocked or covered.");
                            }
                        } else if (faceCascade != null && !faceCascade.empty()) {
                            // 2. Face Detection Logic with Strict Thresholds
                            equalizeHist(grayFrame, grayFrame);
                            RectVector faces = new RectVector();
                            
                            // scaleFactor=1.2, minNeighbors=6 (Rejects false positive background shapes)
                            faceCascade.detectMultiScale(
                                grayFrame, 
                                faces, 
                                1.2, 
                                6, 
                                0, 
                                new Size(60, 60), 
                                new Size(500, 500)
                            );

                            long faceCount = faces.size();

                            if (faceCount == 0) {
                                lastViolationTime = currentTime;
                                if (listener != null) {
                                    listener.onViolation("NO_FACE_DETECTED", "No candidate face visible in frame.");
                                }
                            } else if (faceCount > 1) {
                                lastViolationTime = currentTime;
                                if (listener != null) {
                                    listener.onViolation("MULTI_FACE_DETECTED", "Multiple faces detected: " + faceCount);
                                }
                            }
                        }
                    }

                    // Render Live Camera Frame
                    BufferedImage bufferedImage = converterToImage.getBufferedImage(frame);
                    if (bufferedImage != null && previewLabel != null) {
                        SwingUtilities.invokeLater(() -> 
                            previewLabel.setIcon(new ImageIcon(bufferedImage))
                        );
                    }
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        } finally {
            try {
                grabber.stop();
                grabber.close();
                converterToMat.close();
                converterToImage.close();
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
    }
}