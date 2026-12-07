import type { ViewRegistry } from '../contracts';
import RoutingPanel from './magpie-routing/RoutingPanel';

// Only bundled, typed views may draw custom content. Feed data never supplies code.
export const customViews = {
  routing: { className: 'routing-tile', wallpaper: false, render: content => <RoutingPanel spec={content} /> },
} satisfies Pick<ViewRegistry, 'routing'>;
