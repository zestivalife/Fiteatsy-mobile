import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CircularCoachMarkOverlay } from '../src/features/discovery/CircularCoachMarkOverlay';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 }
};

describe('circular discovery overlay', () => {
  it('renders circular guidance copy and an accessible skip action in reduced-motion mode', () => {
    const onSkip = jest.fn();
    const view = render(
      React.createElement(
        SafeAreaProvider,
        { initialMetrics: metrics },
        React.createElement(CircularCoachMarkOverlay, {
          visible: true,
          target: { x: 32, y: 350, width: 326, height: 300 },
          step: {
            id: 'recovery-star', anchorId: 'home.recovery-star', routeName: 'Journey',
            title: 'How are you doing today?',
            body: 'Explore your Recovery Star to understand what may be affecting your recovery.',
            completion: { type: 'target-press' }
          },
          themeMode: 'dark',
          reduceMotion: true,
          onSkip
        })
      )
    );
    expect(view.getByText('How are you doing today?')).toBeTruthy();
    expect(view.getByText('Explore your Recovery Star to understand what may be affecting your recovery.')).toBeTruthy();
    fireEvent.press(view.getByRole('button', { name: 'Skip feature guidance for today' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
