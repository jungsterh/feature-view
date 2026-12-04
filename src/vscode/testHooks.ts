import type { GraphUpdate } from '../shared/protocol';

/**
 * What the extension last sent to its webviews. Returned from activate() so
 * integration tests can observe the host side; a webview posts `ready` only
 * after its bundled script loads, so an update here also proves the script ran.
 */
export interface FeatureViewTestHooks {
  lastGraphUpdate?: GraphUpdate;
  lastPreviewHtml?: string;
  lastPreviewUri?: string;
  /** Last line highlighted in a preview because a graph step was selected. */
  lastPreviewHighlight?: number;
  /** Last path highlighted in the graph because a preview section was selected ('' clears). */
  lastGraphHighlight?: string;
  /** Deliver a message to the dynamic preview as if its webview sent it. */
  sendPreviewMessage?: (message: unknown) => void;
  /** Deliver a message to the graph panel as if its webview sent it (it is validated the same way). */
  sendGraphMessage?: (message: unknown) => void;
}

export const testHooks: FeatureViewTestHooks = {};
