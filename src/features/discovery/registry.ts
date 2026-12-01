import type { DiscoveryFlow } from './types';

// Only targets verified in the current frozen application are registered.
// A flow is not activated until its anchors are integrated on the real controls.
export const discoveryFlows: readonly DiscoveryFlow[] = [
  {
    id: 'home-health-intelligence',
    version: 1,
    priority: 100,
    enabled: true,
    steps: [
      {
        id: 'recovery-star',
        anchorId: 'home.recovery-star',
        routeName: 'Journey',
        title: 'How are you doing today?',
        body: 'Explore your Recovery Star to understand what may be affecting your recovery.',
        completion: { type: 'event', eventName: 'recovery-star-engaged' }
      },
      {
        id: 'nutrition-tab',
        anchorId: 'tabs.nutrition',
        routeName: 'Journey',
        title: 'Keep track of your food',
        body: 'Tap Nutrition to see what you eat and track your meals.',
        completion: { type: 'route-visible', routeName: 'Nutrition' }
      }
    ]
  }
] as const;

export const getDiscoveryFlow = (flowId: string) => discoveryFlows.find((flow) => flow.id === flowId) ?? null;
