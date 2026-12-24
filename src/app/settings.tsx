import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useApp } from '../context/AppContext';
import { ModelOption, PersonaId, ProviderId, TestConnectionResult } from '../types';
import { PERSONA_PRESETS, PROVIDER_META } from '../constants/presets';
import { fetchModels, testConnection } from '../services/aiClient';
import { getApiKey } from '../services/secureKeys';
import { sendTestNotificationNow } from '../services/notifications';
import { isValidHHMM } from '../utils/time';
import { radius, spacing, useTheme } from '../theme/theme';
import {
  Badge,
  Button,
  Card,
  InputField,
  SectionHeader,
  SegmentedControl,
  ToggleRow,
} from '../components/ui';
import { ModelPickerModal } from '../components/ModelPickerModal';

export default function SettingsScreen() {
  const theme = useTheme();
  const {
    settings,
    keyPresence,
    usage,
    backgroundStatus,
    updateSettings,
    saveProviderKey,
    requestNotifications,
    regeneratePlan,
  } = useApp();

  const [provider, setProvider] = useState<ProviderId>(settings.activeProvider);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(settings.providers[settings.activeProvider].baseUrl);
  const [model, setModel] = useState(settings.providers[settings.activeProvider].model);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [liveModels, setLiveModels] = useState<ModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [userName, setUserName] = useState(settings.userName);
  const [persona, setPersona] = useState<PersonaId>(settings.persona);
  const [customInstructions, setCustomInstructions] = useState(settings.customInstructions);
  const [dailyCallCap, setDailyCallCap] = useState(String(settings.dailyCallCap));
  const [focusMins, setFocusMins] = useState(String(settings.focusMinutes));
  const [breakMins, setBreakMins] = useState(String(settings.shortBreakMinutes));

  const [morningEnabled, setMorningEnabled] = useState(settings.routine.morningEnabled);
  const [morningTime, setMorningTime] = useState(settings.routine.morningTime);
  const [nudgeEnabled, setNudgeEnabled] = useState(settings.routine.nudgeEnabled);
  const [nudgeTimesText, setNudgeTimesText] = useState(settings.routine.nudgeTimes.join(', '));
  const [eveningEnabled, setEveningEnabled] = useState(settings.routine.eveningEnabled);
  const [eveningTime, setEveningTime] = useState(settings.routine.eveningTime);
  const [quietEnabled, setQuietEnabled] = useState(settings.routine.quietHoursEnabled);
  const [quietStart, setQuietStart] = useState(settings.routine.quietStart);
  const [quietEnd, setQuietEnd] = useState(settings.routine.quietEnd);
  const [horizon, setHorizon] = useState<'24' | '48' | '72'>(
    String(settings.routine.planHorizonHours) as '24' | '48' | '72',
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [notifTestMsg, setNotifTestMsg] = useState('');

  useEffect(() => {
    setBaseUrl(settings.providers[provider].baseUrl);
    setModel(settings.providers[provider].model);
    setTestResult(null);
    setLiveModels([]);
    setModelsError(null);
    getApiKey(provider).then((k) => setApiKey(k));
  }, [provider]);

  const handleFetchModels = async () => {
    setLoadingModels(true);
    setModelsError(null);
    try {
      const list = await fetchModels(provider, baseUrl, apiKey);
      setLiveModels(list);
    } catch (err: any) {
      setModelsError(err?.message || 'Could not fetch live models.');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    await saveProviderKey(provider, apiKey);
    const res = await testConnection({ provider, baseUrl, apiKey, model });
    setTestResult(res);
    setTesting(false);
  };

  const handleSave = async (shouldRegenerate = false) => {
    setSaving(true);
    setSavedNotice('');
    try {
      await saveProviderKey(provider, apiKey);

      const parsedNudges = nudgeTimesText
        .split(',')
        .map((t) => t.trim())
        .filter((t) => isValidHHMM(t));

      await updateSettings({
        userName: userName.trim(),
        activeProvider: provider,
        providers: {
          ...settings.providers,
          [provider]: {
            baseUrl: baseUrl.trim() || PROVIDER_META[provider].defaultBaseUrl,
            model: model.trim() || PROVIDER_META[provider].defaultModel,
          },
        },
        persona,
        customInstructions: customInstructions.trim(),
        dailyCallCap: Math.max(0, Number(dailyCallCap) || 0),
        focusMinutes: Math.max(5, Math.min(120, Number(focusMins) || 25)),
        shortBreakMinutes: Math.max(1, Math.min(30, Number(breakMins) || 5)),
        routine: {
          morningEnabled,
          morningTime: isValidHHMM(morningTime) ? morningTime.trim() : '08:30',
          nudgeEnabled,
          nudgeTimes: parsedNudges.length > 0 ? parsedNudges : ['13:00', '17:30'],
          eveningEnabled,
          eveningTime: isValidHHMM(eveningTime) ? eveningTime.trim() : '21:00',
          quietHoursEnabled: quietEnabled,
          quietStart: isValidHHMM(quietStart) ? quietStart.trim() : '22:30',
          quietEnd: isValidHHMM(quietEnd) ? quietEnd.trim() : '07:30',
          planHorizonHours: Number(horizon) as 24 | 48 | 72,
        },
      });

      if (shouldRegenerate) {
        const plan = await regeneratePlan();
        setSavedNotice(
          plan.source === 'ai'
            ? `Saved & refreshed ${plan.count} AI reminders.`
            : `Saved & scheduled ${plan.count} fallback reminders.`,
        );
      } else {
        setSavedNotice('Settings saved.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* AI Provider */}
        <SectionHeader title="AI Provider (BYOK)" />
        <Card>
          <SegmentedControl
            options={[
              { value: 'openrouter', label: 'OpenRouter' },
              { value: 'nvidia', label: 'NVIDIA NIM' },
              { value: 'custom', label: 'Custom' },
            ]}
            value={provider}
            onChange={setProvider}
            style={{ marginBottom: spacing.md }}
          />

          <View style={styles.keyStatusRow}>
            <Text style={[styles.keyStatusLabel, { color: theme.textSecondary }]}>
              Keychain status
            </Text>
            <Badge
              label={keyPresence[provider] ? 'Key saved' : 'Not saved'}
              tone={keyPresence[provider] ? 'success' : 'warning'}
              icon={keyPresence[provider] ? 'lock-closed' : 'key-outline'}
            />
          </View>

          <View style={styles.keyWrap}>
            <InputField
              label={`${PROVIDER_META[provider].label} API Key`}
              placeholder={PROVIDER_META[provider].keyPlaceholder}
              value={apiKey}
              onChangeText={setApiKey}
              secureTextEntry={!showKey}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              onPress={() => setShowKey((s) => !s)}
              style={styles.eyeBtn}
              hitSlop={10}
            >
              <Ionicons
                name={showKey ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={theme.textSecondary}
              />
            </Pressable>
          </View>

          {provider === 'custom' ? (
            <InputField
              label="Base URL (OpenAI-compatible)"
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="https://api.openai.com/v1"
              autoCapitalize="none"
              autoCorrect={false}
              containerStyle={{ marginTop: spacing.md }}
            />
          ) : null}

          <View style={{ marginTop: spacing.md }}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Active model</Text>
            <Pressable
              onPress={() => {
                setPickerOpen(true);
                if (apiKey.trim() && liveModels.length === 0) handleFetchModels();
              }}
              style={[
                styles.modelBtn,
                { backgroundColor: theme.surfaceMuted, borderColor: theme.borderSubtle },
              ]}
            >
              <Text style={[styles.modelText, { color: theme.text }]} numberOfLines={1}>
                {model}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
            </Pressable>
          </View>

          {testResult ? (
            <View
              style={[
                styles.testBanner,
                { backgroundColor: testResult.ok ? theme.successSoft : theme.dangerSoft },
              ]}
            >
              <Ionicons
                name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                size={17}
                color={testResult.ok ? theme.success : theme.danger}
              />
              <Text
                style={[
                  styles.testText,
                  { color: testResult.ok ? theme.success : theme.danger },
                ]}
              >
                {testResult.message}
              </Text>
            </View>
          ) : null}

          <Button
            title="Test Connection"
            variant="soft"
            icon="flash-outline"
            loading={testing}
            onPress={handleTest}
            style={{ marginTop: spacing.md }}
          />
        </Card>

        {/* Usage & guardrails */}
        <SectionHeader title="Usage & Guardrails" />
        <Card>
          <View style={styles.usageGrid}>
            <View style={[styles.usageBox, { backgroundColor: theme.surfaceMuted }]}>
              <Text style={[styles.usageVal, { color: theme.text }]}>{usage.today.calls}</Text>
              <Text style={[styles.usageLbl, { color: theme.textSecondary }]}>Calls today</Text>
            </View>
            <View style={[styles.usageBox, { backgroundColor: theme.surfaceMuted }]}>
              <Text style={[styles.usageVal, { color: theme.text }]}>
                {usage.today.promptTokens + usage.today.completionTokens}
              </Text>
              <Text style={[styles.usageLbl, { color: theme.textSecondary }]}>Tokens today</Text>
            </View>
            <View style={[styles.usageBox, { backgroundColor: theme.surfaceMuted }]}>
              <Text style={[styles.usageVal, { color: theme.text }]}>{usage.totalCalls}</Text>
              <Text style={[styles.usageLbl, { color: theme.textSecondary }]}>All-time</Text>
            </View>
          </View>

          <InputField
            label="Daily AI call cap (0 = unlimited)"
            value={dailyCallCap}
            onChangeText={setDailyCallCap}
            keyboardType="number-pad"
            hint="If capped, vyo smoothly switches to built-in reminder templates."
            containerStyle={{ marginTop: spacing.md }}
          />
        </Card>

        {/* Coach Persona */}
        <SectionHeader title="Coach Persona" />
        <Card>
          <InputField
            label="Your name (optional)"
            value={userName}
            onChangeText={setUserName}
            placeholder="First name"
            containerStyle={{ marginBottom: spacing.md }}
          />
          <View style={{ gap: 8 }}>
            {(Object.keys(PERSONA_PRESETS) as PersonaId[]).map((pid) => {
              const p = PERSONA_PRESETS[pid];
              const active = persona === pid;
              return (
                <Pressable
                  key={pid}
                  onPress={() => setPersona(pid)}
                  style={[
                    styles.personaRow,
                    {
                      backgroundColor: active ? theme.accentSoft : theme.surfaceMuted,
                      borderColor: active ? theme.accent : theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.personaTitle,
                        { color: active ? theme.accent : theme.text },
                      ]}
                    >
                      {p.label}
                    </Text>
                    <Text style={[styles.personaDesc, { color: theme.textSecondary }]}>
                      {p.description}
                    </Text>
                  </View>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={20} color={theme.accent} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <InputField
            label="Custom instructions (optional)"
            placeholder="e.g. Remind me about my exam every evening and prefer short 20m tasks."
            value={customInstructions}
            onChangeText={setCustomInstructions}
            multiline
            numberOfLines={3}
            style={{ minHeight: 74, textAlignVertical: 'top' }}
            containerStyle={{ marginTop: spacing.md }}
          />
        </Card>

        {/* Routine Windows & Quiet Hours */}
        <SectionHeader title="Routine Windows & Quiet Hours" />
        <Card>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            Batch queue horizon
          </Text>
          <SegmentedControl
            options={[
              { value: '24', label: '24 hours' },
              { value: '48', label: '48 hours' },
              { value: '72', label: '72 hours' },
            ]}
            value={horizon}
            onChange={setHorizon}
            style={{ marginBottom: spacing.md }}
          />

          <ToggleRow
            label="Morning plan"
            subtitle="Kick off the day with focus"
            value={morningEnabled}
            onValueChange={setMorningEnabled}
          />
          {morningEnabled ? (
            <InputField
              value={morningTime}
              onChangeText={setMorningTime}
              placeholder="08:30"
              hint="24-hour format (HH:MM)"
              containerStyle={{ marginBottom: spacing.sm }}
            />
          ) : null}

          <ToggleRow
            label="Study nudges"
            subtitle="Mid-day check-ins & momentum boosts"
            value={nudgeEnabled}
            onValueChange={setNudgeEnabled}
          />
          {nudgeEnabled ? (
            <InputField
              value={nudgeTimesText}
              onChangeText={setNudgeTimesText}
              placeholder="13:00, 17:30"
              hint="Comma-separated 24-hour times"
              containerStyle={{ marginBottom: spacing.sm }}
            />
          ) : null}

          <ToggleRow
            label="Evening check-in"
            subtitle="Wrap up and review progress"
            value={eveningEnabled}
            onValueChange={setEveningEnabled}
          />
          {eveningEnabled ? (
            <InputField
              value={eveningTime}
              onChangeText={setEveningTime}
              placeholder="21:00"
              hint="24-hour format (HH:MM)"
              containerStyle={{ marginBottom: spacing.sm }}
            />
          ) : null}

          <ToggleRow
            label="Quiet hours"
            subtitle="Hold reminders until morning"
            value={quietEnabled}
            onValueChange={setQuietEnabled}
          />
          {quietEnabled ? (
            <View style={styles.row2}>
              <InputField
                label="Start"
                value={quietStart}
                onChangeText={setQuietStart}
                placeholder="22:30"
                containerStyle={{ flex: 1 }}
              />
              <InputField
                label="End"
                value={quietEnd}
                onChangeText={setQuietEnd}
                placeholder="07:30"
                containerStyle={{ flex: 1 }}
              />
            </View>
          ) : null}
        </Card>

        {/* Timer defaults & Notifications */}
        <SectionHeader title="Focus & Notifications" />
        <Card>
          <View style={styles.row2}>
            <InputField
              label="Focus (min)"
              value={focusMins}
              onChangeText={setFocusMins}
              keyboardType="number-pad"
              containerStyle={{ flex: 1 }}
            />
            <InputField
              label="Break (min)"
              value={breakMins}
              onChangeText={setBreakMins}
              keyboardType="number-pad"
              containerStyle={{ flex: 1 }}
            />
          </View>

          <View style={styles.notifMeta}>
            <Text style={[styles.notifText, { color: theme.textSecondary }]}>
              Notifications: {settings.notificationsEnabled ? 'Enabled' : 'Disabled'}
            </Text>
            <Badge
              label={
                backgroundStatus === 'registered'
                  ? 'BG refresh active'
                  : 'Foreground + batch'
              }
              tone={backgroundStatus === 'registered' ? 'success' : 'muted'}
            />
          </View>

          <View style={styles.row2}>
            {!settings.notificationsEnabled ? (
              <Button
                title="Enable Alerts"
                variant="soft"
                small
                onPress={requestNotifications}
                style={{ flex: 1 }}
              />
            ) : null}
            <Button
              title="Send Test Alert (3s)"
              variant="secondary"
              small
              icon="notifications-outline"
              onPress={async () => {
                const ok = await sendTestNotificationNow();
                setNotifTestMsg(
                  ok
                    ? 'Test alert scheduled in 3s—lock your screen or wait!'
                    : 'Permission denied. Enable notifications in iOS Settings.',
                );
              }}
              style={{ flex: 1 }}
            />
          </View>
          {notifTestMsg ? (
            <Text style={[styles.savedText, { color: theme.textSecondary }]}>{notifTestMsg}</Text>
          ) : null}
        </Card>

        {savedNotice ? (
          <View style={[styles.savedBanner, { backgroundColor: theme.successSoft }]}>
            <Ionicons name="checkmark-circle" size={18} color={theme.success} />
            <Text style={[styles.savedBannerText, { color: theme.success }]}>
              {savedNotice}
            </Text>
          </View>
        ) : null}

        <View style={styles.saveButtons}>
          <Button
            title="Save Settings"
            loading={saving}
            onPress={() => handleSave(false)}
          />
          <Button
            title="Save & Regenerate Reminders"
            variant="soft"
            icon="sparkles"
            loading={saving}
            onPress={() => handleSave(true)}
          />
          <Button
            title="Done"
            variant="ghost"
            onPress={() => router.back()}
          />
        </View>
      </ScrollView>

      <ModelPickerModal
        visible={pickerOpen}
        provider={provider}
        selectedModel={model}
        liveModels={liveModels}
        loading={loadingModels}
        error={modelsError}
        onRefresh={handleFetchModels}
        onSelect={setModel}
        onClose={() => setPickerOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: spacing.lg,
    paddingBottom: 48,
  },
  keyStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  keyStatusLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  keyWrap: {
    position: 'relative',
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    top: 34,
    padding: 4,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  modelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modelText: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    padding: 10,
    marginTop: spacing.md,
  },
  testText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  usageGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  usageBox: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  usageVal: {
    fontSize: 18,
    fontWeight: '800',
  },
  usageLbl: {
    fontSize: 11,
    marginTop: 2,
  },
  personaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 10,
  },
  personaTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  personaDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  row2: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.sm,
  },
  notifMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  notifText: {
    fontSize: 13,
    fontWeight: '600',
  },
  savedText: {
    fontSize: 12,
    marginTop: 8,
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    padding: 12,
    marginTop: spacing.lg,
  },
  savedBannerText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  saveButtons: {
    gap: 10,
    marginTop: spacing.lg,
  },
});
