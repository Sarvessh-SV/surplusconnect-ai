"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type {
  AgentRun,
  AllocationRecord,
  FoodCategory,
  InventoryLot,
  StorageType,
} from "@/lib/types";
import { Button, StatusIndicator, type StatusTone } from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { CameraCaptureModal } from "./CameraCaptureModal";

interface LocalPhotoItem {
  id: string;
  file?: File;
  previewUrl: string;
  uploadedUrl?: string;
  uploading?: boolean;
  error?: string;
}

interface AiScanPayload {
  available: boolean;
  blocked_by_external_config?: boolean;
  ai_provider?: string;
  safety_disclaimer?: string;
  reason?: string;
  suggestion?: {
    title: string;
    category: FoodCategory;
    suggested_storage: StorageType;
    estimated_quantity_kg: number;
    condition_notes: string;
    packaging_damage_detected?: boolean;
    visible_irregularities?: string[];
    requires_manual_inspection?: boolean;
    safety_attention_points: string[];
    confidence: number;
  };
}

interface CoordinationOutcome {
  lot: InventoryLot;
  allocations: AllocationRecord[];
  run?: AgentRun | null;
}

interface InventoryFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (lot: InventoryLot) => void | Promise<void>;
  editingLot?: InventoryLot | null;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function computeUrgencyAssessment(
  hours: number,
  category: FoodCategory,
  storageReq: StorageType
): {
  level: string;
  tone: StatusTone;
  reason: string;
} {
  if (!Number.isFinite(hours) || hours <= 0) {
    return {
      level: "Expired / Ineligible",
      tone: "danger",
      reason: "Items at or past expiry cannot be listed for human food redistribution.",
    };
  }
  const requiresRapidSafetyGate =
    hours <= 6 || (category === "prepared_meals" && hours <= 18);

  if (hours <= 6) {
    return {
      level: "Critical",
      tone: "danger",
      reason:
        "Less than 6 hours left — routes to mandatory Admin Food-Safety Gate before pickup dispatch.",
    };
  }
  if (hours <= 12 || requiresRapidSafetyGate) {
    return {
      level: "Urgent",
      tone: "warning",
      reason: `${category.replace("_", " ")} under ${storageReq.replace(
        "_",
        " "
      )} storage with ${hours}h window triggers high-priority rescue matching & cold/safety checks.`,
    };
  }
  if (hours <= 36) {
    return {
      level: "Approaching Expiry",
      tone: "info",
      reason: `${hours}h remaining allows standard multi-organization matching within primary & expanded radii.`,
    };
  }
  return {
    level: "Normal",
    tone: "success",
    reason: `${Math.round(hours / 24)} day shelf-life under ${storageReq.replace(
      "_",
      " "
    )} handling permits flexible matching & scheduled pickup.`,
  };
}

