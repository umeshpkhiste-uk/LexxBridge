import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import {
  AdminProfileRow,
  AdminReportRow,
  AdminVerificationRequest,
  getVerificationDocumentUrl,
  isCurrentUserAdmin,
  listProfiles,
  listReports,
  listVerificationRequests,
  setReportStatus,
  setVerificationStatus,
} from "@/features/admin/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Admin-only user directory + moderation. The RLS policies added in
 * supabase/migrations/0046_admin_and_blocking.sql are the real gate — a
 * non-admin's queries here would just come back empty/denied — this
 * up-front check only exists so a non-admin never sees a broken screen. */
export default function AdminScreen() {
  const { colors, spacing, typography } = useTheme();
  const [checking, setChecking] = useState(true);
  const [search, setSearch] = useState("");
  const [profiles, setProfiles] = useState<AdminProfileRow[] | null>(null);
  const [reports, setReports] = useState<AdminReportRow[] | null>(null);
  const [verificationRequests, setVerificationRequests] = useState<AdminVerificationRequest[] | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Hundreds of verification requests can pile up in a day — this lets an
  // admin work through them one submission-date at a time instead of
  // scrolling one long list.
  const [verificationDate, setVerificationDate] = useState<Date | null>(null);
  // Default view: today's unverified signups only, so an admin isn't stuck
  // scrolling hundreds of existing users to spot who just joined. A search
  // always overrides this — looking someone up should never be filtered.
  const [userFilter, setUserFilter] = useState<"new" | "all">("new");

  useEffect(() => {
    isCurrentUserAdmin()
      .then((isAdmin) => {
        if (!isAdmin) {
          alertMessage("Not available", "This section is only available to admins.");
          router.back();
          return;
        }
        setChecking(false);
      })
      .catch((err) => setError(friendlyErrorMessage(err)));
  }, [attempt]);

  const retryLoad = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const load = useCallback(() => {
    if (checking) return;
    setError(null);
    Promise.all([listProfiles(search), listReports(), listVerificationRequests()])
      .then(([p, r, v]) => {
        setProfiles(p);
        setReports(r);
        setVerificationRequests(v);
      })
      .catch((err) => setError(friendlyErrorMessage(err)));
  }, [checking, search]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Dismiss shows a hidden post/comment again (migration 0090); Remove keeps
  // it hidden (0093). Asked every time so a stray tap can't restore abuse.
  const handleReport = (report: AdminReportRow) => {
    const hideable = report.target_type === "post" || report.target_type === "comment";
    const update = (status: AdminReportRow["status"]) =>
      setReportStatus(report.id, status)
        .then(load)
        .catch((err) => alertMessage("Couldn't update", friendlyErrorMessage(err)));
    confirmAlert(
      `${report.target_type} report`,
      hideable
        ? `Reason: ${report.reason}\n\nRemove hides this ${report.target_type} for everyone except its author. Dismiss means it's fine and shows it again.`
        : `Reason: ${report.reason}`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Dismiss", onPress: () => update("dismissed") },
        { text: hideable ? "Remove" : "Mark handled", style: "destructive", onPress: () => update("actioned") },
      ],
    );
  };

  const handleViewVerificationDocument = (request: AdminVerificationRequest) => {
    getVerificationDocumentUrl(request.id)
      .then((url) => Linking.openURL(url))
      .catch((err) => alertMessage("Couldn't open document", friendlyErrorMessage(err)));
  };

  // Same normalisation as verification_requests.bar_number_key (migration 0090).
  const barKey = (r: AdminVerificationRequest) => `${r.bar_registration_number.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}|${r.bar_council_state.trim().toUpperCase()}`;
  const verifiedHolder = (request: AdminVerificationRequest) =>
    verificationRequests?.find((r) => r.status === "verified" && r.advocate_id !== request.advocate_id && barKey(r) === barKey(request));

  const handleApproveVerification = (request: AdminVerificationRequest) => {
    const holder = verifiedHolder(request);
    const message = holder
      ? `This Bar Council number is already verified for ${holder.full_name}. Verifying ${request.full_name} removes ${holder.full_name}'s badge. Check the State Bar Council roll first.`
      : "They'll get the Verified badge on their profile.";
    confirmAlert(`Verify ${request.full_name}?`, message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Verify",
        onPress: async () => {
          setActingId(request.id);
          try {
            await setVerificationStatus(request.id, "verified");
            load();
          } catch (err) {
            alertMessage("Couldn't update", friendlyErrorMessage(err));
          } finally {
            setActingId(null);
          }
        },
      },
    ]);
  };

  const handleRejectVerification = async (request: AdminVerificationRequest, reason: string) => {
    if (!reason.trim()) {
      alertMessage("Reason required", "Add a short reason so the advocate knows what to fix before resubmitting.");
      return;
    }
    setActingId(request.id);
    try {
      await setVerificationStatus(request.id, "rejected", reason);
      load();
    } catch (err) {
      alertMessage("Couldn't update", friendlyErrorMessage(err));
    } finally {
      setActingId(null);
    }
  };

  if (checking) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <LoadState error={error} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  const openReports = reports?.filter((r) => r.status === "open") ?? [];
  const allProfiles = profiles ?? [];
  const today = new Date();
  const isSearching = search.trim().length > 0;
  const visibleProfiles =
    isSearching || userFilter === "all"
      ? allProfiles
      : allProfiles.filter((p) => p.verification_status === "unverified" && isSameDay(new Date(p.created_at), today));
  const pendingVerificationsAllDates = verificationRequests?.filter((r) => r.status === "pending") ?? [];
  const pendingVerifications = verificationDate
    ? pendingVerificationsAllDates.filter((r) => isSameDay(new Date(r.created_at), verificationDate))
    : pendingVerificationsAllDates;

  return (
    <ScreenContainer scroll>
      <TextField
        label="Search by name or email"
        value={search}
        onChangeText={setSearch}
        placeholder="Search advocates"
        autoCapitalize="none"
      />

      {error && profiles !== null ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      {pendingVerificationsAllDates.length > 0 ? (
        <View style={{ marginBottom: spacing.lg, gap: spacing.sm }}>
          <Text style={[typography.label, { color: colors.textSecondary, paddingHorizontal: spacing.xs }]}>
            Verification requests ({pendingVerifications.length}
            {verificationDate ? ` of ${pendingVerificationsAllDates.length}` : ""})
          </Text>
          <DateField
            label="Filter by request date"
            value={verificationDate}
            onChange={setVerificationDate}
            optional
            maximumDate={new Date()}
            placeholder="Showing all dates"
          />
          {verificationDate && pendingVerifications.length === 0 ? (
            <Text style={[typography.body, { color: colors.textSecondary, paddingHorizontal: spacing.xs }]}>
              No verification requests came in on this date.
            </Text>
          ) : null}
          {pendingVerifications.map((request) => (
            <View
              key={request.id}
              style={{ padding: spacing.md, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{request.full_name}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                {request.bar_registration_number} · {request.bar_council_state}
              </Text>
              {verifiedHolder(request) ? (
                <Text style={[typography.caption, { color: colors.danger, marginTop: 2 }]}>
                  Duplicate: this number is already verified for {verifiedHolder(request)?.full_name}.
                </Text>
              ) : null}
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                Submitted {new Date(request.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
              </Text>
              <Pressable onPress={() => handleViewVerificationDocument(request)} style={{ marginTop: spacing.sm }}>
                <Text style={[typography.label, { color: colors.brand }]}>View submitted document</Text>
              </Pressable>

              {actingId === request.id ? (
                <View style={{ marginTop: spacing.md, alignItems: "center" }}>
                  <ActivityIndicator color={colors.brand} />
                </View>
              ) : (
                <>
                  <TextField
                    label="Rejection reason (required to reject)"
                    value={rejectReasons[request.id] ?? ""}
                    onChangeText={(text) => setRejectReasons((prev) => ({ ...prev, [request.id]: text }))}
                    placeholder="e.g. Document is unreadable"
                  />
                  <View style={{ flexDirection: "row", gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button label="Verify" onPress={() => handleApproveVerification(request)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        label="Reject"
                        variant="secondary"
                        onPress={() => handleRejectVerification(request, rejectReasons[request.id] ?? "")}
                      />
                    </View>
                  </View>
                </>
              )}
            </View>
          ))}
        </View>
      ) : null}

      {openReports.length > 0 ? (
        <View style={{ marginBottom: spacing.lg }}>
          <SettingsGroup title={`Open reports (${openReports.length})`}>
            {openReports.map((report) => (
              <SettingsRow
                key={report.id}
                icon="flag-outline"
                label={`${report.target_type} report`}
                subtitle={report.reason}
                onPress={() => handleReport(report)}
                right={<Badge label="Review" tone="warning" />}
              />
            ))}
          </SettingsGroup>
        </View>
      ) : null}

      {profiles !== null && !isSearching ? (
        <SegmentedControl
          segments={[
            { key: "new", label: "New & unverified" },
            { key: "all", label: "All users" },
          ]}
          value={userFilter}
          onChange={(key) => setUserFilter(key as "new" | "all")}
        />
      ) : null}

      <SettingsGroup
        title={`Users${profiles ? ` (${visibleProfiles.length}${userFilter === "new" && !isSearching ? ` of ${allProfiles.length}` : ""})` : ""}`}
      >
        {profiles === null ? (
          <LoadState error={error} onRetry={load} />
        ) : visibleProfiles.length === 0 ? (
          <Text style={[typography.body, { color: colors.textSecondary, padding: spacing.md }]}>
            {userFilter === "new" && !isSearching ? "No new unverified users today." : "No users found."}
          </Text>
        ) : (
          visibleProfiles.map((profile) => (
            <SettingsRow
              key={profile.id}
              icon="person-outline"
              avatarUri={profile.profile_photo_url}
              label={profile.full_name}
              subtitle={[[profile.city, profile.state].filter(Boolean).join(", ") || profile.verification_status, profile.email]
                .filter(Boolean)
                .join(" · ")}
            />
          ))
        )}
      </SettingsGroup>
    </ScreenContainer>
  );
}
