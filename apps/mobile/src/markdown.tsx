import { Fragment, type ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';
import { colors, font, radius, spacing } from './theme';

/**
 * Minimal Markdown renderer for AI output: headings, bullet/numbered lists, fenced code,
 * block quotes, **bold**, *italic* and `inline code`. Unsupported syntax renders as text.
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<Text key={k} style={{ fontWeight: '700' }}>{tok.slice(2, -2)}</Text>);
    else if (tok.startsWith('`'))
      out.push(
        <Text key={k} style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: colors.border, fontSize: font.sm }}>
          {tok.slice(1, -1)}
        </Text>,
      );
    else out.push(<Text key={k} style={{ fontStyle: 'italic' }}>{tok.slice(1, -1)}</Text>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, color = colors.text }: { text: string; color?: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  const base = { color, fontSize: font.md, lineHeight: 22 };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const key = `b${i}`;
    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) code.push(lines[i++]!);
      blocks.push(
        <View key={key} style={{ backgroundColor: '#1f2937', borderRadius: radius.sm, padding: spacing.sm, marginVertical: spacing.xs }}>
          <Text style={{ color: '#f9fafb', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: font.sm }}>{code.join('\n')}</Text>
        </View>,
      );
      continue;
    }
    if (!line.trim()) {
      blocks.push(<View key={key} style={{ height: spacing.sm }} />);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const size = heading[1]!.length <= 2 ? font.lg : font.md;
      blocks.push(
        <Text key={key} style={[base, { fontWeight: '700', fontSize: size, marginTop: spacing.xs }]}>
          {inline(heading[2]!, key)}
        </Text>,
      );
      continue;
    }
    const bullet = /^(\s*)[-*•]\s+(.*)$/.exec(line);
    const numbered = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const indent = ((bullet?.[1] ?? numbered?.[1]) ?? '').length >= 2 ? spacing.lg : 0;
      blocks.push(
        <View key={key} style={{ flexDirection: 'row', paddingLeft: indent, marginVertical: 1 }}>
          <Text style={[base, { width: 22 }]}>{bullet ? '•' : `${numbered![2]}.`}</Text>
          <Text style={[base, { flex: 1 }]}>{inline((bullet ? bullet[2] : numbered![3])!, key)}</Text>
        </View>,
      );
      continue;
    }
    if (line.startsWith('>')) {
      blocks.push(
        <View key={key} style={{ borderLeftWidth: 3, borderLeftColor: colors.border, paddingLeft: spacing.sm }}>
          <Text style={[base, { color: colors.muted }]}>{inline(line.replace(/^>\s?/, ''), key)}</Text>
        </View>,
      );
      continue;
    }
    blocks.push(
      <Text key={key} style={base}>
        {inline(line, key)}
      </Text>,
    );
  }
  return <Fragment>{blocks}</Fragment>;
}
