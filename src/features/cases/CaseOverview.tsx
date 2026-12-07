import Ionicons from "@expo/vector-icons/Ionicons";
import * as DocumentPicker from "expo-document-picker";
import { UPLOAD_FILE_TYPES } from "@/shared/lib/fileTypes";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { NextHearingSheet } from "@/features/hearings/NextHearingSheet";
import { CaseDocument, deleteDocument, getDocumentSignedUrl, listDocumentsForCase, uploadDocument } from "@/features/documents/api";
import { CASE_TYPE_OPTIONS } from "@/shared/data/caseTypes";
import { COURT_OPTIONS } from "@/shared/data/courts";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { formatHearingDate, formatINR, parseAmount } from "@/shared/lib/format";
import { caseNumberError, normalizeCaseNumber } from "@/shared/lib/validation";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";
import { CaseDetail, CasePriority, clearCaseDiscontinued, deleteCase, updateCase } from "./api";
import { holdLabel } from "@/shared/ui/HoldLabel";

const PRIORITIES: CasePriority[] = ["low", "medium", "high"];
const PRIORITY_ICONS: Record<CasePriority, "arrow-down-circle-outline" | "remove-circle-outline" | "arrow-up-circle-outline"> = {
  low: "arrow-down-circle-outline",
  medium: "remove-circle-outline",
  high: "arrow-up-circle-outline",
};

function fileIcon(doc: CaseDocument): keyof typeof Ionicons.glyphMap {
  const type = doc.mime_type ?? "";
  if (type.includes("pdf")) return "document-text-outline";
  if (type.startsWith("image/")) return "image-outline";
  if (type.includes("word") || type.includes("document")) return "reader-outline";
  if (type.includes("sheet") || type.includes("excel")) return "grid-outline";
  return "document-outline";
}

