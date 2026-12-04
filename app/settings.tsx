import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import VersionText from '@/components/VersionText';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUnlocked } from '@/contexts/UnlockedContext';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';
import { CATEGORIES, hasAnyTranche, hasPaidContent } from '@/constants/questions';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { purchases } from '@/lib/purchases';
import { restoreResultMessage } from '@/lib/settings-restore';
import { reportError } from '@/lib/errorTracking';
import { isKidsPath } from '@/lib/kidsPaths';
import { ParentalGate } from '@/components/ParentalGate';


export default function SettingsScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { isDark, toggleTheme } = useTheme();
  const {
    openTranches,
    reset: resetUnlocked,
    ownerAccess,
    revokeOwnerAccess,
    purchasesAvailable,
    applyEntitlements,
  } = useUnlocked();

  // Gate restore purchases behind ParentalGate when Settings is opened from a kids route.
  // The `from` param is set by HeaderActions in _layout.tsx.
  const kidsEntry = !!from && isKidsPath(from);
  const [gatePassed, setGatePassed] = useState(!kidsEntry);
  const [showGate, setShowGate] = useState(false);

  const [restoring, setRestoring] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);

  const handleRestorePurchases = async () => {
    if (restoring) return;
    if (kidsEntry && !gatePassed) {
      setShowGate(true);
      return;
    }
    setRestoreMsg(null);
    if (!purchasesAvailable) {
      setRestoreMsg('Purchases are not available right now.');
      return;
    }
    setRestoring(true);
    try {
      const active = await purchases.restore();
      applyEntitlements(active);
      setRestoreMsg(restoreResultMessage(active));
    } catch (e) {
      reportError(e, 'manual');
      setRestoreMsg('Could not restore purchases. Check your connection and try again.');
    } finally {
      setRestoring(false);
    }
  };
  const { reset: resetAnswered } = useAnsweredQuestions();
  const { styles, colors } = useThemedStyles(makeStyles);

  // Owner access is redeemed on the paywall ("Have a code?" on the
  // unlock screen). Settings only shows status and lets the owner revoke it.
  const handleRevokeOwnerAccess = () => {
    revokeOwnerAccess();
    track('owner_access_revoked');
  };

  // Categories with paid questions that this device has unlocked (at least one tranche owned).
  const unlockedPacks = CATEGORIES.filter(
    (cat) => hasPaidContent(cat) && hasAnyTranche(openTranches(cat))
  );

  const handleResetProgress = () => {
    const doReset = () => {
      resetAnswered();
      resetUnlocked();
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (
        window.confirm(
          'Reset all progress? This will clear your answered questions and unlocked packs.'
        )
      ) {
        doReset();
      }
    } else {
      Alert.alert(
        'Reset Progress',
        'This will clear your answered questions and unlocked packs.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reset', style: 'destructive', onPress: doReset },
        ]
      );
    }
  };

  return (
    <View style={styles.screenRoot}>
    {showGate && (
      <View style={StyleSheet.absoluteFill}>
        <ParentalGate
          onPass={() => { setGatePassed(true); setShowGate(false); }}
          onCancel={() => setShowGate(false)}
        />
      </View>
    )}
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* App Experience */}
      <Text style={styles.sectionHeader}>APP EXPERIENCE</Text>
      <View style={styles.section}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Dark Mode</Text>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: colors.border, true: colors.magenta }}
            thumbColor={colors.textOnColor}
          />
        </View>
      </View>

      {/* Progress */}
      <Text style={styles.sectionHeader}>PROGRESS</Text>
      <View style={styles.section}>
        <Pressable
          onPress={handleResetProgress}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={[styles.rowLabel, { color: colors.secondary }]}>
            Reset Progress
          </Text>
          <Text style={styles.rowChevron}>›</Text>
        </Pressable>
      </View>

      {/* Owner access — status + revoke only; redeemed via "Have a code?" on the paywall */}
      {ownerAccess && (
        <>
          <Text style={styles.sectionHeader}>OWNER ACCESS</Text>
          <View style={styles.section}>
            <View style={styles.ownerBlock}>
              <View style={styles.ownerBanner}>
                <Text style={styles.ownerBannerIcon}>🔑</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ownerBannerTitle}>Owner access active</Text>
                  <Text style={styles.ownerBannerBody}>
                    Every category is unlocked on this device. Analytics events
                    from this device are tagged so they stay out of paywall metrics.
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={handleRevokeOwnerAccess}
                style={({ pressed }) => [styles.ownerSecondaryBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
              >
                <Text style={styles.ownerSecondaryBtnText}>Revoke owner access</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}

      {/* Unlocked Packs */}
      <Text style={styles.sectionHeader}>UNLOCKED PACKS</Text>
      <View style={styles.section}>
        {unlockedPacks.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.emptyText}>No packs unlocked yet</Text>
          </View>
        ) : (
          unlockedPacks.map((cat, index) => (
            <React.Fragment key={cat.id}>
              {index > 0 && <View style={styles.divider} />}
              <View style={styles.row}>
                <Text style={styles.rowIcon}>{cat.emoji}</Text>
                <Text style={styles.rowLabel}>{cat.label}</Text>
                <View
                  style={[
                    styles.badge,
                    { borderColor: cat.color, backgroundColor: `${cat.color}20` },
                  ]}
                >
                  <Text style={[styles.badgeText, { color: cat.color }]}>
                    UNLOCKED
                  </Text>
                </View>
              </View>
            </React.Fragment>
          ))
        )}
      </View>

      {/* Purchases */}
      <Text style={styles.sectionHeader}>PURCHASES</Text>
      <View style={styles.section}>
        <Pressable
          onPress={handleRestorePurchases}
          disabled={restoring}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          accessibilityRole="button"
          accessibilityLabel="Restore purchases"
        >
          <Text style={styles.rowLabel}>Restore purchases</Text>
          {restoring ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : (
            <Text style={styles.rowChevron}>›</Text>
          )}
        </Pressable>
        {restoreMsg !== null && (
          <View style={styles.restoreMsgRow}>
            <Text style={styles.restoreMsgText}>{restoreMsg}</Text>
          </View>
        )}
      </View>

      {/* Legal */}
      <Text style={styles.sectionHeader}>LEGAL</Text>
      <View style={styles.section}>
        <Pressable
          onPress={() => router.push('/privacy')}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.rowLabel}>Privacy Policy</Text>
          <Text style={styles.rowChevron}>›</Text>
        </Pressable>
        <View style={styles.divider} />
        <Pressable
          onPress={() => router.push('/terms')}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.rowLabel}>Terms of Service</Text>
          <Text style={styles.rowChevron}>›</Text>
        </Pressable>
        <View style={styles.divider} />
        <Pressable
          onPress={() => router.push('/support')}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.rowLabel}>Support</Text>
          <Text style={styles.rowChevron}>›</Text>
        </Pressable>
      </View>

      <VersionText style={styles.version} />
    </ScrollView>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screenRoot: {
      flex: 1,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.xxl,
    },
    sectionHeader: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 2,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.lg,
      paddingBottom: SPACING.xs,
    },
    section: {
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.md,
      gap: SPACING.sm,
      ...Platform.select({
        web: { cursor: 'auto' },
      }),
    },
    rowPressed: {
      opacity: 0.6,
    },
    rowLabel: {
      flex: 1,
      color: colors.text,
      fontSize: FONTS.sizes.md,
    },
    rowIcon: {
      fontSize: 20,
      width: 28,
    },
    rowChevron: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.xl,
    },
    divider: {
      height: 1,
      backgroundColor: colors.border,
      marginLeft: SPACING.lg,
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.sm,
      fontStyle: 'italic',
    },
    badge: {
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
    },
    badgeText: {
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    ownerBlock: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    ownerBanner: {
      flexDirection: 'row',
      gap: SPACING.sm,
      alignItems: 'flex-start',
      backgroundColor: colors.premiumBg,
      borderColor: colors.premium,
      borderWidth: 1,
      borderRadius: RADIUS.md,
      padding: SPACING.sm,
    },
    ownerBannerIcon: {
      fontSize: 20,
    },
    ownerBannerTitle: {
      color: colors.premium,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
    },
    ownerBannerBody: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      marginTop: 2,
    },
    ownerSecondaryBtn: {
      alignItems: 'center',
      paddingVertical: SPACING.xs,
      ...Platform.select({ web: { cursor: 'pointer' } }),
    },
    ownerSecondaryBtnText: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.sm,
    },
    restoreMsgRow: {
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.md,
    },
    restoreMsgText: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.sm,
      fontStyle: 'italic',
    },
    version: {
      textAlign: 'center',
      color: colors.textMuted,
      fontSize: FONTS.sizes.xs,
      letterSpacing: 1.5,
      paddingVertical: SPACING.xl,
    },
  });
}
