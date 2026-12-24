import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../context/AppContext';
import { radius, spacing, useTheme } from '../../theme/theme';
import { formatDateTimeShort, formatMinutes, formatTimerSeconds } from '../../utils/time';
import { Button, Card, SectionHeader, SegmentedControl } from '../../components/ui';

const FOCUS_PRESETS = [15, 25, 45, 60];
const BREAK_PRESETS = [5, 10, 15];

export default function FocusScreen() {
  const theme = useTheme();
  const {
    settings,
    goals,
    sessions,
    todayFocusMinutes,
    timer,
    startFocusTimer,
    toggleFocusTimer,
    resetFocusTimer,
    switchTimerMode,
    completeFocusTimerNow,
  } = useApp();

  const progress =
    timer.totalSeconds > 0
      ? Math.max(0, Math.min(1, 1 - timer.remainingSeconds / timer.totalSeconds))
      : 0;
  const presets = timer.mode === 'focus' ? FOCUS_PRESETS : BREAK_PRESETS;
  const recentFocus = sessions.filter((s) => s.mode === 'focus').slice(0, 6);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: theme.text }]}>Focus</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Today: {formatMinutes(todayFocusMinutes)} logged across deep work blocks
        </Text>

        <SegmentedControl
          options={[
            { value: 'focus', label: 'Focus Session' },
            { value: 'break', label: 'Break' },
          ]}
          value={timer.mode}
          onChange={(mode) =>
            switchTimerMode(
              mode,
              mode === 'focus' ? settings.focusMinutes : settings.shortBreakMinutes,
            )
          }
          style={{ marginTop: spacing.lg, marginBottom: spacing.lg }}
        />

        {/* Timer hero */}
        <Card elevated style={styles.timerCard}>
          <View
            style={[
              styles.ringOuter,
              {
                borderColor: timer.mode === 'focus' ? theme.accentSoft : theme.successSoft,
              },
            ]}
          >
            <View
              style={[
                styles.ringInner,
                {
                  borderColor:
                    timer.mode === 'focus' ? theme.accent : theme.success,
                  backgroundColor: theme.surface,
                },
              ]}
            >
              <Text style={[styles.modeLabel, { color: theme.textSecondary }]}>
                {timer.mode === 'focus' ? 'FOCUS' : 'BREAK'}
              </Text>
              <Text style={[styles.clock, { color: theme.text }]}>
                {formatTimerSeconds(timer.remainingSeconds)}
              </Text>
              <Text style={[styles.goalChipText, { color: theme.textSecondary }]} numberOfLines={1}>
                {timer.goalTitle || 'Unlinked session'}
              </Text>
            </View>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: timer.mode === 'focus' ? theme.accent : theme.success,
                },
              ]}
            />
          </View>

          {/* Presets */}
          <View style={styles.presetRow}>
            {presets.map((mins) => {
              const active = Math.round(timer.totalSeconds / 60) === mins;
              return (
                <Pressable
                  key={mins}
                  onPress={() => resetFocusTimer(mins)}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? theme.accentSoft : theme.surfaceMuted,
                      borderColor: active ? theme.accent : theme.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      { color: active ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {mins}m
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.controlRow}>
            <Button
              title={timer.running ? 'Pause' : timer.remainingSeconds < timer.totalSeconds ? 'Resume' : 'Start'}
              icon={timer.running ? 'pause' : 'play'}
              onPress={toggleFocusTimer}
              style={{ flex: 1 }}
            />
            <Button
              title="Reset"
              variant="secondary"
              onPress={() => resetFocusTimer()}
              style={{ width: 88 }}
            />
          </View>

          {timer.mode === 'focus' ? (
            <Button
              title="Finish & Log Now"
              variant="soft"
              small
              icon="checkmark-done"
              onPress={completeFocusTimerNow}
              style={{ marginTop: spacing.sm, alignSelf: 'stretch' }}
            />
          ) : null}
        </Card>

        {/* Link goal */}
        {goals.length > 0 ? (
          <>
            <SectionHeader title="Link to a goal or habit" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.goalScroll}
            >
              {goals.map((g) => {
                const active = timer.goalId === g.id;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() =>
                      startFocusTimer({
                        goalId: g.id,
                        goalTitle: g.title,
                        durationMinutes: Math.round(timer.totalSeconds / 60),
                        mode: timer.mode,
                      })
                    }
                    style={[
                      styles.linkChip,
                      {
                        backgroundColor: active ? theme.accentSoft : theme.surface,
                        borderColor: active ? theme.accent : theme.borderSubtle,
                      },
                    ]}
                  >
                    <View style={[styles.dot, { backgroundColor: g.color }]} />
                    <Text
                      style={[
                        styles.linkText,
                        { color: active ? theme.accent : theme.text },
                      ]}
                      numberOfLines={1}
                    >
                      {g.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {/* Recent sessions */}
        {recentFocus.length > 0 ? (
          <>
            <SectionHeader title="Recent sessions" />
            <View style={{ gap: 8 }}>
              {recentFocus.map((s) => (
                <Card key={s.id} style={styles.sessionRow}>
                  <View style={[styles.sessionIcon, { backgroundColor: theme.accentSoft }]}>
                    <Ionicons name="checkmark-circle" size={18} color={theme.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sessionTitle, { color: theme.text }]} numberOfLines={1}>
                      {s.goalTitle || 'Focus Session'}
                    </Text>
                    <Text style={[styles.sessionTime, { color: theme.textSecondary }]}>
                      {formatDateTimeShort(s.completedAt)}
                    </Text>
                  </View>
                  <Text style={[styles.sessionDur, { color: theme.accent }]}>
                    {s.durationMinutes}m
                  </Text>
                </Card>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 32,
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
  timerCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
  ringOuter: {
    width: 224,
    height: 224,
    borderRadius: 112,
    borderWidth: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  ringInner: {
    width: 192,
    height: 192,
    borderRadius: 96,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  modeLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  clock: {
    fontSize: 48,
    fontWeight: '800',
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
    marginVertical: 4,
  },
  goalChipText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: spacing.lg,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.lg,
  },
  presetChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 13,
    fontWeight: '600',
  },
  controlRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  goalScroll: {
    gap: 8,
    paddingRight: spacing.lg,
  },
  linkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 220,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  sessionIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  sessionTime: {
    fontSize: 12,
    marginTop: 2,
  },
  sessionDur: {
    fontSize: 14,
    fontWeight: '800',
  },
});
