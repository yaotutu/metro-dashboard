'use client';

import { DashboardWall } from '@/components/dashboard/DashboardWall';
import { useWidgetFeeds } from '@/components/dashboard/useWidgetFeeds';
import { dashboardSources } from '@/lib/dashboard/sources';

export default function Home() {
  const feed = useWidgetFeeds(dashboardSources);
  return <DashboardWall title="大模型额度仪表盘" {...feed} />;
}
