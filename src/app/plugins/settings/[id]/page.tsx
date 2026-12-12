import { Suspense } from 'react';
import { PluginsPage } from '../../PluginsPage';

type Props = { params: Promise<{ id: string }> };

async function Settings({ params }: Props) {
  const { id } = await params;
  return <PluginsPage key={id} settingsId={id} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<p role="status">正在打开磁贴设置…</p>}><Settings params={params} /></Suspense>;
}
