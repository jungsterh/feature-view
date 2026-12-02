'use strict';
function buildGraph(paths) {
  const root = { children: new Map(), id: 0 };
  const nodes = [], edges = [];
  for (const path of paths) {
    let parent = root;
    for (const step of path.steps) {
      const key = JSON.stringify([step.type, step.text, step.argument || null]);
      let node = parent.children.get(key);
      if (!node) {
        node = { id: nodes.length + 1, type: step.type, text: step.text, children: new Map(), occurrences: [] };
        parent.children.set(key, node); nodes.push(node);
        edges.push({ from: parent.id, to: node.id });
      }
      node.occurrences.push({ scenario: path.name, uri: path.uri, line: step.line });
      parent = node;
    }
  }
  return { nodes: nodes.map(({children, ...node}) => node), edges };
}
module.exports = { buildGraph };
