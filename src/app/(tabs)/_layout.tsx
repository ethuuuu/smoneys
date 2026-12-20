import { NativeTabs } from 'expo-router/native-tabs';

import { Font } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function TabsLayout() {
  const t = useTheme();

  return (
    <NativeTabs
      backgroundColor={t.surface}
      indicatorColor={t.sunken}
      rippleColor={t.sunken}
      labelVisibilityMode="labeled"
      iconColor={{ default: t.muted, selected: t.ink }}
      labelStyle={{ default: { color: t.muted, fontFamily: Font.medium }, selected: { color: t.ink, fontFamily: Font.semibold } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Month</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar.doc.horizontal" md="donut_large" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet" md="receipt_long" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="review">
        <NativeTabs.Trigger.Label>Check</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checklist" md="fact_check" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
