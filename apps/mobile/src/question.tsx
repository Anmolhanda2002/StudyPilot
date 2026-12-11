import { Pressable, Text, View } from 'react-native';
import { Markdown } from './markdown';
import { colors, font, radius, spacing } from './theme';
import { Badge, Muted, Row } from './ui';

export interface QuestionData {
  _id: string;
  type: 'mcq_single' | 'mcq_multiple' | 'true_false';
  stem: string;
  options: { key: string; text: string }[];
  marks?: number;
  negativeMarks?: number;
  topic?: string | null;
  correctOptionKeys?: string[];
  explanation?: string | null;
}

export function QuestionView({
  q,
  index,
  total,
  selected,
  onChange,
  review,
  isCorrect,
  marksAwarded,
}: {
  q: QuestionData;
  index: number;
  total: number;
  selected: string[];
  onChange?: (keys: string[]) => void;
  review?: boolean;
  isCorrect?: boolean | null;
  marksAwarded?: number;
}) {
  const multi = q.type === 'mcq_multiple';
  const toggle = (key: string) => {
    if (!onChange || review) return;
    if (multi) onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
    else onChange(selected[0] === key ? [] : [key]);
  };
  const correct = new Set(q.correctOptionKeys ?? []);

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
        <Muted>
          Question {index + 1} of {total}
        </Muted>
        <Row>
          {multi ? <Badge label="Select all that apply" tone="primary" /> : null}
          {q.marks != null ? <Badge label={`+${q.marks}${q.negativeMarks ? ` / -${q.negativeMarks}` : ''}`} /> : null}
        </Row>
      </Row>
      <View style={{ marginBottom: spacing.lg }}>
        <Markdown text={q.stem} />
      </View>
      {q.options.map((o) => {
        const isSel = selected.includes(o.key);
        let border = colors.border;
        let bg = colors.card;
        if (review) {
          if (correct.has(o.key)) {
            border = colors.success;
            bg = colors.successSoft;
          } else if (isSel) {
            border = colors.danger;
            bg = colors.dangerSoft;
          }
        } else if (isSel) {
          border = colors.primary;
          bg = colors.primarySoft;
        }
        return (
          <Pressable
            key={o.key}
            onPress={() => toggle(o.key)}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: isSel }}
            style={{ flexDirection: 'row', gap: spacing.md, borderWidth: 1.5, borderColor: border, backgroundColor: bg, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: multi ? 6 : 13,
                borderWidth: 1.5,
                borderColor: isSel ? colors.primary : colors.border,
                backgroundColor: isSel ? colors.primary : colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: isSel ? colors.white : colors.muted, fontWeight: '700', fontSize: font.sm }}>{o.key}</Text>
            </View>
            <Text style={{ flex: 1, fontSize: font.md, color: colors.text, lineHeight: 22 }}>{o.text}</Text>
            {review && correct.has(o.key) ? <Text>✅</Text> : review && isSel ? <Text>❌</Text> : null}
          </Pressable>
        );
      })}
      {review ? (
        <View style={{ marginTop: spacing.sm }}>
          <Row style={{ marginBottom: spacing.sm }}>
            <Badge
              label={selected.length === 0 ? 'Not attempted' : isCorrect ? 'Correct' : 'Incorrect'}
              tone={selected.length === 0 ? 'neutral' : isCorrect ? 'success' : 'danger'}
            />
            {marksAwarded != null ? <Badge label={`${marksAwarded > 0 ? '+' : ''}${marksAwarded} marks`} /> : null}
          </Row>
          {q.explanation ? (
            <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md }}>
              <Text style={{ fontWeight: '700', color: colors.primaryDark, marginBottom: 4 }}>Explanation</Text>
              <Markdown text={q.explanation} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Grid of question numbers for jumping around (answered / marked / current). */
export function Palette({
  count,
  current,
  state,
  onJump,
}: {
  count: number;
  current: number;
  state: (i: number) => 'answered' | 'marked' | 'visited' | 'none' | 'correct' | 'wrong';
  onJump: (i: number) => void;
}) {
  const style = {
    answered: [colors.success, colors.white],
    correct: [colors.success, colors.white],
    wrong: [colors.danger, colors.white],
    marked: [colors.warning, colors.white],
    visited: [colors.dangerSoft, colors.danger],
    none: [colors.white, colors.text],
  } as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {Array.from({ length: count }, (_, i) => {
        const [bg, fg] = style[state(i)];
        return (
          <Pressable
            key={i}
            onPress={() => onJump(i)}
            style={{
              width: 40,
              height: 40,
              borderRadius: radius.sm,
              backgroundColor: bg,
              borderWidth: i === current ? 2 : 1,
              borderColor: i === current ? colors.primary : colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: fg, fontWeight: '600' }}>{i + 1}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
