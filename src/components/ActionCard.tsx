import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoachAction } from '../types';
import { radius, spacing, useTheme } from '../theme/theme';
import { Badge, Button } from './ui';

const ACTION_ICON: Record<CoachAction['type'], keyof typeof Ionicons.glyphMap> = {
  create_goal: 'add-circle-outline',
  reschedule_reminder: 'alarm-outline',
  start_timer: 'timer-outline',
  log_minutes: 'checkmark-done-outline',
};

export function ActionCard({
  action,
  onApply,
  onDismiss,
}: {
  action: CoachAction;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isPending = action.status === 'pending';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: isPending ? theme.accent : theme.borderSubtle,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name={ACTION_ICON[action.type]} size={16} color={theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>{action.label}</Text>
          {action.summary ? (
            <Text style={[styles.summary, { color: theme.textSecondary }]}>
              {action.summary}
            </Text>
          ) : null}
        </View>
        {action.status !== 'pending' ? (
          <Badge
            label={action.status === 'applied' ? 'Applied' : 'Dismissed'}
            tone={action.status === 'applied' ? 'success' : 'muted'}
            icon={action.status === 'applied' ? 'checkmark' : 'close'}
          />
        ) : null}
      </View>

      {isPending ? (
        <View style={styles.buttons}>
          <Button
            title="Apply"
            small
            icon="checkmark"
            onPress={onApply}
            style={{ flex: 1 }}
          />
          <Button
            title="Skip"
            small
            variant="secondary"
            onPress={onDismiss}
            style={{ minWidth: 74 }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  summary: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
});
