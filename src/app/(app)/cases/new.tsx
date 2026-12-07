import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { parseAmount } from "@/shared/lib/format";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Pressable, PressableText } from "@/shared/ui/Pressable";
import { CasePriority, createCase } from "@/features/cases/api";
import { Client, getClient, listClients } from "@/features/clients/api";
import { CASE_TYPE_OPTIONS } from "@/shared/data/caseTypes";
import { COURT_OPTIONS } from "@/shared/data/courts";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { caseNumberError, normalizeCaseNumber } from "@/shared/lib/validation";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { canAddClient } from "@/features/subscription/paywall";
import { useTheme } from "@/shared/ui/theme";

const PRIORITIES: CasePriority[] = ["low", "medium", "high"];
const PRIORITY_ICONS: Record<CasePriority, "arrow-down-circle-outline" | "remove-circle-outline" | "arrow-up-circle-outline"> = {
  low: "arrow-down-circle-outline",
  medium: "remove-circle-outline",
  high: "arrow-up-circle-outline",
};

export default function NewCaseScreen() {
  const { clientId: preselectedClientId } = useLocalSearchParams<{ clientId?: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();

  const [newId] = useState(() => Crypto.randomUUID());
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientOptions, setClientOptions] = useState<Client[] | null>(null);

  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [caseType, setCaseType] = useState("");
  const [court, setCourt] = useState("");
  const [bench, setBench] = useState("");
  const [priority, setPriority] = useState<CasePriority>("medium");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [agreedFee, setAgreedFee] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState<{ title?: boolean; caseNumber?: boolean; agreedFee?: boolean }>({});

  const titleErr = touched.title && !title.trim() ? t("caseForm.titleRequired") : null;
  const caseNumberErr = touched.caseNumber ? caseNumberError(caseNumber) : null;
  const agreedFeeErr =
    touched.agreedFee && agreedFee.trim() && (Number.isNaN(parseAmount(agreedFee)) || parseAmount(agreedFee) < 0)
      ? t("caseForm.validAmount")
      : null;

  useEffect(() => {
    if (preselectedClientId) {
      getClient(preselectedClientId).then(setSelectedClient).catch((err) => setError(friendlyErrorMessage(err)));
    } else {
      listClients().then(setClientOptions).catch((err) => setError(friendlyErrorMessage(err)));
    }
  }, [preselectedClientId, attempt]);

  const retryLoad = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const handleSave = async () => {
    setTouched({ title: true, caseNumber: true, agreedFee: true });
    if (!selectedClient) {
      setError(t("caseForm.selectClientError"));
      return;
    }
    if (!title.trim()) {
      setError(t("caseForm.titleRequired"));
      return;
    }
    const caseNumberSubmitErr = caseNumberError(caseNumber);
    if (caseNumberSubmitErr) {
      setError(t("caseForm.numberError", { error: caseNumberSubmitErr }));
      return;
    }
    const fee = agreedFee.trim() ? parseAmount(agreedFee) : null;
    if (fee !== null && (Number.isNaN(fee) || fee < 0)) {
      setError(t("caseForm.feeInvalid"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    const caseNumberValue = caseNumber.trim() ? normalizeCaseNumber(caseNumber) ?? caseNumber.trim() : "";
    try {
      await createCase({
        id: newId,
        clientId: selectedClient.id,
        title,
        caseNumber: caseNumberValue,
        caseType,
        court,
        bench,
        priority,
        description,
        internalNotes: notes,
        agreedFee: fee,
      });
      router.replace("/(app)/(tabs)/cases");
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!selectedClient && clientOptions === null) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <LoadState error={error} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  if (!selectedClient) {
    return (
      <ScreenContainer scroll>
        <Text style={[typography.title, { color: colors.textPrimary, marginBottom: spacing.xs }]}>
          {t("caseForm.selectClient")}
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
          {t("caseForm.everyCaseClient")}
        </Text>

        {clientOptions && clientOptions.length === 0 ? (
          <View>
            <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.md }]}>
              {t("caseForm.noClients")}
            </Text>
            <Button label={t("caseForm.addClientFirst")} onPress={async () => { if (await canAddClient()) router.replace("/(app)/clients/new"); }} />
          </View>
        ) : (
          clientOptions?.map((client) => (
            <Pressable
              key={client.id}
              onPress={() => setSelectedClient(client)}
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: radius.md,
                padding: spacing.md,
                marginBottom: spacing.sm,
              }}
            >
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{client.full_name}</Text>
            </Pressable>
          ))
        )}
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>{t("caseForm.client")}</Text>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.md,
          padding: spacing.md,
          marginBottom: spacing.lg,
        }}
      >
        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{selectedClient.full_name}</Text>
        {!preselectedClientId ? (
          <PressableText style={[typography.caption, { color: colors.brand }]} onPress={() => setSelectedClient(null)}>
            Change
          </PressableText>
        ) : null}
      </View>

      <Text style={[typography.subtitle, { color: colors.brand, marginBottom: spacing.sm }]}>{t("caseForm.case")}</Text>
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

      <Text style={[typography.subtitle, { color: colors.brand, marginTop: spacing.md, marginBottom: spacing.sm }]}>{t("caseForm.courtBench")}</Text>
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

      <Text style={[typography.subtitle, { color: colors.brand, marginTop: spacing.md, marginBottom: spacing.sm }]}>{t("caseForm.summaryNotes")}</Text>
      <TextField
        label={t("caseForm.summary")}
        placeholder={t("caseForm.summaryPlaceholder")}
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={3}
      />
      <TextField
        label={t("caseForm.notes")}
        placeholder={t("caseForm.notesPlaceholder")}
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
      />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={t("caseForm.create")} onPress={handleSave} loading={isSubmitting} />
    </ScreenContainer>
  );
}
