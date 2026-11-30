import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { createMeeting, getMeeting, MeetingType, updateMeeting } from "@/features/meetings/api";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

const MEETING_TYPES: { key: MeetingType; label: string }[] = [
  { key: "client_meeting", label: "meeting.client" },
  { key: "consultation", label: "meeting.consultation" },
  { key: "opposite_counsel_meeting", label: "meeting.opposite" },
  { key: "internal_meeting", label: "meeting.internal" },
  { key: "court_related_meeting", label: "meeting.court" },
  { key: "other", label: "meeting.other" },
];

/** New meeting, or — with ?id= — edit an existing one. */
export default function NewMeetingScreen() {
  const { caseId, clientId, id } = useLocalSearchParams<{ caseId?: string; clientId?: string; id?: string }>();
  const isEdit = !!id;
  const [loaded, setLoaded] = useState(!isEdit);
  const { colors, spacing } = useTheme();
  const { t } = useTranslation();
  const now = new Date();

  const [meetingType, setMeetingType] = useState<MeetingType>("client_meeting");
  const [meetingAt, setMeetingAt] = useState<Date | null>(now);
  const [location, setLocation] = useState("");
  const [participants, setParticipants] = useState("");
  const [discussionNotes, setDiscussionNotes] = useState("");
  const [decisions, setDecisions] = useState("");
  const [followUpActions, setFollowUpActions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!id) return;
    getMeeting(id)
      .then((m) => {
        setMeetingType(m.meeting_type);
        setMeetingAt(new Date(m.meeting_at));
        setLocation(m.location ?? "");
        setParticipants(m.participants ?? "");
        setDiscussionNotes(m.discussion_notes ?? "");
        setDecisions(m.decisions ?? "");
        setFollowUpActions(m.follow_up_actions ?? "");
      })
      .then(() => setLoaded(true))
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const handleSave = async () => {
    if (!meetingAt) {
      setError(t("meeting.chooseDate"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const details = { meetingType, meetingAt, location, participants, discussionNotes, decisions, followUpActions };
      if (id) {
        await updateMeeting(id, details);
        router.back();
        return;
      }
      await createMeeting({
        caseId,
        clientId,
        meetingType,
        meetingAt,
        location,
        participants,
        discussionNotes,
        decisions,
        followUpActions,
      });
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!loaded) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ title: t("meeting.edit") }} />
        <LoadState error={loadError} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: isEdit ? t("meeting.edit") : t("header.newMeeting") }} />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600", marginBottom: spacing.xs }}>
        {t("meeting.type")}
      </Text>
      <SegmentedControl
        segments={MEETING_TYPES.map((m) => ({ key: m.key, label: t(m.label) }))}
        value={meetingType}
        onChange={(key) => setMeetingType(key as MeetingType)}
        scrollable
      />
      <DateField label={t("hearingForm.dateTime")} value={meetingAt} onChange={setMeetingAt} mode="datetime" />
      <TextField label={t("meeting.location")} placeholder={t("meeting.locationPh")} value={location} onChangeText={setLocation} />
      <TextField label={t("meeting.participants")} placeholder={t("meeting.participantsPh")} value={participants} onChangeText={setParticipants} />
      <TextField
        label={t("meeting.notes")}
        placeholder={t("meeting.notesPh")}
        value={discussionNotes}
        onChangeText={setDiscussionNotes}
        multiline
        numberOfLines={3}
      />
      <TextField
        label={t("meeting.decisions")}
        placeholder={t("meeting.decisionsPh")}
        value={decisions}
        onChangeText={setDecisions}
        multiline
        numberOfLines={2}
      />
      <TextField
        label={t("meeting.followUp")}
        placeholder={t("meeting.followUpPh")}
        value={followUpActions}
        onChangeText={setFollowUpActions}
        multiline
        numberOfLines={2}
      />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={isEdit ? t("caseForm.saveChanges") : t("meeting.save")} onPress={handleSave} loading={isSubmitting} />
    </ScreenContainer>
  );
}
