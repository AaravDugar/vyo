import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { ProviderId } from '../types';

const KEY_PREFIX = 'vyo_api_key_';

// Web fallback strictly for previewing UI in browsers (not used on iOS)
const webMemoryKeys: Record<string, string> = {};

function keyName(provider: ProviderId): string {
  return `${KEY_PREFIX}${provider}`;
}

export async function getApiKey(provider: ProviderId): Promise<string> {
  if (Platform.OS === 'web') {
    return webMemoryKeys[provider] ?? '';
  }
  try {
    return (await SecureStore.getItemAsync(keyName(provider))) ?? '';
  } catch {
    return '';
  }
}

export async function setApiKey(provider: ProviderId, value: string): Promise<void> {
  const trimmed = value.trim();
  if (Platform.OS === 'web') {
    webMemoryKeys[provider] = trimmed;
    return;
  }
  if (!trimmed) {
    await SecureStore.deleteItemAsync(keyName(provider)).catch(() => {});
    return;
  }
  await SecureStore.setItemAsync(keyName(provider), trimmed, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getAllKeyPresence(): Promise<Record<ProviderId, boolean>> {
  const [openrouter, nvidia, custom] = await Promise.all([
    getApiKey('openrouter'),
    getApiKey('nvidia'),
    getApiKey('custom'),
  ]);
  return {
    openrouter: openrouter.length > 0,
    nvidia: nvidia.length > 0,
    custom: custom.length > 0,
  };
}

export async function getAllApiKeys(): Promise<Record<ProviderId, string>> {
  const [openrouter, nvidia, custom] = await Promise.all([
    getApiKey('openrouter'),
    getApiKey('nvidia'),
    getApiKey('custom'),
  ]);
  return { openrouter, nvidia, custom };
}
