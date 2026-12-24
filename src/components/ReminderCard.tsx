import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Reminder } from '../types';
import { radius, spacing, useTheme } from '../theme/theme';
import { formatDateTimeShort, formatRelativeTime } from '../utils/time';
import { Badge, Card } from './ui';

export function ReminderCard({
  reminder,
  featured = false,
  onDone,
  onSnooze,
  onFocus,
  onChat,
}: {
  reminder: Reminder;
  featured?: boolean;
  onDone: () => void;
  onSnooze: () => void;
  onFocus: () => void;
  onChat: () => void;
}) {
  const theme = useTheme();
  const isAi = reminder.source === 'ai';
  const rel = formatRelativeTime(reminder.scheduledFor);
  const abs = formatDateTimeShort(reminder.scheduledFor);

  return (
    <Card
      elevated={featured}
      style={[
        styles.card,
        featured && {
          borderColor: theme.accent,
          borderWidth: 1.5,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.badges}>
          <Badge
            label={isAi ? 'AI Plan' : reminder.source === 'manual' ? 'Custom' : 'Fallback'}
            tone={isAi ? 'accent' : 'muted'}
            icon={isAi ? 'sparkles' : reminder.source === 'manual' ? 'alarm' : 'shield-checkmark'}
          />
          {reminder.goalTitle ? (
            <Badge label={reminder.goalTitle} tone="muted" />
          ) : null}
        </View>
        <Text style={[styles.relTime, { color: featured ? theme.accent : theme.textSecondary }]}>
          {rel}
        </Text>
      </View>

      <Text style={[styles.title, featured && styles.titleFeatured, { color: theme.text }]}>
        {reminder.title}
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>{reminder.body}</Text>

      <View style={styles.metaRow}>
        <Ionicons name="time-outline" size={14} color={theme.textTertiary} />
        <Text style={[styles.metaText, { color: theme.textTertiary }]}>
          {abs} · {reminder.suggestedMinutes}m suggested
        </Text>
      </View>

      <View style={[styles.actionsRow, { borderTopColor: theme.borderSubtle }]}>
        <ActionChip
          icon="play"
          label={`Focus ${reminder.suggestedMinutes}m`}
          primary
          onPress={onFocus}
        />
        <ActionChip icon="checkmark-circle-outline" label="Done" onPress={onDone} />
        <ActionChip icon="time-outline" label="15m" onPress={onSnooze} />
        <ActionChip icon="chatbubble-outline" label="Chat" onPress={onChat} />
      </View>
    </Card>
  );
}

function ActionChip({
  icon,
  label,
  onPress,
  primary = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: primary ? theme.accentSoft : theme.surfaceMuted,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={14}
        color={primary ? theme.accent : theme.textSecondary}
      />
      <Text
        style={[
          styles.chipText,
          { color: primary ? theme.accent : theme.text },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  relTime: {
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  titleFeatured: {
    fontSize: 18,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: 5,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    gap: 4,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
