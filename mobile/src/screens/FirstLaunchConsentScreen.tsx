import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppTheme, withAlpha } from '../Theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { AppConfig } from '../constants/Config';
import { MortarboardLogo } from '../components/MortarboardLogo';
import { LifetimePingService } from '../services/LifetimePingService';

interface FirstLaunchConsentScreenProps {
  onAccepted: () => void | Promise<void>;
}

export default function FirstLaunchConsentScreen({ onAccepted }: FirstLaunchConsentScreenProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const serverBaseUrl = LifetimePingService.getServerBaseUrl();
  const serverSourceUrl = `${AppConfig.REPO_WEB_URL}/tree/main/server`;

  const handleToggleCheck = () => {
    if (submitting) return;
    Haptics.selectionAsync().catch(() => { });
    setChecked((prev) => !prev);
  };

  const handleAccept = async () => {
    if (!checked || submitting) return;
    setSubmitting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
    try {
      await onAccepted();
    } finally {
      setSubmitting(false);
    }
  };

  const openExternalUrl = (url: string) => {
    Linking.openURL(url).catch(() => { });
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(24, insets.top + 16),
            paddingBottom: Math.max(28, insets.bottom + 20),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Brand Mark */}
        <View style={styles.header}>
          <View style={styles.logoBadge}>
            <MortarboardLogo size={60} color={theme.colors.primary} />
          </View>
          <View style={styles.eyebrowPill}>
            <Ionicons name="mail-outline" size={13} color={theme.colors.lavender} />
            <Text style={styles.eyebrowText}>BEFORE YOU BEGIN</Text>
          </View>
          <Text style={styles.title}>A Quick, Honest Note</Text>
          <Text style={styles.subtitle}>
            Welcome to Project S: built by IISERB students, for IISERB students.
          </Text>
        </View>

        {/* Handcrafted Message Card */}
        <View style={styles.messageCard}>
          <Text style={styles.paragraph}>
            Project S or Project Shiksha runs directly between your phone and the institute portals — there is no
            tracking backend, no analytics SDK, and no account database watching what you do.
          </Text>
          <Text style={styles.paragraph}>
            Because I still want to know whether this project is actually reaching students,
            tapping <Text style={styles.emphasis}>&ldquo;OK, I understand&rdquo;</Text> sends{' '}
            <Text style={styles.emphasis}>one single anonymized lifetime ping</Text> to the
            counter server (link can be found below).
          </Text>

          {/* Compact Promise Bullets */}
          <View style={styles.bulletsContainer}>
            <View style={styles.bulletRow}>
              <View style={styles.bulletIconWrap}>
                <Ionicons name="finger-print-outline" size={16} color={theme.colors.primary} />
              </View>
              <Text style={styles.bulletText}>
                <Text style={styles.emphasis}>True once-in-a-lifetime count:</Text> The app sends only a
                one-way SHA-256 hash of your device&apos;s app-scoped ID so Clear Data, reinstalls,
                and app updates are ignored and never counted twice.
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.bulletIconWrap}>
                <Ionicons name="phone-portrait-outline" size={16} color={theme.colors.mint} />
              </View>
              <Text style={styles.bulletText}>
                <Text style={styles.emphasis}>100% private local storage:</Text> Your LDAP login,
                attendance, grades, courses, and schedules stay privately on your phone and are
                never sent to the server.
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.bulletIconWrap}>
                <Ionicons name="code-slash-outline" size={16} color={theme.colors.pink} />
              </View>
              <Text style={styles.bulletText}>
                <Text style={styles.emphasis}>Prefer zero pings at all?</Text> If you are
                uncomfortable sharing even this anonymized ping, you can inspect the code and
                compile your own APK from the{' '}
                <Text
                  style={styles.inlineLink}
                  onPress={() => openExternalUrl(AppConfig.REPO_WEB_URL)}
                >
                  open-source repository
                </Text>
                .
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.bulletIconWrap}>
                <Ionicons name="layers-outline" size={16} color={theme.colors.lavender} />
              </View>
              <Text style={styles.bulletText}>
                <Text style={styles.emphasis}>Everything built in:</Text> Offline dashboard with
                CPI/SPI trends &amp; digital Student ID card, 75% skip/recovery attendance
                calculator with date logs, course syllabi, quiz/exam marks &amp; 1-tap SRS,
                personal weekly timetable, offline grade reports &amp; DOAA schedules, built-in
                Shiksha portal with auto-login, biometric lock, and 1-tap in-app updates.
              </Text>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.bulletIconWrap}>
                <Ionicons name="heart" size={16} color={theme.colors.heart} />
              </View>
              <Text style={styles.bulletText}>
                <Text style={styles.emphasis}>How to take it further:</Text>{' '}
                I started Project S to solve my own frustrations with the shiskha web portal and wanted to share it with everyone, it has now evolved to a stage where students here can
                help build a thriving open-source ecosystem on campus. Lets go crazy and build something truly worthwhile. Every
                contribution is welcome, even something as simple as a documentation update on{' '}
                <Text
                  style={styles.inlineLink}
                  onPress={() => openExternalUrl(AppConfig.REPO_WEB_URL)}
                >
                  GitHub
                </Text>
                —and if you don&apos;t code, you can still make the app better by sharing feedback
                or reporting issues on the{' '}
                <Text
                  style={styles.inlineLink}
                  onPress={() => openExternalUrl(AppConfig.COMMUNITY_WHATSAPP_URL)}
                >
                  WhatsApp group
                </Text>
                . If you also use Shiksha on a laptop, check out the companion{' '}
                <Text
                  style={styles.inlineLink}
                  onPress={() => openExternalUrl(AppConfig.EXTENSION_REPO_URL)}
                >
                  laptop browser extension
                </Text>
                .
              </Text>
            </View>
          </View>

          {/* Server Inspection Links */}
          <View style={styles.inspectBox}>
            <View style={styles.inspectTextCol}>
              <Text style={styles.inspectTitle}>Verify how the ping is handled</Text>
              <Text style={styles.inspectDesc}>
                {serverBaseUrl
                  ? 'Visit the live ping server endpoint or read the server code yourself.'
                  : 'Inspect the open-source ping server implementation in the repository.'}
              </Text>
            </View>
            <View style={styles.inspectActions}>
              {serverBaseUrl && (
                <TouchableOpacity
                  style={styles.inspectChip}
                  onPress={() => openExternalUrl(serverBaseUrl)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="globe-outline" size={14} color={theme.colors.lavender} />
                  <Text style={styles.inspectChipText}>Visit Server</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.inspectChip}
                onPress={() => openExternalUrl(serverSourceUrl)}
                activeOpacity={0.75}
              >
                <Ionicons name="logo-github" size={14} color={theme.colors.lavender} />
                <Text style={styles.inspectChipText}>Server Code</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Mandatory Explicit Consent Checkbox */}
        <TouchableOpacity
          style={[styles.checkboxCard, checked && styles.checkboxCardChecked]}
          onPress={handleToggleCheck}
          activeOpacity={0.8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
        >
          <View style={[styles.checkboxBox, checked && styles.checkboxBoxChecked]}>
            {checked && <Ionicons name="checkmark" size={16} color={theme.colors.onPrimary} />}
          </View>
          <Text style={styles.checkboxText}>
            I understand that tapping &ldquo;OK, I understand&rdquo; sends one anonymized ping solely
            to count unique lifetime users, and that{' '}
            <Text style={styles.emphasis}>
              no further data will ever be sent to the server
            </Text>{' '}
            — all my portal data remains privately held on my device&apos;s local storage.
          </Text>
        </TouchableOpacity>

        {/* Continue Button (Gated by Checkbox) */}
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            (!checked || submitting) && styles.confirmBtnDisabled,
          ]}
          onPress={handleAccept}
          disabled={!checked || submitting}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ disabled: !checked || submitting }}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={theme.colors.onPrimary} />
          ) : (
            <>
              <Text
                style={[
                  styles.confirmBtnText,
                  !checked && styles.confirmBtnTextDisabled,
                ]}
              >
                OK, I understand
              </Text>
              <Ionicons
                name="arrow-forward"
                size={18}
                color={checked ? theme.colors.onPrimary : theme.colors.textSecondary}
                style={{ marginLeft: 8 }}
              />
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          This message is shown once and will never appear again after you continue.
        </Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (Theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Theme.spacing.padding,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: Theme.radii.avatar,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  eyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: withAlpha(Theme.colors.primary, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.3),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.pill,
    marginBottom: 10,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Theme.colors.lavender,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: Theme.colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  messageCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 20,
    marginBottom: 16,
  },
  paragraph: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    lineHeight: 21,
    marginBottom: 12,
  },
  emphasis: {
    color: Theme.colors.textPrimary,
    fontWeight: '600',
  },
  bulletsContainer: {
    gap: 12,
    marginTop: 4,
    marginBottom: 16,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletIconWrap: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.xl,
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.05),
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    color: Theme.colors.textSecondary,
    lineHeight: 19,
  },
  inlineLink: {
    color: Theme.colors.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  inspectBox: {
    backgroundColor: withAlpha(Theme.colors.textPrimary, 0.03),
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 12,
    gap: 10,
  },
  inspectTextCol: {
    gap: 2,
  },
  inspectTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  inspectDesc: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    lineHeight: 17,
  },
  inspectActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  inspectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.pill,
    backgroundColor: withAlpha(Theme.colors.primary, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.28),
  },
  inspectChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.lavender,
  },
  checkboxCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radii.widget,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    marginBottom: 16,
  },
  checkboxCardChecked: {
    borderColor: withAlpha(Theme.colors.primary, 0.55),
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: Theme.radii.sm,
    borderWidth: 1.5,
    borderColor: Theme.colors.textSecondary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
    backgroundColor: 'transparent',
  },
  checkboxBoxChecked: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  checkboxText: {
    flex: 1,
    fontSize: 13,
    color: Theme.colors.textSecondary,
    lineHeight: 19,
  },
  confirmBtn: {
    flexDirection: 'row',
    backgroundColor: Theme.colors.primary,
    height: 52,
    borderRadius: Theme.radii.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnDisabled: {
    backgroundColor: Theme.colors.surface,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  confirmBtnText: {
    color: Theme.colors.onPrimary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  confirmBtnTextDisabled: {
    color: Theme.colors.textSecondary,
  },
  footerNote: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 12,
    opacity: 0.8,
  },
});
