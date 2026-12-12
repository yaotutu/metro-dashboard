import { Suspense } from 'react';
import { PluginsPage } from './PluginsPage';

type Props = { searchParams: Promise<{ add?: string | string[] }> };

async function Manager({ searchParams }: Props) {
  const { add } = await searchParams;
  const initialChoice = typeof add === 'string' ? add : undefined;
  return <PluginsPage key={initialChoice} initialChoice={initialChoice} />;
}

export default function Page({ searchParams }: Props) {
  return <Suspense fallback={<p role="status">正在打开磁贴管理…</p>}><Manager searchParams={searchParams} /></Suspense>;
}
