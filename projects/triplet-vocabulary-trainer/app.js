import { DrumSampleLibrary, pushOrderedVelocities } from '../rhythm-explorer/drum-sample-kit.js?v=20261005-metadata-no-store-1';
import { DRUM_HIDDEN_TRIPLET_SPELLINGS, addDrumStepElement, renderedDrumStems, renderedStemForNote, renderedTupletBracketCenter, translateDrumNoteStemToX } from '../rhythm-explorer/drum-notation-core.js?v=20261111-middle-stem-3';
import { renderReducedTripletSequence } from '../rhythm-explorer/reduced-triplet-renderer.js?v=20261111-middle-stem-3';
import { boostedAudioOutput, recoverPlaybackContext, requestMediaPlaybackSession } from '../shared/audio-output.js?v=20261210-audio-recovery';
import { createScreenWakeLock } from '../shared/screen-wake-lock.js?v=20260911-1';
import { DRUM_SAMPLE_CATALOG_URL } from '../shared/drum-sample-catalog.js';
import { FIXED_DRUM_SAMPLE_KIT_IDS, alternatingClosedHiHatArticulation, closedHiHatMidiNote } from '../shared/drum-sample-orchestration.js?v=20261010-ride-tip-1';
import { EXTENDED_PATTERNS, TRIPLET_MASKS, calibratedVisualTime, calibrationOffsetSeconds, choosePatternAvoiding, commitPracticeMisses, consistentCalibrationOffset, createPracticeScore, expirePracticeHits, expirePracticeTargets, fatBeatsVelocityProfile, formatPracticeDuration, midiPracticeHitAccepted, nextCardStartEvent, practiceAccuracy, practiceTimingWindows, practiceTouchExceededThreshold, randomChoiceWithEmphasis, randomExtendedPatternPair, randomTripletMasks, recoveryHitTarget, recoveryPulseRoles, rideCompingTimekeeper, rideCompingVelocityProfile, rolesForExtendedBar, rolesForFatBeats, rolesForKickVocabulary, rolesForKickVocabulary12, rolesForKickPolyrhythm, kickVocabularyBreakBar, rolesForKickVocabulary2, rolesForRideVocabulary, rolesForTripletMasks, scorePracticeTap, systematicPatternCombinations, systematicPatternStep, trainerEventPosition, trainerPlaybackPlan, trainerResumeEventNumber, tripletMasksForRoles, updateAuditionQueue, usesMidTomVocabularyMelody, vanishCoveredSteps } from './trainer-core.js?v=20261116-mid-tom-vocabulary-1';

const MELODIES = [
  ['A','B','B','A','B','B'], ['A','B','A','A','B','B'], ['A','A','B','A','B','B'],
  ['A','B','B','A','B','A'], ['A','B','A','A','B','A'], ['A','A','B','A','B','A'],
  ['A','B','A','B','A','B'], ['A','B','B','A','A','B'], ['A','A','B','A','A','B']
];
const $ = selector => document.querySelector(selector);
const cards = [...document.querySelectorAll('.melody-card')];
const selectors = cards.map(card => card.querySelector('.card-pattern-first'));
const extendedSecondSelectors = cards.map(card => card.querySelector('.card-pattern-second'));
const sampleLibrary = new DrumSampleLibrary(DRUM_SAMPLE_CATALOG_URL);
const DEFAULT_SAMPLE_KIT_ID = 'ludwig-black-beauty-snare-center';
const ENABLED_MELODIES_KEY = 'triplet-vocabulary-enabled-melodies';
const ENABLED_TRIPLETS_KEY = 'triplet-vocabulary-enabled-triplets';
const ENABLED_EXTENDED_KEY = 'triplet-vocabulary-enabled-extended';
const EMPHASIS_KEY = 'triplet-vocabulary-emphasis';
const TRAINER_MODE_KEY = 'triplet-vocabulary-trainer-mode';
const AUTO_SHUFFLE_KEY = 'triplet-vocabulary-auto-shuffle';
const PATTERN_ORDER_KEY = 'triplet-vocabulary-pattern-order';
const METRONOME_KEY = 'triplet-vocabulary-metronome';
const DRUMS_KEY = 'triplet-vocabulary-drums';
const KICK_BREAK_KEY = 'triplet-vocabulary-kick-break';
const FAT_LEAD_IN_KEY = 'triplet-vocabulary-fat-lead-in';
const RIDE_INTRO_PATTERN_KEY = 'triplet-vocabulary-ride-intro-pattern';
const LEGACY_RIDE_QUARTER_INTRO_KEY = 'triplet-vocabulary-ride-quarter-intro';
const SHOW_COUNTING_KEY = 'triplet-vocabulary-show-counting';
const FOLLOW_HIGHLIGHTING_KEY = 'triplet-vocabulary-follow-highlighting';
const VANISH_NOTATION_KEY = 'triplet-vocabulary-vanish-notation';
const VANISH_LEAD_KEY = 'triplet-vocabulary-vanish-lead';
const REPEAT_PATTERN_KEY = 'triplet-vocabulary-repeat-pattern';
const IGNORE_FEET_KEY = 'triplet-vocabulary-ignore-feet';
const IGNORE_GHOSTS_KEY = 'triplet-vocabulary-ignore-ghosts';
const TEMPO_KEY = 'triplet-vocabulary-tempo';
const VELOCITIES_KEY = 'triplet-vocabulary-velocities';
const LATENCY_COMPENSATION_KEY = 'triplet-vocabulary-latency-compensation';
const DEFAULT_VELOCITIES = Object.freeze([16,64,111]);
const ALL_MELODY_INDEXES = MELODIES.map((_, index) => index);
const ALL_EXTENDED_INDEXES = EXTENDED_PATTERNS.map((_,index) => index);
let sampleKit = null;
let kickSampleKit = null;
let midTomSampleKit = null;
let closedHatTipSampleKit = null;
let closedHatEdgeSampleKit = null;
let pedalHatChickSampleKit = null;
let rideTipSampleKit = null;
let sampleKitId = DEFAULT_SAMPLE_KIT_ID;
try { sampleKitId = localStorage.getItem('personal-wiki-drum-snare-kit') || DEFAULT_SAMPLE_KIT_ID; } catch {}
let trainerMode = loadTrainerMode();
let patternOrder = loadPatternOrder();
let enabledMelodies = loadEnabledMelodies();
let enabledTriplets = loadEnabledTriplets();
let enabledExtended = loadEnabledExtended();
let emphasisByMode = loadEmphasis();
let tripletCards = Array.from({ length:3 },() => ['100','100','100','100']);
let extendedCards = Array.from({ length:3 },() => [0,3]);
let fatBeatCards = Array.from({ length:3 },() => [0,3]);
let rideCards = Array.from({ length:3 },(_,slot) => [slot%MELODIES.length,(slot+1)%MELODIES.length]);
let kick12Cards = Array.from({ length:3 },(_,slot) => [slot%MELODIES.length,(slot+1)%MELODIES.length]);
let kickBreakCards = [false,false,false];
let audioContext = null;
let midiAccess = null;
let midiInput = null;
let midiOutput = null;
let playing = false;
let playbackScope = null;
let auditionSlot = null;
let auditionQueue = [];
let auditionEndTimer = null;
let scheduler = null;
let nextEventTime = 0;
let eventNumber = 0;
let lastVanishPosition = null;
let activeSlot = 0;
let queuedRandomize = false;
let activeVelocities = { ghost:DEFAULT_VELOCITIES[0],normal:DEFAULT_VELOCITIES[1],accent:DEFAULT_VELOCITIES[2] };
let practiceScore = createPracticeScore();
let expectedPracticeHits = [];
let deferredPracticeMisses = 0;
let midiActivityTimer = null;
let practiceTouch = null;
let countInBeatsRemaining = 0;
let countInBeat = 0;
let phraseStartTime = null;
const scheduledSources = new Set();
const calibrationSources = new Set();
const visualTimers = new Set();
let practiceHasStarted = false;
let consecutiveExpiredTargets = 0;
let recoveryMode = false;
let recoveryExitQueued = false;
let recoveryCards = [false,false,false];
let recoveryScore = createPracticeScore();
let recoveryExpectedHits = [];
let recoveryCalibration = [];
let latencyCompensation = loadLatencyCompensation();
let calibrationRun = null;
let patternPaint = null;
let suppressPatternClick = false;
let systematicPatternIndex = 0;
let pausedSessionEventNumber = null;
let sessionElapsedMilliseconds = 0;
let sessionStartedAt = null;
let sessionTimer = null;
const screenWakeLock = createScreenWakeLock();

function currentSessionElapsedMilliseconds() {
  return sessionElapsedMilliseconds+(sessionStartedAt === null ? 0 : performance.now()-sessionStartedAt);
}
function updateSessionTime() {
  $('#session-time').textContent = formatPracticeDuration(currentSessionElapsedMilliseconds());
}
function runSessionTimer({ reset = false } = {}) {
  if (reset) sessionElapsedMilliseconds = 0;
  if (sessionStartedAt === null) sessionStartedAt = performance.now();
  clearInterval(sessionTimer);
  sessionTimer = setInterval(updateSessionTime,250);
  updateSessionTime();
}
function pauseSessionTimer() {
  if (sessionStartedAt !== null) {
    sessionElapsedMilliseconds += performance.now()-sessionStartedAt;
    sessionStartedAt = null;
  }
  clearInterval(sessionTimer);
  sessionTimer = null;
  updateSessionTime();
}

function loadLatencyCompensation() {
  try {
    const saved = Number(localStorage.getItem(LATENCY_COMPENSATION_KEY));
    return Number.isFinite(saved) ? Math.max(0,Math.min(.5,saved)) : 0;
  } catch { return 0; }
}
function saveLatencyCompensation(value) {
  latencyCompensation = Math.max(0,Math.min(.5,Number(value) || 0));
  try { localStorage.setItem(LATENCY_COMPENSATION_KEY,String(latencyCompensation)); } catch {}
  updateCalibrationLabel();
}
function updateCalibrationLabel() {
  const milliseconds = Math.round(latencyCompensation*1000);
  $('#calibrate').title = milliseconds
    ? `Calibrate audio, visuals, and input latency (currently ${milliseconds} ms)`
    : 'Calibrate audio, visuals, and input latency';
}

