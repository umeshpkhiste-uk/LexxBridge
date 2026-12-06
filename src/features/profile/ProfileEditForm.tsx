import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { COURT_OPTIONS } from "@/shared/data/courts";
import { BAR_COUNCILS, INDIA_STATES, STATE_NAMES } from "@/shared/data/indiaLocations";
import { SUPPORTED_LANGUAGES } from "@/shared/i18n/languages";
import { alertMessage } from "@/shared/lib/alert";
import { friendlyErrorMessage, localizeMessage } from "@/shared/lib/errors";
import { isSameState, lookupPincode, PincodeOption, pincodesForCity } from "@/shared/lib/pincode";
import {
  enrolmentError,
  mobileError,
  normalizeEnrolment,
  normalizeIndianMobile,
  normalizeUpiId,
  pincodeError,
  upiIdError,
} from "@/shared/lib/validation";
import { Button } from "@/shared/ui/Button";
import { DateField, fromDateOnly, toDateOnly } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { SelectField } from "@/shared/ui/SelectField";
import { TagInput } from "@/shared/ui/TagInput";
import { TextField } from "@/shared/ui/TextField";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTheme } from "@/shared/ui/theme";
import { AdvocateProfile, EducationEntry, Gender, updateMyProfile, uploadProfilePhoto } from "./api";
import { IMAGE_MAX_SIDE, shrinkImage } from "@/shared/lib/shrinkImage";
import { holdLabel } from "@/shared/ui/HoldLabel";

const PRACTICE_AREA_IDEAS = [
  "Civil Litigation",
  "Criminal Law",
  "Family Law",
  "Corporate Law",
  "Arbitration",
  "Constitutional & Writs",
  "Property & Real Estate",
  "Taxation",
  "Labour & Employment",
  "Consumer Protection",
  "Intellectual Property",
  "Banking & Insolvency",
];
// Also the exact set the in-app Language setting can offer (settings.tsx /
// language.tsx) — an advocate can only switch the app's language to one
// they've listed here.
const LANGUAGE_IDEAS = SUPPORTED_LANGUAGES.map((l) => l.name);
const GENDERS: { key: Gender; label: string }[] = [
  { key: "male", label: "gender.male" },
  { key: "female", label: "gender.female" },
  { key: "other", label: "gender.other" },
  { key: "prefer_not_to_say", label: "gender.none" },
];

type Props = {
  profile: AdvocateProfile;
  email: string | null;
  submitLabel: string;
  secondaryLabel: string;
  onSaved: (profile: AdvocateProfile) => void;
  onSecondary: () => void;
  /** Extra fields written with the save (e.g. onboarding completion). */
  extraOnSave?: Parameters<typeof updateMyProfile>[0];
};

