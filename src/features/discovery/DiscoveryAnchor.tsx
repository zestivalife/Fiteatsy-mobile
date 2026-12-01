import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { View, type ViewProps } from 'react-native';
import { useDiscovery } from './DiscoveryProvider';

export type DiscoveryAnchorHandle = {
  measure: () => Promise<{ x: number; y: number; width: number; height: number }>;
};

type Props = ViewProps & {
  anchorId: string;
  onTargetPress?: (anchorId: string) => void;
};

export const DiscoveryAnchor = forwardRef<DiscoveryAnchorHandle, Props>(
  ({ anchorId, onTargetPress, children, ...viewProps }, forwardedRef) => {
    const viewRef = useRef<View>(null);
    const handleRef = useRef<DiscoveryAnchorHandle | null>(null);
    const discovery = useDiscovery();

    const createHandle = (): DiscoveryAnchorHandle => ({
      measure: () => new Promise((resolve, reject) => {
        viewRef.current?.measureInWindow((x, y, width, height) => {
          if (width <= 0 || height <= 0) reject(new Error('DISCOVERY_ANCHOR_NOT_MEASURABLE'));
          else resolve({ x, y, width, height });
        });
      })
    });
    if (!handleRef.current) handleRef.current = createHandle();
    useImperativeHandle(forwardedRef, () => handleRef.current as DiscoveryAnchorHandle, []);

    useEffect(() => {
      discovery.registerAnchor(anchorId, handleRef.current);
      return () => discovery.registerAnchor(anchorId, null);
    }, [anchorId, discovery]);

    return (
      <View
        ref={viewRef}
        collapsable={false}
        onTouchEndCapture={() => {
          discovery.emit({ name: 'target-press', anchorId });
          onTargetPress?.(anchorId);
        }}
        {...viewProps}
      >
        {children}
      </View>
    );
  }
);

DiscoveryAnchor.displayName = 'DiscoveryAnchor';
