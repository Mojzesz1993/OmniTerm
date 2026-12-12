import type { PaneLeaf, SplitDirection, SplitNode } from '../../shared/types';

export function collectLeaves(node: SplitNode): PaneLeaf[] {
  if (node.type === 'leaf') return [node];
  return [...collectLeaves(node.first), ...collectLeaves(node.second)];
}

export function findLeaf(node: SplitNode, paneId: string): PaneLeaf | null {
  if (node.type === 'leaf') return node.paneId === paneId ? node : null;
  return findLeaf(node.first, paneId) || findLeaf(node.second, paneId);
}

export function updateLeaf(
  node: SplitNode,
  paneId: string,
  updater: (leaf: PaneLeaf) => PaneLeaf
): SplitNode {
  if (node.type === 'leaf') {
    return node.paneId === paneId ? updater(node) : node;
  }
  return {
    ...node,
    first: updateLeaf(node.first, paneId, updater),
    second: updateLeaf(node.second, paneId, updater),
  };
}

export function updateLeafBySessionId(
  node: SplitNode,
  sessionId: string,
  updater: (leaf: PaneLeaf) => PaneLeaf
): SplitNode {
  if (node.type === 'leaf') {
    return node.sessionId === sessionId ? updater(node) : node;
  }
  return {
    ...node,
    first: updateLeafBySessionId(node.first, sessionId, updater),
    second: updateLeafBySessionId(node.second, sessionId, updater),
  };
}

export function splitLeaf(
  node: SplitNode,
  targetPaneId: string,
  direction: SplitDirection,
  newLeaf: PaneLeaf,
  splitId: string
): SplitNode {
  if (node.type === 'leaf') {
    if (node.paneId === targetPaneId) {
      return {
        type: 'split',
        id: splitId,
        direction,
        ratio: 0.5,
        first: node,
        second: newLeaf,
      };
    }
    return node;
  }
  return {
    ...node,
    first: splitLeaf(node.first, targetPaneId, direction, newLeaf, splitId),
    second: splitLeaf(node.second, targetPaneId, direction, newLeaf, splitId),
  };
}

export function removeLeaf(node: SplitNode, targetPaneId: string): SplitNode | null {
  if (node.type === 'leaf') {
    return node.paneId === targetPaneId ? null : node;
  }
  const nextFirst = removeLeaf(node.first, targetPaneId);
  const nextSecond = removeLeaf(node.second, targetPaneId);
  if (!nextFirst && !nextSecond) return null;
  if (!nextFirst) return nextSecond;
  if (!nextSecond) return nextFirst;
  return {
    ...node,
    first: nextFirst,
    second: nextSecond,
  };
}

export function updateSplitRatio(
  node: SplitNode,
  splitId: string,
  ratio: number
): SplitNode {
  if (node.type === 'leaf') return node;
  const clamped = Math.max(0.15, Math.min(0.85, ratio));
  if (node.id === splitId) {
    return { ...node, ratio: clamped };
  }
  return {
    ...node,
    first: updateSplitRatio(node.first, splitId, ratio),
    second: updateSplitRatio(node.second, splitId, ratio),
  };
}