function fileSize(bytes: number | null) {
  if (!bytes) return null;
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Case Overview: key dates, case details, notes and documents, with the
 * edit form swapped in while editing (the Edit button lives in the header). */
export function CaseOverview({
  caseDetail,
  onUpdated,
  onDeleted,
  isEditing,
  setIsEditing,
}: {
  caseDetail: CaseDetail;
  onUpdated: () => void;
  onDeleted: () => void;
  isEditing: boolean;
  setIsEditing: (editing: boolean) => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  // At large accessibility text the "Change ›" link squeezed the date into
  // mid-word breaks ("Tomorro/w"): put it under the date instead.
  const stackLink = useWindowDimensions().fontScale > 1.3;
  const [documents, setDocuments] = useState<CaseDocument[] | null>(null);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [hearingSheetOpen, setHearingSheetOpen] = useState(false);
  // isUploading-driven `disabled` only takes effect after a re-render, so a
  // fast double-tap can call handleUpload twice before the picker even
  // opens — this ref blocks the second call synchronously, same frame.
  const isUploadingRef = useRef(false);

  const loadDocuments = useCallback(() => {
    listDocumentsForCase(caseDetail.id)
      .then(setDocuments)
      .catch((err) => setDocumentsError(friendlyErrorMessage(err)));
  }, [caseDetail.id]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async () => {
    if (isUploadingRef.current) return;
    isUploadingRef.current = true;
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: UPLOAD_FILE_TYPES, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]) return;
      const file = result.assets[0];
      setIsUploading(true);
      const doc = await uploadDocument({
        caseId: caseDetail.id,
        fileUri: file.uri,
        fileName: file.name,
        mimeType: file.mimeType ?? "application/octet-stream",
        fileSize: file.size ?? undefined,
        category: "other",
      });
      setDocuments((prev) => (prev ? [doc, ...prev] : [doc]));
    } catch (err) {
      alertMessage(t("overview.uploadFailed"), friendlyErrorMessage(err));
    } finally {
      isUploadingRef.current = false;
      setIsUploading(false);
    }
  };

  const openDocument = async (doc: CaseDocument) => {
    try {
      Linking.openURL(await getDocumentSignedUrl(doc.storage_path));
    } catch (err) {
      alertMessage(t("overview.openDocFailed"), friendlyErrorMessage(err));
    }
  };

  const confirmDelete = (doc: CaseDocument) =>
    confirmAlert(t("overview.deleteDocTitle"), t("overview.deleteDocBody", { name: doc.file_name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteDocument(doc.id, doc.storage_path);
            setDocuments((prev) => prev?.filter((d) => d.id !== doc.id) ?? null);
          } catch (err) {
            alertMessage(t("overview.deleteDocFailed"), friendlyErrorMessage(err));
          }
        },
      },
    ]);

  if (isEditing) {
    return (
      <CaseEditForm
        caseDetail={caseDetail}
        onCancel={() => setIsEditing(false)}
        onSaved={() => {
          setIsEditing(false);
          onUpdated();
        }}
        onDeleted={onDeleted}
      />
    );
  }

  const hasUpcoming = !!caseDetail.next_hearing_at && new Date(caseDetail.next_hearing_at) >= new Date(new Date().setHours(0, 0, 0, 0));
  const hearingLink = <Text style={[typography.label, { color: colors.brand }]}>{hasUpcoming ? t("overview.change") : t("overview.schedule")}</Text>;
  const card = [styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }];

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      {/* Key dates */}
      <View style={card}>
        <SectionTitle icon="calendar-outline" title={t("overview.keyDates")} />
        <Pressable
          onPress={() => setHearingSheetOpen(true)}
          style={[styles.nextHearing, { backgroundColor: hasUpcoming ? colors.surfaceAlt : colors.background, borderRadius: radius.md, padding: spacing.sm }]}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.brandFill }]}>
            <Ionicons name="hammer-outline" size={18} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.pillText, { color: colors.textSecondary }]}>{t("overview.nextHearingCaps")}</Text>
            <Text style={[typography.bodyStrong, { color: hasUpcoming ? colors.textPrimary : colors.textSecondary }]}>
              {hasUpcoming ? formatHearingDate(caseDetail.next_hearing_at!) : t("overview.notScheduled")}
            </Text>
            {stackLink ? hearingLink : null}
          </View>
          {stackLink ? null : hearingLink}
        </Pressable>
        {hearingSheetOpen ? (
          <NextHearingSheet
            caseId={caseDetail.id}
            caseTitle={caseDetail.title}
            current={hasUpcoming ? caseDetail.next_hearing_at : null}
            onClose={() => setHearingSheetOpen(false)}
            onSaved={onUpdated}
          />
        ) : null}
      </View>

      {/* Details */}
      <View style={card}>
        <SectionTitle icon="business-outline" title={t("overview.caseDetails")} />
        <DetailRow label={t("caseForm.court")} value={caseDetail.court && dataLabel(caseDetail.court)} />
        <DetailRow label={t("caseForm.bench")} value={caseDetail.bench} />
        <DetailRow label={t("caseForm.type")} value={caseDetail.case_type && dataLabel(caseDetail.case_type)} />
        <DetailRow label={t("caseForm.feeShort")} value={caseDetail.agreed_fee !== null ? formatINR(Number(caseDetail.agreed_fee)) : null} last />
      </View>

      {caseDetail.description ? (
        <View style={card}>
          <SectionTitle icon="reader-outline" title={t("caseForm.summary")} />
          <Text style={[typography.body, { color: colors.textPrimary, lineHeight: 22 }]}>{caseDetail.description}</Text>
        </View>
      ) : null}

      {caseDetail.internal_notes ? (
        <View style={card}>
          <SectionTitle icon="lock-closed-outline" title={t("overview.internalNotes")} />
          <Text style={[typography.body, { color: colors.textPrimary, lineHeight: 22 }]}>{caseDetail.internal_notes}</Text>
        </View>
      ) : null}

      {caseDetail.discontinued_at ? (
        <View style={[card, { borderColor: colors.danger, borderWidth: 1 }]}>
          <SectionTitle icon="exit-outline" title={t("overview.discontinued")} />
          <Text style={[typography.body, { color: colors.textPrimary }]}>
            {new Date(caseDetail.discontinued_at).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" })}
          </Text>
          {caseDetail.discontinuation_reason ? (
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>{caseDetail.discontinuation_reason}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Documents */}
      <View style={card}>
        <View style={styles.rowBetween}>
          <SectionTitle icon="documents-outline" title={documents?.length ? t("overview.documentsCount", { count: documents.length }) : t("overview.documents")} />
          <Pressable
            onPress={handleUpload}
            disabled={isUploading}
            style={[styles.uploadButton, { backgroundColor: colors.brandFill, borderRadius: radius.pill }]}
            accessibilityLabel={t("overview.uploadDocument")}
          >
            {isUploading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />}
            <Text style={[typography.label, { color: "#FFFFFF" }]}>{t("overview.upload")}</Text>
          </Pressable>
        </View>
        {documents === null ? (
          <LoadState
            error={documentsError}
            onRetry={() => {
              setDocumentsError(null);
              loadDocuments();
            }}
          />
        ) : documents.length === 0 ? (
          <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.xs }]}>
            {t("overview.noDocuments")}
          </Text>
        ) : (
          <View style={{ gap: spacing.sm, marginTop: spacing.xs }}>
            {documents.map((doc) => (
              <Pressable
                key={doc.id}
                onPress={() => openDocument(doc)}
                style={({ pressed }) => [
                  styles.docRow,
                  { backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.sm, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name={fileIcon(doc)} size={18} color={colors.brand} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
                    {doc.file_name}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {[
                      new Date(doc.created_at).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" }),
                      fileSize(doc.file_size),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Pressable onLongPress={holdLabel(t("overview.deleteDoc", { name: doc.file_name }))} onPress={() => confirmDelete(doc)} hitSlop={10} accessibilityLabel={t("overview.deleteDoc", { name: doc.file_name })}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function CaseEditForm({
  caseDetail,
  onCancel,
  onSaved,
  onDeleted,
}: {
  caseDetail: CaseDetail;
  onCancel: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useTranslation();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const [title, setTitle] = useState(caseDetail.title);
  const [caseNumber, setCaseNumber] = useState(caseDetail.case_number ?? "");
  const [caseType, setCaseType] = useState(caseDetail.case_type ?? "");
  const [court, setCourt] = useState(caseDetail.court ?? "");
  const [bench, setBench] = useState(caseDetail.bench ?? "");
  const [priority, setPriority] = useState<CasePriority>(caseDetail.priority);
  const [description, setDescription] = useState(caseDetail.description ?? "");
  const [notes, setNotes] = useState(caseDetail.internal_notes ?? "");
  const [agreedFee, setAgreedFee] = useState(caseDetail.agreed_fee !== null ? String(Number(caseDetail.agreed_fee)) : "");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [touched, setTouched] = useState<{ title?: boolean; caseNumber?: boolean; agreedFee?: boolean }>({});

  const titleErr = touched.title && !title.trim() ? t("caseForm.titleRequired") : null;
  const caseNumberErr = touched.caseNumber ? caseNumberError(caseNumber) : null;
  const agreedFeeErr =
    touched.agreedFee && agreedFee.trim() && (Number.isNaN(parseAmount(agreedFee)) || parseAmount(agreedFee) < 0)
      ? t("caseForm.validAmount")
      : null;

  const save = async () => {
    setTouched({ title: true, caseNumber: true, agreedFee: true });
    if (!title.trim()) return setError(t("caseForm.titleRequired"));
    const caseNumberSubmitErr = caseNumberError(caseNumber);
    if (caseNumberSubmitErr) return setError(t("caseForm.numberError", { error: caseNumberSubmitErr }));
    const fee = agreedFee.trim() ? parseAmount(agreedFee) : null;
    if (fee !== null && (Number.isNaN(fee) || fee < 0)) return setError(t("caseForm.feeInvalid"));
    setError(null);
    setIsSaving(true);
    const caseNumberValue = caseNumber.trim() ? normalizeCaseNumber(caseNumber) ?? caseNumber.trim() : "";
    try {
      await updateCase(caseDetail.id, {
        title,
        caseNumber: caseNumberValue || null,
        caseType: caseType.trim() || null,
        court: court.trim() || null,
        bench: bench.trim() || null,
        agreedFee: fee,
        priority,
        description: description.trim() || null,
        internalNotes: notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const card = [styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }];

  return (
    <ScrollView
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={card}>
        <SectionTitle icon="folder-open-outline" title={t("caseForm.case")} />
        <TextField
          label={t("caseForm.title")}
          placeholder={t("caseForm.titlePlaceholder")}
          value={title}
          onChangeText={setTitle}
          onBlur={() => setTouched((t) => ({ ...t, title: true }))}
          error={titleErr ?? undefined}
        />
        <TextField
          label={t("caseForm.number")}
          placeholder={t("ph.caseNumber")}
          value={caseNumber}
          onChangeText={setCaseNumber}
          onBlur={() => {
            setTouched((t) => ({ ...t, caseNumber: true }));
            const tidy = normalizeCaseNumber(caseNumber);
            if (tidy) setCaseNumber(tidy);
          }}
          autoCapitalize="characters"
          error={caseNumberErr ?? undefined}
        />
        <SelectField
          label={t("caseForm.type")}
          icon="folder-outline"
          value={caseType || null}
          options={CASE_TYPE_OPTIONS.map((c) => ({ value: c, label: dataLabel(c) }))}
          onChange={setCaseType}
          allowCustom
          searchable
          placeholder={t("caseForm.selectType")}
        />
        <TextField
          label={t("caseForm.fee")}
          placeholder={t("txn.feePlaceholder")}
          value={agreedFee}
          onChangeText={setAgreedFee}
          onBlur={() => setTouched((t) => ({ ...t, agreedFee: true }))}
          keyboardType="decimal-pad"
          error={agreedFeeErr ?? undefined}
        />
        <SelectField<CasePriority>
          label={t("caseForm.priority")}
          icon="flag-outline"
          value={priority}
          options={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`), icon: PRIORITY_ICONS[p] }))}
          onChange={setPriority}
        />
      </View>

      <View style={card}>
        <SectionTitle icon="business-outline" title={t("caseForm.court")} />
        <SelectField
          label={t("caseForm.court")}
          icon="business-outline"
          value={court || null}
          options={COURT_OPTIONS.map((c) => ({ value: c, label: dataLabel(c) }))}
          onChange={setCourt}
          allowCustom
          placeholder={t("caseForm.selectCourt")}
        />
        <TextField label={t("caseForm.bench")} placeholder={t("caseForm.benchPlaceholder")} value={bench} onChangeText={setBench} />
      </View>

      <View style={card}>
        <SectionTitle icon="reader-outline" title={t("caseForm.summaryNotes")} />
        <TextField label={t("caseForm.summary")} placeholder={t("caseForm.summaryPlaceholder")} value={description} onChangeText={setDescription} multiline />
        <TextField
          label={t("caseForm.notes")}
          placeholder="e.g. Client prefers WhatsApp updates"
          value={notes}
          onChangeText={setNotes}
          multiline
        />
      </View>

      {error ? <ErrorNotice message={error} /> : null}
      <Button label={t("caseForm.saveChanges")} onPress={save} loading={isSaving} pill />
      {caseDetail.discontinued_at ? (
        <Button
          label={t("overview.resumeCase")}
          variant="secondary"
          loading={isResuming}
          pill
          onPress={() =>
            confirmAlert(
              t("overview.resumeTitle"),
              t("overview.resumeBody"),
              [
                { text: t("common.cancel"), style: "cancel" },
                {
                  text: t("overview.resume"),
                  onPress: async () => {
                    setIsResuming(true);
                    try {
                      await clearCaseDiscontinued(caseDetail.id);
                      onSaved();
                    } catch (err) {
                      setIsResuming(false);
                      alertMessage(t("overview.resumeFailed"), friendlyErrorMessage(err));
                    }
                  },
                },
              ],
            )
          }
        />
      ) : (
        <Button
          label={t("overview.discontinue")}
          variant="secondary"
          pill
          onPress={() => router.push(`/(app)/cases/discontinue?caseId=${caseDetail.id}`)}
        />
      )}
      <Button
        label={t("caseMenu.delete")}
        variant="danger"
        loading={isDeleting}
        pill
        onPress={() =>
          confirmAlert(
            t("caseMenu.deleteTitle"),
            t("caseMenu.deleteBody", { title: caseDetail.title }),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("common.delete"),
                style: "destructive",
                onPress: async () => {
                  setIsDeleting(true);
                  try {
                    await deleteCase(caseDetail.id);
                    onDeleted();
                  } catch (err) {
                    setIsDeleting(false);
                    alertMessage(t("overview.deleteCaseFailed"), friendlyErrorMessage(err));
                  }
                },
              },
            ],
          )
        }
      />
      <Button label={t("common.cancel")} variant="ghost" onPress={onCancel} />
    </ScrollView>
  );
}

function SectionTitle({ icon, title }: { icon: keyof typeof Ionicons.glyphMap; title: string }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={[styles.sectionTitle, { marginBottom: spacing.sm }]}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <Text style={[typography.subtitle, { color: colors.brand }]}>{title}</Text>
    </View>
  );
}

function DetailRow({ label, value, last }: { label: string; value: string | null; last?: boolean }) {
  const { colors, typography } = useTheme();
  return (
    <View style={[styles.detailRow, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <Text style={[typography.caption, { color: colors.textSecondary, width: 110 }]}>{label}</Text>
      <Text style={[typography.body, { color: value ? colors.textPrimary : colors.textSecondary, flex: 1, textAlign: "right" }]}>
        {value ?? "—"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pillText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },
  sectionTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  nextHearing: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  detailRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 8 },
  uploadButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7 },
  docRow: { flexDirection: "row", alignItems: "center", gap: 10 },
});
