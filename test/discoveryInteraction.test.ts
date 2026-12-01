import React from 'react';
import { Pressable, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

const mockRegisterAnchor = jest.fn();
const mockEmit = jest.fn();

jest.mock('../src/features/discovery/DiscoveryProvider', () => ({
  useDiscovery: () => ({ registerAnchor: mockRegisterAnchor, emit: mockEmit, replay: jest.fn() })
}));

import { DiscoveryAnchor } from '../src/features/discovery/DiscoveryAnchor';

describe('discovery target interaction', () => {
  beforeEach(() => {
    mockRegisterAnchor.mockClear();
    mockEmit.mockClear();
  });

  it('observes the target gesture while executing the original handler exactly once', () => {
    const originalHandler = jest.fn();
    const view = render(
      React.createElement(
        DiscoveryAnchor,
        { anchorId: 'tabs.nutrition', testID: 'nutrition-anchor' },
        React.createElement(
          Pressable,
          { testID: 'nutrition-target', onPress: originalHandler },
          React.createElement(Text, null, 'Nutrition')
        )
      )
    );
    fireEvent(view.getByTestId('nutrition-anchor'), 'touchEndCapture');
    fireEvent.press(view.getByTestId('nutrition-target'));
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockEmit).toHaveBeenCalledWith({ name: 'target-press', anchorId: 'tabs.nutrition' });
    expect(originalHandler).toHaveBeenCalledTimes(1);
  });

  it('registers and unregisters the real measurement anchor', () => {
    const view = render(
      React.createElement(
        DiscoveryAnchor,
        { anchorId: 'home.recovery-star' },
        React.createElement(Text, null, 'Recovery Star')
      )
    );
    expect(mockRegisterAnchor).toHaveBeenCalledWith('home.recovery-star', expect.objectContaining({ measure: expect.any(Function) }));
    view.unmount();
    expect(mockRegisterAnchor).toHaveBeenLastCalledWith('home.recovery-star', null);
  });
});
