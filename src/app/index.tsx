import React from 'react';
import { Redirect } from 'expo-router';
import { useApp } from '../context/AppContext';

export default function IndexScreen() {
  const { settings } = useApp();
  if (!settings.onboardingComplete) {
    return <Redirect href="/onboarding" />;
  }
  return <Redirect href="/(tabs)" />;
}
