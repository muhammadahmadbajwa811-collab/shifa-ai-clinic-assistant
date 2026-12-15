const EMERGENCY_PATTERNS: RegExp[] = [
  /\bchest\s+pain\b/i,
  /\bsevere\s+chest\b/i,
  /\bchest\s+tightness\b/i,
  /\bheart\s+attack\b/i,
  /\bcan(?:'t|not|t)\s+breathe\b/i,
  /\bdifficulty\s+breathing\b/i,
  /\btrouble\s+breathing\b/i,
  /\bhard\s+to\s+breathe\b/i,
  /\bshortness\s+of\s+breath\b/i,
  /\bnot\s+breathing\b/i,
  /\bstop(?:ped)?\s+breathing\b/i,
  /\bunconscious\b/i,
  /\bpassed\s+out\b/i,
  /\bfainted\b/i,
  /\bsevere\s+bleeding\b/i,
  /\bheavy\s+bleeding\b/i,
  /\bbleeding\s+heavily\b/i,
  /\bstroke\b/i,
  /\bseizure\b/i,
  /\boverdose\b/i,
  /\bpoison(?:ed|ing)?\b/i,
  /\bsuicid(?:e|al)\b/i,
  /\bkill\s+myself\b/i,
  /\bchoking\b/i,
  // Roman Urdu emergency expressions
  /\bseene\s+mein\s+(?:shadeed\s+|tez\s+|bohat\s+)?dard\b/i,
  /\bchhati\s+mein\s+(?:shadeed\s+|tez\s+)?dard\b/i,
  /\bsaans\s+(?:nahi|nai|naheen)\s+(?:aa|a)\s+rah/i,
  /\bsaans\s+lene\s+mein\s+(?:mushkil|takleef|masla)\b/i,
  /\bsaans\s+ruk\b/i,
  /\bbehosh\b/i,
  /\bdil\s+ka\s+dora\b/i,
  /\bkhoon\s+(?:bohat|zyada|ruk\s+nahi)\b/i,
];

const ROMAN_URDU_HINT =
  /\b(seene|chhati|saans|behosh|dard|nahi|nai|mushkil|khoon|dil|hoon|hain|kar|karo|parson|kal|aaj|baje|mera|meri)\b/i;

export interface EmergencyCheckResult {
  isEmergency: boolean;
  responseText: string;
}

export function detectEmergencyMessage(text: string): EmergencyCheckResult {
  const matched = EMERGENCY_PATTERNS.some((rx) => rx.test(text));
  if (!matched) {
    return { isEmergency: false, responseText: "" };
  }

  const isRomanUrdu = ROMAN_URDU_HINT.test(text);

  if (isRomanUrdu) {
    return {
      isEmergency: true,
      responseText:
        "**URGENT MEDICAL EMERGENCY — Please Call 1122 Immediately**\n\n" +
        "Your symptoms sound like a medical emergency. **Please call Rescue 1122 right now** or go immediately to the nearest hospital emergency department. Do not wait for a clinic appointment.\n\n" +
        "*(Yeh medical emergency ho sakti hai — barah-e-karam foran **1122** par call karein ya qareebi hospital ke emergency department jayein. Clinic appointment ka intezar na karein.)*\n\n" +
        "No appointment has been booked.",
    };
  }

  return {
    isEmergency: true,
    responseText:
      "**URGENT MEDICAL EMERGENCY — Call 1122 Now**\n\n" +
      "What you are describing could be a life-threatening medical emergency. **Please call 1122 immediately** or go to the nearest hospital emergency department right away. Do not wait for a routine clinic appointment.\n\n" +
      "No appointment has been booked.",
  };
}
