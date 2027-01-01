import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'LucaList',
  slug: 'syncore',
  version: '0.4.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'syncore',
  userInterfaceStyle: 'automatic',
  platforms: ['ios', 'android'],
  ios: {
    supportsTablet: false,
  },
  android: {
    package: 'com.nickhos.syncore',
    versionCode: 5,
    // Lets reminders fire on the minute on Android 12+; without the grant they fall back to approximate times.
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#6E533F',
    },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFF9F0',
        image: './assets/splash-icon.png',
        imageWidth: 200,
      },
    ],
    [
      'expo-notifications',
      { icon: './assets/notification-icon.png', color: '#A85A24', enableRemoteNotifications: false },
    ],
    [
      'expo-audio',
      {
        microphonePermission: 'LucaList uses the microphone to record audio in your notes.',
        enableBackgroundPlayback: false,
      },
    ],
    [
      'expo-image-picker',
      { photosPermission: 'LucaList adds the pictures you pick to your notes.', cameraPermission: false },
    ],
    [
      'react-native-android-widget',
      {
        widgets: [
          {
            name: 'Tasks',
            label: 'LucaList tasks',
            description: "Today's tasks and what is due next",
            // The smallest size it can shrink to. It starts at 4x2 cells on Android 12 and later.
            minWidth: '110dp',
            minHeight: '40dp',
            targetCellWidth: 4,
            targetCellHeight: 2,
            resizeMode: 'horizontal|vertical',
            previewImage: './assets/widget-preview.png',
            // The shortest Android allows. Moves tasks to "Today" when the day changes.
            updatePeriodMillis: 1800000,
          },
        ],
      },
    ],
  ],
  extra: {
    ...config.extra,
    eas: {
      projectId: '50c09d12-35c3-4849-88a2-abc2f8de0216',
    },
  },
  experiments: {
    typedRoutes: true,
  },
});
