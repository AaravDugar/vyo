import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useApp } from '../context/AppContext';
import { ModelOption, PersonaId, ProviderId, TestConnectionResult } from '../types';
import { PERSONA_PRESETS, PROVIDER_META } from '../constants/presets';
import { fetchModels, testConnection } from '../services/aiClient';
import { getApiKey } from '../services/secureKeys';
import { radius, spacing, useTheme } from '../theme/theme';
import { Badge, Button, Card, InputField, SegmentedControl, ToggleRow } from '../components/ui';
import { ModelPickerModal } from '../components/ModelPickerModal';
import { isValidHHMM } from '../utils/time';

const STARTER_GOALS = [
  { title: 'Exam Prep / Core Study', kind: 'study' as const, target: 240 },
  { title: 'Coding & Problem Solving', kind: 'study' as const, target: 180 },
  { title: 'Reading & Notes', kind: 'habit' as const, target: 100 },
  { title: 'Hydration & Stretch Breaks', kind: 'habit' as const, target: 70 },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const {
    settings,
    updateSettings,
    saveProviderKey,
    saveGoal,
    requestNotifications,
    regeneratePlan,
  } = useApp();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: AI Provider
  const [provider, setProvider] = useState<ProviderId>(settings.activeProvider);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState(settings.providers[settings.activeProvider].baseUrl);
  const [model, setModel] = useState(settings.providers[settings.activeProvider].model);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [liveModels, setLiveModels] = useState<ModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  // Step 2: Name, goals, quiet hours
  const [userName, setUserName] = useState(settings.userName);
  const [selectedStarters, setSelectedStarters] = useState<string[]>([
    STARTER_GOALS[0].title,
    STARTER_GOALS[3].title,
  ]);
  const [customGoalTitle, setCustomGoalTitle] = useState('');
  const [quietEnabled, setQuietEnabled] = useState(settings.routine.quietHoursEnabled);
  const [quietStart, setQuietStart] = useState(settings.routine.quietStart);
  const [quietEnd, setQuietEnd] = useState(settings.routine.quietEnd);
  const [persona, setPersona] = useState<PersonaId>(settings.persona);

  // Step 3: Finish
  const [finishing, setFinishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    setBaseUrl(settings.providers[provider].baseUrl);
    setModel(settings.providers[provider].model);
    setTestResult(null);
    setLiveModels([]);
    setModelsError(null);
    getApiKey(provider).then((k) => setApiKey(k));
  }, [provider]);

  const handleLoadModels = async () => {
    setLoadingModels(true);
    setModelsError(null);
    try {
      const list = await fetchModels(provider, baseUrl, apiKey);
      setLiveModels(list);
    } catch (err: any) {
      setModelsError(err?.message || 'Could not load live models. Showing curated presets.');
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

  const handleNextFromStep1 = async () => {
    if (apiKey.trim()) {
      await saveProviderKey(provider, apiKey.trim());
    }
    await updateSettings({
      activeProvider: provider,
      providers: {
        ...settings.providers,
        [provider]: {
          baseUrl: baseUrl.trim() || PROVIDER_META[provider].defaultBaseUrl,
          model: model.trim() || PROVIDER_META[provider].defaultModel,
        },
      },
    });
    setStep(2);
  };

  const toggleStarter = (title: string) => {
    setSelectedStarters((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title],
    );
  };

  const handleFinish = async () => {
    setFinishing(true);
    try {
      setStatusMsg('Saving your preferences…');
      await updateSettings({
        onboardingComplete: true,
        userName: userName.trim(),
        persona,
        routine: {
          ...settings.routine,
          quietHoursEnabled: quietEnabled,
          quietStart: isValidHHMM(quietStart) ? quietStart.trim() : '22:30',
          quietEnd: isValidHHMM(quietEnd) ? quietEnd.trim() : '07:30',
        },
      });

      setStatusMsg('Creating your starter goals…');
      const toCreate = STARTER_GOALS.filter((g) => selectedStarters.includes(g.title));
      for (const g of toCreate) {
        await saveGoal({
          title: g.title,
          kind: g.kind,
          targetMinutesPerWeek: g.target,
          priority: g.kind === 'study' ? 'high' : 'medium',
        });
      }
      if (customGoalTitle.trim()) {
        await saveGoal({
          title: customGoalTitle.trim(),
          kind: 'study',
          targetMinutesPerWeek: 180,
          priority: 'high',
        });
      }

      setStatusMsg('Requesting notification permission…');
      await requestNotifications();

      setStatusMsg('Generating your first 48-hour reminder plan…');
      await regeneratePlan();

      router.replace('/(tabs)');
    } finally {
      setFinishing(false);
      setStatusMsg('');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandRow}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logo}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.brandName, { color: theme.text }]}>vyo</Text>
              <Text style={[styles.brandTag, { color: theme.textSecondary }]}>
                Your proactive AI study & habit coach
              </Text>
            </View>
            <Badge label={`Step ${step} of 3`} tone="accent" />
          </View>

          <View style={styles.progressTrack}>
            {[1, 2, 3].map((n) => (
              <View
                key={n}
                style={[
                  styles.progressBar,
                  { backgroundColor: n <= step ? theme.accent : theme.border },
                ]}
              />
            ))}
          </View>

          {step === 1 ? (
            <Card>
              <Text style={[styles.heading, { color: theme.text }]}>Connect your AI model</Text>
              <Text style={[styles.subheading, { color: theme.textSecondary }]}>
                Bring your own OpenRouter or NVIDIA NIM key. Stored strictly in your iPhone Keychain—zero servers.
              </Text>

              <SegmentedControl
                options={[
                  { value: 'openrouter', label: 'OpenRouter' },
                  { value: 'nvidia', label: 'NVIDIA NIM' },
                  { value: 'custom', label: 'Custom' },
                ]}
                value={provider}
                onChange={setProvider}
                style={{ marginTop: spacing.lg, marginBottom: spacing.lg }}
              />

              <View style={styles.keyWrap}>
                <InputField
                  label={`${PROVIDER_META[provider].label} API Key`}
                  placeholder={PROVIDER_META[provider].keyPlaceholder}
                  value={apiKey}
                  onChangeText={setApiKey}
                  secureTextEntry={!showKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  hint={`Get one at ${PROVIDER_META[provider].docsHint}. You can also skip and add it later.`}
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
                  label="OpenAI-Compatible Base URL"
                  placeholder="https://api.openai.com/v1"
                  value={baseUrl}
                  onChangeText={setBaseUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  containerStyle={{ marginTop: spacing.md }}
                />
              ) : null}

              <View style={{ marginTop: spacing.lg }}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Model</Text>
                <Pressable
                  onPress={() => {
                    setPickerOpen(true);
                    if (apiKey.trim() && liveModels.length === 0) handleLoadModels();
                  }}
                  style={[
                    styles.modelBtn,
                    { backgroundColor: theme.surfaceMuted, borderColor: theme.borderSubtle },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modelText, { color: theme.text }]} numberOfLines={1}>
                      {model}
                    </Text>
                    <Text style={[styles.modelHint, { color: theme.textTertiary }]}>
                      Tap to browse live models or type a custom ID
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
                </Pressable>
              </View>

              {testResult ? (
                <View
                  style={[
                    styles.testBanner,
                    {
                      backgroundColor: testResult.ok ? theme.successSoft : theme.dangerSoft,
                    },
                  ]}
                >
                  <Ionicons
                    name={testResult.ok ? 'checkmark-circle' : 'alert-circle'}
                    size={18}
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

              <View style={styles.rowButtons}>
                <Button
                  title="Test Connection"
                  variant="soft"
                  icon="flash-outline"
                  loading={testing}
                  onPress={handleTest}
                  style={{ flex: 1 }}
                />
                <Button
                  title={apiKey.trim() ? 'Continue' : 'Skip for now'}
                  icon="arrow-forward"
                  onPress={handleNextFromStep1}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ) : null}

          {step === 2 ? (
            <Card>
              <Text style={[styles.heading, { color: theme.text }]}>What should vyo track?</Text>
              <Text style={[styles.subheading, { color: theme.textSecondary }]}>
                Pick a couple of focus areas and your quiet hours so reminders fit your life.
              </Text>

              <InputField
                label="What should I call you? (optional)"
                placeholder="Your first name"
                value={userName}
                onChangeText={setUserName}
                containerStyle={{ marginTop: spacing.lg }}
              />

              <InputField
                label="Add a study goal or exam"
                placeholder="e.g. Calculus II, IELTS, System Design"
                value={customGoalTitle}
                onChangeText={setCustomGoalTitle}
                containerStyle={{ marginTop: spacing.md }}
              />

              <Text style={[styles.label, { color: theme.textSecondary, marginTop: spacing.md }]}>
                Quick starters
              </Text>
              <View style={styles.starterGrid}>
                {STARTER_GOALS.map((g) => {
                  const selected = selectedStarters.includes(g.title);
                  return (
                    <Pressable
                      key={g.title}
                      onPress={() => toggleStarter(g.title)}
                      style={[
                        styles.starterChip,
                        {
                          backgroundColor: selected ? theme.accentSoft : theme.surfaceMuted,
                          borderColor: selected ? theme.accent : theme.borderSubtle,
                        },
                      ]}
                    >
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                        size={16}
                        color={selected ? theme.accent : theme.textSecondary}
                      />
                      <Text
                        style={[
                          styles.starterText,
                          { color: selected ? theme.accent : theme.text },
                        ]}
                      >
                        {g.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: theme.textSecondary, marginTop: spacing.lg }]}>
                Coach personality
              </Text>
              <View style={styles.personaWrap}>
                {(Object.keys(PERSONA_PRESETS) as PersonaId[]).map((pid) => {
                  const p = PERSONA_PRESETS[pid];
                  const active = persona === pid;
                  return (
                    <Pressable
                      key={pid}
                      onPress={() => setPersona(pid)}
                      style={[
                        styles.personaItem,
                        {
                          backgroundColor: active ? theme.accentSoft : theme.surfaceMuted,
                          borderColor: active ? theme.accent : theme.borderSubtle,
                        },
                      ]}
                    >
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
                    </Pressable>
                  );
                })}
              </View>

              <View style={[styles.divider, { backgroundColor: theme.borderSubtle }]} />
              <ToggleRow
                label="Quiet hours"
                subtitle="Never ping while you sleep"
                value={quietEnabled}
                onValueChange={setQuietEnabled}
              />
              {quietEnabled ? (
                <View style={styles.rowButtons}>
                  <InputField
                    label="Start (24h)"
                    value={quietStart}
                    onChangeText={setQuietStart}
                    placeholder="22:30"
                    containerStyle={{ flex: 1 }}
                  />
                  <InputField
                    label="End (24h)"
                    value={quietEnd}
                    onChangeText={setQuietEnd}
                    placeholder="07:30"
                    containerStyle={{ flex: 1 }}
                  />
                </View>
              ) : null}

              <View style={styles.rowButtons}>
                <Button
                  title="Back"
                  variant="secondary"
                  onPress={() => setStep(1)}
                  style={{ width: 96 }}
                />
                <Button
                  title="Continue"
                  icon="arrow-forward"
                  onPress={() => setStep(3)}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ) : null}

          {step === 3 ? (
            <Card>
              <View style={[styles.heroCircle, { backgroundColor: theme.accentSoft }]}>
                <Ionicons name="notifications-outline" size={32} color={theme.accent} />
              </View>
              <Text style={[styles.heading, { color: theme.text, textAlign: 'center' }]}>
                Ready to stay proactive
              </Text>
              <Text
                style={[
                  styles.subheading,
                  { color: theme.textSecondary, textAlign: 'center' },
                ]}
              >
                vyo will ask for notification permission and schedule your first 48-hour batch of personalized reminders right on your iPhone.
              </Text>

              <View style={styles.perkList}>
                <PerkRow
                  icon="layers-outline"
                  text="48-hour smart queue stays reliable even offline or closed"
                />
                <PerkRow
                  icon="hand-left-outline"
                  text="Hold any notification for Start 25m, Snooze 15m, Done, or Chat"
                />
                <PerkRow
                  icon="shield-checkmark-outline"
                  text="Built-in fallback templates if an API call ever hits a limit"
                />
              </View>

              {statusMsg ? (
                <Text style={[styles.statusText, { color: theme.accent }]}>{statusMsg}</Text>
              ) : null}

              <View style={styles.rowButtons}>
                <Button
                  title="Back"
                  variant="secondary"
                  disabled={finishing}
                  onPress={() => setStep(2)}
                  style={{ width: 96 }}
                />
                <Button
                  title="Enable & Generate Plan"
                  icon="sparkles"
                  loading={finishing}
                  onPress={handleFinish}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <ModelPickerModal
        visible={pickerOpen}
        provider={provider}
        selectedModel={model}
        liveModels={liveModels}
        loading={loadingModels}
        error={modelsError}
        onRefresh={handleLoadModels}
        onSelect={setModel}
        onClose={() => setPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

function PerkRow({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.perkRow}>
      <View style={[styles.perkIcon, { backgroundColor: theme.accentSoft }]}>
        <Ionicons name={icon} size={18} color={theme.accent} />
      </View>
      <Text style={[styles.perkText, { color: theme.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 40,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.lg,
    marginTop: spacing.xs,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 12,
  },
  brandName: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  brandTag: {
    fontSize: 13,
    marginTop: 1,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.lg,
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  heading: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subheading: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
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
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  modelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modelText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modelHint: {
    fontSize: 12,
    marginTop: 2,
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  testText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  rowButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.lg,
  },
  starterGrid: {
    gap: 8,
  },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  starterText: {
    fontSize: 14,
    fontWeight: '600',
  },
  personaWrap: {
    gap: 8,
  },
  personaItem: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  personaTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  personaDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.lg,
  },
  heroCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  perkList: {
    gap: 12,
    marginTop: spacing.xl,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  perkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkText: {
    fontSize: 14,
    flex: 1,
    lineHeight: 19,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: spacing.md,
  },
});
