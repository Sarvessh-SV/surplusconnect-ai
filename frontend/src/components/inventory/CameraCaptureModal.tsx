"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, ShieldAlert, Upload, X } from "lucide-react";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { Button } from "@/components/ui/primitives";

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
  onFallbackUploadClick: () => void;
}

export function CameraCaptureModal({
  open,
  onClose,
  onCaptureFile,
  onFallbackUploadClick,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCapturedDataUrl(null);
    setCapturedBlob(null);
    stopTracks();

    if (typeof window === "undefined") return;
    if (!window.isSecureContext && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      setCameraError(
        "Direct camera access requires HTTPS (secure context) when accessed over a network address. Use Upload from Device below."
      );
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "This browser does not expose camera capture APIs. Use Upload from Device below instead."
      );
      return;
    }

    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission was declined in your browser. Allow camera access in browser settings or upload a saved photo."
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraError(
          "No active camera device was detected on this machine. Use Upload from Device to select an image file."
        );
      } else {
        setCameraError(
          "Unable to initialize camera stream right now. Use Upload from Device as an immediate fallback."
        );
      }
    } finally {
      setStarting(false);
    }
  }, [stopTracks]);

  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopTracks();
      setCapturedDataUrl(null);
      setCapturedBlob(null);
      setCameraError(null);
    }
    return () => {
      stopTracks();
    };
  }, [open, startCamera, stopTracks]);

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    setCapturedDataUrl(dataUrl);
    canvas.toBlob(
      (blob) => {
        if (blob) setCapturedBlob(blob);
      },
      "image/jpeg",
      0.9
    );
    stopTracks();
  };

  const handleUsePhoto = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `surplus-capture-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    stopTracks();
    onCaptureFile(file);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        stopTracks();
        onClose();
      }}
      title="Capture Surplus Food Photo"
      subtitle="Uses rear camera on supported mobile devices. Preview and verify before attaching."
    >
      <div className="space-y-4">
        {cameraError ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <p className="leading-relaxed">{cameraError}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  stopTracks();
                  onClose();
                  onFallbackUploadClick();
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload from Device
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void startCamera()}>
                Retry Camera
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-2xl border border-[#DFE6DC] bg-[#202923] aspect-video flex items-center justify-center">
            {capturedDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={capturedDataUrl}
                alt="Captured surplus inventory preview"
                className="h-full w-full object-contain"
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
            )}
            {starting ? (
              <div className="absolute inset-0 flex items-center justify-center bg-[#202923]/75 text-xs font-medium text-[#EAF4D9]">
                Initializing camera stream...
              </div>
            ) : null}
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              stopTracks();
              onClose();
            }}
          >
            <X className="h-4 w-4" />
            Close Camera
          </Button>

          <div className="flex flex-wrap gap-2">
            {capturedDataUrl ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => void startCamera()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retake
                </Button>
                <Button type="button" size="sm" disabled={!capturedBlob} onClick={handleUsePhoto}>
                  <Camera className="h-3.5 w-3.5" />
                  Use Captured Photo
                </Button>
              </>
            ) : !cameraError ? (
              <Button type="button" size="sm" disabled={starting} onClick={handleCapture}>
                <Camera className="h-3.5 w-3.5" />
                Capture Photo
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}