export function ProfileEditForm({ profile, email, submitLabel, secondaryLabel, onSaved, onSecondary, extraOnSave }: Props) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();

  const [photoUrl, setPhotoUrl] = useState(profile.profile_photo_url);
  const [isUploading, setIsUploading] = useState(false);
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [headline, setHeadline] = useState(profile.headline ?? "");
  const [about, setAbout] = useState(profile.about ?? "");
  const [city, setCity] = useState(profile.city ?? "");
  const [state, setState] = useState(profile.state ?? "");
  const [years, setYears] = useState(profile.years_of_experience?.toString() ?? "");
  const [practiceAreas, setPracticeAreas] = useState(profile.practice_areas);
  const [courts, setCourts] = useState(profile.courts);
  const [languages, setLanguages] = useState(profile.languages);
  const [barCouncil, setBarCouncil] = useState(profile.bar_council_state ?? "");
  const [enrolment, setEnrolment] = useState(profile.bar_registration_number ?? "");
  const [education, setEducation] = useState<EducationEntry[]>(profile.education.length ? profile.education : []);
  const [memberships, setMemberships] = useState(profile.bar_memberships);
  const [chamber, setChamber] = useState(profile.chamber_address ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [upiId, setUpiId] = useState(profile.upi_id ?? "");
  const [dob, setDob] = useState<Date | null>(fromDateOnly(profile.date_of_birth));
  const [gender, setGender] = useState<Gender | null>(profile.gender);
  const [addressLine, setAddressLine] = useState(profile.address_line ?? "");
  const [pincode, setPincode] = useState(profile.pincode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Field-level errors show once a field has been left (or on save).
  const [touched, setTouched] = useState<{ fullName?: boolean; years?: boolean; phone?: boolean; enrolment?: boolean; upiId?: boolean }>(
    {}
  );
  const [pinResult, setPinResult] = useState<{ key: string; options: PincodeOption[] } | null>(null);
  const [pinWarning, setPinWarning] = useState<string | null>(null);

  const fullNameError = touched.fullName && !fullName.trim() ? t("pe.nameRequired") : null;
  const yearsError = touched.years && years.trim() && !/^\d{1,2}$/.test(years.trim()) ? t("pe.years0to99") : null;
  const phoneError = touched.phone ? mobileError(phone) : null;
  const enrolError = touched.enrolment ? enrolmentError(enrolment) : null;
  const upiIdErrorText = touched.upiId ? upiIdError(upiId) : null;
  const cityOptions = (INDIA_STATES[state] ?? []).map((c) => ({ value: c, label: c }));

  // PIN codes for the chosen city (India Post lookup), remembered per city.
  const pinKey = city && state ? `${state}|${city}` : null;
  const pinOptions = pinResult && pinResult.key === pinKey ? pinResult.options : [];
  const pinLoading = !!pinKey && pinResult?.key !== pinKey;
  useEffect(() => {
    if (!pinKey) return;
    let cancelled = false;
    const [forState, forCity] = pinKey.split("|");
    pincodesForCity(forCity, forState).then((options) => {
      if (!cancelled) setPinResult({ key: pinKey, options });
    });
    return () => {
      cancelled = true;
    };
  }, [pinKey]);

  const chooseState = (next: string) => {
    if (next === state) return;
    setState(next);
    setCity("");
    setPincode("");
    setPinWarning(null);
  };

  const chooseCity = (next: string) => {
    if (next === city) return;
    setCity(next);
    setPincode("");
    setPinWarning(null);
  };

  const choosePincode = async (next: string) => {
    setPincode(next);
    setPinWarning(null);
    if (pincodeError(next) || pinOptions.some((o) => o.pincode === next)) return;
    // Typed-in PIN: check it belongs to the chosen state (warn, don't block).
    const place = await lookupPincode(next);
    if (!place) setPinWarning(t("pe.pinUnverified"));
    else if (state && !isSameState(place.state, state))
      setPinWarning(t("pe.pinMismatch", { district: place.district, state: place.state, selected: state }));
  };

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      alertMessage(t("common.permissionNeeded"), t("pe.photoBody"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (result.canceled || !result.assets?.[0]) return;
    setIsUploading(true);
    try {
      const photo = await shrinkImage(result.assets[0], IMAGE_MAX_SIDE.avatar);
      setPhotoUrl(await uploadProfilePhoto(photo.uri, photo.mimeType));
    } catch (err) {
      alertMessage(t("pe.uploadFailed"), friendlyErrorMessage(err));
    } finally {
      setIsUploading(false);
    }
  };

  const updateEducation = (index: number, patch: Partial<EducationEntry>) =>
    setEducation((list) => list.map((e, i) => (i === index ? { ...e, ...patch } : e)));

  const handleSave = async () => {
    const dobValue = toDateOnly(dob);
    const pin = pincode.trim();
    setTouched({ fullName: true, years: true, phone: true, enrolment: true, upiId: true });
    if (!fullName.trim()) return setError(t("pe.nameRequired"));
    if (years.trim() && !/^\d{1,2}$/.test(years.trim())) return setError(t("pe.yearsInvalid"));
    if (mobileError(phone)) return setError(t("pe.fieldError", { field: t("pe.mobile"), error: localizeMessage(mobileError(phone)!) }));
    if (enrolmentError(enrolment)) return setError(t("pe.fieldError", { field: t("pe.enrolment"), error: localizeMessage(enrolmentError(enrolment)!) }));
    if (pincodeError(pin)) return setError(t("pe.fieldError", { field: "PIN", error: localizeMessage(pincodeError(pin)!) }));
    if (upiIdError(upiId)) return setError(t("pe.fieldError", { field: "UPI ID", error: localizeMessage(upiIdError(upiId)!) }));
    const phoneValue = phone.trim() ? normalizeIndianMobile(phone) : null;
    const enrolmentValue = enrolment.trim() ? normalizeEnrolment(enrolment) : null;
    const upiIdValue = upiId.trim() ? normalizeUpiId(upiId) : null;

    const cleanEducation = education
      .map((e) => ({
        degree: e.degree.trim(),
        ...(e.institution?.trim() ? { institution: e.institution.trim() } : {}),
        ...(e.year?.trim() ? { year: e.year.trim() } : {}),
        ...(e.note?.trim() ? { note: e.note.trim() } : {}),
      }))
      .filter((e) => e.degree);

    const patch = {
      full_name: fullName.trim(),
      headline: headline.trim() || null,
      about: about.trim() || null,
      city: city.trim() || null,
      state: state.trim() || null,
      years_of_experience: years.trim() ? Number(years.trim()) : null,
      practice_areas: practiceAreas,
      courts,
      languages,
      bar_council_state: barCouncil.trim() || null,
      bar_registration_number: enrolmentValue,
      education: cleanEducation,
      bar_memberships: memberships,
      chamber_address: chamber.trim() || null,
      phone: phoneValue,
      upi_id: upiIdValue,
      date_of_birth: dobValue,
      gender,
      address_line: addressLine.trim() || null,
      pincode: pin || null,
      ...extraOnSave,
    };

    setError(null);
    setIsSaving(true);
    try {
      await updateMyProfile(patch);
      onSaved({ ...profile, ...patch, profile_photo_url: photoUrl });
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const card = [styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }];
  const title = (icon: keyof typeof Ionicons.glyphMap, text: string, note?: string) => (
    <View style={{ marginBottom: spacing.md }}>
      <View style={styles.titleRow}>
        <Ionicons name={icon} size={20} color={colors.accent} />
        <Text style={[typography.subtitle, { color: colors.brand }]}>{text}</Text>
      </View>
      {note ? <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>{note}</Text> : null}
    </View>
  );

  return (
    <View style={{ gap: spacing.md }}>
      {/* Identity */}
      <View style={card}>
        {title("person-circle-outline", t("pe.identity"), t("pe.identityHint"))}
        <Pressable onPress={pickPhoto} style={[styles.photoRow, { gap: spacing.md, marginBottom: spacing.md }]}>
          <View>
            {photoUrl ? (
              <RemoteImage
                uri={photoUrl}
                style={[styles.photo, { backgroundColor: colors.surfaceAlt }]}
                fallback={<Ionicons name="person" size={32} color={colors.brand} />}
              />
            ) : (
              <View style={[styles.photo, styles.center, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="person" size={32} color={colors.brand} />
              </View>
            )}
            <View style={[styles.cameraBadge, { backgroundColor: colors.brandFill, borderColor: colors.surface }]}>
              {isUploading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={14} color="#FFFFFF" />}
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.bodyStrong, { color: colors.brand }]}>{photoUrl ? t("cases.changePhoto") : t("pe.addPhoto")}</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("pe.photoTip")}</Text>
          </View>
        </Pressable>
        <TextField
          label={t("pe.fullName")}
          placeholder={t("clientForm.namePlaceholder")}
          value={fullName}
          onChangeText={setFullName}
          onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
          autoCapitalize="words"
          error={fullNameError ?? undefined}
        />
        <TextField
          label={t("pe.headline")}
          placeholder="e.g. Advocate-on-Record | Commercial Disputes & Arbitration"
          value={headline}
          onChangeText={setHeadline}
        />
        <TextField
          label={t("profileView.about")}
          placeholder="e.g. 10+ years practicing civil and property law before the Bombay High Court"
          value={about}
          onChangeText={setAbout}
          multiline
          style={{ minHeight: 88, paddingTop: spacing.sm, textAlignVertical: "top" }}
        />
      </View>

      {/* Practice */}
      <View style={card}>
        {title("scale-outline", t("pe.practice"))}
        <SelectField
          label={t("pe.state")}
          icon="map-outline"
          placeholder={t("pe.selectState")}
          value={state || null}
          options={STATE_NAMES.map((n) => ({ value: n, label: n }))}
          onChange={chooseState}
          searchable
        />
        <SelectField
          label={t("pe.city")}
          icon="business-outline"
          placeholder={state ? t("pe.selectCity") : t("pe.stateFirst")}
          value={city || null}
          options={cityOptions}
          onChange={chooseCity}
          searchable
          allowCustom
          disabled={!state}
          hint={state ? t("pe.notListed") : undefined}
        />
        <TextField
          label={t("pe.years")}
          placeholder="e.g. 12"
          value={years}
          onChangeText={setYears}
          onBlur={() => setTouched((t) => ({ ...t, years: true }))}
          keyboardType="number-pad"
          maxLength={2}
          error={yearsError ?? undefined}
        />
        <TagInput
          label={t("profileView.practiceAreas")}
          values={practiceAreas}
          onChange={setPracticeAreas}
          placeholder={t("pe.addArea")}
          suggestions={PRACTICE_AREA_IDEAS}
        />
        <TagInput
          label={t("pe.courts")}
          values={courts}
          onChange={setCourts}
          placeholder={t("pe.addCourt")}
          suggestions={COURT_OPTIONS}
        />
        <TagInput label={t("profileView.languages")} values={languages} onChange={setLanguages} placeholder={t("pe.addLanguage")} suggestions={LANGUAGE_IDEAS} />
      </View>

      {/* Credentials */}
      <View style={card}>
        {title("school-outline", t("pe.credentials"), t("pe.enrolmentPrivate"))}
        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <SelectField
              label={t("pe.barCouncil")}
              placeholder={t("pe.select")}
              value={barCouncil || null}
              options={BAR_COUNCILS.map((b) => ({ value: b, label: b }))}
              onChange={setBarCouncil}
              searchable
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label={t("pe.enrolment")}
              placeholder="e.g. MAH/1234/2015"
              value={enrolment}
              onChangeText={setEnrolment}
              onBlur={() => {
                setTouched((t) => ({ ...t, enrolment: true }));
                const tidy = normalizeEnrolment(enrolment);
                if (tidy) setEnrolment(tidy);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={20}
              error={enrolError ?? undefined}
            />
          </View>
        </View>

        <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>{t("pe.education")}</Text>
        {education.map((entry, i) => (
          <View
            key={i}
            style={[styles.eduCard, { borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.sm }]}
          >
            <View style={styles.eduHeader}>
              <TextInput
                value={entry.degree}
                onChangeText={(v) => updateEducation(i, { degree: v })}
                placeholder={t("pe.degree")}
                placeholderTextColor={colors.textSecondary}
                style={[typography.bodyStrong, { flex: 1, color: colors.textPrimary, paddingVertical: 6 }]}
              />
              <Pressable
                onLongPress={holdLabel(t("pe.removeQual"))}
                onPress={() => setEducation((list) => list.filter((_, idx) => idx !== i))}
                hitSlop={8}
                accessibilityLabel={t("pe.removeQual")}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
            <TextInput
              value={entry.institution ?? ""}
              onChangeText={(v) => updateEducation(i, { institution: v })}
              placeholder="e.g. Government Law College, Mumbai"
              placeholderTextColor={colors.textSecondary}
              style={[typography.body, { color: colors.textPrimary, paddingVertical: 6 }]}
            />
            <View style={styles.twoCol}>
              <TextInput
                value={entry.year ?? ""}
                onChangeText={(v) => updateEducation(i, { year: v })}
                placeholder="e.g. 2015"
                keyboardType="number-pad"
                maxLength={4}
                placeholderTextColor={colors.textSecondary}
                style={[typography.body, { width: 70, color: colors.textPrimary, paddingVertical: 6 }]}
              />
              <TextInput
                value={entry.note ?? ""}
                onChangeText={(v) => updateEducation(i, { note: v })}
                placeholder={t("pe.honours")}
                placeholderTextColor={colors.textSecondary}
                style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: 6 }]}
              />
            </View>
          </View>
        ))}
        <Pressable
          onPress={() => setEducation((list) => [...list, { degree: "" }])}
          style={[styles.addRow, { borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.md }]}
        >
          <Ionicons name="add" size={18} color={colors.brand} />
          <Text style={[typography.label, { color: colors.brand }]}>{t("pe.addQual")}</Text>
        </Pressable>

        <TagInput
          label={t("pe.barMemberships")}
          values={memberships}
          onChange={setMemberships}
          placeholder="e.g. Bombay Bar Association – Life Member"
        />
      </View>

      {/* Chambers & contact */}
      <View style={card}>
        {title("home-outline", t("pe.chambers"), t("pe.privateOnlyYou"))}
        <TextField
          label={t("pe.chambersAddress")}
          placeholder="e.g. Chamber No. 12, District Court Complex, Pune"
          value={chamber}
          onChangeText={setChamber}
          multiline
          style={{ minHeight: 64, paddingTop: spacing.sm, textAlignVertical: "top" }}
        />
        <TextField
          label={t("pe.mobile")}
          placeholder={t("ph.phone")}
          value={phone}
          onChangeText={setPhone}
          onBlur={() => {
            setTouched((t) => ({ ...t, phone: true }));
            const tidy = normalizeIndianMobile(phone);
            if (tidy) setPhone(tidy);
          }}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={16}
          error={phoneError ?? undefined}
        />
        <TextField label={t("pe.loginEmail")} value={email ?? ""} editable={false} style={{ opacity: 0.6 }} />
        <TextField
          label="UPI ID"
          placeholder="e.g. yourname@okaxis"
          value={upiId}
          onChangeText={setUpiId}
          onBlur={() => setTouched((t) => ({ ...t, upiId: true }))}
          autoCapitalize="none"
          autoCorrect={false}
          error={upiIdErrorText ?? undefined}
        />
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: -spacing.sm }]}>
          Shown as a &quot;Pay now&quot; link on payment reminders and statements, so clients can pay you directly.
        </Text>
      </View>

      {/* Personal */}
      <View style={card}>
        {title("id-card-outline", t("pe.personal"), t("pe.neverPublic"))}
        <DateField label={t("pe.dob")} value={dob} onChange={setDob} maximumDate={new Date()} placeholder={t("pe.notAdded")} optional />
        <SelectField<Gender>
          label={t("pe.gender")}
          icon="person-outline"
          placeholder={t("pe.selectGender")}
          value={gender}
          options={GENDERS.map((g) => ({ value: g.key, label: t(g.label) }))}
          onChange={setGender}
        />
        <TextField
          label={t("pe.homeAddress")}
          placeholder={t("clientForm.addressPlaceholder")}
          value={addressLine}
          onChangeText={setAddressLine}
          multiline
          style={{ minHeight: 64, paddingTop: spacing.sm, textAlignVertical: "top" }}
        />
        <SelectField
          label="PIN code"
          icon="location-outline"
          placeholder={city ? t("pe.selectPin") : t("pe.cityFirst")}
          value={pincode || null}
          options={pinOptions.map((o) => ({ value: o.pincode, label: o.label }))}
          onChange={choosePincode}
          searchable
          allowCustom
          searchKeyboard="number-pad"
          loading={pinLoading}
          error={pincodeError(pincode) ?? pinWarning}
          hint={city ? t("pe.pinsIn", { city }) : undefined}
        />
      </View>

      {error ? <ErrorNotice message={error} /> : null}

      <Button label={submitLabel} onPress={handleSave} loading={isSaving} pill />
      <Button label={secondaryLabel} variant="ghost" onPress={onSecondary} />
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
  center: { alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  photoRow: { flexDirection: "row", alignItems: "center" },
  photo: { width: 72, height: 72, borderRadius: 16 },
  cameraBadge: {
    position: "absolute",
    right: -6,
    bottom: -6,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  twoCol: { flexDirection: "row", gap: 10 },
  eduCard: { borderWidth: 1 },
  eduHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingVertical: 10,
  },
});
