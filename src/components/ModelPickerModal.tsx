import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ModelOption, ProviderId } from '../types';
import { CURATED_MODELS, PROVIDER_META } from '../constants/presets';
import { radius, spacing, useTheme } from '../theme/theme';
import { Badge, Button, InputField } from './ui';

export function ModelPickerModal({
  visible,
  provider,
  selectedModel,
  liveModels,
  loading,
  error,
  onRefresh,
  onSelect,
  onClose,
}: {
  visible: boolean;
  provider: ProviderId;
  selectedModel: string;
  liveModels: ModelOption[];
  loading: boolean;
  error?: string | null;
  onRefresh: () => void;
  onSelect: (modelId: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [manualId, setManualId] = useState('');

  const allModels = useMemo(() => {
    const presets = CURATED_MODELS[provider] ?? [];
    const seen = new Set<string>();
    const combined: ModelOption[] = [];
    for (const m of [...presets, ...liveModels]) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      combined.push(m);
    }
    const q = query.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter(
      (m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q),
    );
  }, [provider, liveModels, query]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            {PROVIDER_META[provider].shortLabel} Models
          </Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close-circle" size={26} color={theme.textTertiary} />
          </Pressable>
        </View>

        <View style={styles.controls}>
          <InputField
            placeholder="Search models..."
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.refreshRow}>
            <Text style={[styles.countText, { color: theme.textSecondary }]}>
              {loading
                ? 'Fetching live models…'
                : `${allModels.length} model${allModels.length === 1 ? '' : 's'} shown`}
            </Text>
            <Button
              title="Refresh live"
              small
              variant="soft"
              icon="refresh"
              loading={loading}
              onPress={onRefresh}
            />
          </View>
          {error ? (
            <Text style={[styles.errorText, { color: theme.warning }]}>{error}</Text>
          ) : null}

          <View style={styles.manualRow}>
            <InputField
              placeholder="Or type any model ID..."
              value={manualId}
              onChangeText={setManualId}
              autoCapitalize="none"
              autoCorrect={false}
              containerStyle={{ flex: 1 }}
            />
            <Button
              title="Use"
              small
              disabled={!manualId.trim()}
              onPress={() => {
                onSelect(manualId.trim());
                setManualId('');
                onClose();
              }}
              style={{ alignSelf: 'center', minWidth: 62 }}
            />
          </View>
        </View>

        {loading && liveModels.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={theme.accent} />
        ) : null}

        <FlatList
          data={allModels}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const active = item.id === selectedModel;
            return (
              <Pressable
                onPress={() => {
                  onSelect(item.id);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.item,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.surface,
                    borderColor: active ? theme.accent : theme.borderSubtle,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.itemLabel, { color: theme.text }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={[styles.itemId, { color: theme.textSecondary }]} numberOfLines={1}>
                    {item.id}
                  </Text>
                  <View style={styles.itemBadges}>
                    {item.isFree ? <Badge label="Free" tone="success" /> : null}
                    {item.isPreset ? <Badge label="Recommended" tone="accent" /> : null}
                  </View>
                </View>
                {active ? (
                  <Ionicons name="checkmark-circle" size={22} color={theme.accent} />
                ) : null}
              </Pressable>
            );
          }}
        />
      </View>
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
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  controls: {
    padding: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  refreshRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countText: {
    fontSize: 12,
    fontWeight: '500',
  },
  errorText: {
    fontSize: 12,
    lineHeight: 17,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 40,
    gap: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  itemLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemId: {
    fontSize: 12,
    marginTop: 2,
  },
  itemBadges: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
});
