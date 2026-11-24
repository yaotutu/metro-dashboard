import type { Metadata } from 'next';
import { NotificationPreview } from '@/components/dashboard/NotificationPreview';

export const metadata: Metadata = { title: '看板通知演示' };

export default function AlertsPreviewPage() {
  return <NotificationPreview />;
}
