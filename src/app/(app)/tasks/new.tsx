import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { createTask, getTask, TaskPriority, updateTask } from "@/features/tasks/api";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

const PRIORITIES: TaskPriority[] = ["low", "medium", "high"];

/** New task, or — with ?id= — edit an existing one. */
export default function NewTaskScreen() {
  const { caseId, clientId, id, dueDate: dueDateParam } = useLocalSearchParams<{
    caseId?: string;
    clientId?: string;
    id?: string;
    /** Pre-fills the due date, e.g. when adding a task from the To-Do screen's selected day. */
    dueDate?: string;
  }>();
  const isEdit = !!id;
  const [loaded, setLoaded] = useState(!isEdit);
  const { colors, spacing } = useTheme();
  const { t } = useTranslation();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState<Date | null>(() => (dueDateParam ? new Date(`${dueDateParam}T00:00:00`) : null));
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [titleTouched, setTitleTouched] = useState(false);

  const titleError = titleTouched && !title.trim() ? t("task.titleRequired") : null;

  useEffect(() => {
    if (!id) return;
    getTask(id)
      .then((t) => {
        setTitle(t.title);
        setDescription(t.description ?? "");
        setDueDate(t.due_at ? new Date(t.due_at) : null);
        setPriority(t.priority);
      })
      .then(() => setLoaded(true))
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const handleSave = async () => {
    setTitleTouched(true);
    if (!title.trim()) {
      setError(t("task.titleRequired"));
      return;
    }
    // A task is due by the end of the chosen day.
    let dueAt: Date | undefined;
    if (dueDate) {
      dueAt = new Date(dueDate);
      dueAt.setHours(23, 59, 0, 0);
    }

    setError(null);
    setIsSubmitting(true);
    try {
      if (id) await updateTask(id, { title, description, dueAt: dueAt ?? null, priority });
      else await createTask({ caseId, clientId, title, description, dueAt, priority });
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
        <Stack.Screen options={{ title: t("task.edit") }} />
        <LoadState error={loadError} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: isEdit ? t("task.edit") : t("header.newTask") }} />
      <TextField
        label={t("task.title")}
        placeholder={t("task.titlePh")}
        value={title}
        onChangeText={setTitle}
        onBlur={() => setTitleTouched(true)}
        error={titleError ?? undefined}
      />
      <TextField
        label={t("hearingForm.description")}
        placeholder={t("task.descPh")}
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={3}
      />
      <DateField label={t("task.dueDate")} value={dueDate} onChange={setDueDate} placeholder={t("task.noDueDate")} optional />

      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600", marginBottom: spacing.xs }}>
        {t("caseForm.priority")}
      </Text>
      <SegmentedControl
        segments={PRIORITIES.map((p) => ({ key: p, label: t(`priority.${p}`) }))}
        value={priority}
        onChange={(key) => setPriority(key as TaskPriority)}
        style={{ marginBottom: spacing.lg }}
      />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={isEdit ? t("caseForm.saveChanges") : t("task.save")} onPress={handleSave} loading={isSubmitting} />
    </ScreenContainer>
  );
}
