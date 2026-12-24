import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../context/AppContext';
import { Goal, GoalKind } from '../../types';
import { radius, spacing, useTheme } from '../../theme/theme';
import { daysUntilDate } from '../../utils/time';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  SegmentedControl,
} from '../../components/ui';
import { GoalModal } from '../../components/GoalModal';

export default function GoalsScreen() {
  const theme = useTheme();
  const {
    goals,
    saveGoal,
    removeGoal,
    logGoalCheckIn,
    startFocusTimer,
    openCoachWithContext,
  } = useApp();

  const [tab, setTab] = useState<'all' | GoalKind>('all');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);

  const filtered = useMemo(() => {
    if (tab === 'all') return goals;
    return goals.filter((g) => g.kind === tab);
  }, [goals, tab]);

  const openNew = () => {
    setEditingGoal(null);
    setModalVisible(true);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>Goals & Habits</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              vyo builds your proactive reminders around these
            </Text>
          </View>
          <Button
            title="Add"
            small
            icon="add"
            onPress={openNew}
          />
        </View>

        <SegmentedControl
          options={[
            { value: 'all', label: `All (${goals.length})` },
            { value: 'study', label: 'Study' },
            { value: 'habit', label: 'Habits' },
          ]}
          value={tab}
          onChange={setTab}
          style={{ marginBottom: spacing.lg }}
        />

        {filtered.length === 0 ? (
          <EmptyState
            icon="flag-outline"
            title={tab === 'habit' ? 'No habits yet' : 'No goals yet'}
            message="Add a study subject with an exam date or a daily habit so vyo knows when and how to nudge you."
            actionLabel="Create First Goal"
            onAction={openNew}
          />
        ) : (
          <View style={styles.list}>
            {filtered.map((g) => {
              const progress = Math.min(
                1,
                g.targetMinutesPerWeek > 0 ? g.minutesThisWeek / g.targetMinutesPerWeek : 0,
              );
              const examDays = daysUntilDate(g.examDate);

              return (
                <Card key={g.id} style={styles.goalCard}>
                  <Pressable
                    onPress={() => {
                      setEditingGoal(g);
                      setModalVisible(true);
                    }}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.dot, { backgroundColor: g.color }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.goalTitle, { color: theme.text }]}>{g.title}</Text>
                        <Text style={[styles.goalMeta, { color: theme.textSecondary }]}>
                          {g.kind === 'study' ? 'Study goal' : 'Daily habit'}
                          {g.subject ? ` · ${g.subject}` : ''}
                        </Text>
                      </View>
                      <Ionicons name="create-outline" size={18} color={theme.textTertiary} />
                    </View>

                    <View style={styles.badgeRow}>
                      <Badge
                        label={`${g.streakDays}d streak`}
                        tone={g.streakDays > 0 ? 'success' : 'muted'}
                        icon="flame"
                      />
                      <Badge
                        label={g.priority.toUpperCase()}
                        tone={
                          g.priority === 'high'
                            ? 'danger'
                            : g.priority === 'medium'
                              ? 'warning'
                              : 'muted'
                        }
                      />
                      {examDays !== null && examDays >= 0 ? (
                        <Badge
                          label={examDays === 0 ? 'Exam today!' : `Exam in ${examDays}d`}
                          tone={examDays <= 7 ? 'danger' : 'accent'}
                          icon="calendar-outline"
                        />
                      ) : null}
                    </View>

                    <View style={styles.progressMeta}>
                      <Text style={[styles.progressLabel, { color: theme.textSecondary }]}>
                        This week
                      </Text>
                      <Text style={[styles.progressVal, { color: theme.text }]}>
                        {g.minutesThisWeek} / {g.targetMinutesPerWeek} min ({Math.round(progress * 100)}%)
                      </Text>
                    </View>
                    <View style={[styles.track, { backgroundColor: theme.surfaceMuted }]}>
                      <View
                        style={[
                          styles.fill,
                          { width: `${Math.round(progress * 100)}%`, backgroundColor: g.color },
                        ]}
                      />
                    </View>
                  </Pressable>

                  <View style={[styles.actions, { borderTopColor: theme.borderSubtle }]}>
                    <Pressable
                      onPress={() =>
                        startFocusTimer({
                          goalId: g.id,
                          goalTitle: g.title,
                          durationMinutes: g.kind === 'habit' ? 10 : 25,
                          navigate: true,
                        })
                      }
                      style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
                    >
                      <Ionicons name="play" size={14} color={theme.accent} />
                      <Text style={[styles.actionText, { color: theme.accent }]}>Focus</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => logGoalCheckIn(g.id, 'done', g.kind === 'habit' ? 10 : 25)}
                      style={[styles.actionBtn, { backgroundColor: theme.successSoft }]}
                    >
                      <Ionicons name="checkmark" size={15} color={theme.success} />
                      <Text style={[styles.actionText, { color: theme.success }]}>Done</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => logGoalCheckIn(g.id, 'skipped', 0)}
                      style={[styles.actionBtn, { backgroundColor: theme.surfaceMuted }]}
                    >
                      <Ionicons name="play-skip-forward-outline" size={14} color={theme.textSecondary} />
                      <Text style={[styles.actionText, { color: theme.textSecondary }]}>Skip</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        openCoachWithContext({
                          kind: 'goal',
                          id: g.id,
                          label: g.title,
                          detail: `${g.minutesThisWeek}/${g.targetMinutesPerWeek}m this week`,
                        })
                      }
                      style={[styles.actionBtn, { backgroundColor: theme.surfaceMuted }]}
                    >
                      <Ionicons name="chatbubble-outline" size={14} color={theme.textSecondary} />
                      <Text style={[styles.actionText, { color: theme.textSecondary }]}>Ask</Text>
                    </Pressable>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>

      <GoalModal
        visible={modalVisible}
        initialGoal={editingGoal}
        defaultKind={tab === 'habit' ? 'habit' : 'study'}
        onClose={() => setModalVisible(false)}
        onSave={async (data) => {
          await saveGoal(data);
        }}
        onDelete={async (goalId) => {
          await removeGoal(goalId);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  list: {
    gap: 12,
  },
  goalCard: {
    padding: spacing.lg,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  goalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  goalMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.md,
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  progressVal: {
    fontSize: 12,
    fontWeight: '700',
  },
  track: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
