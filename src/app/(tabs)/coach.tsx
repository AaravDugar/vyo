import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useApp } from '../../context/AppContext';
import { ChatMessage } from '../../types';
import { PERSONA_PRESETS, PROVIDER_META } from '../../constants/presets';
import { radius, spacing, useTheme } from '../../theme/theme';
import { ActionCard } from '../../components/ActionCard';
import { Badge } from '../../components/ui';

const QUICK_PROMPTS = [
  'What should I study right now?',
  'Quiz me on my top goal',
  'I feel stuck—give me a 10m plan',
  'Schedule a reminder in 30 min',
];

export default function CoachScreen() {
  const theme = useTheme();
  const {
    settings,
    keyPresence,
    chatMessages,
    isSendingChat,
    chatError,
    coachContextChip,
    setCoachContextChip,
    sendChatMessage,
    applyCoachAction,
    dismissCoachAction,
    clearChat,
  } = useApp();

  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    if (chatMessages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    }
  }, [chatMessages.length, isSendingChat]);

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content || isSendingChat) return;
    if (!textOverride) setDraft('');
    await sendChatMessage(content);
  };

  const confirmClear = () => {
    Alert.alert('Clear chat history?', 'This removes your saved coach messages from this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => clearChat() },
    ]);
  };

  const hasKey = keyPresence[settings.activeProvider];
  const persona = PERSONA_PRESETS[settings.persona];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>vyo Coach</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              {persona.label} · {PROVIDER_META[settings.activeProvider].shortLabel}
            </Text>
          </View>
          {chatMessages.length > 0 ? (
            <Pressable onPress={confirmClear} style={styles.headerBtn} hitSlop={8}>
              <Ionicons name="trash-outline" size={19} color={theme.textSecondary} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push('/settings')}
            style={styles.headerBtn}
            hitSlop={8}
          >
            <Ionicons name="options-outline" size={20} color={theme.text} />
          </Pressable>
        </View>

        {!hasKey ? (
          <Pressable
            onPress={() => router.push('/settings')}
            style={[styles.keyNotice, { backgroundColor: theme.accentSoft }]}
          >
            <Ionicons name="key-outline" size={16} color={theme.accent} />
            <Text style={[styles.keyNoticeText, { color: theme.accent }]}>
              No API key saved for {PROVIDER_META[settings.activeProvider].shortLabel}. Tap to add one.
            </Text>
          </Pressable>
        ) : null}

        {/* Messages */}
        <FlatList
          ref={listRef}
          data={chatMessages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyOrb, { backgroundColor: theme.accentSoft }]}>
                <Ionicons name="sparkles" size={28} color={theme.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Ask vyo anything
              </Text>
              <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                Tutor concepts, break down a tough chapter, or ask vyo to create a goal, reschedule a reminder, or start a timer.
              </Text>
              <View style={styles.promptsWrap}>
                {QUICK_PROMPTS.map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => handleSend(p)}
                    style={[
                      styles.promptChip,
                      { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
                    ]}
                  >
                    <Text style={[styles.promptText, { color: theme.text }]}>{p}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => {
            const isUser = item.role === 'user';
            return (
              <View
                style={[
                  styles.msgRow,
                  isUser ? styles.msgRowUser : styles.msgRowAssistant,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: theme.accent }
                      : {
                          backgroundColor: theme.surface,
                          borderColor: theme.borderSubtle,
                          borderWidth: 1,
                        },
                  ]}
                >
                  {item.contextLabel ? (
                    <View style={{ marginBottom: 6 }}>
                      <Badge
                        label={`Re: ${item.contextLabel}`}
                        tone={isUser ? 'muted' : 'accent'}
                      />
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.msgText,
                      { color: isUser ? theme.accentText : theme.text },
                    ]}
                    selectable
                  >
                    {item.content}
                  </Text>
                </View>

                {!isUser && item.actions && item.actions.length > 0 ? (
                  <View style={styles.actionsWrap}>
                    {item.actions.map((action) => (
                      <ActionCard
                        key={action.id}
                        action={action}
                        onApply={() => applyCoachAction(item.id, action.id)}
                        onDismiss={() => dismissCoachAction(item.id, action.id)}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          }}
          ListFooterComponent={
            <>
              {isSendingChat ? (
                <View style={[styles.typingRow, { backgroundColor: theme.surface, borderColor: theme.borderSubtle }]}>
                  <ActivityIndicator size="small" color={theme.accent} />
                  <Text style={[styles.typingText, { color: theme.textSecondary }]}>
                    Thinking…
                  </Text>
                </View>
              ) : null}
              {chatError ? (
                <View style={[styles.errBox, { backgroundColor: theme.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
                  <Text style={[styles.errText, { color: theme.danger }]}>{chatError}</Text>
                </View>
              ) : null}
            </>
          }
        />

        {/* Context chip + Composer */}
        <View
          style={[
            styles.composerWrap,
            { backgroundColor: theme.surface, borderTopColor: theme.borderSubtle },
          ]}
        >
          {coachContextChip ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              <View style={[styles.contextChip, { backgroundColor: theme.accentSoft }]}>
                <Ionicons
                  name={coachContextChip.kind === 'reminder' ? 'alarm-outline' : 'flag-outline'}
                  size={13}
                  color={theme.accent}
                />
                <Text style={[styles.contextText, { color: theme.accent }]} numberOfLines={1}>
                  {coachContextChip.label}
                </Text>
                <Pressable onPress={() => setCoachContextChip(null)} hitSlop={8}>
                  <Ionicons name="close-circle" size={15} color={theme.accent} />
                </Pressable>
              </View>
            </ScrollView>
          ) : null}

          <View style={styles.inputRow}>
            <TextInput
              placeholder="Ask vyo or plan a session…"
              placeholderTextColor={theme.textTertiary}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={2000}
              style={[
                styles.textInput,
                {
                  backgroundColor: theme.surfaceMuted,
                  color: theme.text,
                  borderColor: theme.borderSubtle,
                },
              ]}
            />
            <Pressable
              onPress={() => handleSend()}
              disabled={!draft.trim() || isSendingChat}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: theme.accent,
                  opacity: !draft.trim() || isSendingChat ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons name="arrow-up" size={20} color={theme.accentText} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  headerBtn: {
    padding: 8,
    marginLeft: 4,
  },
  keyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  keyNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  list: {
    padding: spacing.lg,
    paddingBottom: 20,
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: spacing.md,
  },
  emptyOrb: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: spacing.lg,
  },
  promptsWrap: {
    width: '100%',
    gap: 8,
  },
  promptChip: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  promptText: {
    fontSize: 14,
    fontWeight: '500',
  },
  msgRow: {
    marginBottom: spacing.md,
    maxWidth: '88%',
  },
  msgRowUser: {
    alignSelf: 'flex-end',
  },
  msgRowAssistant: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
  },
  bubble: {
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 21,
  },
  actionsWrap: {
    marginTop: 2,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  typingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 4,
  },
  errText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  composerWrap: {
    paddingHorizontal: spacing.md,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 12 : 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  contextText: {
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 220,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
});
