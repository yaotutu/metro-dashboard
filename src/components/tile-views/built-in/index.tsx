import dynamic from 'next/dynamic';
import { MetroPhoto, MetroStat, WpProgress } from '@/components/metro';
import type { ViewRegistry } from '../contracts';
import ClockTile from './clock/ClockTile';
import AccountCard from './meters/AccountCard';
import NoteCard from './notes/NoteCard';

const TrendPanel = dynamic(() => import('./trends/TrendPanel'), {
  loading: () => <WpProgress label="正在加载趋势" />,
});

export const builtInViews = {
  clock: { className: 'clock-tile', render: (content, { span }) => <ClockTile spec={content} span={span} /> },
  meters: { className: 'account-tile', render: (content, { span, motionControl }) => <AccountCard spec={content} span={span} motionControl={motionControl} /> },
  value: {
    className: content => content.variant === 'iconic' && !content.flip ? 'stat-tile' : 'metric-tile',
    render: (content, { span, motionControl }) => <MetroStat span={span} variant={content.variant ?? 'headline'} controls={motionControl}
      stat={{ title: content.caption ?? content.label ?? '数值', primary: { value: content.value, unit: content.unit, label: content.label, icon: content.icon }, alternate: content.flip }} />,
  },
  chart: { className: 'trend-tile', wallpaper: false, render: (content, { span, motionControl }) => <TrendPanel spec={content} span={span} motionControl={motionControl} /> },
  photo: { className: 'photo-tile', wallpaper: false, render: (content, { span, motionControl }) => <MetroPhoto title={content.title} images={content.images} cover={content.cover} span={span} controls={motionControl} /> },
  text: { className: 'notice-tile', render: (content, { span }) => <NoteCard spec={content} span={span} /> },
} satisfies Omit<ViewRegistry, 'routing'>;