export function InventoryFormModal({
  open,
  onClose,
  onSaved,
  editingLot,
}: InventoryFormModalProps) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<FoodCategory>("bakery");
  const [quantityKg, setQuantityKg] = useState("");
  const [storageReq, setStorageReq] = useState<StorageType>("ambient");
  const [hoursUntilExpiry, setHoursUntilExpiry] = useState("24");
  const [retailValue, setRetailValue] = useState("150");
  const [packagingType, setPackagingType] = useState("Sealed food-grade crates");
  const [allergens, setAllergens] = useState("");
  const [autoCoordinate, setAutoCoordinate] = useState(true);

  // Photo & Camera state
  const [photos, setPhotos] = useState<LocalPhotoItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Optional AI Image Assistance state
  const [aiScanBusy, setAiScanBusy] = useState(false);
  const [aiScanResult, setAiScanResult] = useState<AiScanPayload | null>(null);

  // Submission & Live AI Matching Sequence state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [matchingPhase, setMatchingPhase] = useState<
    "idle" | "in_flight" | "confirmed"
  >("idle");
  const [matchingOutcome, setMatchingOutcome] = useState<CoordinationOutcome | null>(
    null
  );
  const [revealedStageIdx, setRevealedStageIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setAiScanResult(null);
    setUploadProgress(null);
    setMatchingPhase("idle");
    setMatchingOutcome(null);
    setRevealedStageIdx(0);

    if (editingLot) {
      setTitle(editingLot.title);
      setDescription(editingLot.description);
      setCategory(editingLot.category);
      setQuantityKg(String(editingLot.quantity_kg));
      setStorageReq(editingLot.storage_requirement);
      const hrs = Math.max(
        2,
        Math.round(
          (new Date(editingLot.expires_at).getTime() - Date.now()) / 3600000
        )
      );
      setHoursUntilExpiry(String(hrs));
      setRetailValue(String(editingLot.estimated_retail_value_usd || 150));
      setPackagingType(editingLot.packaging_type || "Sealed food-grade crates");
      setAllergens((editingLot.allergens || []).join(", "));
      setPhotos(
        (editingLot.image_urls || []).map((url, idx) => ({
          id: `existing-${idx}`,
          previewUrl: api.resolveImageUrl(url),
          uploadedUrl: url,
        }))
      );
    } else {
      setTitle("");
      setDescription("");
      setCategory("bakery");
      setQuantityKg("");
      setStorageReq("ambient");
      setHoursUntilExpiry("24");
      setRetailValue("150");
      setPackagingType("Sealed food-grade crates");
      setAllergens("");
      setAutoCoordinate(true);
      setPhotos([]);
    }
  }, [open, editingLot]);

  // Clean up blob object URLs when modal closes
  useEffect(() => {
    if (open) return;
    photos.forEach((p) => {
      if (p.previewUrl.startsWith("blob:")) URL.revokeObjectURL(p.previewUrl);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const urgencyInfo = useMemo(
    () =>
      computeUrgencyAssessment(
        Number(hoursUntilExpiry || 0),
        category,
        storageReq
      ),
    [hoursUntilExpiry, category, storageReq]
  );

  const attachFiles = async (incomingFiles: File[]) => {
    setErrorMsg(null);
    const validFiles: File[] = [];
    for (const f of incomingFiles) {
      if (!ALLOWED_MIME.has(f.type.toLowerCase())) {
        setErrorMsg(`"${f.name}" is not a supported JPG, PNG, or WebP image.`);
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        setErrorMsg(`"${f.name}" exceeds the 5 MB image size limit.`);
        continue;
      }
      validFiles.push(f);
    }
    if (validFiles.length === 0) return;

    const replaceId = replaceTargetIdRef.current;
    replaceTargetIdRef.current = null;

    if (replaceId) {
      const file = validFiles[0];
      const tempUrl = URL.createObjectURL(file);
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === replaceId ? { ...p, file, previewUrl: tempUrl, uploading: true, error: undefined } : p
        )
      );
      try {
        setUploadProgress(10);
        const up = await api.uploadInventoryImages([file], (pct) => setUploadProgress(pct));
        const storedUrl = up.items[0]?.url;
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === replaceId ? { ...p, uploading: false, uploadedUrl: storedUrl } : p
          )
        );
      } catch (err) {
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === replaceId
              ? {
                  ...p,
                  uploading: false,
                  error: err instanceof ApiError ? err.message : "Upload failed",
                }
              : p
          )
        );
      } finally {
        setUploadProgress(null);
      }
      return;
    }

    const availableSlots = Math.max(0, 6 - photos.length);
    const slice = validFiles.slice(0, availableSlots);
    if (slice.length === 0) {
      setErrorMsg("Maximum 6 product images per surplus batch.");
      return;
    }

    const staged: LocalPhotoItem[] = slice.map((file, idx) => ({
      id: `photo-${Date.now()}-${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
      uploading: true,
    }));
    setPhotos((prev) => [...prev, ...staged]);

    try {
      setUploadProgress(5);
      const uploaded = await api.uploadInventoryImages(slice, (pct) => setUploadProgress(pct));
      setPhotos((prev) =>
        prev.map((item) => {
          const stIdx = staged.findIndex((s) => s.id === item.id);
          if (stIdx === -1) return item;
          const match = uploaded.items[stIdx];
          return {
            ...item,
            uploading: false,
            uploadedUrl: match?.url,
          };
        })
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Image upload failed";
      setPhotos((prev) =>
        prev.map((item) =>
          staged.some((s) => s.id === item.id)
            ? { ...item, uploading: false, error: msg }
            : item
        )
      );
      setErrorMsg(msg);
    } finally {
      setUploadProgress(null);
    }
  };

  const handleAnalyzePhoto = async () => {
    const candidate = photos.find((p) => p.file);
    if (!candidate?.file) {
      setErrorMsg("Upload or capture a fresh photo first to run optional AI inspection.");
      return;
    }
    setAiScanBusy(true);
    setAiScanResult(null);
    try {
      const res = (await api.scanSurplusImage(candidate.file)) as unknown as AiScanPayload;
      setAiScanResult(res);
    } catch (err) {
      setAiScanResult({
        available: false,
        reason: err instanceof ApiError ? err.message : "AI photo inspection request failed.",
        safety_disclaimer:
          "Visual analysis never establishes food freshness or safety. Review physical details carefully.",
      });
    } finally {
      setAiScanBusy(false);
    }
  };

  const applyAiSuggestion = () => {
    const sug = aiScanResult?.suggestion;
    if (!sug) return;
    if (sug.title) setTitle(sug.title);
    if (sug.category) setCategory(sug.category);
    if (sug.suggested_storage) setStorageReq(sug.suggested_storage);
    if (!quantityKg && sug.estimated_quantity_kg) {
      setQuantityKg(String(sug.estimated_quantity_kg));
    }
    if (sug.condition_notes && !description.trim()) {
      setDescription(sug.condition_notes);
    }
    notify({
      tone: "info",
      title: "AI suggestions applied",
      message: "Review category, quantity, packaging notes, and verify physical expiry date.",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (photos.some((p) => p.uploading)) {
      setErrorMsg("Wait for image upload to finish before submitting.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);

    if (!editingLot && autoCoordinate) {
      setMatchingPhase("in_flight");
      setRevealedStageIdx(1);
    }

    try {
      const now = new Date();
      const expiry = new Date(
        now.getTime() + Number(hoursUntilExpiry || 24) * 3600 * 1000
      );
      const parsedAllergens = allergens
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const savedUrls = photos
        .map((p) => p.uploadedUrl)
        .filter((u): u is string => Boolean(u));

      if (editingLot) {
        const res = await api.updateInventory(editingLot.id, {
          title: title.trim(),
          description: description.trim(),
          category,
          quantity_kg: Number(quantityKg),
          storage_requirement: storageReq,
          expires_at: expiry.toISOString(),
          packaging_type: packagingType.trim(),
          allergens: parsedAllergens,
          estimated_retail_value_usd: Number(retailValue) || 150,
          image_urls: savedUrls,
          ...(aiScanResult?.suggestion ? { ai_image_insights: aiScanResult.suggestion } : {}),
        });
        notify({
          tone: "success",
          title: "Inventory updated",
          message: `${res.lot.title} has been saved.`,
        });
        await onSaved(res.lot);
        onClose();
      } else {
        const prepared = new Date(now.getTime() - 2 * 3600 * 1000);
        const res = await api.createInventory({
          title: title.trim(),
          description: description.trim(),
          category,
          quantity_kg: Number(quantityKg),
          storage_requirement: storageReq,
          prepared_at: prepared.toISOString(),
          expires_at: expiry.toISOString(),
          packaging_type: packagingType.trim(),
          allergens: parsedAllergens,
          estimated_retail_value_usd: Number(retailValue) || 150,
          historical_daily_turnover_kg: 60,
          image_urls: savedUrls,
          ai_image_insights: aiScanResult?.suggestion || null,
          auto_coordinate: autoCoordinate,
        });

        await onSaved(res.lot);

        if (autoCoordinate && res.coordination) {
          const coord = res.coordination as {
            allocations?: AllocationRecord[];
            agent_run?: AgentRun;
          };
          setMatchingOutcome({
            lot: res.lot,
            allocations: coord.allocations || [],
            run: coord.agent_run || null,
          });
          setMatchingPhase("confirmed");
          setRevealedStageIdx(5);
        } else {
          notify({
            tone: "success",
            title: "Surplus batch saved",
            message: `${res.lot.title} has been added to your inventory.`,
          });
          onClose();
        }
      }
    } catch (err) {
      setMatchingPhase("idle");
      setRevealedStageIdx(0);
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Unable to save surplus item. Please check all fields."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Sequential reveal ONLY AFTER real backend HTTP 201 result is received
  useEffect(() => {
    if (matchingPhase !== "confirmed") return;
    let step = 2;
    setRevealedStageIdx(step);
    const id = window.setInterval(() => {
      step += 1;
      setRevealedStageIdx(step);
      if (step >= 6) window.clearInterval(id);
    }, 240);
    return () => window.clearInterval(id);
  }, [matchingPhase]);

  const matchingStages = [
    "Verifying inventory & food safety compliance",
    "Evaluating storage & shelf-life compatibility",
    "Searching verified recipient organizations",
    "Computing road distances & transport logistics",
    "Finalizing allocations & approval checks",
  ];

  return (
    <>
      <ModalDialog
        open={open}
        onClose={onClose}
        title={
          matchingPhase === "confirmed"
            ? "AI Surplus Verification & Match Summary"
            : editingLot
            ? "Edit Surplus Batch"
            : "Add Surplus Inventory"
        }
        subtitle={
          matchingPhase === "confirmed"
            ? "Verified against backend safety, storage compatibility, and recipient capacity rules."
            : editingLot
            ? "Update product images, quantity, storage handling, or expiry window."
            : "Upload product photos, verify urgency, and coordinate real-time redistribution."
        }
      >
        {matchingPhase !== "idle" ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#DFE6DC] bg-[#F8FAF5] p-4 space-y-2.5">
              {matchingStages.map((label, idx) => {
                const done = matchingPhase === "confirmed" && revealedStageIdx > idx + 1;
                const active =
                  (matchingPhase === "in_flight" && idx === 0) ||
                  (matchingPhase === "confirmed" && revealedStageIdx === idx + 1);
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs transition-all ${
                      done
                        ? "bg-white text-[#202923] border border-[#A3D65C]/70"
                        : active
                        ? "bg-[#EAF4D9] text-[#344B3C] font-semibold"
                        : "text-[#68756D]"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-[#4B7A3B] shrink-0" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 text-[#344B3C] animate-spin shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#68756D]/50 shrink-0" />
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>

            {matchingPhase === "confirmed" && matchingOutcome ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFE6DC] bg-white px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#202923]">
                      {matchingOutcome.lot.title}
                    </span>
                    <span className="ml-2 text-[#68756D]">
                      ({matchingOutcome.lot.quantity_kg} kg •{" "}
                      {matchingOutcome.lot.storage_requirement.replace("_", " ")})
                    </span>
                  </div>
                  <StatusIndicator
                    label={
                      matchingOutcome.allocations.length > 0
                        ? `${matchingOutcome.allocations.length} Match(es) Created`
                        : "Saved (No immediate match in range)"
                    }
                    tone={matchingOutcome.allocations.length > 0 ? "success" : "warning"}
                  />
                </div>

                {matchingOutcome.allocations.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {matchingOutcome.allocations.map((alloc) => (
                      <div
                        key={alloc.id}
                        className="rounded-xl border border-[#DFE6DC] bg-white p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#202923]">
                            {alloc.organization_name}
                          </span>
                          <span className="rounded-full bg-[#EAF4D9] px-2 py-0.5 font-semibold text-[#344B3C]">
                            Score {alloc.match_score}/100
                          </span>
                        </div>
                        <div className="text-[11px] text-[#68756D]">
                          Allocated: <strong>{alloc.allocated_kg} kg</strong> • Distance:{" "}
                          <strong>{alloc.distance_km} km</strong> • Status:{" "}
                          <span className="capitalize">
                            {alloc.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        {alloc.match_rationale ? (
                          <p className="text-[11px] text-[#68756D]">{alloc.match_rationale}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#68756D]">
                    The batch passed safety checks and is listed in your available inventory for nearby recipient discovery or expanded fallback runs.
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button type="button" onClick={onClose}>
                    Done &amp; Return to Dashboard
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            ) : null}

            {/* 1. Product Name */}
            <div>
              <label htmlFor="inv-title" className="block text-xs font-semibold text-[#202923] mb-1.5">
                Product Name
              </label>
              <input
                id="inv-title"
                type="text"
                required
                minLength={3}
                placeholder="e.g., Fresh Bakery Bread & Pastries"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3.5 py-2.5 text-sm text-[#202923] focus:border-[#344B3C] focus:outline-none"
              />
            </div>

            {/* 2. Product Images (Drag-and-Drop + Device Upload + Open Camera + AI Assist) */}
            <div className="rounded-2xl border border-[#DFE6DC] bg-[#F8FAF5] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-[#202923]">
                    Product Photographs ({photos.length}/6)
                  </span>
                  <span className="text-[11px] text-[#68756D]">
                    Drag &amp; drop JPG, PNG, or WebP (max 5 MB each) or capture via live camera.
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      replaceTargetIdRef.current = null;
                      fileInputRef.current?.click();
                    }}
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    Upload from Device
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setCameraOpen(true)}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Open Camera
                  </Button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) void attachFiles(files);
                  e.target.value = "";
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
                  if (dropped.length > 0) void attachFiles(dropped);
                }}
                className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
                  isDragging
                    ? "border-[#344B3C] bg-[#EAF4D9]/70"
                    : "border-[#DFE6DC] bg-white/80"
                }`}
              >
                {photos.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-3 text-center">
                    <ImagePlus className="h-6 w-6 text-[#68756D] mb-1.5" />
                    <p className="text-xs font-medium text-[#202923]">
                      Drop surplus food photos here
                    </p>
                    <p className="text-[11px] text-[#68756D]">
                      Clear packaging and batch condition photos speed up recipient trust.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {photos.map((photo) => (
                      <div
                        key={photo.id}
                        className="group relative overflow-hidden rounded-xl border border-[#DFE6DC] bg-white aspect-[4/3]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.previewUrl}
                          alt="Surplus batch preview"
                          className="h-full w-full object-cover"
                        />
                        {photo.uploading ? (
                          <div className="absolute inset-0 flex items-center justify-center bg-[#202923]/65 text-[11px] font-semibold text-white">
                            Uploading...
                          </div>
                        ) : null}
                        {photo.error ? (
                          <div className="absolute inset-x-0 bottom-0 bg-red-600/90 px-2 py-1 text-[10px] text-white">
                            {photo.error}
                          </div>
                        ) : null}
                        <div className="absolute top-1.5 right-1.5 flex gap-1">
                          <button
                            type="button"
                            title="Replace image"
                            onClick={() => {
                              replaceTargetIdRef.current = photo.id;
                              fileInputRef.current?.click();
                            }}
                            className="rounded-lg bg-white/95 p-1 text-[#344B3C] shadow-xs hover:bg-[#EAF4D9] cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Remove image"
                            onClick={() => {
                              if (photo.previewUrl.startsWith("blob:")) {
                                URL.revokeObjectURL(photo.previewUrl);
                              }
                              setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
                            }}
                            className="rounded-lg bg-white/95 p-1 text-red-600 shadow-xs hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {uploadProgress !== null ? (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-medium text-[#344B3C]">
                    <span>Uploading image(s)...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DFE6DC]">
                    <div
                      className="h-full bg-[#344B3C] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {/* Optional AI Image Assistance */}
              {photos.some((p) => p.file) ? (
                <div className="space-y-2 border-t border-[#DFE6DC] pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#68756D]">
                      Optional AI inspection suggests category &amp; packaging checks (never certifies safety).
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={aiScanBusy}
                      onClick={() => void handleAnalyzePhoto()}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {aiScanBusy ? "Inspecting Photo..." : "Analyze Photo with AI"}
                    </Button>
                  </div>

                  {aiScanResult ? (
                    <div className="rounded-xl border border-[#DFE6DC] bg-white p-3 text-xs space-y-2">
                      {aiScanResult.available && aiScanResult.suggestion ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#202923]">
                              AI Suggestion: {aiScanResult.suggestion.title} (
                              {Math.round(aiScanResult.suggestion.confidence * 100)}% conf.)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={applyAiSuggestion}
                            >
                              Apply Suggestions
                            </Button>
                          </div>
                          <div className="text-[11px] text-[#68756D]">
                            Category:{" "}
                            <strong className="capitalize">
                              {aiScanResult.suggestion.category.replace("_", " ")}
                            </strong>{" "}
                            • Packaging: {aiScanResult.suggestion.condition_notes}
                          </div>
                          {aiScanResult.suggestion.packaging_damage_detected ||
                          (aiScanResult.suggestion.visible_irregularities || []).length > 0 ? (
                            <div className="flex items-start gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5">
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span>
                                Manual inspection flagged:{" "}
                                {(aiScanResult.suggestion.visible_irregularities || []).join("; ") ||
                                  "Visible packaging wear"}
                              </span>
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <div className="text-[11px] text-amber-800">
                          {aiScanResult.reason}
                        </div>
                      )}
                      {aiScanResult.safety_disclaimer ? (
                        <p className="text-[10px] text-[#68756D] italic">
                          {aiScanResult.safety_disclaimer}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* 3. Category & Storage */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="inv-cat" className="block text-xs font-semibold text-[#202923] mb-1.5">
                  Category
                </label>
                <select
                  id="inv-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FoodCategory)}
                  className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2.5 text-sm"
                >
                  <option value="bakery">Bakery</option>
                  <option value="produce">Produce</option>
                  <option value="prepared_meals">Prepared Meals</option>
                  <option value="dairy">Dairy</option>
                  <option value="groceries">Groceries</option>
                  <option value="frozen_goods">Frozen Goods</option>
                  <option value="beverages">Beverages</option>
                </select>
              </div>

              <div>
                <label htmlFor="inv-stor" className="block text-xs font-semibold text-[#202923] mb-1.5">
                  Storage Type
                </label>
                <select
                  id="inv-stor"
                  value={storageReq}
                  onChange={(e) => setStorageReq(e.target.value as StorageType)}
                  className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2.5 text-sm"
                >
                  <option value="ambient">Ambient / Room Temp</option>
                  <option value="dry_bulk">Dry Bulk</option>
                  <option value="refrigerated">Refrigerated (0–4°C)</option>
                  <option value="frozen">Frozen (-18°C)</option>
                </select>
              </div>
            </div>

            {/* 4. Quantity, Expiry, Estimated Value */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="inv-qty" className="block text-xs font-semibold text-[#202923] mb-1.5">
                  Quantity (kg)
                </label>
                <input
                  id="inv-qty"
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  placeholder="25"
                  value={quantityKg}
                  onChange={(e) => setQuantityKg(e.target.value)}
                  className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="inv-exp" className="block text-xs font-semibold text-[#202923] mb-1.5">
                  Expires In (hours)
                </label>
                <input
                  id="inv-exp"
                  type="number"
                  min="1"
                  max="720"
                  required
                  value={hoursUntilExpiry}
                  onChange={(e) => setHoursUntilExpiry(e.target.value)}
                  className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="inv-val" className="block text-xs font-semibold text-[#202923] mb-1.5">
                  Est. Value ($)
                </label>
                <input
                  id="inv-val"
                  type="number"
                  min="1"
                  required
                  value={retailValue}
                  onChange={(e) => setRetailValue(e.target.value)}
                  className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            {/* Dynamic Expiry Urgency Visualization */}
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#DFE6DC] bg-[#F8FAF5] px-3.5 py-2.5 text-xs">
              <div className="flex items-start gap-2 min-w-0">
                <ShieldCheck className="h-4 w-4 text-[#344B3C] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-[#202923]">Safety &amp; Urgency Window: </span>
                  <span className="text-[#68756D]">{urgencyInfo.reason}</span>
                </div>
              </div>
              <StatusIndicator label={urgencyInfo.level} tone={urgencyInfo.tone} />
            </div>

            {/* 5. Preparation & Condition Notes */}
            <div>
              <label htmlFor="inv-desc" className="block text-xs font-semibold text-[#202923] mb-1.5">
                Preparation &amp; Condition Notes
              </label>
              <textarea
                id="inv-desc"
                required
                minLength={5}
                rows={2}
                placeholder="Describe preparation, packaging, and handling details"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3.5 py-2 text-sm"
              />
            </div>

            {/* 6. Packaging & Allergens */}
            <details className="rounded-xl border border-[#DFE6DC] bg-canvas/60 px-3.5 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-[#202923]">
                Packaging &amp; Allergen Details (Optional)
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="inv-pack" className="block text-xs font-medium text-[#68756D] mb-1">
                    Packaging Type
                  </label>
                  <input
                    id="inv-pack"
                    type="text"
                    value={packagingType}
                    onChange={(e) => setPackagingType(e.target.value)}
                    className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-all" className="block text-xs font-medium text-[#68756D] mb-1">
                    Allergens (comma-separated)
                  </label>
                  <input
                    id="inv-all"
                    type="text"
                    placeholder="e.g., Wheat, Dairy"
                    value={allergens}
                    onChange={(e) => setAllergens(e.target.value)}
                    className="w-full rounded-xl border border-[#DFE6DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </details>

            {!editingLot ? (
              <label className="flex items-center gap-2.5 rounded-xl bg-[#EAF4D9]/60 px-3.5 py-2.5 text-xs font-medium text-[#344B3C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCoordinate}
                  onChange={(e) => setAutoCoordinate(e.target.checked)}
                  className="h-4 w-4 accent-[#344B3C]"
                />
                <span>Automatically find and match nearby eligible recipients</span>
              </label>
            ) : null}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                <Sparkles className="h-4 w-4" />
                {submitting
                  ? "Saving..."
                  : editingLot
                  ? "Save Changes"
                  : "Add Surplus"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptureFile={(file) => void attachFiles([file])}
        onFallbackUploadClick={() => {
          replaceTargetIdRef.current = null;
          fileInputRef.current?.click();
        }}
      />
    </>
  );
}
