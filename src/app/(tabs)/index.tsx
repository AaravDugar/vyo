import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useApp } from '../../context/AppContext';
import { radius, spacing, useTheme } from '../../theme/theme';
import {
  formatDateTimeShort,
  formatMinutes,
  getGreeting,
} from '../../utils/time';
import { PROVIDER_META } from '../../constants/presets';
import { Badge, Button, Card, EmptyState, SectionHeader } from '../../components/ui';
import { ReminderCard } from '../../components/ReminderCard';

export default function TodayScreen() {
  const theme = useTheme();
  const {
    settings,
    keyPresence,
    goals,
    reminders,
    overallStreak,
    todayFocusMinutes,
    usage,
    isGeneratingPlan,
    refreshAll,
    regeneratePlan,
    completeReminder,
    snoozeReminder,
    startFocusTimer,
    openCoachWithContext,
    logGoalCheckIn,
    requestNotifications,
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [planNotice, setPlanNotice] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);

  const upcomingReminders = useMemo(() => {
    const now = Date.now() - 5 * 60 * 1000;
    return reminders
      .filter(
        (r) =>
          (r.status === 'scheduled' || r.status === 'snoozed') &&
          new Date(r.scheduledFor).getTime() >= now,
      )
      .sort(
        (a, b) =>
          new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime(),
      );
  }, [reminders]);

  const nextReminder = upcomingReminders[0];
  const laterReminders = upcomingReminders.slice(1, 6);
  const hasActiveKey = keyPresence[settings.activeProvider];
  const greeting = getGreeting();

  const handleRegenerate = async () => {
    setPlanNotice(null);
    const res = await regeneratePlan();
    if (res.source === 'ai') {
      setPlanNotice({
        text: `Generated ${res.count} personalized reminders with ${PROVIDER_META[settings.activeProvider].shortLabel}.`,
        tone: 'success',
      });
    } else {
      setPlanNotice({
        text: res.error || `Scheduled ${res.count} fallback reminders.`,
        tone: 'warning',
      });
    }
  };

  const onPullRefresh = async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onPullRefresh}
            tintColor={theme.accent}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: theme.textSecondary }]}>
              {greeting}{settings.userName ? `, ${settings.userName}` : ''}
            </Text>
            <Text style={[styles.title, { color: theme.text }]}>Today with vyo</Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
            hitSlop={8}
          >
            <Ionicons name="settings-outline" size={20} color={theme.text} />
          </Pressable>
        </View>

        {/* Quick warning pills */}
        {!hasActiveKey ? (
          <Pressable onPress={() => router.push('/settings')}>
            <Card
              style={[
                styles.bannerCard,
                { backgroundColor: theme.accentSoft, borderColor: theme.accent },
              ]}
            >
              <Ionicons name="key-outline" size={18} color={theme.accent} />
              <Text style={[styles.bannerText, { color: theme.accent }]}>
                Add your NVIDIA NIM or OpenRouter key to unlock AI reminders & coaching.
              </Text>
              <Ionicons name="chevron-forward" size={16} color={theme.accent} />
            </Card>
          </Pressable>
        ) : null}

        {!settings.notificationsEnabled ? (
          <Pressable onPress={requestNotifications}>
            <Card
              style={[
                styles.bannerCard,
                { backgroundColor: theme.warningSoft, borderColor: theme.warning },
              ]}
            >
              <Ionicons name="notifications-off-outline" size={18} color={theme.warning} />
              <Text style={[styles.bannerText, { color: theme.warning }]}>
                Notifications are off. Tap here to enable lock-screen reminders.
              </Text>
              <Ionicons name="chevron-forward" size={16} color={theme.warning} />
            </Card>
          </Pressable>
        ) : null}

        {/* Stats row */}
        <View style={styles.statsRow}>
          <StatTile
            icon="flame"
            iconColor="#E06D53"
            label="Streak"
            value={`${overallStreak}d`}
          />
          <StatTile
            icon="timer"
            iconColor={theme.accent}
            label="Focused today"
            value={formatMinutes(todayFocusMinutes)}
          />
          <StatTile
            icon="sparkles"
            iconColor={theme.success}
            label="Queued"
            value={`${upcomingReminders.length}`}
          />
        </View>

        {/* Regenerate bar */}
        <Card style={styles.planBar}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text style={[styles.planTitle, { color: theme.text }]}>
              {settings.routine.planHorizonHours}h proactive queue
            </Text>
            <Text style={[styles.planMeta, { color: theme.textSecondary }]} numberOfLines={1}>
              {settings.lastPlanGeneratedAt
                ? `${settings.lastPlanSource === 'ai' ? 'AI' : 'Template'} · ${formatDateTimeShort(settings.lastPlanGeneratedAt)}`
                : 'Not generated yet'}
              {` · ${usage.today.calls}${settings.dailyCallCap > 0 ? `/${settings.dailyCallCap}` : ''} calls today`}
            </Text>
          </View>
          <Button
            title="Refresh"
            small
            variant="soft"
            icon="refresh"
            loading={isGeneratingPlan}
            onPress={handleRegenerate}
          />
        </Card>

        {planNotice ? (
          <View
            style={[
              styles.notice,
              {
                backgroundColor:
                  planNotice.tone === 'success' ? theme.successSoft : theme.warningSoft,
              },
            ]}
          >
            <Text
              style={[
                styles.noticeText,
                { color: planNotice.tone === 'success' ? theme.success : theme.warning },
              ]}
            >
              {planNotice.text}
            </Text>
          </View>
        ) : null}

        {/* Up Next */}
        <SectionHeader
          title="Up next"
          actionLabel="Quick focus"
          onAction={() =>
            startFocusTimer({
              goalId: nextReminder?.goalId ?? goals[0]?.id,
              goalTitle: nextReminder?.goalTitle ?? goals[0]?.title ?? 'Focus session',
              durationMinutes: settings.focusMinutes,
              navigate: true,
            })
          }
        />

        {nextReminder ? (
          <ReminderCard
            reminder={nextReminder}
            featured
            onDone={() => completeReminder(nextReminder.id)}
            onSnooze={() => snoozeReminder(nextReminder.id, 15)}
            onFocus={() =>
              startFocusTimer({
                goalId: nextReminder.goalId,
                goalTitle: nextReminder.goalTitle || nextReminder.title,
                durationMinutes: nextReminder.suggestedMinutes,
                navigate: true,
              })
            }
            onChat={() =>
              openCoachWithContext({
                kind: 'reminder',
                id: nextReminder.id,
                label: nextReminder.goalTitle || nextReminder.title,
                detail: nextReminder.body,
              })
            }
          />
        ) : (
          <EmptyState
            icon="calendar-outline"
            title="No reminders scheduled"
            message="Tap Refresh above to generate a fresh batch of proactive reminders tailored to your goals."
            actionLabel="Generate Plan"
            onAction={handleRegenerate}
          />
        )}

        {/* Active goals snapshot */}
        {goals.length > 0 ? (
          <>
            <SectionHeader
              title="Today's check-ins"
              actionLabel="Manage"
              onAction={() => router.push('/(tabs)/goals')}
            />
            <View style={styles.checkInList}>
              {goals.slice(0, 4).map((g) => {
                const progress = Math.min(
                  1,
                  g.targetMinutesPerWeek > 0 ? g.minutesThisWeek / g.targetMinutesPerWeek : 0,
                );
                return (
                  <Card key={g.id} style={styles.goalRowCard}>
                    <View style={[styles.goalDot, { backgroundColor: g.color }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.goalRowTitle, { color: theme.text }]} numberOfLines={1}>
                        {g.title}
                      </Text>
                      <Text style={[styles.goalRowSub, { color: theme.textSecondary }]}>
                        {g.minutesThisWeek}/{g.targetMinutesPerWeek}m wk · {g.streakDays}d streak
                      </Text>
                      <View style={[styles.barBg, { backgroundColor: theme.surfaceMuted }]}>
                        <View
                          style={[
                            styles.barFill,
                            { width: `${Math.round(progress * 100)}%`, backgroundColor: g.color },
                          ]}
                        />
                      </View>
                    </View>
                    <Pressable
                      onPress={() => logGoalCheckIn(g.id, 'done', g.kind === 'habit' ? 10 : 25)}
                      style={[styles.doneBtn, { backgroundColor: theme.successSoft }]}
                      hitSlop={6}
                    >
                      <Ionicons name="checkmark" size={18} color={theme.success} />
                    </Pressable>
                  </Card>
                );
              })}
            </View>
          </>
        ) : null}

        {/* Later queue */}
        {laterReminders.length > 0 ? (
          <>
            <SectionHeader title="Coming up later" />
            {laterReminders.map((r) => (
              <ReminderCard
                key={r.id}
                reminder={r}
                onDone={() => completeReminder(r.id)}
                onSnooze={() => snoozeReminder(r.id, 15)}
                onFocus={() =>
                  startFocusTimer({
                    goalId: r.goalId,
                    goalTitle: r.goalTitle || r.title,
                    durationMinutes: r.suggestedMinutes,
                    navigate: true,
                  })
                }
                onChat={() =>
                  openCoachWithContext({
                    kind: 'reminder',
                    id: r.id,
                    label: r.goalTitle || r.title,
                    detail: r.body,
                  })
                }
              />
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatTile({
  icon,
  iconColor,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  value: string;
}) {
  const theme = useTheme();
  return (
    <Card style={styles.statTile}>
      <Ionicons name={icon} size={18} color={iconColor} />
      <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </Card>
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
  greeting: {
    fontSize: 13,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: spacing.sm,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    lineHeight: 18,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.md,
    marginTop: spacing.xs,
  },
  statTile: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'flex-start',
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 6,
    letterSpacing: -0.5,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  planBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  planTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  planMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  notice: {
    borderRadius: radius.md,
    padding: 10,
    marginTop: spacing.sm,
  },
  noticeText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  checkInList: {
    gap: 10,
  },
  goalRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  goalDot: {
    width: 10,
    height: 34,
    borderRadius: 5,
  },
  goalRowTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  goalRowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  barBg: {
    height: 5,
    borderRadius: 3,
    marginTop: 7,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },
  doneBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
