// Show which parts of an example row's text came from its values. Pure.

export interface Segment {
  text: string;
  /** True when this text is a value filled in from an example row. */
  filled: boolean;
}

/**
 * Split outline text into literal text and filled values. The compiler's text
 * (`expected`) is the truth: when filling `<placeholders>` here does not give
 * exactly that text, undefined is returned and the caller shows `expected` plain.
 */
export function fillSegments(template: string, header: readonly string[], values: readonly string[], expected: string): Segment[] | undefined {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of template.matchAll(/<([^<>]+)>/g)) {
    const index = header.indexOf(match[1]);
    if (index < 0 || index >= values.length) {
      continue;
    }
    if (match.index > last) {
      segments.push({ text: template.slice(last, match.index), filled: false });
    }
    segments.push({ text: values[index], filled: true });
    last = match.index + match[0].length;
  }
  if (last < template.length) {
    segments.push({ text: template.slice(last), filled: false });
  }
  return segments.map((segment) => segment.text).join('') === expected ? segments : undefined;
}