function melodyLabel(index) { return `${index + 1} · ${MELODIES[index].slice(0,3).join('')}-${MELODIES[index].slice(3).join('')}`; }
function extendedLabel(index) {
  const printRole = role => role === 'R' ? '–' : role;
  return `${index + 1} · ${EXTENDED_PATTERNS[index].slice(0,3).map(printRole).join('')}-${EXTENDED_PATTERNS[index].slice(3).map(printRole).join('')}`;
}
function loadTrainerMode() {
  try {
    const saved = localStorage.getItem(TRAINER_MODE_KEY);
    return ['vocabulary','extended','fat','triplets','ride','kick','kick2','kick12','kickpoly'].includes(saved) ? saved : 'vocabulary';
  } catch { return 'vocabulary'; }
}
function loadPatternOrder() {
  try { return localStorage.getItem(PATTERN_ORDER_KEY) === 'systematic' ? 'systematic' : 'random'; }
  catch { return 'random'; }
}
function loadEnabledMelodies() {
  try {
    const saved = JSON.parse(localStorage.getItem(ENABLED_MELODIES_KEY) || 'null');
    const valid = Array.isArray(saved)
      ? saved.filter(index => Number.isInteger(index) && index >= 0 && index < MELODIES.length)
      : [];
    if (valid.length) return new Set(valid);
  } catch {}
  return new Set(ALL_MELODY_INDEXES);
}
function loadEnabledTriplets() {
  try {
    const saved = JSON.parse(localStorage.getItem(ENABLED_TRIPLETS_KEY) || 'null');
    const valid = Array.isArray(saved) ? saved.filter(mask => TRIPLET_MASKS.includes(mask)) : [];
    if (valid.length) return new Set(valid);
  } catch {}
  return new Set(TRIPLET_MASKS);
}
function loadEnabledExtended() {
  try {
    const saved = JSON.parse(localStorage.getItem(ENABLED_EXTENDED_KEY) || 'null');
    const valid = Array.isArray(saved)
      ? saved.filter(index => Number.isInteger(index) && index >= 0 && index < EXTENDED_PATTERNS.length)
      : [];
    const hasFirst = valid.some(index => index < 3);
    const hasSecond = valid.some(index => index >= 3);
    if (hasFirst && hasSecond) return new Set(valid);
  } catch {}
  return new Set(ALL_EXTENDED_INDEXES);
}
function saveEnabledMelodies() {
  try { localStorage.setItem(ENABLED_MELODIES_KEY, JSON.stringify(enabledMelodyIndexes())); } catch {}
}
function saveEnabledTriplets() {
  try { localStorage.setItem(ENABLED_TRIPLETS_KEY,JSON.stringify(enabledTripletMasks())); } catch {}
}
function saveEnabledExtended() {
  try { localStorage.setItem(ENABLED_EXTENDED_KEY,JSON.stringify(enabledExtendedIndexes())); } catch {}
}
function loadEmphasis() {
  try {
    const saved = JSON.parse(localStorage.getItem(EMPHASIS_KEY) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch { return {}; }
}
function saveEmphasis() {
  try { localStorage.setItem(EMPHASIS_KEY,JSON.stringify(emphasisByMode)); } catch {}
}
function setTempo(value, { persist = true } = {}) {
  const tempo = Math.max(20,Math.min(400,Math.round(Number(value) || 100)));
  $('#tempo').value = String(tempo);
  if (persist) {
    try { localStorage.setItem(TEMPO_KEY,String(tempo)); } catch {}
  }
  return tempo;
}
function initializeTempo() {
  let saved = 100;
  try { saved = localStorage.getItem(TEMPO_KEY) || 100; } catch {}
  setTempo(saved,{ persist:false });
}
function persistTempoInput(value) {
  const tempo = Number(value);
  if (!Number.isFinite(tempo) || tempo < 20 || tempo > 400) return;
  try { localStorage.setItem(TEMPO_KEY,String(Math.round(tempo))); } catch {}
}
function enabledMelodyIndexes() { return ALL_MELODY_INDEXES.filter(index => enabledMelodies.has(index)); }
function enabledTripletMasks() { return TRIPLET_MASKS.filter(mask => enabledTriplets.has(mask)); }
function enabledExtendedIndexes() { return ALL_EXTENDED_INDEXES.filter(index => enabledExtended.has(index)); }
function populateSelector(select, preferredIndex) {
  const choices = enabledMelodyIndexes();
  const selected = enabledMelodies.has(preferredIndex) ? preferredIndex : choices[0];
  select.replaceChildren(...choices.map(index => new Option(melodyLabel(index), String(index))));
  select.value = String(selected);
}
function initializeSelectors() {
  selectors.forEach((select, slot) => {
    populateSelector(select, enabledMelodies.has(slot) ? slot : enabledMelodyIndexes()[slot % enabledMelodies.size]);
  });
}
function populateExtendedSelectors() {
  populateExtendedPatternSelectors(extendedCards);
}
function populateFatBeatSelectors() {
  populateExtendedPatternSelectors(fatBeatCards);
}
function populateExtendedPatternSelectors(cardPatterns) {
  const firstChoices = enabledExtendedIndexes().filter(index => index < 3);
  const secondChoices = enabledExtendedIndexes().filter(index => index >= 3);
  selectors.forEach((firstSelect,slot) => {
    const secondSelect = extendedSecondSelectors[slot];
    const preferred = cardPatterns[slot] || [];
    const first = firstChoices.includes(preferred[0]) ? preferred[0] : firstChoices[0];
    const second = secondChoices.includes(preferred[1]) ? preferred[1] : secondChoices[0];
    cardPatterns[slot] = [first,second];
    firstSelect.replaceChildren(...firstChoices.map(index => new Option(extendedLabel(index),String(index))));
    secondSelect.replaceChildren(...secondChoices.map(index => new Option(extendedLabel(index),String(index))));
    firstSelect.value = String(first);
    secondSelect.value = String(second);
    firstSelect.disabled = false;
    secondSelect.disabled = false;
  });
}
function populateMelodyPairSelectors(cardPairs) {
  const choices = enabledMelodyIndexes();
  selectors.forEach((firstSelect,slot) => {
    const secondSelect = extendedSecondSelectors[slot];
    const preferred = cardPairs[slot] || [];
    const first = choices.includes(preferred[0]) ? preferred[0] : choices[0];
    const second = choices.includes(preferred[1]) ? preferred[1] : choices[Math.min(1,choices.length-1)];
    cardPairs[slot] = [first,second];
    firstSelect.replaceChildren(...choices.map(index => new Option(melodyLabel(index),String(index))));
    secondSelect.replaceChildren(...choices.map(index => new Option(melodyLabel(index),String(index))));
    firstSelect.value = String(first);
    secondSelect.value = String(second);
    firstSelect.disabled = false;
    secondSelect.disabled = false;
  });
}
function populateRideSelectors() { populateMelodyPairSelectors(rideCards); }
function populateKick12Selectors() { populateMelodyPairSelectors(kick12Cards); }
function renderTripletFilterNotations() {
  const VF = vexflow();
  if (!VF) return;
  document.querySelectorAll('.triplet-filter-notation').forEach(target => {
    renderReducedTripletSequence({
      Flow:VF,
      target,
      masks:[target.dataset.mask],
      width:82,
      height:100,
      staveY:20,
      gridLeft:7,
      gridRight:75
    });
    const svg = target.querySelector('svg');
    svg?.setAttribute('viewBox','0 0 82 100');
    svg?.setAttribute('preserveAspectRatio','xMidYMid meet');
  });
}
function patternFilterOption(value,labelText,checked,tripletMask = '',displayText = labelText) {
  const label = document.createElement('label');
  label.title = labelText;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = String(value);
  input.checked = checked;
  input.setAttribute('aria-label',`Include ${labelText}`);
  label.append(input);
  if (tripletMask) {
    label.classList.add('triplet-filter-option');
    const notation = document.createElement('span');
    notation.className = 'triplet-filter-notation drum-render';
    notation.dataset.mask = tripletMask;
    notation.setAttribute('aria-hidden','true');
    const accessible = document.createElement('span');
    accessible.className = 'visually-hidden';
    accessible.textContent = labelText;
    label.append(notation,accessible);
  } else {
    const text = document.createElement('span');
    text.textContent = displayText;
    label.append(text);
  }
  return label;
}
function initializePatternFilter() {
  const container = $('#melody-filter-options');
  const isTriplets = trainerMode === 'triplets';
  const isExtended = trainerMode === 'extended' || trainerMode === 'fat';
  $('.melody-filter-label').textContent = isTriplets ? 'Triplets' : isExtended ? 'Patterns' : 'Melodies';
  container.setAttribute('aria-label',isTriplets ? 'Enabled triplet cells' : isExtended ? 'Enabled extended patterns' : 'Enabled triplet melodies');
  const options = isTriplets
    ? TRIPLET_MASKS.map(mask => patternFilterOption(mask,`triplet ${mask.split('').join(' ')}`,enabledTriplets.has(mask),mask))
    : isExtended
      ? ALL_EXTENDED_INDEXES.map(index => patternFilterOption(index,extendedLabel(index),enabledExtended.has(index),'',String(index+1)))
      : ALL_MELODY_INDEXES.map(index => patternFilterOption(index,melodyLabel(index),enabledMelodies.has(index),'',String(index+1)));
  if (isExtended) {
    const divider = document.createElement('span');
    divider.className = 'pattern-group-divider';
    divider.setAttribute('aria-hidden','true');
    options.splice(3,0,divider);
  }
  container.replaceChildren(...options);
  if (isTriplets) renderTripletFilterNotations();
  populateEmphasis();
}
function emphasisChoices() {
  if (trainerMode === 'triplets') return enabledTripletMasks().map(value => ({
    value,
    label:`${value} · ${[...value].map(bit => bit === '1' ? 'A' : 'B').join('')}`
  }));
  if (trainerMode === 'extended' || trainerMode === 'fat') return enabledExtendedIndexes().map(value => ({ value:String(value),label:extendedLabel(value) }));
  return enabledMelodyIndexes().map(value => ({ value:String(value),label:melodyLabel(value) }));
}
function currentEmphasis() {
  const saved = emphasisByMode[trainerMode];
  const choices = emphasisChoices();
  const match = choices.find(choice => choice.value === String(saved));
  if (!match) return null;
  return trainerMode === 'triplets' ? match.value : Number(match.value);
}
function populateEmphasis() {
  const select = $('#emphasis');
  const emphasis = currentEmphasis();
  if (emphasis === null && emphasisByMode[trainerMode] !== undefined && emphasisByMode[trainerMode] !== '') {
    emphasisByMode[trainerMode] = '';
    saveEmphasis();
  }
  select.replaceChildren(new Option('None',''),...emphasisChoices().map(choice => new Option(choice.label,choice.value)));
  select.value = emphasis === null ? '' : String(emphasis);
}
function changeEnabledPatterns(event) {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;
  const extendedMode = trainerMode === 'extended' || trainerMode === 'fat';
  const enabled = trainerMode === 'triplets' ? enabledTriplets : extendedMode ? enabledExtended : enabledMelodies;
  const extendedGroupWouldBeEmpty = extendedMode && !input.checked &&
    enabledExtendedIndexes().filter(index => Number(input.value) < 3 ? index < 3 : index >= 3).length === 1;
  if ((!input.checked && enabled.size === 1) || extendedGroupWouldBeEmpty) {
    input.checked = true;
    setStatus(`Keep at least one ${trainerMode === 'triplets' ? 'triplet' : extendedMode ? 'pattern in each group' : 'melody'} enabled.`);
    return;
  }
  if (playing) stop();
  if (trainerMode === 'triplets') {
    if (input.checked) enabledTriplets.add(input.value); else enabledTriplets.delete(input.value);
    saveEnabledTriplets();
    generateAll();
  } else if (extendedMode) {
    const index = Number(input.value);
    if (input.checked) enabledExtended.add(index); else enabledExtended.delete(index);
    saveEnabledExtended();
    if (trainerMode === 'fat') populateFatBeatSelectors();
    else populateExtendedSelectors();
    generateAll();
  } else {
    const index = Number(input.value);
    if (input.checked) enabledMelodies.add(index); else enabledMelodies.delete(index);
    saveEnabledMelodies();
    if (trainerMode === 'ride') populateRideSelectors();
    else if (trainerMode === 'kick12') populateKick12Selectors();
    else selectors.forEach(select => populateSelector(select,Number(select.value)));
    if (systematicOrderActive()) generateAll();
    else renderAll();
  }
  populateEmphasis();
  setStatus('');
}
function beginPatternPaint(event) {
  if (!event.isPrimary || (event.button !== undefined && event.button !== 0)) return;
  const input = event.target.closest('label')?.querySelector('input[type="checkbox"]');
  if (!input || !$('#melody-filter-options').contains(input)) return;
  event.preventDefault();
  suppressPatternClick = true;
  patternPaint = { pointerId:event.pointerId, checked:!input.checked, visited:new Set() };
  $('#melody-filter-options').setPointerCapture?.(event.pointerId);
  paintPatternInput(input);
}
function paintPatternInput(input) {
  if (!patternPaint || !input || patternPaint.visited.has(input)) return;
  patternPaint.visited.add(input);
  if (input.checked === patternPaint.checked) return;
  input.checked = patternPaint.checked;
  changeEnabledPatterns({ target:input });
}
function continuePatternPaint(event) {
  if (!patternPaint || event.pointerId !== patternPaint.pointerId) return;
  event.preventDefault();
  const target = document.elementFromPoint(event.clientX,event.clientY);
  const input = target?.closest?.('label')?.querySelector('input[type="checkbox"]');
  if (input && $('#melody-filter-options').contains(input)) paintPatternInput(input);
}
function endPatternPaint(event) {
  if (!patternPaint || event.pointerId !== patternPaint.pointerId) {
    if (event.type === 'pointercancel') suppressPatternClick = false;
    return;
  }
  patternPaint = null;
  if (event.type === 'pointercancel') suppressPatternClick = false;
  else {
    // Touch browsers may dispatch the compatibility click well after pointerup.
    // Keep it suppressed long enough that it cannot toggle the checkbox back to
    // its original value after pointer painting handled the tap.
    setTimeout(() => { suppressPatternClick = false; },700);
  }
}
function initializeAutoShuffle() {
  try {
    const saved = localStorage.getItem(AUTO_SHUFFLE_KEY);
    $('#auto-randomize').checked = saved === null ? true : saved === 'true';
  } catch {
    $('#auto-randomize').checked = true;
  }
}
function loadBooleanPreference(key, fallback = true) {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : saved === 'true';
  } catch {
    return fallback;
  }
}
function loadRideIntroPattern() {
  try {
    const saved = localStorage.getItem(RIDE_INTRO_PATTERN_KEY);
    if (['none','quarters','spang'].includes(saved)) return saved;
    return localStorage.getItem(LEGACY_RIDE_QUARTER_INTRO_KEY) === 'true' ? 'quarters' : 'none';
  } catch {
    return 'none';
  }
}
function vanishLead() {
  return Math.max(1,Math.min(12,Math.floor(Number($('#vanish-lead').value) || 1)));
}
function syncVanishControls() {
  const lead = vanishLead();
  $('#vanish-lead').disabled = !$('#vanish-notation').checked;
  $('#vanish-lead-output').textContent = `${lead} ${lead === 1 ? 'note' : 'notes'}`;
}
function initializeDisplayOptions() {
  $('#show-counting').checked = loadBooleanPreference(SHOW_COUNTING_KEY,false);
  $('#follow-highlighting').checked = loadBooleanPreference(FOLLOW_HIGHLIGHTING_KEY);
  $('#vanish-notation').checked = loadBooleanPreference(VANISH_NOTATION_KEY,false);
  try {
    $('#vanish-lead').value = String(Math.max(1,Math.min(12,Math.floor(Number(localStorage.getItem(VANISH_LEAD_KEY)) || 1))));
  } catch {
    $('#vanish-lead').value = '1';
  }
  syncVanishControls();
  try {
    const saved = localStorage.getItem(REPEAT_PATTERN_KEY);
    $('#repeat-count').value = saved === 'true' ? '2' : saved === 'false' || saved === null ? '1' : String(Math.max(1,Math.min(16,Number(saved) || 1)));
  } catch {
    $('#repeat-count').value = '1';
  }
  $('#metronome').checked = loadBooleanPreference(METRONOME_KEY,false);
  $('#drums').checked = loadBooleanPreference(DRUMS_KEY,true);
  $('#kick-break').checked = loadBooleanPreference(KICK_BREAK_KEY,false);
  $('#fat-lead-in').checked = loadBooleanPreference(FAT_LEAD_IN_KEY,true);
  $('#ride-intro-pattern').value = loadRideIntroPattern();
  $('#ignore-feet').checked = loadBooleanPreference(IGNORE_FEET_KEY,true);
  $('#ignore-ghosts').checked = loadBooleanPreference(IGNORE_GHOSTS_KEY,true);
}
function repeatCount() {
  return Math.max(1,Math.min(16,Number($('#repeat-count').value) || 1));
}
function kickBreakForSlotOccurrence(referenceEvent,slot) {
  const occurrenceStart = nextCardStartEvent(
    referenceEvent,
    slot,
    stepsPerCard(),
    activeCardCount(),
    repeatCount()
  );
  return kickVocabularyBreakBar(occurrenceStart,$('#kick-break').checked,repeatCount());
}
function initializeKickBreakCards(referenceEvent) {
  if (trainerMode !== 'kick12') return;
  let changed = false;
  for (let slot = 0; slot < activeCardCount(); slot += 1) {
    const breakBar = kickBreakForSlotOccurrence(referenceEvent,slot);
    if (kickBreakCards[slot] === breakBar) continue;
    kickBreakCards[slot] = breakBar;
    changed = true;
  }
  if (changed) renderAll();
}
function prepareCompletedKickBreakCard(slot) {
  if (trainerMode !== 'kick12') return;
  const breakBar = kickBreakForSlotOccurrence(eventNumber,slot);
  if (kickBreakCards[slot] === breakBar) return;
  kickBreakCards[slot] = breakBar;
  queueCardRender(slot,nextEventTime);
}
function selectedPattern(slot) {
  if (recoveryCards[slot]) return recoveryPulseRoles(stepsPerCard());
  if (trainerMode === 'kickpoly') return rolesForKickPolyrhythm();
  if (trainerMode === 'triplets') return rolesForTripletMasks(tripletCards[slot]);
  if (trainerMode === 'extended') return rolesForExtendedBar(extendedCards[slot]);
  if (trainerMode === 'fat') return rolesForFatBeats(fatBeatCards[slot],{ leadIn:fatLeadInEnabled() });
  if (trainerMode === 'kick12') {
    const [first,second] = kick12Cards[slot];
    if (kickBreakCards[slot]) return rolesForKickVocabulary(MELODIES[first] || MELODIES[0]);
    return rolesForKickVocabulary12(MELODIES[first] || MELODIES[0],MELODIES[second] || MELODIES[0]);
  }
  if (trainerMode === 'ride') {
    const [first,second] = rideCards[slot];
    return rolesForRideVocabulary(
      MELODIES[first] || MELODIES[0],
      MELODIES[second] || MELODIES[0],
      { intro:rideIntroPattern() }
    );
  }
  const melody = MELODIES[Number(selectors[slot].value)] || MELODIES[0];
  if (trainerMode === 'kick') return rolesForKickVocabulary(melody);
  if (trainerMode === 'kick2') return rolesForKickVocabulary2(melody);
  return melody;
}
function selectedMasks(slot) {
  return tripletMasksForRoles(selectedPattern(slot));
}
function activeCardCount() { return 3; }
function fatLeadInEnabled() { return $('#fat-lead-in').checked; }
function rideIntroPattern() { return ['quarters','spang'].includes($('#ride-intro-pattern').value) ? $('#ride-intro-pattern').value : 'none'; }
function rideIntroEnabled() { return rideIntroPattern() !== 'none'; }
function stepsPerCard() {
  if (trainerMode === 'vocabulary') return 6;
  if (trainerMode === 'fat' && fatLeadInEnabled()) return 24;
  if (trainerMode === 'ride' && rideIntroEnabled()) return 24;
  return 12;
}
function tripletCountForStep(step) {
  return step%3 === 0 ? String(Math.floor(step/3)+1) : step%3 === 1 ? '&' : 'a';
}
function setStatus(message) { $('#status').textContent = message; }
function vexflow() { return window.Vex?.Flow || window.VexFlow; }
let vanishGradientId = 0;
function createVanishSegment(svg,{ left,right,stepCount,startStep = 0 }) {
  if (!svg || !Number.isFinite(left) || !Number.isFinite(right) || right <= left) return null;
  const namespace = 'http://www.w3.org/2000/svg';
  const gradientId = `vanish-gradient-${++vanishGradientId}`;
  const defs = document.createElementNS(namespace,'defs');
  const gradient = document.createElementNS(namespace,'linearGradient');
  gradient.id = gradientId;
  gradient.setAttribute('x1','0');
  gradient.setAttribute('x2','1');
  gradient.setAttribute('y1','0');
  gradient.setAttribute('y2','0');
  const opaque = document.createElementNS(namespace,'stop');
  opaque.setAttribute('offset','0');
  opaque.setAttribute('stop-opacity','1');
  opaque.classList.add('vanish-curtain-stop');
  const transparent = document.createElementNS(namespace,'stop');
  transparent.setAttribute('offset','1');
  transparent.setAttribute('stop-opacity','0');
  transparent.classList.add('vanish-curtain-stop');
  gradient.append(opaque,transparent);
  defs.append(gradient);
  const group = document.createElementNS(namespace,'g');
  group.classList.add('vanish-curtain');
  group.style.display = 'none';
  const solid = document.createElementNS(namespace,'rect');
  solid.classList.add('vanish-curtain-solid');
  const fade = document.createElementNS(namespace,'rect');
  fade.setAttribute('fill',`url(#${gradientId})`);
  const height = svg.getAttribute('height') || '100%';
  [solid,fade].forEach(rect => {
    rect.setAttribute('y','0');
    rect.setAttribute('height',height);
  });
  group.append(solid,fade);
  svg.prepend(defs);
  svg.append(group);
  return {
    group,solid,fade,
    gridLeft:left,
    gridRight:right,
    coverLeft:0,
    coverRight:Number(svg.getAttribute('width')) || right,
    stepCount,
    startStep,
    boundary:null,
    animationFrame:null
  };
}
function kickVanishBounds(notes,width) {
  const anchors = notes.map(note => note.getAbsoluteX?.()).filter(Number.isFinite);
  if (!anchors.length) return { left:24,right:width-18 };
  const leftAnchor = Math.min(...anchors);
  const rightAnchor = Math.max(...anchors);
  const approximateStep = Math.max(8,(rightAnchor-leftAnchor)/9);
  return {
    left:Math.max(8,leftAnchor-approximateStep/2),
    right:Math.min(width-8,rightAnchor+approximateStep*2.5)
  };
}
function sampleKitLabel(definition) {
  return [definition.drum.manufacturer,definition.drum.model,definition.name !== 'center' ? definition.name : ''].filter(Boolean).join(' ');
}
function saveSampleKit() { try { localStorage.setItem('personal-wiki-drum-snare-kit',sampleKitId); } catch {} }
async function populateSampleKits() {
  const select = $('#sound');
  try {
    const definitions = await sampleLibrary.listKits({ midiNote:38 });
    if (!definitions.some(definition => definition.kit_id === sampleKitId)) {
      sampleKitId = definitions.some(definition => definition.kit_id === DEFAULT_SAMPLE_KIT_ID)
        ? DEFAULT_SAMPLE_KIT_ID
        : definitions[0]?.kit_id || '';
    }
    select.replaceChildren(...definitions.map(definition => new Option(sampleKitLabel(definition),definition.kit_id)));
    select.value = sampleKitId;
    select.disabled = !definitions.length;
    if (sampleKitId) saveSampleKit();
  } catch (error) {
    console.warn('Could not load drum sample choices.',error);
    select.replaceChildren(new Option('Samples unavailable',''));
    select.disabled = true;
  }
}
function beamVerticalEdgeAtX(element,x,edge) {
  const box = element.getBBox();
  const coordinates = (element.querySelector('path')?.getAttribute('d') || '')
    .match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (coordinates.length < 8) return edge === 'bottom' ? box.y+box.height : box.y;
  const leftX = coordinates[0];
  const leftY = edge === 'bottom'
    ? Math.max(coordinates[1],coordinates[3])
    : Math.min(coordinates[1],coordinates[3]);
  const rightX = coordinates[4];
  const rightY = edge === 'bottom'
    ? Math.max(coordinates[5],coordinates[7])
    : Math.min(coordinates[5],coordinates[7]);
  if (rightX === leftX) return edge === 'bottom' ? Math.max(leftY,rightY) : Math.min(leftY,rightY);
  const ratio = Math.max(0,Math.min(1,(x-leftX)/(rightX-leftX)));
  return leftY+(rightY-leftY)*ratio;
}
function positionKick2SnareAccents(target,notes) {
  const beams = [...target.querySelectorAll('.vf-beam')].map(element => ({ element,box:element.getBBox() }));
  if (!beams.length) return;
  notes.filter(note => note.trainerPatternAccent).forEach(note => {
    const notehead = note.getSVGElement?.()?.querySelector('.vf-notehead');
    const paths = notehead
      ? [...notehead.children].filter(child => child.tagName.toLowerCase() === 'path')
      : [];
    const accent = paths[1];
    if (!accent) return;
    const accentBox = accent.getBBox();
    const overlapping = beams.filter(({ box }) => (
      accentBox.x+accentBox.width >= box.x && accentBox.x <= box.x+box.width
    ));
    if (!overlapping.length) return;
    const centerX = accentBox.x+accentBox.width/2;
    const beamBottom = Math.max(...overlapping.map(({ element }) => (
      beamVerticalEdgeAtX(element,centerX,'bottom')
    )));
    const shift = Math.max(0,beamBottom+5-accentBox.y);
    if (shift) accent.setAttribute('transform',`translate(0 ${shift})`);
  });
}
function renderKickCard(slot,target,width,{
  roles = selectedPattern(slot),
  showSignature = slot === 0,
  repeatEnd = repeatCount() > 1,
  fullPattern = false
} = {}) {
  const VF = vexflow();
  const height = $('#show-counting').checked ? 180 : 160;
  const renderer = new VF.Renderer(target,VF.Renderer.Backends.SVG);
  renderer.resize(width,height);
  const context = renderer.getContext();
  const stave = new VF.Stave(8,20,width-16);
  stave.addClef('percussion').addTimeSignature('4/4');
  if (repeatEnd && VF.Barline?.type?.REPEAT_END && typeof stave.setEndBarType === 'function') {
    stave.setEndBarType(VF.Barline.type.REPEAT_END);
  }
  stave.setContext(context).draw();
  const renderedSvg = [...target.querySelectorAll('svg')].at(-1);
  const repeatLabel = repeatEnd ? document.createElementNS('http://www.w3.org/2000/svg','text') : null;
  if (repeatLabel) {
    repeatLabel.classList.add('trainer-repeat-count');
    if (repeatCount() === 2) repeatLabel.classList.add('trainer-repeat-count-implicit');
    repeatLabel.dataset.repeatTotal = String(repeatCount());
    repeatLabel.setAttribute('x',String(width-12));
    repeatLabel.setAttribute('y',String(24));
    repeatLabel.setAttribute('text-anchor','end');
    repeatLabel.textContent = `×${repeatCount()}`;
    renderedSvg?.append(repeatLabel);
  }
  if (!showSignature) {
    renderedSvg?.querySelectorAll('.vf-clef,.vf-timesignature').forEach(element => {
      element.style.visibility = 'hidden';
    });
  }

  const recovering = recoveryCards[slot];
  const fatBeats = trainerMode === 'fat' && !recovering;
  const kick2 = trainerMode === 'kick2' && !recovering;
  const kick12 = trainerMode === 'kick12' && !recovering && !kickBreakCards[slot];
  const polyrhythm = trainerMode === 'kickpoly' && !recovering;
  const snareInPattern = kick2 || kick12;
  const patternStartStep = kick2 ? 6 : 0;
  const patternRoles = fullPattern || kick12 ? roles : kick2 ? roles.slice(6,12) : roles.slice(0,6);
  const masks = Array.from({ length:patternRoles.length/3 },(_,group) => patternRoles
    .slice(group*3,group*3+3)
    .map(role => role === 'A' || role === 'K' || (snareInPattern && role === 'S') ? '1' : '0')
    .join(''));
  const patternGroups = masks.map((mask,beat) => {
    const spelling = DRUM_HIDDEN_TRIPLET_SPELLINGS[mask];
    const notes = spelling.events.map(event => {
      const step = patternStartStep+beat*3+event.step;
      const patternSnare = snareInPattern && roles[step] === 'S' && !event.rest;
      const note = new VF.StaveNote({
        clef:'percussion',
        keys:[event.rest ? 'b/4' : recovering || patternSnare ? 'c/5' : 'f/4'],
        duration:`${event.duration}${event.rest ? 'r' : ''}`,
        stem_direction:VF.Stem.DOWN
      });
      note.trainerStep = step;
      note.trainerSlots = event.slots;
      note.trainerCount = event.rest ? '' : tripletCountForStep(step);
      note.trainerHidden = fatBeats && event.rest;
      note.trainerCenterStem = Boolean(event.centerStem);
      if (patternSnare) {
        note.addModifier(new VF.Articulation('a>').setPosition(VF.Modifier.Position.BELOW),0);
        note.trainerPatternAccent = true;
      }
      return note;
    });
    const beamable = notes.filter((note,index) => !spelling.events[index].rest && spelling.events[index].duration === '8');
    return {
      notes,
      beam:beamable.length > 1 ? new VF.Beam(beamable) : null,
      tuplet:spelling.tuplet ? new VF.Tuplet(notes,{
        num_notes:3,
        notes_occupied:2,
        bracketed:true,
        ratioed:false,
        location:VF.Tuplet.LOCATION_BOTTOM
      }) : null
    };
  });
  const patternPaddingNotes = fullPattern || kick12 || fatBeats
    ? []
    : kick2
    ? Array.from({ length:2 },(_,beat) => {
      const kick = beat === 0;
      const note = new VF.StaveNote({
        clef:'percussion',keys:[kick ? 'f/4' : 'b/4'],duration:`4${kick ? '' : 'r'}`,stem_direction:VF.Stem.DOWN
      });
      note.trainerStep = beat*3;
      note.trainerSlots = 3;
      note.trainerHidden = !kick;
      note.trainerCount = kick ? '1' : '';
      return note;
    })
    : Array.from({ length:2 },(_,index) => {
      const note = new VF.StaveNote({
        clef:'percussion',keys:['b/4'],duration:'4r',stem_direction:VF.Stem.DOWN
      });
      note.trainerStep = 6+index*3;
      note.trainerSlots = 3;
      note.trainerHidden = true;
      return note;
    });
  const patternNotes = kick2
    ? [...patternPaddingNotes,...patternGroups.flatMap(group => group.notes)]
    : [...patternGroups.flatMap(group => group.notes),...patternPaddingNotes];
  const grooveNotes = Array.from({ length:4 },(_,beat) => {
    const landing = recovering ? beat >= 2 : beat === 2;
    const silent = recovering && beat < 2;
    const keys = polyrhythm ? ['c/5'] : silent
      ? ['b/4']
      : recovering
        ? ['c/5']
        : landing && !snareInPattern ? ['c/5','f/5/x2'] : ['f/5/x2'];
    const note = new VF.StaveNote({
      clef:'percussion',keys,duration:silent ? '4r' : '4',stem_direction:VF.Stem.UP
    });
    note.trainerStep = beat*3;
    note.trainerSlots = 3;
    note.trainerHidden = recovering && silent;
    if (!recovering && !polyrhythm && landing && !snareInPattern) {
      const accent = new VF.Articulation('a>').setPosition(VF.Modifier.Position.ABOVE);
      note.addModifier(accent,0);
      note.trainerCount = '3';
    } else if (recovering && landing) {
      note.trainerCount = String(beat+1);
    }
    return note;
  });
  const patternVoice = new VF.Voice({ num_beats:4,beat_value:4 }).setMode(VF.Voice.Mode.SOFT);
  const grooveVoice = new VF.Voice({ num_beats:4,beat_value:4 }).setMode(VF.Voice.Mode.SOFT);
  patternVoice.addTickables(patternNotes);
  grooveVoice.addTickables(grooveNotes);
  const voices = [patternVoice,grooveVoice];
  new VF.Formatter().joinVoices(voices).format(voices,Math.max(150,width-112));
  voices.forEach(voice => voice.draw(context,stave));
  patternGroups.forEach(group => group.beam?.setContext(context).draw());
  positionKick2SnareAccents(renderedSvg,patternNotes);
  patternGroups.forEach(group => {
    if (!group.tuplet) return;
    const groupCount = renderedSvg.querySelectorAll('.vf-tuplet').length;
    const openedGroup = typeof context.openGroup === 'function' ? context.openGroup('tuplet') : null;
    group.tuplet.setContext(context).draw();
    if (typeof context.closeGroup === 'function') context.closeGroup();
    const renderedGroup = renderedSvg.querySelectorAll('.vf-tuplet')[groupCount] || openedGroup;
    const centerX = renderedTupletBracketCenter(renderedGroup);
    if (Number.isFinite(centerX)) {
      group.notes.filter(note => note.trainerCenterStem).forEach(note => {
        translateDrumNoteStemToX(note,centerX);
      });
    }
  });
  if ($('#show-counting').checked) {
    const svg = renderedSvg;
    [...patternNotes,...grooveNotes].filter(note => note.trainerCount).forEach(note => {
      const annotation = document.createElementNS('http://www.w3.org/2000/svg','text');
      annotation.classList.add('reduced-triplet-annotation');
      annotation.setAttribute('x',String(note.getAbsoluteX()));
      annotation.setAttribute('y',String(height-8));
      annotation.setAttribute('text-anchor','middle');
      annotation.setAttribute('font-family','Arial, sans-serif');
      annotation.setAttribute('font-size','9');
      annotation.textContent = note.trainerCount;
      svg.append(annotation);
    });
  }

  const stepElements = Array.from({ length:roles.length },() => []);
  const stems = renderedDrumStems(renderedSvg,VF.StaveNote.STEM_UP,VF.StaveNote.STEM_DOWN);
  [...patternNotes,...grooveNotes].forEach(note => {
    const element = note.getSVGElement?.();
    if (note.trainerHidden) {
      element?.classList.add('drum-hidden-playback-note');
      return;
    }
    element?.classList.add('drum-step');
    const coveredSteps = Array.from({ length:note.trainerSlots || 1 },(_,offset) => note.trainerStep+offset)
      .filter(step => step < stepElements.length);
    coveredSteps.forEach(step => addDrumStepElement(stepElements,step,element));
    const stem = renderedStemForNote(stems,note);
    if (stem) {
      stem.classList.add('drum-step-stem');
      coveredSteps.forEach(step => addDrumStepElement(stepElements,step,stem));
    }
  });
  const bounds = kickVanishBounds(grooveNotes,width);
  return {
    stepElements,
    repeatBarlineElements:[...(renderedSvg?.querySelectorAll('.vf-stavebarline') || [])].slice(-1),
    repeatLabel,
    vanishSegment:createVanishSegment(renderedSvg,{ ...bounds,stepCount:roles.length })
  };
}
function renderReducedCardMeasure(target,width,masks,{
  notehead = '',
  repeatEnd = false,
  desiredGridWidth = 520,
  cellGap = 8
} = {}) {
  const VF = vexflow();
  const availableLeft = 14;
  const availableRight = width-10;
  const gridWidth = Math.min(desiredGridWidth,availableRight-availableLeft);
  const gridLeft = (width-gridWidth)/2;
  const rendered = renderReducedTripletSequence({
    Flow:VF,
    target,
    masks,
    width,
    height:90,
    staveY:20,
    gridLeft,
    gridRight:gridLeft+gridWidth,
    cellGap,
    notehead,
    annotationForStep:$('#show-counting').checked ? tripletCountForStep : null,
    repeatEnd,
    repeatCount:repeatCount()
  });
  const stepCount = masks.length*3;
  const stepElements = Array.from({ length:stepCount }, () => []);
  const renderedSvg = [...target.querySelectorAll('svg')].at(-1);
  const stems = renderedDrumStems(renderedSvg,VF.StaveNote.STEM_UP,VF.StaveNote.STEM_DOWN);
  rendered.notes.forEach(note => {
    note.trainerEvent = note.reducedTripletEvent;
    note.trainerStep = note.reducedTripletStep;
    const element = note.getSVGElement?.();
    const coveredSteps = Array.from({ length:note.trainerEvent.slots },(_,offset) => note.trainerStep+offset)
      .filter(step => step < stepCount);
    element?.classList.add('drum-step');
    coveredSteps.forEach(step => addDrumStepElement(stepElements,step,element));
    const stem = renderedStemForNote(stems,note);
    if (stem) {
      stem.classList.add('drum-step-stem');
      coveredSteps.forEach(step => addDrumStepElement(stepElements,step,stem));
    }
  });
  return {
    stepElements,
    repeatBarlineElements:rendered.repeatBarlineElements,
    repeatLabel:rendered.repeatLabel,
    vanishSegment:createVanishSegment(renderedSvg,{
      left:gridLeft,
      right:gridLeft+gridWidth,
      stepCount
    })
  };
}
function renderCard(slot) {
  const VF = vexflow();
  const target = cards[slot].querySelector('.notation');
  target.replaceChildren();
  cards[slot].vanishSegments = [];
  if (!VF) { target.textContent = 'Notation could not load.'; return; }
  const width = Math.max(290, Math.floor(target.clientWidth || 360));
  if (trainerMode === 'fat') {
    const roles = selectedPattern(slot);
    if (!fatLeadInEnabled()) {
      const rendered = renderKickCard(slot,target,width,{ roles,fullPattern:true });
      cards[slot].stepElements = rendered.stepElements;
      cards[slot].repeatBarlineElements = rendered.repeatBarlineElements;
      cards[slot].repeatLabel = rendered.repeatLabel;
      cards[slot].vanishSegments = [rendered.vanishSegment].filter(Boolean);
      return;
    }
    const firstMeasure = renderKickCard(slot,target,width,{
      roles:roles.slice(0,12),
      showSignature:slot === 0,
      repeatEnd:false,
      fullPattern:true
    });
    const secondMeasure = renderKickCard(slot,target,width,{
      roles:roles.slice(12,24),
      showSignature:false,
      repeatEnd:repeatCount() > 1,
      fullPattern:true
    });
    cards[slot].stepElements = [...firstMeasure.stepElements,...secondMeasure.stepElements];
    cards[slot].repeatBarlineElements = secondMeasure.repeatBarlineElements;
    cards[slot].repeatLabel = secondMeasure.repeatLabel;
    if (secondMeasure.vanishSegment) secondMeasure.vanishSegment.startStep = firstMeasure.stepElements.length;
    cards[slot].vanishSegments = [firstMeasure.vanishSegment,secondMeasure.vanishSegment].filter(Boolean);
    return;
  }
  if (trainerMode === 'kick' || trainerMode === 'kick2' || trainerMode === 'kick12' || trainerMode === 'kickpoly') {
    const rendered = renderKickCard(slot,target,width,{ fullPattern:trainerMode === 'kickpoly' });
    cards[slot].stepElements = rendered.stepElements;
    cards[slot].repeatBarlineElements = rendered.repeatBarlineElements;
    cards[slot].repeatLabel = rendered.repeatLabel;
    cards[slot].vanishSegments = [rendered.vanishSegment].filter(Boolean);
    return;
  }
  if (trainerMode === 'ride') {
    const masks = selectedMasks(slot);
    if (!rideIntroEnabled()) {
      const rendered = renderReducedCardMeasure(target,width,masks,{
        notehead:'x2',
        repeatEnd:repeatCount() > 1
      });
      cards[slot].stepElements = rendered.stepElements;
      cards[slot].repeatBarlineElements = rendered.repeatBarlineElements;
      cards[slot].repeatLabel = rendered.repeatLabel;
      cards[slot].vanishSegments = [rendered.vanishSegment].filter(Boolean);
      return;
    }
    const firstMeasure = renderReducedCardMeasure(target,width,masks.slice(0,4),{
      notehead:'x2'
    });
    const secondMeasure = renderReducedCardMeasure(target,width,masks.slice(4,8),{
      notehead:'x2',
      repeatEnd:repeatCount() > 1
    });
    cards[slot].stepElements = [...firstMeasure.stepElements,...secondMeasure.stepElements];
    cards[slot].repeatBarlineElements = secondMeasure.repeatBarlineElements;
    cards[slot].repeatLabel = secondMeasure.repeatLabel;
    if (secondMeasure.vanishSegment) secondMeasure.vanishSegment.startStep = firstMeasure.stepElements.length;
    cards[slot].vanishSegments = [firstMeasure.vanishSegment,secondMeasure.vanishSegment].filter(Boolean);
    return;
  }
  const masks = selectedMasks(slot);
  const fourTripletBar = trainerMode !== 'vocabulary';
  const rendered = renderReducedCardMeasure(target,width,masks,{
    notehead:trainerMode === 'ride' ? 'x2' : '',
    repeatEnd:repeatCount() > 1,
    desiredGridWidth:fourTripletBar ? 520 : 308,
    cellGap:fourTripletBar ? 8 : 12
  });
  cards[slot].stepElements = rendered.stepElements;
  cards[slot].repeatBarlineElements = rendered.repeatBarlineElements;
  cards[slot].repeatLabel = rendered.repeatLabel;
  cards[slot].vanishSegments = [rendered.vanishSegment].filter(Boolean);
}
function renderAll() {
  cards.forEach((card,slot) => {
    if (slot < activeCardCount()) renderCard(slot);
    else {
      card.querySelector('.notation').replaceChildren();
      card.stepElements = [];
      card.repeatBarlineElements = [];
      card.repeatLabel = null;
      card.vanishSegments = [];
    }
  });
  updatePositions(activeSlot);
  if (lastVanishPosition) updateVanishCurtains(lastVanishPosition.slot,lastVanishPosition.step);
}
function paintVanishBoundary(segment,boundary) {
  const stepWidth = (segment.gridRight-segment.gridLeft)/segment.stepCount;
  const fadeWidth = Math.min(32,stepWidth*.65,Math.max(0,boundary-segment.coverLeft));
  const solidWidth = Math.max(0,boundary-fadeWidth-segment.coverLeft);
  segment.solid.setAttribute('x',String(segment.coverLeft));
  segment.solid.setAttribute('width',String(solidWidth));
  segment.fade.setAttribute('x',String(segment.coverLeft+solidWidth));
  segment.fade.setAttribute('width',String(fadeWidth));
  segment.boundary = boundary;
}
function animateVanishBoundary(segment,targetBoundary) {
  if (segment.animationFrame !== null) cancelAnimationFrame(segment.animationFrame);
  if (!Number.isFinite(segment.boundary)) {
    paintVanishBoundary(segment,targetBoundary);
    return;
  }
  const startBoundary = segment.boundary;
  const startTime = performance.now();
  const duration = Math.max(50,eventDuration()*900);
  const tick = now => {
    const progress = Math.min(1,(now-startTime)/duration);
    paintVanishBoundary(segment,startBoundary+(targetBoundary-startBoundary)*progress);
    if (progress < 1) segment.animationFrame = requestAnimationFrame(tick);
    else segment.animationFrame = null;
  };
  segment.animationFrame = requestAnimationFrame(tick);
}
function updateVanishSegment(segment,coveredSteps,animate = false) {
  const localCoverage = Math.max(0,Math.min(segment.stepCount,coveredSteps-segment.startStep));
  if (!$('#vanish-notation').checked || localCoverage <= 0) {
    if (segment.animationFrame !== null) cancelAnimationFrame(segment.animationFrame);
    segment.animationFrame = null;
    segment.boundary = segment.coverLeft;
    segment.group.style.display = 'none';
    return;
  }
  const totalWidth = segment.gridRight-segment.gridLeft;
  const stepWidth = totalWidth/segment.stepCount;
  const fadeWidth = Math.min(32,stepWidth*.65);
  const targetBoundary = localCoverage >= segment.stepCount
    ? segment.coverRight+fadeWidth
    : Math.min(
      segment.coverRight+fadeWidth,
      segment.gridLeft+totalWidth*(localCoverage/segment.stepCount)+stepWidth*.35+fadeWidth
    );
  segment.group.style.display = '';
  if (animate) animateVanishBoundary(segment,targetBoundary);
  else paintVanishBoundary(segment,targetBoundary);
}
function clearVanishCurtains(forgetPosition = true) {
  cards.forEach(card => card.vanishSegments?.forEach(segment => {
    if (segment.animationFrame !== null) cancelAnimationFrame(segment.animationFrame);
    segment.animationFrame = null;
    segment.boundary = null;
    segment.group.style.display = 'none';
  }));
  if (forgetPosition) lastVanishPosition = null;
}
function updateVanishCurtains(slot,step,animate = false) {
  lastVanishPosition = { slot,step };
  if (!$('#vanish-notation').checked) {
    clearVanishCurtains(false);
    return;
  }
  const cardSteps = stepsPerCard();
  const cardCount = activeCardCount();
  cards.forEach((card,targetSlot) => {
    if (targetSlot >= cardCount) return;
    const coveredSteps = vanishCoveredSteps({
      currentSlot:slot,
      currentStep:step,
      targetSlot,
      cardSteps,
      cardCount,
      leadSteps:vanishLead()
    });
    card.vanishSegments?.forEach(segment => updateVanishSegment(segment,coveredSteps,animate));
  });
}
function updateModeUI() {
  document.body.dataset.trainerMode = trainerMode;
  document.body.dataset.fatLeadIn = String(fatLeadInEnabled());
  document.body.dataset.rideIntroEnabled = String(rideIntroEnabled());
  $('#trainer-mode').value = trainerMode;
  const ignoreFeet = $('#ignore-feet');
  if (trainerMode === 'fat' || trainerMode === 'kick' || trainerMode === 'kick2' || trainerMode === 'kick12' || trainerMode === 'kickpoly') {
    ignoreFeet.checked = false;
    ignoreFeet.disabled = true;
    ignoreFeet.closest('label').title = 'Kick strokes are scoring input in Kick mode';
  } else {
    ignoreFeet.checked = loadBooleanPreference(IGNORE_FEET_KEY,true);
    ignoreFeet.disabled = false;
    ignoreFeet.closest('label').title = 'Ignore incoming kick and pedal-hi-hat MIDI notes when scoring';
  }
  cards.forEach((card,slot) => {
    card.hidden = slot >= activeCardCount();
    card.querySelector('.card-kind').textContent = trainerMode === 'kickpoly' ? '3:2 · Kick / Snare' : trainerMode === 'triplets'
      ? `Bar ${slot+1}`
      : trainerMode === 'extended' || trainerMode === 'fat' || trainerMode === 'ride' || trainerMode === 'kick12' ? `Bar ${slot+1}` : 'Melody';
  });
  if (trainerMode === 'extended') populateExtendedSelectors();
  else if (trainerMode === 'fat') populateFatBeatSelectors();
  else if (trainerMode === 'ride') populateRideSelectors();
  else if (trainerMode === 'kick12') populateKick12Selectors();
  else if (trainerMode === 'vocabulary' || trainerMode === 'kick' || trainerMode === 'kick2') selectors.forEach(select => {
    select.disabled = false;
    populateSelector(select,Number(select.value));
  });
  else selectors.forEach(select => { select.disabled = false; });
  activeSlot = Math.min(activeSlot,activeCardCount()-1);
  initializePatternFilter();
  updatePatternOrderUI();
  requestAnimationFrame(renderAll);
}
function systematicOrderActive() {
  return patternOrder === 'systematic' && trainerMode !== 'triplets' && trainerMode !== 'kickpoly';
}
function updatePatternOrderUI() {
  const orderSelect = $('#pattern-order');
  const unavailable = trainerMode === 'triplets' || trainerMode === 'kickpoly';
  orderSelect.value = patternOrder;
  orderSelect.disabled = unavailable;
  orderSelect.closest('label').title = unavailable
    ? 'Systematic order is unavailable in Triplets mode'
    : 'Choose random cards or cycle through every enabled combination in order';
  $('#emphasis').disabled = systematicOrderActive();
  $('#emphasis').closest('label').title = systematicOrderActive()
    ? 'Emphasis applies only to Random order'
    : 'Give this pattern a 50% chance on each eligible scramble';
  $('#randomize').textContent = systematicOrderActive() ? 'Restart' : 'Scramble';
  $('#auto-randomize').closest('label').title = systematicOrderActive()
    ? 'Replace each completed card with the next enabled combination'
    : 'Replace each completed card with a fresh random choice';
}
function updatePositions(slot) {
  activeSlot = slot;
  cards.forEach((card, index) => {
    card.classList.toggle('is-current', index === slot);
  });
}
function randomMelody() {
  return randomChoiceWithEmphasis(enabledMelodyIndexes(),currentEmphasis());
}
function randomMelodyPair() {
  return [randomMelody(),randomMelody()];
}
function cardPattern(slot) {
  if (trainerMode === 'triplets') return tripletCards[slot];
  if (trainerMode === 'extended') return extendedCards[slot];
  if (trainerMode === 'fat') return fatBeatCards[slot];
  if (trainerMode === 'ride') return rideCards[slot];
  if (trainerMode === 'kick12') return kick12Cards[slot];
  return String(selectors[slot].value);
}
function patternCandidates() {
  if (trainerMode === 'triplets') {
    const masks = enabledTripletMasks();
    return masks.flatMap(a => masks.flatMap(b => masks.flatMap(c => masks.map(d => [a,b,c,d]))));
  }
  return systematicPatternCombinations(trainerMode,{
    melodyIndexes:enabledMelodyIndexes(),
    extendedIndexes:enabledExtendedIndexes()
  });
}
function preferredRandomPattern(forbidden = []) {
  if (trainerMode === 'triplets') return randomTripletMasks(
    enabledTripletMasks(),
    4,
    Math.random,
    currentEmphasis(),
    { before:forbidden[0]?.at(-1) ?? null,after:forbidden[1]?.[0] ?? null }
  );
  if (trainerMode === 'extended' || trainerMode === 'fat') return randomExtendedPatternPair(enabledExtendedIndexes(),Math.random,currentEmphasis());
  if (trainerMode === 'ride' || trainerMode === 'kick12') return randomMelodyPair();
  return String(randomMelody());
}
function randomPatternAvoiding(forbidden = []) {
  const preferred = preferredRandomPattern(forbidden);
  if (trainerMode === 'triplets' || !forbidden.length) return preferred;
  return choosePatternAvoiding(preferred,patternCandidates(),forbidden);
}
function nextSystematicPattern() {
  const step = systematicPatternStep(patternCandidates(),systematicPatternIndex);
  systematicPatternIndex = step.nextIndex;
  return step.pattern;
}
function nextGeneratedPattern(forbidden = []) {
  return systematicOrderActive() ? nextSystematicPattern() : randomPatternAvoiding(forbidden);
}
function applyCardPattern(slot,pattern) {
  if (trainerMode === 'triplets') tripletCards[slot] = pattern;
  else if (trainerMode === 'extended') extendedCards[slot] = pattern;
  else if (trainerMode === 'fat') fatBeatCards[slot] = pattern;
  else if (trainerMode === 'ride') rideCards[slot] = pattern;
  else if (trainerMode === 'kick12') kick12Cards[slot] = pattern;
  else selectors[slot].value = String(pattern);
}
function adjacentPatterns(slot) {
  const count = activeCardCount();
  return [cardPattern((slot+count-1)%count),cardPattern((slot+1)%count)];
}
function refreshPatternSelectors() {
  if (trainerMode === 'extended') populateExtendedSelectors();
  else if (trainerMode === 'fat') populateFatBeatSelectors();
  else if (trainerMode === 'ride') populateRideSelectors();
  else if (trainerMode === 'kick12') populateKick12Selectors();
}
function regenerateSlot(slot,forbidden = adjacentPatterns(slot)) {
  applyCardPattern(slot,nextGeneratedPattern(forbidden));
  refreshPatternSelectors();
  renderCard(slot);
}
function randomizeAll() {
  if (trainerMode === 'kickpoly') { renderAll(); updatePositions(0); return; }
  const count = activeCardCount();
  if (trainerMode === 'triplets') {
    const sequence = randomTripletMasks(enabledTripletMasks(),count*4,Math.random,currentEmphasis());
    for (let slot = 0; slot < count; slot += 1) {
      applyCardPattern(slot,sequence.slice(slot*4,slot*4+4));
    }
    renderAll();
    updatePositions(activeSlot);
    return;
  }
  const patterns = [];
  for (let slot = 0; slot < count; slot += 1) {
    patterns.push(randomPatternAvoiding(slot ? [patterns[slot-1]] : []));
  }
  if (count > 1 && JSON.stringify(patterns.at(-1)) === JSON.stringify(patterns[0])) {
    patterns[count-1] = randomPatternAvoiding([patterns[count-2],patterns[0]]);
  }
  patterns.forEach((pattern,slot) => applyCardPattern(slot,pattern));
  refreshPatternSelectors();
  renderAll();
  updatePositions(activeSlot);
}
function generateAll() {
  if (!systematicOrderActive()) {
    randomizeAll();
    return;
  }
  systematicPatternIndex = 0;
  for (let slot = 0; slot < activeCardCount(); slot += 1) {
    applyCardPattern(slot,nextSystematicPattern());
  }
  refreshPatternSelectors();
  renderAll();
  updatePositions(activeSlot);
}
function requestRandomize() {
  if (playing) {
    queuedRandomize = true;
    $('#randomize').textContent = systematicOrderActive() ? 'Restart queued' : 'Scramble queued';
    setStatus('');
  } else {
    pausedSessionEventNumber = null;
    generateAll();
    updatePositions(0);
    clearNotationHighlights();
    resetPracticeSession();
    setTransportState('play');
    setStatus('');
  }
}

function eventDuration() { return 60 / Math.max(30,Number($('#tempo').value) || 100) / 3; }
function quarterDuration() { return eventDuration()*3; }
function updatePracticeScore() {
  const attempts = practiceScore.hits+practiceScore.misses;
  $('#score-accuracy').textContent = attempts
    ? `${practiceAccuracy(practiceScore).toFixed(1).replace('.0','')}%`
    : '—';
  $('#score-streak').textContent = String(practiceScore.streak);
  $('#score-best').textContent = String(practiceScore.bestStreak);
  $('#score-hits').textContent = String(practiceScore.hits);
  $('#score-misses').textContent = String(practiceScore.misses);
}
function resetPracticeSession() {
  practiceScore = createPracticeScore();
  expectedPracticeHits = [];
  deferredPracticeMisses = 0;
  consecutiveExpiredTargets = 0;
  phraseStartTime = null;
  updatePracticeScore();
}
function resetRecoveryState() {
  recoveryMode = false;
  recoveryExitQueued = false;
  recoveryCards = [false,false,false];
  recoveryScore = createPracticeScore();
  recoveryExpectedHits = [];
  recoveryCalibration = [];
  practiceHasStarted = false;
  consecutiveExpiredTargets = 0;
}
function queueNotationRender() {
  const timer = setTimeout(() => {
    visualTimers.delete(timer);
    renderAll();
  },0);
  visualTimers.add(timer);
}
function queueCardRender(slot, time = null) {
  const delay = time === null || !audioContext
    ? 0
    : Math.max(0,(calibratedVisualTime(time,latencyCompensation)-audioContext.currentTime)*1000);
  const timer = setTimeout(() => {
    visualTimers.delete(timer);
    renderCard(slot);
  },delay);
  visualTimers.add(timer);
}
function enterRecovery(currentSlot = activeSlot) {
  recoveryMode = true;
  recoveryExitQueued = false;
  recoveryCards = recoveryCards.map((_,slot) => slot !== currentSlot);
  recoveryScore = createPracticeScore();
  recoveryExpectedHits = [];
  recoveryCalibration = [];
  deferredPracticeMisses = 0;
  consecutiveExpiredTargets = 0;
  expectedPracticeHits = [];
  queueNotationRender();
}
function beginRecoveryExit(currentSlot) {
  if (recoveryExitQueued) return;
  recoveryExitQueued = true;
  practiceScore = createPracticeScore();
  expectedPracticeHits = [];
  deferredPracticeMisses = 0;
  updatePracticeScore();
  const previousSlot = (currentSlot+activeCardCount()-1)%activeCardCount();
  const nextSlot = (currentSlot+1)%activeCardCount();
  recoveryCards[previousSlot] = false;
  regenerateSlot(previousSlot);
  recoveryCards[nextSlot] = false;
  regenerateSlot(nextSlot);
}
function leaveRecovery() {
  recoveryMode = false;
  recoveryExitQueued = false;
  recoveryCards = [false,false,false];
  recoveryScore = createPracticeScore();
  recoveryExpectedHits = [];
  recoveryCalibration = [];
  practiceHasStarted = false;
  consecutiveExpiredTargets = 0;
  resetPracticeSession();
  queueNotationRender();
}
function observeRecoveryCalibration(rawTime) {
  const observedTargets = new Set(recoveryCalibration.map(observation => observation.expected));
  const candidate = recoveryExpectedHits
    .filter(expected => !expected.matched && !expected.expired && !observedTargets.has(expected))
    .map(expected => ({ expected,offset:rawTime-expected.time }))
    .filter(observation => observation.offset >= 0 && observation.offset <= .65)
    .sort((a,b) => a.offset-b.offset)[0];
  if (!candidate) return false;

  const previous = recoveryCalibration.at(-1);
  if (previous && Math.abs((candidate.expected.time-previous.expected.time)-quarterDuration()) > quarterDuration()*.25) {
    recoveryCalibration = [];
  }
  recoveryCalibration.push({ ...candidate,rawTime });
  recoveryCalibration = recoveryCalibration.slice(-4);
  const tolerance = Math.max(.035,Math.min(.07,quarterDuration()*.18));
  const learnedOffset = consistentCalibrationOffset(recoveryCalibration.map(observation => observation.offset),tolerance,3);
  if (learnedOffset === null) return false;

  saveLatencyCompensation(learnedOffset);
  const accepted = recoveryCalibration.slice(-3);
  const firstAcceptedTime = accepted[0].expected.time;
  recoveryExpectedHits = recoveryExpectedHits.filter(expected => expected.time >= firstAcceptedTime);
  recoveryScore = createPracticeScore();
  accepted.forEach(({ expected,rawTime:observedTime }) => {
    if (expected.matched) return;
    expected.matched = true;
    recoveryScore.hits += 1;
    recoveryScore.streak += 1;
    recoveryScore.bestStreak = Math.max(recoveryScore.bestStreak,recoveryScore.streak);
    recoveryScore.totalAbsoluteError += Math.abs((observedTime-learnedOffset)-expected.time);
  });
  recoveryCalibration = [];
  setStatus(`Latency adjusted to ${Math.round(learnedOffset*1000)} ms`);
  const lastAccepted = accepted.at(-1)?.expected;
  if (lastAccepted && recoveryScore.streak >= recoveryHitTarget(stepsPerCard())) beginRecoveryExit(lastAccepted.slot);
  return true;
}
function expirePracticeScore(now = audioContext?.currentTime ?? 0) {
  if (recoveryMode) {
    const windows = practiceTimingWindows(eventDuration());
    expirePracticeHits(recoveryScore,recoveryExpectedHits,now,{ early:windows.early,late:Math.max(.7,windows.late) });
    recoveryExpectedHits = recoveryExpectedHits.filter(expected => !expected.expired && (!expected.matched || now < expected.time+1));
    return;
  }
  const expiredTargets = expirePracticeTargets(expectedPracticeHits,now,practiceTimingWindows(eventDuration()));
  deferredPracticeMisses += expiredTargets;
  if (practiceHasStarted) consecutiveExpiredTargets += expiredTargets;
  expectedPracticeHits = expectedPracticeHits.filter(expected => !expected.expired && (!expected.matched || now < expected.time+1));
  if (practiceHasStarted && consecutiveExpiredTargets >= 4) {
    enterRecovery(activeSlot);
  }
}
function registerPracticeHit(source = 'tap',hitTime = null) {
  if (!playing || !audioContext || phraseStartTime === null) return;
  const rawTime = hitTime ?? audioContext.currentTime;
  const time = rawTime-latencyCompensation;
  const windowSeconds = practiceTimingWindows(eventDuration());
  if (time < phraseStartTime-windowSeconds.early) return;
  practiceHasStarted = true;
  if (recoveryMode) {
    const result = scorePracticeTap(recoveryScore,recoveryExpectedHits,time,windowSeconds);
    if (result.kind === 'hit') {
      recoveryCalibration = [];
      if (recoveryScore.streak >= recoveryHitTarget(stepsPerCard())) beginRecoveryExit(result.expected.slot);
    } else {
      observeRecoveryCalibration(rawTime);
    }
    expirePracticeScore(time);
    return;
  }
  expirePracticeScore(time);
  commitPracticeMisses(practiceScore,deferredPracticeMisses);
  deferredPracticeMisses = 0;
  const result = scorePracticeTap(practiceScore,expectedPracticeHits,time,windowSeconds);
  if (result.kind === 'hit') consecutiveExpiredTargets = 0;
  updatePracticeScore();
}
function midiTimestamp(time) { return performance.now() + Math.max(0, time - audioContext.currentTime) * 1000; }
function scheduleMidi(note, velocity, time, duration = .06) {
  if (!midiOutput || velocity <= 0) return;
  const stamp = midiTimestamp(time);
  midiOutput.send([0x99,note,velocity], stamp);
  midiOutput.send([0x89,note,0], stamp + duration * 1000);
}
function scheduleFallbackSnare(time, velocity) {
  if (velocity <= 0) return;
  const length = Math.floor(audioContext.sampleRate * .09);
  const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i=0; i<length; i+=1) data[i] = (Math.random()*2-1) * Math.exp(-i/(audioContext.sampleRate*.018));
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = buffer; filter.type = 'highpass'; filter.frequency.value = 1100;
  gain.gain.setValueAtTime(Math.max(.015, velocity/127*.32), time);
  source.connect(filter).connect(gain).connect(boostedAudioOutput(audioContext)); source.start(time);
  source.onended = () => scheduledSources.delete(source); scheduledSources.add(source);
}
function scheduleCalibrationClick(time) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(880,time);
  gain.gain.setValueAtTime(.0001,time);
  gain.gain.exponentialRampToValueAtTime(.24,time+.004);
  gain.gain.exponentialRampToValueAtTime(.0001,time+.055);
  oscillator.connect(gain).connect(boostedAudioOutput(audioContext));
  oscillator.start(time);
  oscillator.stop(time+.06);
  oscillator.onended = () => calibrationSources.delete(oscillator);
  calibrationSources.add(oscillator);
}
function trackScheduledSource(source) {
  if (!source) return false;
  scheduledSources.add(source);
  source.onended = () => scheduledSources.delete(source);
  return true;
}
function scheduleHat(time, velocity, midiNote = 44, acousticKit = null) {
  if (velocity <= 0) return;
  if (midiOutput) { scheduleMidi(midiNote, velocity, time, .045); return; }
  if (trackScheduledSource(acousticKit?.schedule(audioContext, {
    velocity,
    time,
    destination:boostedAudioOutput(audioContext)
  }))) return;
  const length = Math.ceil(audioContext.sampleRate*.055);
  const buffer = audioContext.createBuffer(1,length,audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index=0; index<length; index+=1) data[index] = Math.random()*2-1;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = buffer; filter.type = 'highpass'; filter.frequency.value = 6500;
  gain.gain.setValueAtTime(Math.max(.008, velocity/82*.18),time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.055);
  source.connect(filter).connect(gain).connect(boostedAudioOutput(audioContext)); source.start(time); source.stop(time+.055);
  source.onended = () => scheduledSources.delete(source); scheduledSources.add(source);
}
function scheduleKick(time,velocity) {
  if (velocity <= 0) return;
  if (midiOutput) { scheduleMidi(36,velocity,time,.08); return; }
  if (trackScheduledSource(kickSampleKit?.schedule(audioContext, {
    velocity,
    time,
    destination:boostedAudioOutput(audioContext)
  }))) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(115,time);
  oscillator.frequency.exponentialRampToValueAtTime(48,time+.09);
  gain.gain.setValueAtTime(Math.max(.025,velocity/127*.7),time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.16);
  oscillator.connect(gain).connect(boostedAudioOutput(audioContext));
  oscillator.start(time);
  oscillator.stop(time+.17);
  oscillator.onended = () => scheduledSources.delete(oscillator);
  scheduledSources.add(oscillator);
}
function scheduleMidTom(time,velocity) {
  if (velocity <= 0) return;
  if (midiOutput) { scheduleMidi(47,velocity,time,.1); return; }
  if (trackScheduledSource(midTomSampleKit?.schedule(audioContext, {
    velocity,
    time,
    destination:boostedAudioOutput(audioContext)
  }))) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(190,time);
  oscillator.frequency.exponentialRampToValueAtTime(105,time+.13);
  gain.gain.setValueAtTime(Math.max(.02,velocity/127*.5),time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.2);
  oscillator.connect(gain).connect(boostedAudioOutput(audioContext));
  oscillator.start(time);
  oscillator.stop(time+.21);
  oscillator.onended = () => scheduledSources.delete(oscillator);
  scheduledSources.add(oscillator);
}
function scheduleRide(time,velocity) {
  if (velocity <= 0) return;
  if (midiOutput) { scheduleMidi(51,velocity,time,.12); return; }
  if (trackScheduledSource(rideTipSampleKit?.schedule(audioContext, {
    velocity,
    time,
    destination:boostedAudioOutput(audioContext)
  }))) return;
  const length = Math.ceil(audioContext.sampleRate*.32);
  const buffer = audioContext.createBuffer(1,length,audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index=0; index<length; index+=1) data[index] = Math.random()*2-1;
  const source = audioContext.createBufferSource();
  const highpass = audioContext.createBiquadFilter();
  const bandpass = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = buffer;
  highpass.type = 'highpass'; highpass.frequency.value = 3600;
  bandpass.type = 'bandpass'; bandpass.frequency.value = 6200; bandpass.Q.value = .65;
  gain.gain.setValueAtTime(Math.max(.012,velocity/127*.24),time);
  gain.gain.exponentialRampToValueAtTime(.001,time+.32);
  source.connect(highpass).connect(bandpass).connect(gain).connect(boostedAudioOutput(audioContext));
  source.start(time); source.stop(time+.32);
  source.onended = () => scheduledSources.delete(source);
  scheduledSources.add(source);
}
function scheduleSnare(time, velocity) {
  if (velocity <= 0) return;
  if (midiOutput) scheduleMidi(38, velocity, time);
  else {
    const source = sampleKit?.schedule(audioContext, { velocity, time, destination: boostedAudioOutput(audioContext) });
    if (!trackScheduledSource(source)) scheduleFallbackSnare(time, velocity);
  }
}
function clearNotationHighlights() {
  clearVanishCurtains();
  cards.forEach(card => {
    card.stepElements?.flat().forEach(element => element?.classList.remove('drum-current-note'));
    card.repeatBarlineElements?.forEach(element => element?.classList.remove('drum-current-note'));
    card.repeatLabel?.classList.remove('drum-current-note','is-active');
    if (card.repeatLabel) card.repeatLabel.textContent = `×${card.repeatLabel.dataset.repeatTotal}`;
  });
}
function clearTransientNotationHighlights() {
  cards.forEach(card => {
    card.stepElements?.flat().forEach(element => element?.classList.remove('drum-current-note'));
    card.repeatBarlineElements?.forEach(element => element?.classList.remove('drum-current-note'));
  });
}
function resetRepeatIndicators() {
  cards.forEach(card => {
    card.repeatLabel?.classList.remove('drum-current-note','is-active');
    if (card.repeatLabel) card.repeatLabel.textContent = `×${card.repeatLabel.dataset.repeatTotal}`;
  });
}
function showRepeatCue(slot,time,remaining) {
  const visualTime = calibratedVisualTime(time,latencyCompensation);
  const delay = Math.max(0,(visualTime-audioContext.currentTime)*1000);
  const timer = setTimeout(() => {
    visualTimers.delete(timer);
    clearTransientNotationHighlights();
    updatePositions(slot);
    if ($('#follow-highlighting').checked) {
      cards[slot].repeatBarlineElements?.forEach(element => element.classList.add('drum-current-note'));
      const label = cards[slot].repeatLabel;
      if (label) {
        label.textContent = `×${remaining}`;
        label.classList.add('drum-current-note','is-active');
      }
    }
  },delay);
  visualTimers.add(timer);
}
function showStep(slot, step, time, repetition) {
  const visualTime = calibratedVisualTime(time,latencyCompensation);
  const delay = Math.max(0, (visualTime-audioContext.currentTime)*1000);
  const timer = setTimeout(() => {
    visualTimers.delete(timer);
    clearTransientNotationHighlights();
    if (step === 0 && repetition === 0) resetRepeatIndicators();
    updatePositions(slot);
    if ($('#follow-highlighting').checked) {
      cards[slot].stepElements?.[step]?.forEach(element => element.classList.add('drum-current-note'));
    }
    updateVanishCurtains(slot,step,true);
  }, delay);
  visualTimers.add(timer);
}
function crossMelodyBoundary(previousSlot, nextSlot) {
  prepareCompletedKickBreakCard(previousSlot);
  if (recoveryMode) {
    if (recoveryExitQueued) {
      if (recoveryCards[previousSlot]) {
        recoveryCards[previousSlot] = false;
        const timer = setTimeout(() => {
          visualTimers.delete(timer);
          regenerateSlot(previousSlot);
        },0);
        visualTimers.add(timer);
      }
      if (!recoveryCards.some(Boolean)) leaveRecovery();
    } else if (!recoveryCards[previousSlot]) {
      recoveryCards[previousSlot] = true;
      queueCardRender(previousSlot,nextEventTime);
    }
    return;
  }
  if (previousSlot === activeCardCount()-1 && queuedRandomize) {
    const visualTime = calibratedVisualTime(nextEventTime,latencyCompensation);
    const delay = Math.max(0,(visualTime-audioContext.currentTime)*1000);
    const timer = setTimeout(() => {
      visualTimers.delete(timer);
      queuedRandomize = false;
      generateAll();
      updatePatternOrderUI();
    },delay);
    visualTimers.add(timer);
  } else if ($('#auto-randomize').checked && trainerMode !== 'kickpoly') {
    const visualTime = calibratedVisualTime(nextEventTime,latencyCompensation);
    const delay = Math.max(0, (visualTime-audioContext.currentTime)*1000);
    const timer = setTimeout(() => {
      visualTimers.delete(timer);
      const nextPattern = nextGeneratedPattern(adjacentPatterns(previousSlot));
      applyCardPattern(previousSlot,nextPattern);
      refreshPatternSelectors();
      renderCard(previousSlot);
    }, delay);
    visualTimers.add(timer);
  }
}
function scheduleCountInBeat() {
  const currentVelocities = velocityValues();
  const beat = countInBeat+1;
  scheduleHat(nextEventTime,beat === 1 ? currentVelocities[2] : currentVelocities[1],44,pedalHatChickSampleKit);
  nextEventTime += quarterDuration();
  countInBeat += 1;
  countInBeatsRemaining -= 1;
}
function scheduleEvent() {
  if (countInBeatsRemaining > 0) {
    scheduleCountInBeat();
    return true;
  }
  const cardSteps = stepsPerCard();
  const cardCount = activeCardCount();
  const position = trainerEventPosition(eventNumber,cardSteps,cardCount,repeatCount());
  if (playbackScope === 'card' && eventNumber >= position.eventsPerCard) {
    clearInterval(scheduler);
    scheduler = null;
    const delay = Math.max(0,(nextEventTime-audioContext.currentTime)*1000);
    clearTimeout(auditionEndTimer);
    auditionEndTimer = setTimeout(finishAudition,delay);
    return false;
  }
  const step = position.step;
  const slot = playbackScope === 'card'
    ? auditionSlot
    : position.slot;
  if (playbackScope === 'session' && position.cardBoundary) {
    crossMelodyBoundary((slot+cardCount-1)%cardCount,slot);
  }
  const role = selectedPattern(slot)[step];
  const currentVelocities = velocityValues();
  const ordinaryKick = role === 'A' || role === 'K';
  const velocity = midiOutput
    ? currentVelocities[role === 'S' ? 2 : ordinaryKick ? 1 : 0]
    : activeVelocities[role === 'S' ? 'accent' : ordinaryKick ? 'normal' : 'ghost'];
  if (playbackScope === 'session' && phraseStartTime === null) {
    phraseStartTime = nextEventTime;
  }
  if (playbackScope === 'session' && (role === 'A' || role === 'K' || role === 'S')) {
    const expected = { time:nextEventTime,slot,step,matched:false,expired:false };
    if (recoveryCards[slot]) recoveryExpectedHits.push(expected);
    else expectedPracticeHits.push(expected);
  }
  const kickVocabulary = (trainerMode === 'fat' || trainerMode === 'kick' || trainerMode === 'kick2' || trainerMode === 'kick12' || trainerMode === 'kickpoly') && !recoveryCards[slot];
  const fatBeats = trainerMode === 'fat' && !recoveryCards[slot];
  const rideComping = trainerMode === 'ride' && !recoveryCards[slot];
  const fatMix = fatBeatsVelocityProfile(midiOutput
    ? { normal:currentVelocities[1],accent:currentVelocities[2] }
    : activeVelocities);
  const rideMix = rideCompingVelocityProfile(midiOutput
    ? { ghost:currentVelocities[0],normal:currentVelocities[1],accent:currentVelocities[2] }
    : activeVelocities);
  const playbackPlan = trainerPlaybackPlan({
    role,
    step,
    kickVocabulary:kickVocabulary && trainerMode !== 'kickpoly',
    embeddedTimekeeper:kickVocabulary || rideComping,
    drumsEnabled:$('#drums').checked,
    metronomeEnabled:$('#metronome').checked
  });
  if (playbackPlan.pattern) {
    if (trainerMode === 'ride') scheduleRide(nextEventTime,rideMix.ride);
    else if (!recoveryCards[slot] && usesMidTomVocabularyMelody(trainerMode,role)) scheduleMidTom(nextEventTime,velocity);
    else if (kickVocabulary && (role === 'A' || role === 'K')) scheduleKick(nextEventTime,velocity);
    else scheduleSnare(nextEventTime,velocity);
  }
  if (trainerMode === 'kickpoly' && !recoveryCards[slot] && $('#drums').checked && step%3 === 0) {
    scheduleSnare(nextEventTime,midiOutput ? currentVelocities[1] : activeVelocities.normal);
  }
  if (fatBeats && $('#drums').checked && step%12 === 6) {
    scheduleSnare(nextEventTime,fatMix.snare);
  }
  const rideTimekeeper = rideCompingTimekeeper(step);
  if (rideComping && $('#drums').checked && rideTimekeeper.kick) {
    scheduleKick(nextEventTime,rideMix.kick);
    if (rideTimekeeper.pedalHat) {
      scheduleHat(
        nextEventTime,
        rideMix.pedalHat,
        44,
        pedalHatChickSampleKit
      );
    }
  }
  if (playbackPlan.grooveHat) {
    const articulation = alternatingClosedHiHatArticulation(Math.floor(eventNumber/3));
    scheduleHat(
      nextEventTime,
      midiOutput ? currentVelocities[1] : activeVelocities.normal,
      closedHiHatMidiNote(articulation),
      articulation === 'closed-edge' ? closedHatEdgeSampleKit : closedHatTipSampleKit
    );
  }
  if (playbackPlan.metronome) {
    const quarterBeat = Math.floor(eventNumber/3);
    scheduleHat(nextEventTime,quarterBeat%4 === 0 ? currentVelocities[2] : currentVelocities[1],44,pedalHatChickSampleKit);
  }
  const duration = eventDuration(eventNumber);
  if (step === cardSteps-1 && position.repetition < repeatCount()-1) {
    showRepeatCue(slot,nextEventTime+duration-Math.min(.1,duration*.3),repeatCount()-position.repetition-1);
  }
  showStep(slot, step, nextEventTime, position.repetition);
  nextEventTime += duration; eventNumber += 1;
  return true;
}
function schedulerTick() {
  if (!playing) return;
  if (playbackScope === 'session') expirePracticeScore((audioContext?.currentTime ?? 0)-latencyCompensation);
  while (nextEventTime < audioContext.currentTime+.11) {
    if (!scheduleEvent()) break;
  }
}
async function prepareKickModeSamples(normalVelocity,ghostVelocity,accentVelocity) {
  if (midiOutput || !['fat','ride','kick','kick2','kick12','kickpoly'].includes(trainerMode)) return;
  const rideMix = rideCompingVelocityProfile({ ghost:ghostVelocity,normal:normalVelocity,accent:accentVelocity });
  try {
    kickSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.kickCenter });
    await kickSampleKit.prepare(audioContext,[trainerMode === 'ride' ? rideMix.kick : normalVelocity].filter(velocity => velocity > 0));
  } catch (error) {
    kickSampleKit = null;
    console.warn('Using synthesized kick fallback.',error);
  }
  if (trainerMode === 'ride') {
    try {
      rideTipSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.rideTip });
      await rideTipSampleKit.prepare(audioContext,[rideMix.ride]);
    } catch (error) {
      rideTipSampleKit = null;
      console.warn('Using synthesized ride fallback.',error);
    }
    return;
  }
  try {
    closedHatTipSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.closedHiHatTip });
    await closedHatTipSampleKit.prepare(audioContext,[normalVelocity]);
  } catch (error) {
    closedHatTipSampleKit = null;
    console.warn('Using synthesized hi-hat tip fallback.',error);
  }
  try {
    closedHatEdgeSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.closedHiHatEdge });
    await closedHatEdgeSampleKit.prepare(audioContext,[normalVelocity]);
  } catch (error) {
    closedHatEdgeSampleKit = null;
    console.warn('Using synthesized hi-hat edge fallback.',error);
  }
}
async function preparePedalHatSamples(normalVelocity,accentVelocity) {
  if (midiOutput || (!$('#metronome').checked && trainerMode !== 'ride')) return;
  try {
    pedalHatChickSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.pedalHiHatChick });
    await pedalHatChickSampleKit.prepare(audioContext,[normalVelocity,accentVelocity]);
  } catch (error) {
    pedalHatChickSampleKit = null;
    console.warn('Using synthesized pedal hi-hat fallback.',error);
  }
}
async function prepareVocabularyMidTomSamples(normalVelocity) {
  if (midiOutput || !['vocabulary','extended'].includes(trainerMode)) return;
  try {
    midTomSampleKit ||= await sampleLibrary.getKit({ kitId:FIXED_DRUM_SAMPLE_KIT_IDS.midTomCenter });
    await midTomSampleKit.prepare(audioContext,[normalVelocity]);
  } catch (error) {
    midTomSampleKit = null;
    console.warn('Using synthesized mid-tom fallback.',error);
  }
}
async function prepareAudio() {
  if (!midiOutput) requestMediaPlaybackSession();
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Web Audio is unavailable in this browser.');
  audioContext = recoverPlaybackContext(audioContext, () => new AudioContextClass({ latencyHint:'interactive' }));
  await audioContext.resume();
  if (midiOutput) return;
  const [ghost, normal, accent] = velocityValues();
  const requested = { ghost, normal, accent };
  await preparePedalHatSamples(normal,accent);
  await prepareVocabularyMidTomSamples(normal);
  if (!$('#drums').checked) {
    activeVelocities = requested;
    return;
  }
  if (trainerMode !== 'ride') {
    try {
      sampleKit ||= await sampleLibrary.getKit({ kitId:sampleKitId });
      const fatMix = fatBeatsVelocityProfile({ normal,accent });
      const velocities = trainerMode === 'fat' ? [ghost,normal,accent,fatMix.snare] : [ghost,normal,accent];
      await sampleKit.prepare(audioContext, velocities.filter(velocity => velocity > 0));
    } catch (error) { console.warn('Using synthesized snare fallback.', error); }
  }
  await prepareKickModeSamples(normal,ghost,accent);
  activeVelocities = requested;
}
function setTransportState(state) {
  const loading = state === 'loading';
  const stopping = state === 'stop';
  const pausing = state === 'pause';
  const resuming = state === 'resume';
  $('#play').textContent = loading ? 'Loading…' : stopping ? '■ Stop' : pausing ? 'Ⅱ Pause' : resuming ? '▶ Resume' : '▶ Play';
  const compact = $('#play-compact');
  compact.textContent = loading ? '…' : stopping ? '■' : pausing ? 'Ⅱ' : '▶';
  compact.disabled = loading;
  const label = loading ? 'Loading' : stopping ? 'Stop' : pausing ? 'Pause' : resuming ? 'Resume' : 'Play';
  compact.setAttribute('aria-label',label);
  compact.title = label;
}
function setCardAuditionState(state = 'idle',slot = null) {
  cards.forEach((card,index) => {
    const button = card.querySelector('.card-audition');
    const active = index === slot && state === 'playing';
    const loading = index === slot && state === 'loading';
    const queuedIndex = state === 'playing' ? auditionQueue.indexOf(index) : -1;
    const queued = queuedIndex >= 0;
    button.textContent = loading ? '…' : active ? '■' : queued ? String(queuedIndex+2) : '▶';
    button.classList.toggle('is-playing',active);
    button.classList.toggle('is-queued',queued);
    button.disabled = loading;
    button.setAttribute('aria-label',loading ? `Loading card ${index+1}` : active ? `Stop all card playback` : queued ? `Remove card ${index+1} from queue position ${queuedIndex+2}` : `Play card ${index+1}`);
    button.title = loading ? 'Loading' : active ? 'Stop all' : queued ? `Queued ${queuedIndex+2}` : 'Play this card';
  });
}
function setTapMode(enabled) {
  const panel = $('#practice-pad');
  panel.classList.toggle('is-tap-mode',enabled);
  $('#dedicated-tap-pad').setAttribute('aria-hidden',String(!enabled));
}
function scrollToTapPad() {
  requestAnimationFrame(() => window.scrollTo({ top:document.scrollingElement.scrollHeight,behavior:'auto' }));
}
async function start({ tapMode = false } = {}) {
  if (playing) {
    if (playbackScope === 'session') pauseSession();
    else stop();
    return;
  }
  const resuming = pausedSessionEventNumber !== null;
  setTapMode(tapMode);
  if (tapMode) scrollToTapPad();
  setTransportState('loading');
  try {
    await prepareAudio();
    if (document.hidden) throw new Error('Return to this tab before starting playback.');
    const withMetronome = $('#metronome').checked;
    if (!resuming) {
      resetRecoveryState();
      resetPracticeSession();
    }
    eventNumber = resuming ? pausedSessionEventNumber : 0;
    const position = trainerEventPosition(eventNumber,stepsPerCard(),activeCardCount(),repeatCount());
    activeSlot = position.slot;
    initializeKickBreakCards(eventNumber);
    pausedSessionEventNumber = null;
    playing = true; playbackScope = 'session'; auditionSlot = null; auditionQueue = []; countInBeat = 0; countInBeatsRemaining = resuming ? 0 : (withMetronome ? 4 : 0); nextEventTime = audioContext.currentTime+.08;
    runSessionTimer({ reset:!resuming });
    void screenWakeLock.setActive(true);
    setTransportState('pause'); updatePositions(activeSlot); setStatus('');
    scheduler = setInterval(schedulerTick, 25); schedulerTick();
  } catch (error) { setTapMode(false); setTransportState('play'); setStatus(error.message || 'Could not start playback'); }
}
async function auditionCard(slot) {
  if (playing && playbackScope === 'card') {
    const update = updateAuditionQueue(auditionQueue,{ activeSlot:auditionSlot,slot,maxPatterns:3 });
    if (update.action === 'stop') {
      stop();
      return;
    }
    auditionQueue = update.queue;
    setCardAuditionState('playing',auditionSlot);
    setStatus(update.action === 'full' ? 'The audition queue holds three patterns.' : '');
    return;
  }
  if (playing || pausedSessionEventNumber !== null) {
    stop();
  }
  setTapMode(false);
  setCardAuditionState('loading',slot);
  try {
    await prepareAudio();
    if (document.hidden) throw new Error('Return to this tab before starting playback.');
    resetRecoveryState();
    expectedPracticeHits = [];
    playbackScope = 'card';
    auditionSlot = slot;
    auditionQueue = [];
    playing = true;
    eventNumber = 0;
    countInBeat = 0;
    countInBeatsRemaining = 0;
    nextEventTime = audioContext.currentTime+.08;
    void screenWakeLock.setActive(true);
    setTransportState('stop');
    setCardAuditionState('playing',slot);
    updatePositions(slot);
    setStatus('');
    scheduler = setInterval(schedulerTick,25);
    schedulerTick();
  } catch (error) {
    playbackScope = null;
    auditionSlot = null;
    setCardAuditionState();
    setStatus(error.message || 'Could not play this card');
  }
}
function finishAudition() {
  if (playbackScope !== 'card') return;
  clearInterval(scheduler);
  scheduler = null;
  clearTimeout(auditionEndTimer);
  auditionEndTimer = null;
  if (auditionQueue.length) {
    auditionSlot = auditionQueue.shift();
    eventNumber = 0;
    countInBeat = 0;
    countInBeatsRemaining = 0;
    nextEventTime = Math.max(nextEventTime,audioContext.currentTime+.005);
    setCardAuditionState('playing',auditionSlot);
    updatePositions(auditionSlot);
    scheduler = setInterval(schedulerTick,25);
    schedulerTick();
    return;
  }
  playing = false;
  playbackScope = null;
  auditionSlot = null;
  auditionQueue = [];
  void screenWakeLock.setActive(false);
  clearNotationHighlights();
  setTransportState('play');
  setCardAuditionState();
}
function stop() {
  pauseSessionTimer();
  playing = false; clearInterval(scheduler); scheduler = null;
  clearTimeout(auditionEndTimer); auditionEndTimer = null;
  playbackScope = null;
  auditionSlot = null;
  auditionQueue = [];
  pausedSessionEventNumber = null;
  void screenWakeLock.setActive(false);
  visualTimers.forEach(clearTimeout); visualTimers.clear();
  scheduledSources.forEach(source => { try { source.stop(); } catch {} }); scheduledSources.clear();
  clearNotationHighlights();
  expectedPracticeHits = [];
  phraseStartTime = null;
  const hadKickBreak = kickBreakCards.some(Boolean);
  kickBreakCards.fill(false);
  const wasRecovering = recoveryMode;
  resetRecoveryState();
  if (wasRecovering || hadKickBreak) queueNotationRender();
  setTapMode(false);
  if (midiOutput) { try { midiOutput.clear?.(); } catch {} midiOutput.send([0xb9,120,0]); midiOutput.send([0xb9,123,0]); }
  setTransportState('play'); setCardAuditionState(); setStatus('');
}

