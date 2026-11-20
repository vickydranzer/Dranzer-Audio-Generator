import type { SpotProject, VoiceTalent } from "../types/studio";

export const VOICE_ROSTER: VoiceTalent[] = [
  {
    id: "Kore",
    name: "Kore",
    gender: "Female",
    timbre: "Bright, crisp, articulate American commercial narrator",
    bestFor: "Product launches, SaaS promos, brand manifestos",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    gender: "Female",
    timbre: "Warm, airy, modern conversational sheen",
    bestFor: "Lifestyle spots, inviting storytelling, soft landings",
  },
  {
    id: "Puck",
    name: "Puck",
    gender: "Male",
    timbre: "Upbeat, agile, energetic contemporary read",
    bestFor: "Tech promos, snappy app demos, podcast host",
  },
  {
    id: "Charon",
    name: "Charon",
    gender: "Male",
    timbre: "Grounded, composed, studio-broadcast authority",
    bestFor: "Keynotes, documentary narration, enterprise spots",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    gender: "Male",
    timbre: "Rich, resonant, warm low-mid presence",
    bestFor: "Cinematic launches, automotive, high-impact taglines",
  },
];

export const SPOT_PRESETS: SpotProject[] = [
  {
    id: "pinterest-product-launch",
    name: "Pinterest Product Launch",
    brand: "Pinterest",
    targetSeconds: 15,
    mode: "single",
    summary:
      "Bright, upbeat commercial read with crisp rhythmic separation and a warm, confident brand landing.",
    direction: {
      voiceName: "Kore",
      secondaryVoiceName: "Puck",
      speakerAName: "Narrator",
      speakerBName: "Co-Host",
      voiceBrief:
        'Bright, polished, young American female commercial narrator with a natural "vocal smile" and crisp, studio-clean diction.',
      toneBrief:
        "Upbeat, modern, inspiring, and effortlessly confident—like an Apple or Pinterest product launch ad. Not overly salesy or shouty.",
      pacingBrief:
        'Snappy SaaS-promo tempo (slightly brisk). Start curious and inviting on the first line, flow smoothly through the middle features, hit "Search. Save. Create." with tight, rhythmic separation, and slow slightly for a warm, confident landing on "Pinterest. Bring your ideas to life."',
    },
    beats: [
      {
        id: "beat-hook",
        label: "Opening Hook",
        cue: "Start curious, bright, and inviting with a gentle vocal smile",
        text: "What if every spark of inspiration actually had a place to grow?",
      },
      {
        id: "beat-flow",
        label: "Feature Flow",
        cue: "Flow smoothly at a snappy, effortless SaaS-promo tempo through the features",
        text: "From weekend room refreshes to your next big creative leap, organize visual boards, refine your style, and turn half-formed ideas into real plans.",
      },
      {
        id: "beat-hit",
        label: "Rhythmic Hit",
        cue: "Crisp, tight rhythmic separation between each word—punchy yet polished",
        text: "Search. Save. Create.",
      },
      {
        id: "beat-landing",
        label: "Brand Landing",
        cue: "Slow slightly for a warm, grounded, effortlessly confident brand sign-off",
        text: "Pinterest. Bring your ideas to life.",
      },
    ],
  },
  {
    id: "minimalist-hardware-reveal",
    name: "Minimalist Hardware Reveal",
    brand: "Lumen Acoustics",
    targetSeconds: 20,
    mode: "single",
    summary:
      "Refined keynote product film narration with composed cadence and tactile detail emphasis.",
    direction: {
      voiceName: "Zephyr",
      secondaryVoiceName: "Charon",
      speakerAName: "Narrator",
      speakerBName: "Engineer",
      voiceBrief:
        "Poised, studio-intimate modern female narrator with crystalline consonants and effortless restraint.",
      toneBrief:
        "Architectural, calm, quietly awe-inspiring—confident without raising volume.",
      pacingBrief:
        "Measured keynote rhythm with deliberate micro-pauses before key material details and a clean, resonant closing line.",
    },
    beats: [
      {
        id: "hw-1",
        label: "Reveal",
        cue: "Soft intrigue, unhurried and crisp",
        text: "Precision begins with what you choose to leave out.",
      },
      {
        id: "hw-2",
        label: "Craft Detail",
        cue: "Smooth, tactile emphasis on the acoustic engineering",
        text: "Milled from a single block of anodized aluminum and tuned in an anechoic chamber, every note arrives with zero coloration.",
      },
      {
        id: "hw-3",
        label: "Closing Signature",
        cue: "Slower, warm, understated finality",
        text: "Lumen One. Pure sound, shaped by silence.",
      },
    ],
  },
  {
    id: "saas-workflow-promo",
    name: "SaaS Workflow Promo",
    brand: "Linearity",
    targetSeconds: 20,
    mode: "single",
    summary:
      "Fast, crisp modern product spot built for social pre-roll and hero launch videos.",
    direction: {
      voiceName: "Kore",
      secondaryVoiceName: "Puck",
      speakerAName: "Narrator",
      speakerBName: "Host B",
      voiceBrief:
        "Energetic, articulate young commercial narrator with bright studio clarity and conversational poise.",
      toneBrief:
        "Smart, kinetic, encouraging—sounds like a founder who genuinely loves great craft.",
      pacingBrief:
        "Brisk, forward-leaning momentum through the problem and payoff, with tight clipped pauses on the three-beat feature callout.",
    },
    beats: [
      {
        id: "saas-1",
        label: "Tension",
        cue: "Relatable, lightly amused curiosity",
        text: "Your best ideas rarely wait for the Monday status meeting.",
      },
      {
        id: "saas-2",
        label: "Momentum",
        cue: "Brisk, gliding cadence with clean energy",
        text: "Capture briefs in seconds, align your team in real time, and ship polished work without drowning in tabs.",
      },
      {
        id: "saas-3",
        label: "Triplet Hit",
        cue: "Tight, staccato three-beat separation",
        text: "Draft. Align. Launch.",
      },
      {
        id: "saas-4",
        label: "Sign-off",
        cue: "Warm smile, steady confident landing",
        text: "Linearity. Work at the speed of clear thinking.",
      },
    ],
  },
  {
    id: "podcast-dual-host-read",
    name: "Dual-Host Podcast Ad Read",
    brand: "Pinterest",
    targetSeconds: 25,
    mode: "dual",
    summary:
      "Natural two-voice studio banter demonstrating dual-speaker pacing, backchanneling, and vocal bursts.",
    direction: {
      voiceName: "Kore",
      secondaryVoiceName: "Puck",
      speakerAName: "Maya",
      speakerBName: "Devon",
      voiceBrief:
        "Two polished, warm American podcast hosts in a clean treated studio—natural conversational rapport.",
      toneBrief:
        "Playful, genuine, upbeat, and effortless—like a real host-read sponsorship during a design show.",
      pacingBrief:
        "Quick, responsive conversational overlap with natural breaths and a crisp collaborative tagline landing.",
    },
    beats: [
      {
        id: "pod-1",
        label: "Setup",
        speaker: "Maya",
        cue: "Warm, amused opening with a natural studio breath",
        text: "Okay, confession—<breath> I spent twenty minutes planning our studio refresh this morning and somehow redesigned the entire kitchen too.",
      },
      {
        id: "pod-2",
        label: "Reaction",
        speaker: "Devon",
        cue: "Light laugh, genuine conversational agreement",
        text: "<laugh> Wait, let me guess—you fell straight into a Pinterest board again?",
      },
      {
        id: "pod-3",
        label: "Payoff",
        speaker: "Maya",
        cue: "Upbeat, snappy rhythm with clean separation on the triplet",
        text: "|yeah| And honestly, it is the only way my ideas actually get built. You just Search. Save. Create.",
      },
      {
        id: "pod-4",
        label: "Tagline",
        speaker: "Devon",
        cue: "Warm, smooth, confident co-host landing",
        text: "|mhm| Pinterest. Bring your ideas to life.",
      },
    ],
  },
];

