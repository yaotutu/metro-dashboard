'use client';

import { DashboardWall } from '@/components/dashboard/DashboardWall';
import { useManifests } from '@/components/dashboard/useManifests';
import { useSources } from '@/components/dashboard/useSources';

export default function Home() {
  const sources = useSources();
  const feed = useManifests(sources.sources, sources.refreshKey);
  return (
    <DashboardWall
      title={sources.title}
      tiles={feed.tiles}
      loading={sources.loading || feed.loading}
      failed={sources.failed || feed.failed}
    />
  );
}
