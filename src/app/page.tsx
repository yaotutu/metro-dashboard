'use client';

import { useMemo } from 'react';
import { applyLayout } from '@/components/metro/layout';
import { DashboardWall } from '@/components/dashboard/DashboardWall';
import { useManifests } from '@/components/dashboard/useManifests';
import { useSources } from '@/components/dashboard/useSources';

export default function Home() {
  const sources = useSources();
  const feed = useManifests(sources.sources, sources.refreshKey);
  const tiles = useMemo(() => applyLayout(feed.tiles, sources.layout), [feed.tiles, sources.layout]);
  return (
    <DashboardWall
      title={sources.title}
      tiles={tiles}
      packing="ordered"
      loading={sources.loading || feed.loading}
      failed={sources.failed || feed.failed}
    />
  );
}
