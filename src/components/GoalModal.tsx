import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Goal, GoalKind, GoalPriority } from '../types';
import { GOAL_COLORS, radius, spacing, useTheme } from '../theme/theme';
import { Button, InputField, SegmentedControl } from './ui';

export function GoalModal({
  visible,
  initialGoal,
  defaultKind = 'study',
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  initialGoal?: Goal | null;
  defaultKind?: GoalKind;
  onClose: () => void;
  onSave: (data: Partial<Goal> & { title: string; kind: GoalKind }) => Promise<void>;
  onDelete?: (goalId: string) => Promise<void>;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<GoalKind>(defaultKind);
  const [subject, setSubject] = useState('');
  const [targetMins, setTargetMins] = useState('180');
  const [examDate, setExamDate] = useState('');
  const [priority, setPriority] = useState<GoalPriority>('medium');
  const [color, setColor] = useState(GOAL_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    if (initialGoal) {
      setTitle(initialGoal.title);
      setKind(initialGoal.kind);
      setSubject(initialGoal.subject ?? '');
      setTargetMins(String(initialGoal.targetMinutesPerWeek || 120));
      setExamDate(initialGoal.examDate ?? '');
      setPriority(initialGoal.priority);
      setColor(initialGoal.color || GOAL_COLORS[0]);
      setNotes(initialGoal.notes ?? '');
    } else {
      setTitle('');
      setKind(defaultKind);
      setSubject('');
      setTargetMins(defaultKind === 'habit' ? '70' : '180');
      setExamDate('');
      setPriority('medium');
      setColor(GOAL_COLORS[Math.floor(Math.random() * GOAL_COLORS.length)]);
      setNotes('');
    }
    setError('');
  }, [visible, initialGoal, defaultKind]);

  const handleSave = async () => {
    if (!title.trim()) {
      setError('Give your goal or habit a short title.');
      return;
    }
    if (examDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(examDate.trim())) {
      setError('Use YYYY-MM-DD for the exam date (e.g. 2027-01-20).');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: initialGoal?.id,
        title: title.trim(),
        kind,
        subject: subject.trim() || undefined,
        targetMinutesPerWeek: Math.max(10, Number(targetMins) || 120),
        examDate: kind === 'study' ? examDate.trim() || undefined : undefined,
        priority,
        color,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save goal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.container, { backgroundColor: theme.background }]}
      >
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={[styles.cancelText, { color: theme.textSecondary }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            {initialGoal ? 'Edit Goal' : kind === 'habit' ? 'New Habit' : 'New Study Goal'}
          </Text>
          <Pressable onPress={handleSave} disabled={saving} hitSlop={10}>
            <Text style={[styles.saveText, { color: theme.accent, opacity: saving ? 0.5 : 1 }]}>
              {saving ? 'Saving' : 'Save'}
            </Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <SegmentedControl
            options={[
              { value: 'study', label: 'Study Goal' },
              { value: 'habit', label: 'Daily Habit' },
            ]}
            value={kind}
            onChange={(val) => {
              setKind(val);
              if (!initialGoal) setTargetMins(val === 'habit' ? '70' : '180');
            }}
            style={{ marginBottom: spacing.lg }}
          />

          <InputField
            label="Title"
            placeholder={kind === 'study' ? 'e.g. Organic Chemistry Midterm' : 'e.g. 20m Reading & Stretch'}
            value={title}
            onChangeText={setTitle}
            containerStyle={styles.field}
          />

          {kind === 'study' ? (
            <InputField
              label="Subject / Tag (optional)"
              placeholder="e.g. Chemistry, DSA, Spanish"
              value={subject}
              onChangeText={setSubject}
              containerStyle={styles.field}
            />
          ) : null}

          <View style={styles.row}>
            <InputField
              label="Weekly target (min)"
              placeholder="180"
              keyboardType="number-pad"
              value={targetMins}
              onChangeText={setTargetMins}
              containerStyle={{ flex: 1 }}
            />
            {kind === 'study' ? (
              <InputField
                label="Exam date (optional)"
                placeholder="YYYY-MM-DD"
                value={examDate}
                onChangeText={setExamDate}
                autoCapitalize="none"
                containerStyle={{ flex: 1 }}
              />
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Priority</Text>
            <SegmentedControl
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
              value={priority}
              onChange={setPriority}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Accent color</Text>
            <View style={styles.colorRow}>
              {GOAL_COLORS.map((c) => {
                const selected = c === color;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setColor(c)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      selected && { borderWidth: 3, borderColor: theme.text },
                    ]}
                  >
                    {selected ? <Ionicons name="checkmark" size={14} color="#FFF" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <InputField
            label="Notes for vyo (optional)"
            placeholder="Weak chapters, preferred session length, goals..."
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={3}
            style={{ minHeight: 80, textAlignVertical: 'top' }}
            containerStyle={styles.field}
          />

          {error ? (
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          ) : null}

          <Button
            title={initialGoal ? 'Save Changes' : 'Add to vyo'}
            onPress={handleSave}
            loading={saving}
            style={{ marginTop: spacing.sm }}
          />

          {initialGoal && onDelete ? (
            <Button
              title="Delete Goal"
              variant="danger"
              icon="trash-outline"
              onPress={async () => {
                await onDelete(initialGoal.id);
                onClose();
              }}
              style={{ marginTop: spacing.md }}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '500',
  },
  saveText: {
    fontSize: 15,
    fontWeight: '700',
  },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 40,
  },
  field: {
    marginBottom: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: spacing.sm,
  },
});