function pauseSession() {
  if (!playing || playbackScope !== 'session') return;
  pauseSessionTimer();
  pausedSessionEventNumber = trainerResumeEventNumber(
    eventNumber,
    nextEventTime,
    audioContext?.currentTime ?? nextEventTime,
    eventDuration()
  );
  const position = trainerEventPosition(pausedSessionEventNumber,stepsPerCard(),activeCardCount(),repeatCount());
  playing = false;
  clearInterval(scheduler);
  scheduler = null;
  clearTimeout(auditionEndTimer);
  auditionEndTimer = null;
  playbackScope = null;
  void screenWakeLock.setActive(false);
  visualTimers.forEach(clearTimeout);
  visualTimers.clear();
  scheduledSources.forEach(source => { try { source.stop(); } catch {} });
  scheduledSources.clear();
  expectedPracticeHits = [];
  recoveryExpectedHits = [];
  phraseStartTime = null;
  setTapMode(false);
  updatePositions(position.slot);
  if (midiOutput) {
    try { midiOutput.clear?.(); } catch {}
    midiOutput.send([0xb9,120,0]);
    midiOutput.send([0xb9,123,0]);
  }
  setTransportState('resume');
  setCardAuditionState();
  setStatus('Paused');
}

function attachMidiInput(nextInput) {
  if (midiInput) midiInput.onmidimessage = null;
  midiInput = nextInput || null;
  if (!midiInput) return;
  midiInput.onmidimessage = event => {
    const [status,note,velocity = 0] = event.data || [];
    if ((status&0xf0) !== 0x90 || velocity <= 0) return;
    if (['kick','kick2','kick12','kickpoly'].includes(trainerMode) && [42,44,46].includes(Number(note))) return;
    const [ghostVelocity,normalVelocity] = velocityValues();
    const accepted = midiPracticeHitAccepted(note,velocity,{
      ignoreFeet:$('#ignore-feet').checked,
      ignoreGhosts:$('#ignore-ghosts').checked,
      ghostVelocity,
      normalVelocity
    });
    if (!accepted) return;
    showMidiActivity();
    if (calibrationRun) { recordCalibrationTap(); return; }
    registerPracticeHit('midi');
  };
}
function showMidiActivity() {
  const indicator = $('#midi-activity');
  clearTimeout(midiActivityTimer);
  indicator.classList.add('is-active');
  midiActivityTimer = setTimeout(() => indicator.classList.remove('is-active'),90);
}
function calibrationStatus(message) { $('#calibration-status').textContent = message; }
function cancelCalibrationRun() {
  if (!calibrationRun) return;
  clearTimeout(calibrationRun.finishTimer);
  calibrationSources.forEach(source => { try { source.stop(); } catch {} });
  calibrationSources.clear();
  calibrationRun = null;
  $('#calibration-tap').classList.remove('is-listening');
  $('#calibration-start').textContent = 'Start';
}
async function startCalibration() {
  cancelCalibrationRun();
  if (playing) stop();
  try {
    requestMediaPlaybackSession();
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio is unavailable in this browser.');
    audioContext = recoverPlaybackContext(audioContext, () => new AudioContextClass({ latencyHint:'interactive' }));
    await audioContext.resume();
    const interval = .8;
    const firstTime = audioContext.currentTime+.45;
    const clickTimes = Array.from({ length:10 },(_,index) => firstTime+index*interval);
    clickTimes.forEach(scheduleCalibrationClick);
    calibrationRun = { clickTimes, used:new Set(), offsets:[], finishTimer:null };
    calibrationRun.finishTimer = setTimeout(finishCalibration,Math.ceil((clickTimes.at(-1)-audioContext.currentTime+.75)*1000));
    $('#calibration-tap').classList.add('is-listening');
    $('#calibration-start').textContent = 'Restart';
    calibrationStatus('Listen, then tap with each click');
  } catch (error) { calibrationStatus(error.message || 'Calibration could not start'); }
}
function recordCalibrationTap(time = audioContext?.currentTime) {
  if (!calibrationRun || !Number.isFinite(time)) return;
  const candidates = calibrationRun.clickTimes
    .map((clickTime,index) => ({ index,difference:time-clickTime }))
    .filter(candidate => !calibrationRun.used.has(candidate.index) && candidate.difference >= -.2 && candidate.difference <= .65)
    .sort((a,b) => Math.abs(a.difference)-Math.abs(b.difference));
  const match = candidates[0];
  if (!match) return;
  calibrationRun.used.add(match.index);
  if (match.index < 2) {
    calibrationStatus('Get ready…');
    return;
  }
  calibrationRun.offsets.push(match.difference);
  calibrationStatus(`${calibrationRun.offsets.length} of 8 taps captured`);
  if (calibrationRun.offsets.length === 8) finishCalibration();
}
function finishCalibration() {
  if (!calibrationRun) return;
  const offsets = calibrationRun.offsets;
  cancelCalibrationRun();
  if (offsets.length < 5) {
    calibrationStatus('Not enough taps — try again');
    return;
  }
  const offset = calibrationOffsetSeconds(offsets);
  saveLatencyCompensation(offset);
  calibrationStatus(`Saved ${Math.round(offset*1000)} ms`);
}
function refreshMidiPorts() {
  const outputSelect = $('#midi-output');
  const inputSelect = $('#midi-input');
  let rememberedOutput = '';
  let rememberedInput = '';
  try {
    rememberedOutput = localStorage.getItem('triplet-vocabulary-midi-output') || '';
    rememberedInput = localStorage.getItem('triplet-vocabulary-midi-input') || '';
  } catch {}
  const outputs = midiAccess ? [...midiAccess.outputs.values()] : [];
  const inputs = midiAccess ? [...midiAccess.inputs.values()] : [];
  const currentOutput = outputSelect.value;
  outputSelect.replaceChildren(new Option('None',''));
  outputs.forEach(output => outputSelect.add(new Option(output.name || output.manufacturer || 'MIDI output',output.id)));
  outputSelect.disabled = false;
  outputSelect.value = outputs.some(output => output.id === rememberedOutput)
    ? rememberedOutput
    : (outputs.some(output => output.id === currentOutput) ? currentOutput : '');
  midiOutput = outputs.find(output => output.id === outputSelect.value) || null;

  const currentInput = inputSelect.value;
  inputSelect.replaceChildren(new Option('None',''));
  inputs.forEach(input => inputSelect.add(new Option(input.name || input.manufacturer || 'MIDI input',input.id)));
  inputSelect.disabled = false;
  inputSelect.value = inputs.some(input => input.id === rememberedInput)
    ? rememberedInput
    : (inputs.some(input => input.id === currentInput) ? currentInput : '');
  attachMidiInput(inputs.find(input => input.id === inputSelect.value));
}
async function enableMidi() {
  if (!navigator.requestMIDIAccess) { setStatus('MIDI unavailable'); return; }
  try {
    midiAccess ||= await navigator.requestMIDIAccess({ sysex:false });
    midiAccess.onstatechange = refreshMidiPorts; refreshMidiPorts();
    setStatus(midiAccess.inputs.size || midiAccess.outputs.size ? '' : 'No MIDI devices');
  } catch { setStatus('MIDI unavailable'); }
}
async function prepareChangedVelocities() {
  if (!audioContext || midiOutput) return;
  const [ghost, normal, accent] = velocityValues();
  const requested = { ghost, normal, accent };
  try {
    if (trainerMode !== 'ride') {
      sampleKit ||= await sampleLibrary.getKit({ kitId:sampleKitId });
      const fatMix = fatBeatsVelocityProfile({ normal,accent });
      const velocities = trainerMode === 'fat' ? [ghost,normal,accent,fatMix.snare] : [ghost,normal,accent];
      await sampleKit.prepare(audioContext, velocities.filter(velocity => velocity > 0));
    }
    await prepareKickModeSamples(normal,ghost,accent);
    activeVelocities = requested;
    setStatus('');
  } catch { setStatus('Velocity samples unavailable'); }
}
initializeAutoShuffle();
initializeDisplayOptions();
initializeSelectors();
initializeTempo();
initializeVelocities();
updateCalibrationLabel();
updateModeUI();
generateAll();
$('#melody-filter-options').addEventListener('change',changeEnabledPatterns);
$('#melody-filter-options').addEventListener('pointerdown',beginPatternPaint);
$('#melody-filter-options').addEventListener('pointermove',continuePatternPaint);
$('#melody-filter-options').addEventListener('pointerup',endPatternPaint);
$('#melody-filter-options').addEventListener('pointercancel',endPatternPaint);
$('#melody-filter-options').addEventListener('lostpointercapture',() => { patternPaint = null; });
$('#melody-filter-options').addEventListener('click',event => {
  if (!suppressPatternClick || !event.target.closest('label')) return;
  event.preventDefault();
  suppressPatternClick = false;
});
$('#melody-filter-options').addEventListener('keydown',event => {
  if (!['Space','Enter'].includes(event.code) || !event.target.matches('input[type="checkbox"]')) return;
  event.preventDefault();
  event.target.checked = !event.target.checked;
  changeEnabledPatterns({ target:event.target });
});
$('#emphasis').addEventListener('change',event => {
  emphasisByMode[trainerMode] = event.target.value;
  saveEmphasis();
});
selectors.forEach((select,slot) => select.addEventListener('change', () => {
  if (trainerMode === 'extended') extendedCards[slot][0] = Number(select.value);
  else if (trainerMode === 'fat') fatBeatCards[slot][0] = Number(select.value);
  else if (trainerMode === 'ride') rideCards[slot][0] = Number(select.value);
  else if (trainerMode === 'kick12') kick12Cards[slot][0] = Number(select.value);
  if (trainerMode !== 'triplets') renderCard(slot);
}));
extendedSecondSelectors.forEach((select,slot) => select.addEventListener('change',() => {
  if (trainerMode === 'extended') extendedCards[slot][1] = Number(select.value);
  else if (trainerMode === 'fat') fatBeatCards[slot][1] = Number(select.value);
  else if (trainerMode === 'ride') rideCards[slot][1] = Number(select.value);
  else if (trainerMode === 'kick12') kick12Cards[slot][1] = Number(select.value);
  else return;
  renderCard(slot);
}));
$('#trainer-mode').addEventListener('change',event => {
  if (playing) stop();
  trainerMode = ['vocabulary','extended','fat','triplets','ride','kick','kick2','kick12','kickpoly'].includes(event.target.value) ? event.target.value : 'vocabulary';
  try { localStorage.setItem(TRAINER_MODE_KEY,trainerMode); } catch {}
  updateModeUI();
  generateAll();
  setStatus('');
});
$('#pattern-order').addEventListener('change',event => {
  if (playing) stop();
  patternOrder = event.target.value === 'systematic' ? 'systematic' : 'random';
  try { localStorage.setItem(PATTERN_ORDER_KEY,patternOrder); } catch {}
  updatePatternOrderUI();
  generateAll();
  setStatus('');
});
$('#play').addEventListener('click',event => {
  event.currentTarget.blur();
  start();
});
$('#play-compact').addEventListener('click',event => {
  event.currentTarget.blur();
  start({ tapMode:true });
});
document.querySelectorAll('.card-audition').forEach(button => button.addEventListener('click',event => {
  event.stopPropagation();
  event.currentTarget.blur();
  auditionCard(Number(event.currentTarget.dataset.slot));
}));
$('#randomize').addEventListener('click', requestRandomize);
$('#calibrate').addEventListener('click',() => {
  if (playing) stop();
  calibrationStatus(latencyCompensation ? `Current: ${Math.round(latencyCompensation*1000)} ms` : 'Ready');
  $('#calibration-dialog').showModal();
});
$('#calibration-start').addEventListener('click',startCalibration);
$('#calibration-tap').addEventListener('pointerdown',event => {
  event.preventDefault();
  recordCalibrationTap();
});
$('#calibration-clear').addEventListener('click',() => {
  cancelCalibrationRun();
  saveLatencyCompensation(0);
  calibrationStatus('Calibration cleared');
});
$('#calibration-close').addEventListener('click',() => $('#calibration-dialog').close());
$('#calibration-dialog').addEventListener('close',cancelCalibrationRun);
$('#auto-randomize').addEventListener('change', event => {
  try { localStorage.setItem(AUTO_SHUFFLE_KEY, String(event.target.checked)); } catch {}
});
$('#metronome').addEventListener('change',event => {
  try { localStorage.setItem(METRONOME_KEY,String(event.target.checked)); } catch {}
  if (playing) { stop(); start(); }
});
$('#drums').addEventListener('change',event => {
  try { localStorage.setItem(DRUMS_KEY,String(event.target.checked)); } catch {}
  if (!event.target.checked && !$('#metronome').checked) {
    $('#metronome').checked = true;
    try { localStorage.setItem(METRONOME_KEY,'true'); } catch {}
  }
});
$('#kick-break').addEventListener('change',event => {
  try { localStorage.setItem(KICK_BREAK_KEY,String(event.target.checked)); } catch {}
  if (playing || pausedSessionEventNumber !== null) stop();
  kickBreakCards.fill(false);
  renderAll();
});
$('#fat-lead-in').addEventListener('change',event => {
  try { localStorage.setItem(FAT_LEAD_IN_KEY,String(event.target.checked)); } catch {}
  if (playing || pausedSessionEventNumber !== null) stop();
  document.body.dataset.fatLeadIn = String(event.target.checked);
  renderAll();
});
$('#ride-intro-pattern').addEventListener('change',event => {
  try { localStorage.setItem(RIDE_INTRO_PATTERN_KEY,event.target.value); } catch {}
  if (playing || pausedSessionEventNumber !== null) stop();
  document.body.dataset.rideIntroEnabled = String(rideIntroEnabled());
  renderAll();
});
[$('#ignore-feet'),$('#ignore-ghosts')].forEach(input => input.addEventListener('change',event => {
  const key = event.target.id === 'ignore-feet' ? IGNORE_FEET_KEY : IGNORE_GHOSTS_KEY;
  try { localStorage.setItem(key,String(event.target.checked)); } catch {}
}));
$('#show-counting').addEventListener('change', event => {
  try { localStorage.setItem(SHOW_COUNTING_KEY, String(event.target.checked)); } catch {}
  renderAll();
});
$('#follow-highlighting').addEventListener('change', event => {
  try { localStorage.setItem(FOLLOW_HIGHLIGHTING_KEY, String(event.target.checked)); } catch {}
  if (!event.target.checked) {
    clearNotationHighlights();
  }
});
$('#vanish-notation').addEventListener('change',event => {
  try { localStorage.setItem(VANISH_NOTATION_KEY,String(event.target.checked)); } catch {}
  syncVanishControls();
  if (event.target.checked && lastVanishPosition) {
    updateVanishCurtains(lastVanishPosition.slot,lastVanishPosition.step);
  } else {
    clearVanishCurtains(false);
  }
});
$('#vanish-lead').addEventListener('input',event => {
  try { localStorage.setItem(VANISH_LEAD_KEY,String(vanishLead())); } catch {}
  syncVanishControls();
  if (lastVanishPosition) updateVanishCurtains(lastVanishPosition.slot,lastVanishPosition.step);
});
$('#repeat-count').addEventListener('change',event => {
  try { localStorage.setItem(REPEAT_PATTERN_KEY,String(repeatCount())); } catch {}
  renderAll();
  if (playing) { stop(); start(); }
});
document.querySelectorAll('.tempo-step').forEach(button => button.addEventListener('click', () => {
  setTempo((Number($('#tempo').value) || 100)+Number(button.dataset.tempoStep));
}));
$('#tempo').addEventListener('change',event => setTempo(event.target.value));
$('#tempo').addEventListener('input',event => persistTempoInput(event.target.value));
function velocityInputs() { return [...document.querySelectorAll('.velocity')]; }
function velocityValues() { return velocityInputs().map(input => Number(input.value)); }
function validVelocityValues(values) {
  return Array.isArray(values) && values.length === 3 &&
    values.every(value => Number.isInteger(value) && value >= 0 && value <= 127) &&
    values[1] >= 1 && values[2] >= 1 &&
    values[0] < values[1] && values[1] < values[2];
}
function saveVelocities() {
  try { localStorage.setItem(VELOCITIES_KEY,JSON.stringify(velocityValues())); } catch {}
}
function initializeVelocities() {
  let values = DEFAULT_VELOCITIES;
  try {
    const saved = JSON.parse(localStorage.getItem(VELOCITIES_KEY) || 'null');
    if (validVelocityValues(saved)) values = saved;
  } catch {}
  const roles = ['Ghost','Normal','Accent'];
  velocityInputs().forEach((input,index) => {
    input.value = String(values[index]);
    input.title = `${roles[index]}: ${values[index]}`;
    input.setAttribute('aria-valuetext',`${values[index]}, ${roles[index].toLowerCase()} note`);
  });
  activeVelocities = { ghost:values[0],normal:values[1],accent:values[2] };
}
function updateVelocity(input) {
  const inputs = velocityInputs();
  const index = inputs.indexOf(input);
  const values = pushOrderedVelocities(velocityValues(), index, Number(input.value), { minimum:0 });
  const roles = ['Ghost','Normal','Accent'];
  inputs.forEach((candidate, candidateIndex) => {
    candidate.value = String(values[candidateIndex]);
    candidate.title = `${roles[candidateIndex]}: ${values[candidateIndex]}`;
    candidate.setAttribute('aria-valuetext',`${values[candidateIndex]}, ${roles[candidateIndex].toLowerCase()} note`);
  });
  saveVelocities();
}
velocityInputs().forEach(input => {
  input.addEventListener('input', () => updateVelocity(input));
  input.addEventListener('change', prepareChangedVelocities);
});
[$('#midi-input'), $('#midi-output')].forEach(select => {
  select.addEventListener('focus', () => { if (!midiAccess) enableMidi(); }, { once:false });
});
$('#midi-input').addEventListener('change', event => {
  const input = midiAccess ? [...midiAccess.inputs.values()].find(candidate => candidate.id === event.target.value) : null;
  attachMidiInput(input);
  try { localStorage.setItem('triplet-vocabulary-midi-input',event.target.value); } catch {}
  setStatus('');
});
$('#midi-output').addEventListener('change', event => {
  const wasPlaying = playing;
  if (wasPlaying) stop();
  midiOutput = midiAccess ? [...midiAccess.outputs.values()].find(output => output.id === event.target.value) || null : null;
  try { localStorage.setItem('triplet-vocabulary-midi-output',event.target.value); } catch {}
  setStatus('');
  if (wasPlaying) start();
});
const practicePad = $('#practice-pad');
function isTrainerControl(target) {
  return Boolean(target.closest?.('button,input,select,textarea,a,summary,label,[role="button"],[contenteditable="true"]'));
}
document.addEventListener('pointerdown',event => {
  if (!playing || !event.target.closest?.('main')) return;
  if (isTrainerControl(event.target)) return;
  if (event.pointerType === 'touch') return;
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  registerPracticeHit('tap');
});
document.addEventListener('dblclick',event => {
  if (!event.target.closest?.('main')) return;
  if (isTrainerControl(event.target)) return;
  event.preventDefault();
});
function gestureTouch(event) {
  if (!practiceTouch) return null;
  return [...event.changedTouches,...event.touches].find(touch => touch.identifier === practiceTouch.identifier) || null;
}
document.addEventListener('touchstart',event => {
  if (event.touches.length !== 1 || !event.target.closest?.('main') || isTrainerControl(event.target)) return;
  const touch = event.touches[0];
  practiceTouch = {
    identifier:touch.identifier,
    startX:touch.clientX,
    startY:touch.clientY,
    hitTime:audioContext?.currentTime ?? null,
    moved:false
  };
},{ passive:true });
document.addEventListener('touchmove',event => {
  const touch = gestureTouch(event);
  if (!touch) return;
  if (!practiceTouch.moved && practiceTouchExceededThreshold(
    practiceTouch.startX,practiceTouch.startY,touch.clientX,touch.clientY
  )) practiceTouch.moved = true;
},{ passive:true });
document.addEventListener('touchend',event => {
  const touch = gestureTouch(event);
  if (!touch) return;
  const completedTouch = practiceTouch;
  practiceTouch = null;
  if (!completedTouch.moved) registerPracticeHit('tap',completedTouch.hitTime);
},{ passive:true });
document.addEventListener('touchcancel',() => { practiceTouch = null; },{ passive:true });
const dedicatedTapPad = $('#dedicated-tap-pad');
dedicatedTapPad.addEventListener('pointerdown',event => {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  registerPracticeHit('tap');
});
document.addEventListener('keydown',event => {
  if (event.code !== 'Space' || event.repeat) return;
  if (calibrationRun) {
    event.preventDefault();
    recordCalibrationTap();
    return;
  }
  if (!playing) return;
  const editingControl = event.target.closest?.('input,select,textarea,a,[contenteditable="true"]');
  if (editingControl && event.target !== practicePad) return;
  event.preventDefault();
  registerPracticeHit('space');
});
$('#sound').addEventListener('change', async event => {
  const wasPlaying = playing;
  if (wasPlaying) stop();
  sampleKitId = event.target.value || DEFAULT_SAMPLE_KIT_ID;
  sampleKit = null;
  saveSampleKit();
  if (wasPlaying) await start();
});
$('#theme-toggle').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme; localStorage.setItem('personal-wiki-theme', theme); renderAll();
});
window.addEventListener('resize', () => { clearTimeout(window.tripletResizeTimer); window.tripletResizeTimer = setTimeout(renderAll,120); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (playing) stop();
  cancelCalibrationRun();
});
window.addEventListener('blur', () => {
  if (playing) stop();
  cancelCalibrationRun();
});
populateSampleKits();