export const QUICK_DIRECTION_MODIFIERS = [
  {
    id: "vocal-smile",
    field: "voiceBrief" as const,
    label: "+ Vocal smile",
    snippet: 'with an audible, effortless "vocal smile"',
  },
  {
    id: "crisp-diction",
    field: "voiceBrief" as const,
    label: "+ Crisp diction",
    snippet: "with hyper-clean studio consonants and zero vocal fry",
  },
  {
    id: "not-salesy",
    field: "toneBrief" as const,
    label: "+ Understated",
    snippet: "Conversational and grounded—never shouty or overly salesy.",
  },
  {
    id: "tight-triplet",
    field: "pacingBrief" as const,
    label: "+ Crisp triplet pauses",
    snippet: "Give short 250ms crisp pauses between triplet action words.",
  },
  {
    id: "warm-landing",
    field: "pacingBrief" as const,
    label: "+ Warm slow landing",
    snippet: "Ease tempo by 10% on the final brand tagline for a warm landing.",
  },
];

export const VOCAL_CUES_SINGLE = [
  { label: "<breath>", value: "<breath> ", title: "Subtle natural inhale" },
  { label: "<laugh>", value: "<laugh> ", title: "Light natural chuckle" },
  { label: "<gasp>", value: "<gasp> ", title: "Brief expressive intake" },
  { label: "— pause", value: "— ", title: "Crisp rhythmic beat pause" },
  { label: "... beat", value: "... ", title: "Soft trailing pause" },
];

export const VOCAL_CUES_DUAL = [
  ...VOCAL_CUES_SINGLE,
  { label: "|yeah|", value: "|yeah| ", title: "Natural backchannel agreement" },
  { label: "|mhm|", value: "|mhm| ", title: "Warm listener affirmation" },
];
