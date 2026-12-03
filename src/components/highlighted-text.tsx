import type { ReactNode } from "react";

export type KeywordKind = "dose" | "meal" | "time" | "danger" | "caution";

type Rule = { kind: KeywordKind; pattern: RegExp };

const instructionRules: Rule[] = [
  {
    kind: "dose",
    pattern:
      /(?<![A-Za-z])(?:(?:satu|dua|tiga|empat|lima|separuh|setengah|suku|one|two|three|four|half|\d+(?:[./]\d+)?)\s+(?:biji|tablet|tablets|kapsul|capsule|capsules|sudu(?:\s+teh|\s+besar)?|sachet|ml|mililiter|titik|titis|dos))(?![A-Za-z])|(?:(?:一|两|兩|三|四|半|\d+(?:[./]\d+)?)\s*(?:粒|颗|顆|片|包|茶匙|汤匙|湯匙|毫升|滴))|(?:(?:ஒரு|இரண்டு|மூன்று|நான்கு|அரை|\d+(?:[./]\d+)?)\s*(?:மாத்திரை(?:கள்)?|மில்லி|கரண்டி|சொட்டு))/giu,
  },
  {
    kind: "meal",
    pattern:
      /(?<![A-Za-z])(?:selepas makan|sebelum makan|bersama makan|dengan makanan|after meals?|before meals?|with food|with meals?)(?![A-Za-z])|(?:饭后|饭前|餐后|餐前|随餐|食飯後|食飯前|飯後|飯前)|(?:உணவுக்குப்\s*பின்|உணவுக்கு\s*முன்|உணவுடன்)/giu,
  },
  {
    kind: "time",
    pattern:
      /(?<![A-Za-z])(?:sekali sehari|dua kali sehari|tiga kali sehari|empat kali sehari|tengah hari|sebelum tidur|bila perlu|pagi|petang|malam|once daily|twice daily|three times daily|four times daily|as needed|when necessary|morning|afternoon|evening|night|bedtime)(?![A-Za-z])|(?:每天(?:一|两|三|四)次|每日(?:一|兩|三|四)次|早上|中午|下午|晚上|睡前|需要时|需要時|朝早|晏晝|夜晚|臨瞓前)|(?:தினமும்\s*(?:ஒரு|இரண்டு|மூன்று|நான்கு)\s*முறை|காலை|மதியம்|மாலை|இரவு|தேவைப்படும்போது)/giu,
  },
];

const warningRules: Rule[] = [
  {
    kind: "danger",
    pattern:
      /(?<![A-Za-z])(?:jangan memandu|jangan mengoperasikan mesin|mengoperasikan mesin|mengendalikan mesin|elakkan alkohol|jangan minum alkohol|hentikan ubat|berhenti mengambil|berunding dengan doktor|jumpa doktor|sakit perut|ruam|alahan|alergi|do not drive|don't drive|avoid alcohol|stop taking|consult (?:a |your )?doctor|stomach upset|rash|allergic reaction)(?![A-Za-z])|(?:不要开车|勿驾驶|禁止驾驶|操作机器|避免饮酒|不要喝酒|停止服药|立即停药|咨询医生|就医|皮疹|胃痛|过敏|唔好揸車|操作機器|避免飲酒|停止服藥|睇醫生|出疹)|(?:வாகனம்\s*ஓட்ட\s*வேண்டாம்|இயந்திரங்களை\s*இயக்க\s*வேண்டாம்|மது\s*அருந்த\s*வேண்டாம்|நிறுத்தி|மருத்துவரை|வயிற்று\s*வலி|சொறி|ஒவ்வாமை)/giu,
  },
  {
    kind: "caution",
    pattern:
      /(?<![A-Za-z])(?:habiskan(?:\s+keseluruhan|\s+semua)?(?:\s+kursus)?(?:\s+antibiotik)?|lengkapkan(?:\s+kursus)?(?:\s+antibiotik)?|antibiotik|mengantuk|kantuk|pening|loya|complete the (?:full )?course|finish (?:all|the course)|antibiotics?|drowsiness|drowsy|dizziness|dizzy)(?![A-Za-z])|(?:完成(?:整个)?疗程|服完所有|抗生素|嗜睡|困倦|头晕|眼瞓|頭暈|食晒成個療程)|(?:முழுமையாக\s*முடிக்கவும்|ஆன்டிபயாடிக்|மயக்கம்|தூக்கம்|தலைசுற்றல்)/giu,
  },
  {
    kind: "meal",
    pattern:
      /(?<![A-Za-z])(?:selepas makan|sebelum makan|after meals?|before meals?|with food)(?![A-Za-z])|(?:饭后|饭前|食飯後|食飯前)|(?:உணவுக்குப்\s*பின்|உணவுக்கு\s*முன்)/giu,
  },
];

type Segment = { text: string; kind?: KeywordKind };

function highlightWithRules(text: string, rules: Rule[]): Segment[] {
  type Match = { start: number; end: number; kind: KeywordKind };
  const matches: Match[] = [];

  for (const rule of rules) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m[0].length === 0) break;
      matches.push({ start: m.index, end: m.index + m[0].length, kind: rule.kind });
    }
  }

  if (matches.length === 0) return [{ text }];

  // Prefer earlier start; on ties prefer longer phrase.
  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const accepted: Match[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start >= cursor) {
      accepted.push(match);
      cursor = match.end;
    }
  }

  const segments: Segment[] = [];
  let pos = 0;
  for (const match of accepted) {
    if (match.start > pos) segments.push({ text: text.slice(pos, match.start) });
    segments.push({ text: text.slice(match.start, match.end), kind: match.kind });
    pos = match.end;
  }
  if (pos < text.length) segments.push({ text: text.slice(pos) });

  return segments;
}

export function HighlightedText({
  text,
  variant,
}: {
  text: string;
  variant: "instruction" | "warning";
}): ReactNode {
  const segments = highlightWithRules(text, variant === "instruction" ? instructionRules : warningRules);

  return segments.map((segment, index) =>
    segment.kind ? (
      <mark key={index} className={`kw kw-${segment.kind}`}>
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  );
}
