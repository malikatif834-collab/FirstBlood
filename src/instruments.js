import * as Tone from 'tone';
import { SCALES, SCALE_NAMES, ROOT_NOTES } from './constants.js';

export class InstrumentEngine {
  constructor() {
    this.initialized = false;
    this.currentMode = 'drums';
    this.currentScale = 'major';
    this.currentRoot = 'C';
    this.reverbWet = 0.2;

    // Synth instances (created on init)
    this.instruments = {};
    this.effects = {};
    this.synthVoices = { left: null, right: null };
    this.activeSynthNotes = { left: null, right: null };
  }

  async init() {
    await Tone.start();

    // Global effects chain
    this.effects.reverb = new Tone.Reverb({ decay: 2.5, wet: 0.2 }).toDestination();
    this.effects.compressor = new Tone.Compressor(-20, 4).connect(this.effects.reverb);
    this.effects.limiter = new Tone.Limiter(-3).connect(this.effects.compressor);

    const output = this.effects.limiter;

    // === DRUM KIT ===
    this.instruments.kick = new Tone.MembraneSynth({
      pitchDecay: 0.05,
      octaves: 10,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.4 },
    }).connect(output);

    this.instruments.snare = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.2, sustain: 0 },
    }).connect(output);

    this.instruments.snareMembrane = new Tone.MembraneSynth({
      pitchDecay: 0.01,
      octaves: 6,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.1 },
    }).connect(output);

    this.instruments.hihat = new Tone.MetalSynth({
      frequency: 400,
      envelope: { attack: 0.001, decay: 0.1, release: 0.05 },
      harmonicity: 5.1,
      modulationIndex: 32,
      resonance: 4000,
      octaves: 1.5,
    }).connect(output);

    this.instruments.cymbal = new Tone.MetalSynth({
      frequency: 300,
      envelope: { attack: 0.001, decay: 1.0, release: 0.3 },
      harmonicity: 5.1,
      modulationIndex: 40,
      resonance: 4500,
      octaves: 1.5,
    }).connect(output);

    this.instruments.crash = new Tone.MetalSynth({
      frequency: 350,
      envelope: { attack: 0.001, decay: 1.5, release: 0.5 },
      harmonicity: 5.1,
      modulationIndex: 36,
      resonance: 5000,
      octaves: 1.5,
    }).connect(output);

    this.instruments.tom = new Tone.MembraneSynth({
      pitchDecay: 0.08,
      octaves: 4,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.3 },
    }).connect(output);

    // === SYNTH PAD ===
    this.instruments.fmSynth = new Tone.FMSynth({
      harmonicity: 3,
      modulationIndex: 10,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.05, decay: 0.3, sustain: 0.7, release: 0.8 },
      modulation: { type: 'square' },
      modulationEnvelope: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 },
    }).connect(output);

    this.instruments.fmSynth2 = new Tone.FMSynth({
      harmonicity: 2,
      modulationIndex: 8,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.08, decay: 0.4, sustain: 0.6, release: 1.0 },
      modulation: { type: 'sine' },
      modulationEnvelope: { attack: 0.3, decay: 0.4, sustain: 0.4, release: 0.6 },
    }).connect(output);

    this.synthVoices.left = this.instruments.fmSynth2;
    this.synthVoices.right = this.instruments.fmSynth;

    // === BELL GARDEN ===
    this.instruments.bell = new Tone.MetalSynth({
      frequency: 200,
      envelope: { attack: 0.001, decay: 1.8, release: 0.8 },
      harmonicity: 12,
      modulationIndex: 20,
      resonance: 3000,
      octaves: 2,
    }).connect(output);

    // === ELECTRONIC ===
    this.instruments.amSynth = new Tone.AMSynth({
      harmonicity: 2.5,
      oscillator: { type: 'fatsawtooth', spread: 20 },
      envelope: { attack: 0.1, decay: 0.5, sustain: 0.6, release: 1.2 },
      modulation: { type: 'square' },
      modulationEnvelope: { attack: 0.2, decay: 0.3, sustain: 0.5, release: 0.5 },
    }).connect(output);

    this.effects.autoFilter = new Tone.AutoFilter({
      frequency: '4n',
      baseFrequency: 200,
      octaves: 4,
    }).connect(output).start();

    this.effects.delay = new Tone.PingPongDelay({
      delayTime: '8n',
      feedback: 0.3,
      wet: 0.25,
    }).connect(output);

    this.instruments.electroSynth = new Tone.FMSynth({
      harmonicity: 5,
      modulationIndex: 15,
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.3, sustain: 0.4, release: 0.8 },
    }).connect(this.effects.autoFilter).connect(this.effects.delay);

    this.instruments.noise = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.5, decay: 1.0, sustain: 0.3, release: 1.0 },
      volume: -12,
    }).connect(this.effects.delay);

    this.initialized = true;
  }

  setMode(modeId) {
    // Release any active synth notes when switching
    this._releaseActiveSynths();
    this.currentMode = modeId;
  }

  setScale(scaleName) {
    this.currentScale = scaleName;
  }

  setRoot(rootNote) {
    this.currentRoot = rootNote;
  }

  setReverb(wet) {
    this.reverbWet = Math.max(0, Math.min(1, wet));
    if (this.effects.reverb) {
      this.effects.reverb.wet.value = this.reverbWet;
    }
  }

  setModulation(value) {
    if (this.instruments.fmSynth) {
      this.instruments.fmSynth.modulationIndex.value = 2 + value * 20;
    }
    if (this.instruments.fmSynth2) {
      this.instruments.fmSynth2.modulationIndex.value = 2 + value * 16;
    }
  }

  onStrike(event) {
    if (!this.initialized) return;
    const { zone, velocity } = event;
    const vol = Tone.gainToDb(velocity);

    switch (this.currentMode) {
      case 'drums':
        this._triggerDrum(zone.id, velocity, vol);
        break;
      case 'synth':
        this._triggerSynthStrike(zone, velocity, vol);
        break;
      case 'bells':
        this._triggerBell(zone, velocity, vol);
        break;
      case 'electronic':
        this._triggerElectronic(zone, velocity, vol);
        break;
    }
  }

  onHeight(height) {
    if (!this.initialized || this.currentMode !== 'synth') return;
    // Map height to note in current scale
    const note = this._heightToNote(height, 3, 5);
    // Trigger/update synth note
    this._updateSynthNote('right', note);
  }

  _triggerDrum(zoneId, velocity, vol) {
    switch (zoneId) {
      case 'kick':
        this.instruments.kick.volume.value = vol;
        this.instruments.kick.triggerAttackRelease('C1', '8n');
        break;
      case 'snare':
        this.instruments.snare.volume.value = vol;
        this.instruments.snareMembrane.volume.value = vol - 6;
        this.instruments.snare.triggerAttackRelease('8n');
        this.instruments.snareMembrane.triggerAttackRelease('E2', '16n');
        break;
      case 'hihat':
        this.instruments.hihat.volume.value = vol - 4;
        this.instruments.hihat.triggerAttackRelease('32n');
        break;
      case 'cymbal':
        this.instruments.cymbal.volume.value = vol - 4;
        this.instruments.cymbal.triggerAttackRelease('8n');
        break;
      case 'crash':
        this.instruments.crash.volume.value = vol - 4;
        this.instruments.crash.triggerAttackRelease('4n');
        break;
      case 'tom':
        this.instruments.tom.volume.value = vol;
        this.instruments.tom.triggerAttackRelease('G2', '8n');
        break;
      default:
        // Synth zones in drum mode: trigger a quick tom variant
        this.instruments.tom.volume.value = vol - 3;
        this.instruments.tom.triggerAttackRelease('D3', '16n');
        break;
    }
  }

  _triggerSynthStrike(zone, velocity, vol) {
    const note = this._zoneToNote(zone);
    this.instruments.fmSynth.volume.value = vol;
    this.instruments.fmSynth.triggerAttackRelease(note, '4n');
  }

  _triggerBell(zone, velocity, vol) {
    // Bell mode: use pentatonic scale, map zone position to note
    const pentatonic = SCALES.pentatonic;
    const zoneIndex = this._zoneToIndex(zone.id);
    const degree = zoneIndex % pentatonic.length;
    const octave = 4 + Math.floor(zoneIndex / pentatonic.length);
    const rootMidi = ROOT_NOTES.indexOf(this.currentRoot) + 60;
    const midi = rootMidi + pentatonic[degree] + (octave - 4) * 12;
    const freq = Tone.Frequency(midi, 'midi').toFrequency();

    this.instruments.bell.frequency.value = freq;
    this.instruments.bell.volume.value = vol - 2;
    this.instruments.bell.triggerAttackRelease('2n');
  }

  _triggerElectronic(zone, velocity, vol) {
    const note = this._zoneToNote(zone);
    this.instruments.electroSynth.volume.value = vol;
    this.instruments.electroSynth.triggerAttackRelease(note, '8n');

    // Add noise texture on certain zones
    if (['kick', 'snare', 'pad'].includes(zone.id)) {
      this.instruments.noise.volume.value = vol - 10;
      this.instruments.noise.triggerAttackRelease('4n');
    }
  }

  _updateSynthNote(hand, note) {
    const synth = this.synthVoices[hand];
    if (!synth) return;

    if (this.activeSynthNotes[hand] !== note) {
      if (this.activeSynthNotes[hand]) {
        synth.triggerRelease();
      }
      synth.triggerAttack(note);
      this.activeSynthNotes[hand] = note;
    }
  }

  _releaseActiveSynths() {
    for (const hand of ['left', 'right']) {
      if (this.activeSynthNotes[hand] && this.synthVoices[hand]) {
        this.synthVoices[hand].triggerRelease();
        this.activeSynthNotes[hand] = null;
      }
    }
  }

  _heightToNote(height, minOctave, maxOctave) {
    const scale = SCALES[this.currentScale] || SCALES.major;
    const rootIndex = ROOT_NOTES.indexOf(this.currentRoot);
    const octaveRange = maxOctave - minOctave + 1;
    const totalNotes = scale.length * octaveRange;
    const noteIndex = Math.floor(height * (totalNotes - 1));
    const degree = noteIndex % scale.length;
    const octave = minOctave + Math.floor(noteIndex / scale.length);
    const semitone = scale[degree];
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const noteName = noteNames[(rootIndex + semitone) % 12];
    return `${noteName}${octave}`;
  }

  _zoneToNote(zone) {
    const scale = SCALES[this.currentScale] || SCALES.major;
    const zoneIndex = this._zoneToIndex(zone.id);
    const degree = zoneIndex % scale.length;
    const octave = 3 + Math.floor(zoneIndex / scale.length);
    const rootIndex = ROOT_NOTES.indexOf(this.currentRoot);
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const noteName = noteNames[(rootIndex + scale[degree]) % 12];
    return `${noteName}${octave}`;
  }

  _zoneToIndex(zoneId) {
    const order = ['kick', 'snare', 'tom', 'synthLow', 'pad', 'synthHigh', 'hihat', 'crash', 'cymbal'];
    return order.indexOf(zoneId) || 0;
  }
}
