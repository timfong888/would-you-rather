import { useEffect } from 'react';
import { Stack, useRouter, usePathname, ErrorBoundary as ExpoErrorBoundary } from 'expo-router';
import { SEO_PAGES } from '@/constants/seoPages';
import { StatusBar } from 'expo-status-bar';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { UnlockedProvider } from '@/contexts/UnlockedContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { AnalyticsProvider } from '@/contexts/AnalyticsContext';
import ThemeToggle from '@/components/ThemeToggle';
import BrandMark from '@/components/BrandMark';
import { flushPendingVotes } from '@/lib/votes';
import { track, syncKidsMode, setRouterPath } from '@/lib/analytics';
import { installErrorTracking, reportError } from '@/lib/errorTracking';

/** On web, `headerLeft` replaces the back button regardless of `headerBackVisible`.
 *  This component re-inserts a back chevron on web when the stack has a previous screen. */
function HeaderLeft({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: string }) {
  const router = useRouter();
  if (Platform.OS === 'web' && canGoBack) {
    return (
      <View style={styles.headerLeft}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.6 }]}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Text style={[styles.backIcon, { color: tintColor ?? '#007AFF' }]}>‹</Text>
        </Pressable>
        <BrandMark size={28} />
      </View>
    );
  }
  return <BrandMark size={28} />;
}

function HeaderActions() {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <View style={styles.headerActions}>
      <ThemeToggle />
      <Pressable
        onPress={() => router.push(`/settings?from=${encodeURIComponent(pathname)}`)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={({ pressed }) => [styles.settingsBtn, pressed && { opacity: 0.6 }]}
        accessibilityLabel="Settings"
        accessibilityRole="button"
      >
        <Text style={styles.settingsIcon}>⚙️</Text>
      </Pressable>
    </View>
  );
}

/** Render errors: report them, then show expo-router's default error screen. */
export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { reportError(props.error, 'render'); }, [props.error]);
  return <ExpoErrorBoundary {...props} />;
}

function AppLayout() {
  const { colors, isDark } = useTheme();
  // Retry any vote that could not be sent last time (issue #65).
  useEffect(() => { flushPendingVotes(); installErrorTracking(); }, []);
  // page_view on every route change, path only (no query string), so SEO
  // landing pages are measurable (#52).
  const pathname = usePathname();
  // The router's path is the source of truth for the kids gate: set it while rendering, before any
  // screen's effects run, so nothing is sent for a kids route that is still resolving (window.location
  // lags in-app navigation).
  setRouterPath(pathname);
  useEffect(() => {
    syncKidsMode(pathname);
    track('page_view', { path: pathname });
  }, [pathname]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.surface,
          },
          headerTintColor: colors.text,
          headerTitleStyle: {
            fontWeight: '700',
            color: colors.text,
          },
          headerShadowVisible: false,
          headerBackVisible: true,
          headerLeft: (props) => <HeaderLeft {...props} />,
          headerRight: () => <HeaderActions />,
          contentStyle: {
            backgroundColor: colors.background,
          },
          animation: Platform.OS === 'web' ? 'none' : 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        {/* SEO landing pages carry their own hero and <h1>; the default header would add a second <h1> with the raw slug. */}
        {SEO_PAGES.map((p) => (
          <Stack.Screen key={p.slug} name={p.slug} options={{ headerShown: false }} />
        ))}
        <Stack.Screen
          name="game/[id]"
          options={{
            title: 'Would You Rather?',
            headerBackTitle: 'Back',
          }}
        />
        <Stack.Screen
          name="results/[id]"
          options={{
            title: 'Results',
            headerBackTitle: 'Back',
          }}
        />
        <Stack.Screen
          name="complete/[id]"
          options={{
            title: 'Complete',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="unlock/[id]"
          options={{
            title: 'Unlock',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="categories/index"
          options={{
            title: 'Categories',
            headerBackTitle: 'Home',
          }}
        />
        <Stack.Screen
          name="kids/index"
          options={{
            title: 'With kids',
            headerBackTitle: 'Home',
          }}
        />
        <Stack.Screen
          name="categories/[id]"
          options={{
            title: 'Category',
            headerBackTitle: 'Categories',
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            title: 'Settings',
            headerBackTitle: 'Back',
            headerRight: () => <ThemeToggle />,
          }}
        />
        <Stack.Screen
          name="privacy"
          options={{
            title: 'Privacy Policy',
            headerBackTitle: 'Settings',
          }}
        />
        <Stack.Screen
          name="support"
          options={{
            title: 'Support',
            headerBackTitle: 'Settings',
          }}
        />
        <Stack.Screen
          name="terms"
          options={{
            title: 'Terms of Service',
            headerBackTitle: 'Settings',
          }}
        />
        <Stack.Screen
          name="feed/index"
          options={{
            title: 'Discover',
            headerBackTitle: 'Home',
          }}
        />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AnalyticsProvider>
        <UnlockedProvider>
          <AppLayout />
        </UnlockedProvider>
      </AnalyticsProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  settingsBtn: {
    padding: 4,
    ...Platform.select({
      web: { cursor: 'pointer' as const },
    }),
  },
  settingsIcon: {
    fontSize: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backBtn: {
    padding: 4,
    ...Platform.select({ web: { cursor: 'pointer' as const } }),
  },
  backIcon: {
    fontSize: 24,
    fontWeight: '300',
    lineHeight: 28,
  },
});
