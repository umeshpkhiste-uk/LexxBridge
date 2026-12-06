import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";

// Translation keys (faq.q1 / faq.a1 …).
const FAQS: { q: string; a: string }[] = Array.from({ length: 8 }, (_, i) => ({ q: `faq.q${i + 1}`, a: `faq.a${i + 1}` }));

export default function FaqScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xxl }}
    >
      {FAQS.map((item, i) => {
        const isOpen = openIndex === i;
        return (
          <View key={item.q} style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg }]}>
            <Pressable
              onPress={() => setOpenIndex(isOpen ? null : i)}
              style={[styles.question, { padding: spacing.md }]}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
            >
              <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>{t(item.q)}</Text>
              <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
            </Pressable>
            {isOpen ? (
              <Text
                style={[
                  typography.body,
                  { color: colors.textSecondary, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
                ]}
              >
                {t(item.a)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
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
  question: { flexDirection: "row", alignItems: "center", gap: 12 },
});
