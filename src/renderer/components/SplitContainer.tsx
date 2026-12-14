import React, { useRef, useState } from 'react';
import type { SplitNode } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';
import { TerminalPane } from './TerminalPane';
import { RdpPane } from './RdpPane';

interface SplitContainerProps {
  tabId: string;
  node: SplitNode;
  activePaneId: string;
  isMultiPane: boolean;
  tabVisible: boolean;
}

export const SplitContainer: React.FC<SplitContainerProps> = ({
  tabId,
  node,
  activePaneId,
  isMultiPane,
  tabVisible,
}) => {
  const setSplitRatio = useAppStore((s) => s.setSplitRatio);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  if (node.type === 'leaf') {
    if (node.kind === 'rdp') {
      return (
        <RdpPane
          tabId={tabId}
          leaf={node}
          isActive={node.paneId === activePaneId}
          isMultiPane={isMultiPane}
          tabVisible={tabVisible}
        />
      );
    }
    return (
      <TerminalPane
        tabId={tabId}
        leaf={node}
        isActive={node.paneId === activePaneId}
        isMultiPane={isMultiPane}
        tabVisible={tabVisible}
      />
    );
  }

  const isHorizontal = node.direction === 'horizontal';

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setDragging(true);

    const onMove = (ev: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = isHorizontal
        ? (ev.clientX - rect.left) / rect.width
        : (ev.clientY - rect.top) / rect.height;
      setSplitRatio(tabId, node.id, ratio);
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.dispatchEvent(new Event('resize'));
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={containerRef}
      className={`split-container ${node.direction}`}
    >
      <div
        className="split-child"
        style={{ flex: `${node.ratio} 1 0%` }}
      >
        <SplitContainer
          tabId={tabId}
          node={node.first}
          activePaneId={activePaneId}
          isMultiPane={true}
          tabVisible={tabVisible}
        />
      </div>
      <div
        className={`split-divider ${node.direction} ${dragging ? 'dragging' : ''}`}
        onMouseDown={handleMouseDown}
      />
      <div
        className="split-child"
        style={{ flex: `${1 - node.ratio} 1 0%` }}
      >
        <SplitContainer
          tabId={tabId}
          node={node.second}
          activePaneId={activePaneId}
          isMultiPane={true}
          tabVisible={tabVisible}
        />
      </div>
    </div>
  );
};
