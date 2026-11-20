export type VoiceId = "Kore" | "Zephyr" | "Puck" | "Charon" | "Fenrir";

export type SpotMode = "single" | "dual";

export type ScriptViewMode = "beats" | "full";

export type StudioSection = "booth" | "takes" | "presets";

export interface VoiceTalent {
  id: VoiceId;
  name: string;
  gender: "Female" | "Male";
  timbre: string;
  bestFor: string;
}

export interface ScriptBeat {
  id: string;
  label: string;
  speaker?: string;
  cue: string;
  text: string;
}

export interface VoiceDirection {
  voiceName: VoiceId;
  secondaryVoiceName: VoiceId;
  speakerAName: string;
  speakerBName: string;
  voiceBrief: string;
  toneBrief: string;
  pacingBrief: string;
}

export interface SpotProject {
  id: string;
  name: string;
  brand: string;
  targetSeconds: number;
  mode: SpotMode;
  summary: string;
  direction: VoiceDirection;
  beats: ScriptBeat[];
}

export interface TakeRecord {
  id: string;
  takeNumber: number;
  projectId: string;
  projectName: string;
  label: string;
  mode: SpotMode;
  voiceName: VoiceId;
  secondaryVoiceName?: VoiceId;
  durationSec: number;
  sampleRate: number;
  createdAt: string;
  starred: boolean;
  audioBase64: string;
  scriptPreview: string;
  directionSnapshot: VoiceDirection;
  beatsSnapshot: ScriptBeat[];
}
