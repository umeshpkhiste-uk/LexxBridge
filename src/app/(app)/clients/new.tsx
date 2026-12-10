import * as Crypto from "expo-crypto";
import Ionicons from "@expo/vector-icons/Ionicons";
import { requestPhotoAccess, showPermissionDenied } from "@/shared/lib/photoAccess";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { Client, ClientType, createClientRecord, getClient, updateClient, uploadClientPhoto } from "@/features/clients/api";
import { ClientAvatar } from "@/features/clients/ClientAvatar";
import { isClientLimitError } from "@/features/subscription/api";
import { showClientLimitPopup } from "@/features/subscription/paywall";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { mobileError, normalizeIndianMobile } from "@/shared/lib/validation";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { TextField } from "@/shared/ui/TextField";
import { alertMessage } from "@/shared/lib/alert";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";
import { IMAGE_MAX_SIDE, shrinkImage } from "@/shared/lib/shrinkImage";

/** New client, or — with ?id= — edit an existing client's details and photo. */
export default function NewClientScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isEdit = !!id;
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [newId] = useState(() => Crypto.randomUUID());
  const [existing, setExisting] = useState<Client | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; mimeType: string } | null>(null);
  const [fullName, setFullName] = useState("");
  const [clientType, setClientType] = useState<ClientType>("individual");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [contactPersonName, setContactPersonName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState<{ fullName?: boolean; phone?: boolean }>({});

  const isOrganization = clientType === "organization";
  const fullNameError = touched.fullName && !fullName.trim() ? t("clientForm.nameRequired") : null;
  const phoneErr = touched.phone ? mobileError(phone) : null;

  useEffect(() => {
    if (!id) return;
    getClient(id)
      .then((c) => {
        setExisting(c);
        setFullName(c.full_name);
        setClientType(c.client_type);
        setPhone(c.phone ?? "");
        setEmail(c.email ?? "");
        setAddress(c.address ?? "");
        setNotes(c.notes ?? "");
        setPrivateNotes(c.private_notes ?? "");
        setContactPersonName(c.contact_person_name ?? "");
      })
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const handleSave = async () => {
    setTouched({ fullName: true, phone: true });
    if (!fullName.trim()) {
      setError(t("clientForm.nameRequired"));
      return;
    }
    if (mobileError(phone)) {
      setError(t("clientForm.mobileInvalid"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    const phoneValue = phone.trim() ? normalizeIndianMobile(phone) : null;
    try {
      if (existing) {
        await updateClient(existing.id, {
          fullName,
          clientType,
          phone: phoneValue,
          email: email.trim() || null,
          address: address.trim() || null,
          notes: notes.trim() || null,
          privateNotes: privateNotes.trim() || null,
          contactPersonName: isOrganization ? contactPersonName.trim() || null : null,
        });
        if (photo) {
          await uploadClientPhoto(existing, photo.uri, photo.mimeType).catch(() =>
            alertMessage(t("clientForm.photoNotSaved"), t("clientForm.photoNotSavedEdit")),
          );
        }
        router.back();
        return;
      }
      const client = await createClientRecord({
        id: newId,
        fullName,
        clientType,
        phone: phoneValue ?? "",
        email,
        address,
        notes,
        privateNotes,
        contactPersonName,
      });
      if (photo) {
        // The client is saved either way; a failed photo can be added later.
        await uploadClientPhoto(client, photo.uri, photo.mimeType).catch(() =>
          alertMessage(
            t("clientForm.photoNotSaved"),
            t("clientForm.photoNotSavedNew"),
          ),
        );
      }
      router.dismissTo({ pathname: "/(app)/(tabs)/cases", params: { segment: "clients" } });
      alertMessage(t("clientForm.added"), t("clientForm.addedBody", { name: fullName.trim() }));
    } catch (err) {
      if (isClientLimitError(err)) showClientLimitPopup();
      else setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const pickPhoto = async () => {
    const permission = await requestPhotoAccess();
    if (!permission) return; // chose "Don't allow"
    if (!permission.granted) return showPermissionDenied(t("common.permissionNeeded"), t("common.photoPermission"), permission);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) setPhoto(await shrinkImage(asset, IMAGE_MAX_SIDE.avatar));
  };

  if (isEdit && !existing) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ title: t("cases.editClient") }} />
        <LoadState error={loadError} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: isEdit ? t("cases.editClient") : t("cases.newClient") }} />
      <Pressable onPress={pickPhoto} style={{ alignItems: "center", marginBottom: spacing.md }} accessibilityLabel={t("clientForm.addPhotoA11y")}>
        <View>
          <ClientAvatar
            name={fullName || "?"}
            photoPath={existing?.photo_path ?? null}
            clientType={clientType}
            localUri={photo?.uri}
            size={84}
          />
          <View
            style={{
              position: "absolute",
              right: 0,
              bottom: 0,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: colors.brandFill,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="camera" size={15} color={colors.textInverse} />
          </View>
        </View>
        <Text style={[typography.caption, { color: colors.brand, marginTop: spacing.xs }]}>
          {photo || existing?.photo_path ? t("cases.changePhoto") : t("clientForm.addPhotoOptional")}
        </Text>
      </Pressable>
      <SegmentedControl
        segments={[
          { key: "individual", label: t("clientForm.individual") },
          { key: "organization", label: t("clientForm.organization") },
        ]}
        value={clientType}
        onChange={(key) => setClientType(key as ClientType)}
        disabled={isEdit}
      />
      {isEdit ? (
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: -spacing.sm, marginBottom: spacing.md }]}>
          {t("misc.clientTypeLocked")}
        </Text>
      ) : null}
      <TextField
        label={isOrganization ? t("clientForm.orgName") : t("clientForm.fullName")}
        placeholder={isOrganization ? t("clientForm.orgPlaceholder") : t("clientForm.namePlaceholder")}
        value={fullName}
        onChangeText={setFullName}
        onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
        autoCapitalize="words"
        error={fullNameError ?? undefined}
      />
      {isOrganization ? (
        <TextField
          label={t("clientForm.contactPerson")}
          placeholder={t("clientForm.contactPlaceholder")}
          value={contactPersonName}
          onChangeText={setContactPersonName}
          autoCapitalize="words"
        />
      ) : null}
      <TextField
        label={t("clientForm.phone")}
        placeholder={t("ph.phone")}
        value={phone}
        onChangeText={setPhone}
        onBlur={() => {
          setTouched((t) => ({ ...t, phone: true }));
          const tidy = normalizeIndianMobile(phone);
          if (tidy) setPhone(tidy);
        }}
        keyboardType="phone-pad"
        maxLength={20}
        error={phoneErr ?? undefined}
      />
      <TextField
        label={t("signIn.email")}
        placeholder={t("ph.email")}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextField
        label={t("clientForm.address")}
        placeholder={t("clientForm.addressPlaceholder")}
        value={address}
        onChangeText={setAddress}
        multiline
        numberOfLines={2}
      />
      <TextField
        label={t("clientForm.notes")}
        placeholder={t("clientForm.notesPlaceholder")}
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
      />
      <TextField
        label={t("clientForm.privateNotes")}
        placeholder={t("clientForm.privatePlaceholder")}
        value={privateNotes}
        onChangeText={setPrivateNotes}
        multiline
        numberOfLines={3}
      />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={isEdit ? t("caseForm.saveChanges") : t("clientForm.save")} onPress={handleSave} loading={isSubmitting} />
    </ScreenContainer>
  );
}
