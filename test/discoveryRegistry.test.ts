import { discoveryFlows, getDiscoveryFlow } from '../src/features/discovery/registry';

describe('discovery registry', () => {
  it('contains unique flow, step and anchor identifiers with valid circular-coach-mark copy', () => {
    expect(new Set(discoveryFlows.map((flow) => flow.id)).size).toBe(discoveryFlows.length);
    for (const flow of discoveryFlows) {
      expect(flow.enabled).toBe(true);
      expect(flow.steps.length).toBeGreaterThan(0);
      expect(new Set(flow.steps.map((step) => step.id)).size).toBe(flow.steps.length);
      for (const step of flow.steps) {
        expect(step.anchorId).toMatch(/^[a-z]+\.[a-z-]+$/);
        expect(step.routeName.length).toBeGreaterThan(0);
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.body.length).toBeGreaterThan(0);
      }
    }
  });

  it('registers only the approved Recovery Star and Nutrition targets', () => {
    const flow = getDiscoveryFlow('home-health-intelligence');
    expect(flow?.steps.map((step) => step.anchorId)).toEqual(['home.recovery-star', 'tabs.nutrition']);
    expect(flow?.steps[0].completion).toEqual({ type: 'event', eventName: 'recovery-star-engaged' });
    expect(flow?.steps[1].completion).toEqual({ type: 'route-visible', routeName: 'Nutrition' });
  });
});
